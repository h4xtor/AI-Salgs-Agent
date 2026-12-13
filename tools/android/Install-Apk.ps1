#Requires -Version 5.1
<#
.SYNOPSIS
Safely updates/installs an APK on a connected Android phone with `adb install -r`.
.DESCRIPTION
Before installing it checks that the APK is a valid, signed Prod or Test build, then compares it with
what is already installed: same package ID, SAME signing certificate and a HIGHER versionCode.
It NEVER uninstalls, clears data or works around a signature conflict. If the checks fail it stops
and explains why. The ADB port is never opened to the internet; use an already paired device.
.EXAMPLE
.\tools\android\Install-Apk.ps1 -Apk .\local-apk\testsalgsrobot-v2.5.1-c100012-ab12cd34.apk
.EXAMPLE
.\tools\android\Install-Apk.ps1 -Apk app.apk -ConnectAddress 192.168.1.50:41321
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Apk,
    [ValidateSet('prod', 'test')][string]$Environment,
    [string]$Serial = '',
    # ip:port of an already PAIRED wireless-debugging device on your LAN.
    [string]$ConnectAddress = '',
    # Only checks, never installs.
    [switch]$CheckOnly
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'ApkTools.ps1')

$adb = Find-AndroidTool 'adb.exe'
if ($ConnectAddress) {
    if ($ConnectAddress -notmatch '^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}(\.\d{1,3}){1,2}:\d{2,5}$') {
        throw 'Refusing to connect: -ConnectAddress must be a private LAN address (ip:port).'
    }
    Invoke-Tool $adb @('connect', $ConnectAddress) | Out-Null
}

$apkInfo = Get-ApkInfo -Path $Apk
if (-not $apkInfo.SignatureValid) { throw "APK signature is invalid: $($apkInfo.Path)" }
if (-not $apkInfo.Environment) { throw "Unknown package ID $($apkInfo.Package) - not a Prod/Test build of this project." }
if ($Environment -and $apkInfo.Environment -ne $Environment) {
    throw "This APK is the $($apkInfo.Environment) app ($($apkInfo.Package)), but -Environment $Environment was requested."
}
Write-Host "APK: $($apkInfo.Package) $($apkInfo.VersionName) (versionCode $($apkInfo.VersionCode)), signer $($apkInfo.CertSha256)"

$devices = @(Get-AdbDevices)
if ($devices.Count -eq 0) { throw 'No authorized ADB device is connected (adb devices is empty).' }
if (-not $Serial) {
    if ($devices.Count -ne 1) { throw "Several devices connected ($($devices -join ', ')). Pass -Serial." }
    $Serial = $devices[0]
}
elseif ($devices -notcontains $Serial) { throw "Device $Serial is not online/authorized." }

$installed = Get-InstalledPackageInfo -Serial $Serial -Package $apkInfo.Package
if ($null -eq $installed) {
    Write-Host "Not installed yet on $Serial - this will be a fresh install."
}
else {
    Write-Host "Installed: versionCode $($installed.VersionCode), signer $($installed.CertSha256)"
    if ($installed.CertSha256 -ne $apkInfo.CertSha256) {
        throw ("SIGNATURE MISMATCH: the installed $($apkInfo.Package) is signed with a different certificate, so Android will reject " +
            "the update. Nothing was changed and nothing will be uninstalled automatically. Back up the app's data yourself and " +
            "decide manually whether to reinstall.")
    }
    if ($apkInfo.VersionCode -le $installed.VersionCode) {
        throw "versionCode $($apkInfo.VersionCode) is not higher than the installed $($installed.VersionCode); Android would refuse the downgrade/same-version update."
    }
    Write-Host 'Update check passed: same package, same signer, higher versionCode.'
}

if ($CheckOnly) { Write-Host 'CheckOnly: nothing installed.'; exit 0 }

# --user 0 targets the owner profile (works even when a secondary profile is the current user).
$result = Invoke-Tool $adb @('-s', $Serial, 'install', '-r', '--user', '0', $apkInfo.Path)
if ($result.ExitCode -ne 0 -or (($result.Output -join ' ') -notmatch '\bSuccess\b')) {
    throw "adb install failed: $($result.Output -join ' ')"
}
$after = Get-InstalledPackageInfo -Serial $Serial -Package $apkInfo.Package
if ($null -eq $after -or $after.VersionCode -ne $apkInfo.VersionCode) { throw 'Install reported success but the installed versionCode does not match.' }
Write-Host "SUCCESS: $($apkInfo.Package) versionCode $($after.VersionCode) is installed on $Serial." -ForegroundColor Green
