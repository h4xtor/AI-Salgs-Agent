#Requires -Version 5.1
<#
.SYNOPSIS
Downloads the latest signed APK from GitHub Actions and installs it on a connected phone with ADB.
.DESCRIPTION
-Environment test (default): latest successful run on `develop`, artifact testsalgsrobot-signed-<run>.
-Environment prod:           latest successful run on `main`,    artifact salgsrobot-signed-<run>.
The APK is checked by tools/android/Install-Apk.ps1 (valid signature, right package, SAME signer as the
installed app, higher versionCode) and installed with `adb install -r`. It never uninstalls an app,
never clears data and never opens ADB to the internet. Requires: gh (authenticated), adb, a paired phone.
.EXAMPLE
.\tools\deploy\android-adb-latest.ps1
.EXAMPLE
.\tools\deploy\android-adb-latest.ps1 -Environment prod -CheckOnly
#>
[CmdletBinding()]
param(
    [ValidateSet('test', 'prod')][string]$Environment = 'test',
    [string]$Repository = 'h4xtor/AI-Salgs-Agent',
    [string]$Workflow = 'android-delivery.yml',
    [string]$ConnectAddress = '',
    [string]$DeviceSerial = '',
    [switch]$CheckOnly
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ($null -eq (Get-Command gh -ErrorAction SilentlyContinue)) { throw "Required tool 'gh' not found in PATH." }
$branch = if ($Environment -eq 'prod') { 'main' } else { 'develop' }

$runsJson = (& gh run list --repo $Repository --workflow $Workflow --branch $branch --status success --limit 20 --json databaseId,number) -join [Environment]::NewLine
if ($LASTEXITCODE -ne 0) { throw 'gh run list failed.' }
$runs = @(ConvertFrom-Json -InputObject $runsJson)
if ($runs.Count -eq 0) { throw "No successful $Workflow run found on $branch." }

$temp = Join-Path ([IO.Path]::GetTempPath()) ("aisalg-apk-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $temp -Force | Out-Null
try {
    $apk = $null
    foreach ($run in $runs) {
        $prefix = if ($Environment -eq 'prod') { 'salgsrobot' } else { 'testsalgsrobot' }
        $name = "$prefix-signed-$($run.number)"
        $dir = Join-Path $temp "$($run.databaseId)"
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        & gh run download "$($run.databaseId)" --repo $Repository --name $name --dir $dir 2>&1 | Out-Null
        $code = $LASTEXITCODE; $ErrorActionPreference = $previous
        if ($code -ne 0) { continue }
        $found = @(Get-ChildItem -LiteralPath $dir -Filter '*.apk' -Recurse -File)
        if ($found.Count -eq 1) { $apk = $found[0]; Write-Host "Downloaded artifact $name"; break }
        if ($found.Count -gt 1) { throw "Artifact $name contains several APKs; refusing to choose." }
    }
    if ($null -eq $apk) { throw "No signed $Environment APK artifact found. Is signing configured (tools/setup-android-signing.ps1)?" }

    $install = Join-Path $PSScriptRoot '..\android\Install-Apk.ps1'
    $arguments = @{ Apk = $apk.FullName; Environment = $Environment }
    if ($ConnectAddress) { $arguments['ConnectAddress'] = $ConnectAddress }
    if ($DeviceSerial) { $arguments['Serial'] = $DeviceSerial }
    if ($CheckOnly) { $arguments['CheckOnly'] = $true }
    & $install @arguments
}
finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue }
}
