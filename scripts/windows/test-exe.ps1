# Exercise the per-user Inno installer only on a disposable hosted runner.
param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$SourceDir,
    [Parameter(Mandatory)][string]$AppVersion
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:RUNNER_OS -ne 'Windows' -or ![Environment]::Is64BitProcess) {
    throw 'Run this installation test on a fresh GitHub-hosted Windows x64 VM.'
}
$Installer = (Get-Item -LiteralPath $Installer).FullName
$SourceDir = (Get-Item -LiteralPath $SourceDir).FullName
$app = Join-Path $env:LOCALAPPDATA 'Programs\iloader-native'
$binary = Join-Path $app 'iloader-native.exe'
$uninstall = Join-Path $app 'unins000.exe'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\app.iloader.native.community_is1'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'iloader-native.lnk'
$data = Join-Path $env:APPDATA 'me.nabdev.iloader'
foreach ($path in @($app, $key, $shortcut, $data)) {
    if (Test-Path -LiteralPath $path) { throw 'Found an existing installation or profile. Test aborted.' }
}

function Invoke-Inno([string]$Path, [int]$Expected = 0) {
    $process = Start-Process -FilePath $Path -Wait -PassThru -ArgumentList @(
        '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-'
    )
    if ($process.ExitCode -ne $Expected) {
        throw "Expected Inno exit code $Expected, got $($process.ExitCode)."
    }
}

function Assert-ProductVersion([string]$Path) {
    $info = (Get-Item -LiteralPath $Path).VersionInfo
    # Compare VS_FIXEDFILEINFO, independent of padding in localized display strings.
    $actual = "$($info.ProductMajorPart).$($info.ProductMinorPart).$($info.ProductBuildPart)"
    if ($actual -ne $AppVersion) { throw "Expected $AppVersion, got $actual in $([IO.Path]::GetFileName($Path))." }
}

function Assert-Payload {
    Assert-ProductVersion $binary
    $record = Get-ItemProperty -LiteralPath $key
    if ($record.DisplayVersion -ne $AppVersion -or $record.DisplayName -ne 'iloader-native' -or
        $record.InstallLocation.TrimEnd('\') -ne $app -or $record.UninstallString -ne ('"' + $uninstall + '"')) {
        throw 'Incorrect per-user uninstall record.'
    }
    $shell = New-Object -ComObject WScript.Shell
    if (!(Test-Path -LiteralPath $shortcut) -or $shell.CreateShortcut($shortcut).TargetPath -ne $binary) {
        throw 'Missing or incorrect Start menu shortcut.'
    }
    $found = @(Get-ChildItem -LiteralPath $app -Recurse -File -Force)
    if ($found.Count -ne ($files.Count + 2 + [int](Test-Path -LiteralPath "$app\unins000.msg")) -or
        !(Test-Path -LiteralPath $uninstall) -or !(Test-Path -LiteralPath "$app\unins000.dat") -or
        (Test-Path -LiteralPath "$app\.msi-owner")) {
        throw 'Unexpected installer files or missing Inno uninstaller.'
    }
    foreach ($relative in $files.Keys) {
        $hash = (Get-FileHash -LiteralPath (Join-Path $app $relative)).Hash
        if ($hash -ne $files[$relative]) { throw 'Installed files differ from the portable release.' }
    }
}

Assert-ProductVersion $Installer
$files = @{}
foreach ($file in Get-ChildItem -LiteralPath $SourceDir -Recurse -File -Force) {
    if ($file.Name -eq '.msi-owner') { continue }
    $files[[IO.Path]::GetRelativePath($SourceDir, $file.FullName)] = (Get-FileHash -LiteralPath $file.FullName).Hash
}
if (!$files.ContainsKey('iloader-native.exe') -or !$files.ContainsKey('nsh\assets\nsh-updater.json')) {
    throw 'The source is not an iloader-native app.'
}

# An unregistered folder containing another installation is never adopted.
$marker = [guid]::NewGuid().ToString()
New-Item -ItemType Directory -Path $app | Out-Null
$foreign = @("$app\iloader.exe", $uninstall, "$app\unins000.dat")
foreach ($path in $foreign) { [IO.File]::WriteAllText($path, $marker) }
Invoke-Inno $Installer 7
foreach ($path in $foreign) {
    if ([IO.File]::ReadAllText($path) -ne $marker) { throw 'An unrelated file changed.' }
    [IO.File]::Delete($path)
}
[IO.Directory]::Delete($app)

New-Item -ItemType Directory -Path $data | Out-Null
$original = Join-Path $data 'profile-check.txt'
[IO.File]::WriteAllText($original, $marker)
foreach ($pass in 1..2) {
    Invoke-Inno $Installer
    Assert-Payload
    Write-Host "Verified installer pass $pass."
}
& "$PSScriptRoot/../test-windows.ps1" -ExePath $binary

# User-created files in and outside the program folder must survive removal.
$personal = @("$app\keep.ipa", "$app\nsh\keep.txt")
foreach ($path in $personal) { [IO.File]::WriteAllText($path, $marker) }
Invoke-Inno $uninstall
foreach ($path in @($key, $shortcut, $uninstall, "$app\unins000.dat", "$app\unins000.msg")) {
    if (Test-Path -LiteralPath $path) { throw 'Uninstaller left its registration or files behind.' }
}
foreach ($relative in $files.Keys) {
    if (Test-Path -LiteralPath (Join-Path $app $relative)) { throw 'An installed file was not removed.' }
}
foreach ($path in ($personal + $original)) {
    if ([IO.File]::ReadAllText($path) -ne $marker) { throw 'User data changed or disappeared.' }
    [IO.File]::Delete($path)
}
foreach ($path in @("$app\nsh", $app, $data)) {
    [IO.Directory]::Delete($path)
}
Write-Host 'Verified clean uninstall and profile preservation.'
