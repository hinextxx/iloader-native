# Test the machine-wide MSI on a disposable Windows x64 runner.
param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$SourceDir,
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$AppVersion
)

$ErrorActionPreference = 'Stop'
if (!$IsWindows -or ![Environment]::Is64BitProcess -or $env:GITHUB_ACTIONS -ne 'true' -or
    $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Use a disposable GitHub-hosted Windows runner with PowerShell 7 x64.'
}
$principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Testing a per-machine MSI requires an elevated runner.'
}
if (![IO.Path]::IsPathFullyQualified($Installer) -or [IO.Path]::GetExtension($Installer) -ne '.msi' -or
    !(Test-Path -LiteralPath $Installer -PathType Leaf)) {
    throw 'Expected the absolute path of the generated MSI.'
}
$SourceDir = (Resolve-Path -LiteralPath $SourceDir).Path
$files = @(Get-ChildItem -LiteralPath $SourceDir -File -Force -Recurse)
if ((Get-Content -LiteralPath "$SourceDir/.msi-owner" -Raw) -cne 'app.iloader.native.community') {
    throw 'Missing or incorrect MSI owner marker in the source directory.'
}

$displayName = 'iloader-native (x64 MSI)'
$installDir = Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'iloader-native'
$exe = Join-Path $installDir 'iloader-native.exe'
$shortcut = Join-Path ([Environment]::GetFolderPath('CommonPrograms')) "$displayName.lnk"
$uninstall = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall'

function Get-LoaderMsiRegistration {
    Get-ChildItem -LiteralPath $uninstall | Where-Object { $_.GetValue('DisplayName') -ceq $displayName }
}

function Invoke-LoaderMsi([string]$Action) {
    $options = @($Action, ('"' + $Installer + '"'), '/qn', '/norestart')
    $process = Start-Process -FilePath "$env:SystemRoot\System32\msiexec.exe" -ArgumentList $options -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "msiexec $Action failed with code $($process.ExitCode)" }
}

function Assert-LoaderMsiInstalled {
    $registered = @(Get-LoaderMsiRegistration)
    if ($registered.Count -ne 1) { throw 'Expected exactly one machine-wide MSI registration.' }
    $key = $registered[0]
    if ($key.GetValue('WindowsInstaller') -ne 1 -or $key.GetValue('DisplayVersion') -ne $AppVersion -or
        $key.GetValue('InstallLocation').TrimEnd('\') -ne $installDir -or
        !$key.GetValue('UninstallString').Contains($key.PSChildName)) {
        throw 'Unexpected MSI version, location or uninstall command.'
    }
    if (!(Test-Path -LiteralPath $shortcut -PathType Leaf)) { throw 'Start menu shortcut is missing.' }
    $version = (Get-Item -LiteralPath $exe).VersionInfo
    if ($version.FileVersion -ne $AppVersion -or $version.ProductVersion -ne $AppVersion) {
        throw 'Unexpected installed executable version.'
    }
    foreach ($file in $files) {
        $relative = [IO.Path]::GetRelativePath($SourceDir, $file.FullName)
        $destination = Join-Path $installDir $relative
        if ((Get-FileHash -LiteralPath $destination).Hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) {
            throw "Missing or changed installed file $relative"
        }
    }
}

if ((Test-Path -LiteralPath $installDir) -or (Test-Path -LiteralPath $shortcut) -or (Get-LoaderMsiRegistration)) {
    throw 'An existing application or shortcut would interfere with the MSI test.'
}
$token = [Guid]::NewGuid().ToString('N')
$examples = @((Join-Path $installDir "$token.ipa"), (Join-Path $installDir "nsh/assets/$token.txt"))
function Assert-LoaderExamples {
    foreach ($path in $examples) {
        if ([IO.File]::ReadAllText($path) -cne $token) { throw 'An unrelated file was modified.' }
    }
}

Invoke-LoaderMsi '/i'
try {
    Assert-LoaderMsiInstalled
    foreach ($path in $examples) { [IO.File]::WriteAllText($path, $token) }
    # Remove two known MSI files and force a repair from the original package.
    Remove-Item -LiteralPath "$installDir/nsh/bundle.nshc", "$installDir/.msi-owner" -Force
    Invoke-LoaderMsi '/famus'
    Assert-LoaderMsiInstalled
    Assert-LoaderExamples
    & "$PSScriptRoot/../test-windows.ps1" -ExePath $exe
} finally {
    Invoke-LoaderMsi '/x'
}
if ((Get-LoaderMsiRegistration) -or (Test-Path -LiteralPath $shortcut)) {
    throw 'MSI registration or Start menu shortcut remained after uninstall.'
}
Assert-LoaderExamples
$remaining = @(Get-ChildItem -LiteralPath $installDir -File -Force -Recurse)
if ($remaining.Count -ne $examples.Count) { throw 'Installed files remained after uninstall.' }
# Delete only our test files and the now-empty directories. Never recursively
# remove an application folder, even on a disposable runner.
Remove-Item -LiteralPath $examples
foreach ($path in "$installDir/nsh/assets", "$installDir/nsh", $installDir) {
    [IO.Directory]::Delete($path, $false)
}
Write-Host 'Verified x64 MSI registration, files, version, repair, launch and uninstall with unrelated files preserved.'
