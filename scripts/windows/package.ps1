# Both installers consume the exact binary and resources from the NSH ZIP.
param([switch]$TestInstall)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$IsWindows -or ![Environment]::Is64BitProcess) { throw 'Use PowerShell 7 x64 on Windows.' }
if ($TestInstall -and ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted')) {
    throw 'Installation tests require a disposable GitHub-hosted Windows runner.'
}
$work = $env:ILOADER_WORK_DIR
if (!$work) { $work = Join-Path $env:LOCALAPPDATA 'iloader-native-dev' }
$work = (Resolve-Path -LiteralPath $work).Path
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$config = Get-Content "$root/nsh.json" -Raw | ConvertFrom-Json
$version = $config.version
$out = Join-Path $work 'artifacts'
$archive = Join-Path $out "iloader-native-$version-windows-x86_64.zip"
$name = "iloader-native-$version-windows-x64"
$temp = Join-Path $work ("tmp/installers-" + [Guid]::NewGuid())
$app = Join-Path $temp 'iloader-native'
$iscc = $env:ISCC
if (!$iscc) { $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" }
$wix = $env:WIX
if (!$wix) { $wix = "${env:ProgramFiles(x86)}\WiX Toolset v3.14" }
$candle = Join-Path $wix 'bin/candle.exe'
$light = Join-Path $wix 'bin/light.exe'
foreach ($file in $archive, $iscc, $candle, $light) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $file" }
}
New-Item $temp -ItemType Directory | Out-Null
Push-Location $root
try {
    # Recheck architecture, update source and all member paths before extraction.
    python -I -B -c "import json,runpy,sys; from pathlib import Path; runpy.run_path('scripts/release-manifest.py')['verify_windows'](Path(sys.argv[1]),json.loads(Path('nsh.json').read_bytes()))" $archive
    Expand-Archive -LiteralPath $archive -DestinationPath $temp
    & $iscc /Qp "/DAppVersion=$version" "/DSourceDir=$app" "/DOutputDir=$temp" "$PSScriptRoot/installer.iss"
    $exe = Join-Path $temp "$name.exe"
    $msi = Join-Path $temp "$name.msi"
    # The marker belongs exclusively to the MSI. It is never shipped in the
    # portable ZIP or the per-user installer and never becomes a delta input.
    Set-Content -LiteralPath "$app/.msi-owner" -Value $config.id -Encoding ascii -NoNewline
    & $candle -nologo -arch x64 "-dAppVersion=$version" "-dSourceDir=$app" -out "$temp/app.wixobj" "$PSScriptRoot/installer.wxs"
    & $light -nologo -spdb -out $msi "$temp/app.wixobj"
    $failed = @()
    try {
        python -I -B scripts/check-privacy.py $exe $msi
    } catch {
        $failed += 'Installer privacy check failed.'
    }
    if ($TestInstall) {
        # Exercise both independent installers even when one fails.
        try {
            & "$PSScriptRoot/test-msi.ps1" -Installer $msi -SourceDir $app -AppVersion $version
        } catch {
            $failed += "MSI line $($_.InvocationInfo.ScriptLineNumber) $($_.Exception.Message)"
        }
        Remove-Item -LiteralPath "$app/.msi-owner"
        try {
            & "$PSScriptRoot/test-exe.ps1" -Installer $exe -SourceDir $app -AppVersion $version
        } catch {
            $failed += "EXE line $($_.InvocationInfo.ScriptLineNumber) $($_.Exception.Message)"
        }
    }
    if ($failed.Count) { throw ($failed -join [Environment]::NewLine) }
    Move-Item -LiteralPath $exe, $msi -Destination $out -Force
} finally {
    Pop-Location
    Remove-Item -LiteralPath $temp -Force -Recurse
}
