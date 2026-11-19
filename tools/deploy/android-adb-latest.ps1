#Requires -Version 5.1
<#
.SYNOPSIS
  Fetches the latest signed Android beta from the private GitHub repository and
  installs it on an already authorized Android device using ADB.
.DESCRIPTION
  This is an optional developer workflow. It never uninstalls the app, resets
  data, exposes wireless ADB to the internet, or enables developer options.
  Requirements: gh (authenticated), adb, and an already paired/connected phone.
.EXAMPLE
  .\android-adb-latest.ps1
.EXAMPLE
  .\android-adb-latest.ps1 -ConnectAddress "192.168.1.50:41321"
#>
[CmdletBinding()]
param(
    [Parameter()]
    [ValidateNotNullOrEmpty()]
    [string]$Repository = "h4xtor/AI-Salgs-Agent",

    [Parameter()]
    [ValidateNotNullOrEmpty()]
    [string]$Workflow = "android-delivery.yml",

    [Parameter()]
    [string]$ConnectAddress = "",

    [Parameter()]
    [string]$DeviceSerial = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Assert-CommandPresent {
    param([Parameter(Mandatory = $true)][string]$Name)
    if ($null -eq (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Required tool '$Name' not found in PATH. Install it before running this deployment."
    }
}

function Invoke-CheckedCommand {
    param(
        [Parameter(Mandatory = $true)][string]$Executable,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )
    $result = & $Executable @Arguments 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "$Executable exited with code $LASTEXITCODE : $($result -join ' ')"
    }
    return $result
}

Assert-CommandPresent "gh"
Assert-CommandPresent "adb"

$null = Invoke-CheckedCommand -Executable "gh" -Arguments @("auth", "status")
$null = Invoke-CheckedCommand -Executable "adb" -Arguments @("start-server")

if (-not [string]::IsNullOrWhiteSpace($ConnectAddress)) {
    $null = Invoke-CheckedCommand -Executable "adb" -Arguments @("connect", $ConnectAddress)
}

$deviceLines = @(Invoke-CheckedCommand -Executable "adb" -Arguments @("devices"))
$availableDevices = @(
    foreach ($line in $deviceLines) {
        if ($line -match '^([^\s]+)\s+device(?:\s|$)') {
            $Matches[1]
        }
    }
)

if ($availableDevices.Count -eq 0) {
    throw "No authorized ADB device is connected. On the S24 Ultra, open Developer options > Wireless debugging, pair with the trusted PC, and connect with adb."
}

if ([string]::IsNullOrWhiteSpace($DeviceSerial)) {
    if ($availableDevices.Count -ne 1) {
        throw "Multiple ADB devices detected: $($availableDevices -join ', '). Specify -DeviceSerial."
    }
    $DeviceSerial = [string]$availableDevices[0]
}
elseif ($availableDevices -notcontains $DeviceSerial) {
    throw "Requested device '$DeviceSerial' is not currently online and authorized."
}

Write-Host "Android device: $DeviceSerial"

$runsJson = @(Invoke-CheckedCommand -Executable "gh" -Arguments @(
    "run", "list",
    "--repo", $Repository,
    "--workflow", $Workflow,
    "--branch", "main",
    "--status", "success",
    "--limit", "20",
    "--json", "databaseId,number"
)) -join [Environment]::NewLine

$runs = @($runsJson | ConvertFrom-Json)
if ($runs.Count -eq 0) {
    throw "No successful Android delivery workflow runs found on main."
}

$temporaryDirectory = Join-Path ([System.IO.Path]::GetTempPath()) ("auto-salg-apk-" + [Guid]::NewGuid().ToString("N"))
$null = New-Item -ItemType Directory -Path $temporaryDirectory -Force

try {
    $apkFile = $null
    foreach ($run in $runs) {
        $artifactName = "android-beta-$($run.number)"
        $candidateFolder = Join-Path $temporaryDirectory "$($run.databaseId)"
        $null = New-Item -ItemType Directory -Path $candidateFolder -Force

        # Older successful runs might have no signed APK artifact. Try the next.
        $null = & gh run download "$($run.databaseId)" --repo $Repository --name $artifactName --dir $candidateFolder 2>&1
        if ($LASTEXITCODE -ne 0) {
            continue
        }

        $candidates = @(Get-ChildItem -LiteralPath $candidateFolder -Filter "*.apk" -Recurse -File)
        if ($candidates.Count -eq 1) {
            $apkFile = $candidates[0]
            Write-Host "Downloaded beta artifact: $artifactName"
            break
        }

        if ($candidates.Count -gt 1) {
            throw "Artifact '$artifactName' unexpectedly contains multiple APKs. Refusing to choose automatically."
        }
    }

    if ($null -eq $apkFile) {
        throw "No signed APK artifact found. Configure signing secrets, merge the delivery workflow into main, and run the build."
    }

    $hash = Get-FileHash -LiteralPath $apkFile.FullName -Algorithm SHA256
    Write-Host "APK SHA256: $($hash.Hash)"
    Write-Host "Installing on $DeviceSerial without removing app data..."

    $installOutput = @(Invoke-CheckedCommand -Executable "adb" -Arguments @(
        "-s", $DeviceSerial,
        "install", "-r", $apkFile.FullName
    ))

    if (($installOutput -join " ") -notmatch '(?m)\bSuccess\b') {
        throw "ADB did not confirm installation success: $($installOutput -join ' ')"
    }

    Write-Host "SUCCESS: the signed APK is installed on $DeviceSerial"
}
finally {
    if (Test-Path -LiteralPath $temporaryDirectory) {
        Remove-Item -LiteralPath $temporaryDirectory -Recurse -Force -ErrorAction SilentlyContinue
    }
}
