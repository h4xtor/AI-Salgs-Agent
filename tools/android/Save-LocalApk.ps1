#Requires -Version 5.1
<#
.SYNOPSIS
Copies a verified APK into the local-apk folder with an unambiguous name. Never committed to Git.
.DESCRIPTION
Name: <salgsrobot|testsalgsrobot>-v<versionName>-c<versionCode>-<first 8 of file SHA256>.apk, plus a .json sidecar.
Goes to <Prod or Test checkout>\local-apk (the folder of the checkout, also when run from a worktree).
Existing files are never overwritten with different content.
.EXAMPLE
.\tools\android\Save-LocalApk.ps1 -Apk .\android\app\build\outputs\apk\preview\debug\app-preview-debug.apk
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Apk,
    [string]$OutputDirectory = ''
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'ApkTools.ps1')

$info = Get-ApkInfo -Path $Apk
if (-not $info.SignatureValid) { throw "APK signature is invalid: $($info.Path)" }
if (-not $info.Environment) { throw "Unknown package ID $($info.Package)." }

if (-not $OutputDirectory) { $OutputDirectory = Join-Path (Get-CheckoutRoot) 'local-apk' }
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null

$safeVersion = ($info.VersionName -replace '[^0-9A-Za-z.+-]', '_')
$prefix = if ($info.Environment -eq 'prod') { 'salgsrobot' } else { 'testsalgsrobot' }
$name = "$prefix-v$safeVersion-c$($info.VersionCode)-$($info.Sha256.Substring(0, 8)).apk"
$target = Join-Path $OutputDirectory $name
if (Test-Path -LiteralPath $target) {
    if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $info.Sha256) {
        throw "A different file already exists at $target. Refusing to overwrite."
    }
    Write-Host "Already saved: $target"
}
else {
    Copy-Item -LiteralPath $info.Path -Destination $target
    Write-Host "Saved: $target"
}
$meta = [ordered]@{
    environment = $info.Environment; package = $info.Package; versionName = $info.VersionName
    versionCode = $info.VersionCode; certSha256 = $info.CertSha256; debugKey = $info.IsDebugCert
    sha256 = $info.Sha256; savedAt = (Get-Date).ToString('s')
}
Set-Content -LiteralPath ($target + '.json') -Value ($meta | ConvertTo-Json) -Encoding UTF8
