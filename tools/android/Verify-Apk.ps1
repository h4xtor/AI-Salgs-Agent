#Requires -Version 5.1
<#
.SYNOPSIS
Checks an APK: package ID, signature, versionCode and (optionally) the permanent certificate.
.DESCRIPTION
Exit code 0 only when every requested check passed. Read-only.
.EXAMPLE
.\tools\android\Verify-Apk.ps1 -Apk .\local-apk\testsalgsrobot-v2.5.1-c100012-ab12cd34.apk -Environment test
.EXAMPLE
.\tools\android\Verify-Apk.ps1 -Apk app.apk -Environment prod -ExpectedCertSha256 (Get-Content $env:USERPROFILE\.aisalg\signing\certificate-sha256.txt)
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Apk,
    [ValidateSet('prod', 'test')][string]$Environment,
    # Public SHA-256 of the permanent certificate (colons/spaces/"SHA256:" prefix are tolerated).
    [string[]]$ExpectedCertSha256
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'ApkTools.ps1')

$info = Get-ApkInfo -Path $Apk
$failures = New-Object 'System.Collections.Generic.List[string]'

Write-Host "APK:          $($info.Path)"
Write-Host "Package:      $($info.Package)  ($(if ($info.Environment) { $info.Environment } else { 'UNKNOWN' }))"
Write-Host "Label:        $($info.Label)"
Write-Host "Version:      $($info.VersionName)  (versionCode $($info.VersionCode))"
Write-Host "Signer:       $($info.CertDn)"
Write-Host "Signer SHA256: $($info.CertSha256)"
Write-Host "File SHA256:  $($info.Sha256)"

if (-not $info.SignatureValid) { $failures.Add('apksigner verify failed') }
if (-not $info.Environment) { $failures.Add("unknown package ID $($info.Package)") }
if ($Environment -and $info.Environment -ne $Environment) {
    $failures.Add("package $($info.Package) is the $($info.Environment) app, not $Environment")
}
if ($info.IsDebugCert) {
    Write-Warning 'Signed with an Android DEBUG key. It cannot update an app signed with the permanent release key.'
}
if ($ExpectedCertSha256) {
    $wanted = @($ExpectedCertSha256 | ForEach-Object { ($_ -replace '(?i)sha-?256\s*:?', '') -replace '[:\s]', '' } |
        Where-Object { $_ } | ForEach-Object { $_.ToLowerInvariant() })
    if ($wanted -notcontains $info.CertSha256) { $failures.Add('signer is NOT the expected permanent certificate') }
}

if ($failures.Count -gt 0) {
    $failures | ForEach-Object { Write-Host "FAIL: $_" -ForegroundColor Red }
    exit 1
}
Write-Host 'PASS: APK checks succeeded.' -ForegroundColor Green
exit 0
