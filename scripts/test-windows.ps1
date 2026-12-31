# Exercise the delivered directory, including paths with spaces and non-ASCII characters.
$ErrorActionPreference = 'Stop'
$work = $env:ILOADER_WORK_DIR
if (!$work) { throw 'Set ILOADER_WORK_DIR to the build directory.' }
$version = (Get-Content -Raw "$PSScriptRoot/../nsh.json" | ConvertFrom-Json).version
$archive = Join-Path $work "artifacts/iloader-native-$version-windows-x86_64.zip"
$scratch = Join-Path $work ("tmp/安装测试 " + [Guid]::NewGuid())
$env:ILOADER_ISOLATED = '1'
$env:ILOADER_DATA_DIR = Join-Path $scratch 'data'
$env:ILOADER_CACHE_DIR = Join-Path $scratch 'downloads'
$env:ILOADER_LOG_DIR = Join-Path $scratch 'logs'
$process = $null
try {
    New-Item $env:ILOADER_DATA_DIR -ItemType Directory -Force | Out-Null
    Set-Content "$env:ILOADER_DATA_DIR/data.json" '{"ids":["demo@example.test"]}' -Encoding utf8NoBOM
    Set-Content "$env:ILOADER_DATA_DIR/preferences.json" '{"overrideKeyring":true,"lang":"zh_cn"}' -Encoding utf8NoBOM
    $before = (Get-FileHash "$env:ILOADER_DATA_DIR/*.json").Hash
    Expand-Archive -LiteralPath $archive -DestinationPath $scratch
    $exe = Join-Path $scratch 'iloader-native/iloader-native.exe'
    $process = Start-Process -FilePath $exe -WorkingDirectory $scratch -PassThru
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
    if (Compare-Object $before (Get-FileHash "$env:ILOADER_DATA_DIR/*.json").Hash) {
        throw 'Existing account or preferences changed on launch.'
    }
    Write-Host 'Verified main window, clean exit and unchanged test data.'
} finally {
    if ($process -and !$process.HasExited) { $process.Kill(); $process.WaitForExit() }
    if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Force -Recurse }
}
