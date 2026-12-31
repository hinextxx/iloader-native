# Exercise the portable build or one installed copy, with a disposable user profile.
param([string]$ExePath)

$ErrorActionPreference = 'Stop'
$work = $env:ILOADER_WORK_DIR
if (!$work) { throw 'Set ILOADER_WORK_DIR to the build directory.' }
$version = (Get-Content -Raw "$PSScriptRoot/../nsh.json" | ConvertFrom-Json).version
$archive = Join-Path $work "artifacts/iloader-native-$version-windows-x86_64.zip"
$scratch = Join-Path $work ("tmp/安装测试 " + [Guid]::NewGuid())
$roaming = Join-Path $scratch 'AppData/Roaming'
$local = Join-Path $scratch 'AppData/Local'
$data = Join-Path $roaming 'me.nabdev.iloader'
$process = $null
try {
    New-Item $data, $local -ItemType Directory -Force | Out-Null
    Set-Content "$data/data.json" '{"ids":["demo@example.test"]}' -Encoding utf8NoBOM
    Set-Content "$data/preferences.json" '{"overrideKeyring":true,"lang":"zh_cn","unknown":42}' -Encoding utf8NoBOM
    $before = (Get-FileHash "$data/*.json").Hash
    if (!$ExePath) {
        Expand-Archive -LiteralPath $archive -DestinationPath $scratch
        $ExePath = Join-Path $scratch 'iloader-native/iloader-native.exe'
    }
    # Exercise the same APPDATA lookup as the upstream app. Keep the parent
    # environment intact so the installer can still locate its own profile.
    $start = [Diagnostics.ProcessStartInfo]::new($ExePath)
    $start.WorkingDirectory = $scratch
    $start.UseShellExecute = $false
    $start.Environment['APPDATA'] = $roaming
    $start.Environment['LOCALAPPDATA'] = $local
    $start.Environment['ILOADER_ISOLATED'] = '1'
    foreach ($key in 'ILOADER_DATA_DIR', 'ILOADER_LOG_DIR', 'ILOADER_CACHE_DIR') {
        [void]$start.Environment.Remove($key)
    }
    $process = [Diagnostics.Process]::Start($start)
    $limit = (Get-Date).AddSeconds(45)
    do {
        Start-Sleep -Milliseconds 500
        $process.Refresh()
        if ($process.HasExited) { throw "App exited early with code $($process.ExitCode)" }
        if ((Get-Date) -gt $limit) { throw 'Timed out waiting for the main window.' }
    } until ($process.MainWindowHandle -ne 0 -and $process.MainWindowTitle -eq 'iloader-native')
    Start-Sleep -Seconds 2
    if (!$process.Responding -or !$process.CloseMainWindow() -or !$process.WaitForExit(15000)) {
        throw 'App did not respond or did not shut down cleanly.'
    }
    if ($process.ExitCode -ne 0) { throw "Unexpected exit code $($process.ExitCode)" }
    if (!(Test-Path -LiteralPath "$data/logs" -PathType Container)) {
        throw 'Upstream APPDATA directory was not used.'
    }
    if (Compare-Object $before (Get-FileHash "$data/*.json").Hash) {
        throw 'Existing account or preferences changed on launch.'
    }
    Write-Host 'Verified main window, clean exit, original APPDATA path and unchanged test data.'
} finally {
    if ($process -and !$process.HasExited) { $process.Kill(); $process.WaitForExit() }
    if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Force -Recurse }
}
