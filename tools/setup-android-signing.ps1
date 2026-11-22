#Requires -Version 5.1
<#
.SYNOPSIS
Safely creates or reuses one permanent Android signing key for h4xtor/AI-Salgs-Agent.
.DESCRIPTION
Run on a trusted Windows PC with GitHub CLI (gh) and JDK keytool installed.
The original key stays outside Git. The four GitHub secrets are uploaded via
stdin, never printed or added to a shell command-line argument.
A PKCS12 keystore and the SAME permanent password sign Prod and Test.
.EXAMPLE
.\tools\setup-android-signing.ps1
.EXAMPLE
.\tools\setup-android-signing.ps1 -ExistingKeystore 'D:\Secure\original-release.jks'
#>
[CmdletBinding()]
param(
    [string]$Repository = "h4xtor/AI-Salgs-Agent",
    [string]$KeyDirectory = (Join-Path $env:USERPROFILE ".aisalg\signing"),
    [string]$KeyAlias = "aisalg-release",
    [string]$ExistingKeystore = "",
    [string]$BackupDirectory = (Join-Path $env:USERPROFILE "Documents\AI-Salg-Signing-Backup"),
    [switch]$ResumeExistingSecrets
)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    throw "This script must run on a trusted Windows PC."
}
if ($Repository -ne "h4xtor/AI-Salgs-Agent") {
    throw "Unexpected repository: $Repository"
}
if ($KeyAlias -notmatch '^[A-Za-z0-9_.-]+$') {
    throw "Invalid key alias."
}

function Find-Tool {
    param([string]$Executable, [string[]]$Candidates)
    $command = Get-Command $Executable -ErrorAction SilentlyContinue
    if ($null -ne $command) { return $command.Source }
    foreach ($candidate in $Candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            return $candidate
        }
    }
    throw "Missing tool $Executable. Install GitHub CLI and a JDK, then retry."
}

$javaCandidate = ""
if ($env:JAVA_HOME) { $javaCandidate = Join-Path $env:JAVA_HOME "bin\keytool.exe" }
$keytool = Find-Tool "keytool.exe" @($javaCandidate, "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe")
$gh = Find-Tool "gh.exe" @()

$repositoryInfo = & $gh repo view $Repository --json nameWithOwner
if ($LASTEXITCODE -ne 0) { throw "GitHub CLI cannot access $Repository. Run 'gh auth login' first." }
if (($repositoryInfo | ConvertFrom-Json).nameWithOwner -ne $Repository) {
    throw "GitHub CLI returned an unexpected repository."
}

$secretNames = @("AISALG_KEYSTORE_FILE", "AISALG_KEYSTORE_PASSWORD", "AISALG_KEY_ALIAS", "AISALG_KEY_PASSWORD")
$secretJson = & $gh secret list --repo $Repository --json name
if ($LASTEXITCODE -ne 0) { throw "Cannot check existing GitHub Actions secrets." }
# gh returns [] when no secrets exist. Windows PowerShell 5.1 sometimes
# passes an empty JSON array as a single empty object through the pipeline.
# Under Set-StrictMode, accessing .name on that value throws. Enumerate safely.
function Get-SecretNamesFromJson {
    param([string[]]$JsonLines)
    $jsonText = [string]::Join([Environment]::NewLine, $JsonLines)
    if ([string]::IsNullOrWhiteSpace($jsonText)) {
        throw "GitHub CLI returned empty JSON instead of a secret list."
    }
    $entries = ConvertFrom-Json -InputObject $jsonText
    $names = New-Object 'System.Collections.Generic.List[string]'
    foreach ($entry in $entries) {
        if ($null -ne $entry -and $null -ne $entry.PSObject.Properties['name']) {
            $names.Add([string]$entry.name)
        }
    }
    return $names.ToArray()
}
$allSecretNames = @(Get-SecretNamesFromJson -JsonLines @($secretJson))
$present = @($allSecretNames | Where-Object { $secretNames -contains $_ })
$legacyNames = @("ANDROID_SIGNING_KEYSTORE_BASE64", "ANDROID_SIGNING_STORE_PASSWORD", "ANDROID_SIGNING_KEY_ALIAS", "ANDROID_SIGNING_KEY_PASSWORD")
$legacyPresent = @($allSecretNames | Where-Object { $legacyNames -contains $_ })
if ($legacyPresent.Count -gt 0 -and -not $ExistingKeystore) {
    throw ("Legacy Android signing secrets exist (" + ($legacyPresent -join ", ") +
        "). Refusing to create a different key. Find the ORIGINAL keystore and rerun with -ExistingKeystore.")
}
if ($present.Count -gt 0 -and -not $ResumeExistingSecrets) {
    throw ("Existing signing secrets detected: " + ($present -join ", ") +
        ". Nothing was changed. Only use -ResumeExistingSecrets with the ORIGINAL keystore.")
}

$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$keyFile = if ($ExistingKeystore) {
    (Resolve-Path -LiteralPath $ExistingKeystore -ErrorAction Stop).Path
} else {
    Join-Path $KeyDirectory "aisalg-release.p12"
}
$keyFile = [IO.Path]::GetFullPath($keyFile)
$backupFull = [IO.Path]::GetFullPath($BackupDirectory)
$repoPrefix = $repositoryRoot.TrimEnd('\') + '\'
if ($keyFile.StartsWith($repoPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Keystore must be OUTSIDE the Git repository."
}
if ($backupFull.StartsWith($repoPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Backup directory must be OUTSIDE the Git repository."
}
$newKey = -not (Test-Path -LiteralPath $keyFile -PathType Leaf)
if ($newKey -and $present.Count -gt 0) {
    throw "GitHub signing secrets exist but the local key is absent. Refusing to rotate the key."
}
if ($newKey -and $ExistingKeystore) { throw "ExistingKeystore path does not exist." }
if ($newKey) {
    $found = @(Get-ChildItem -LiteralPath $repositoryRoot -Recurse -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Extension -in @(".jks", ".keystore", ".p12", ".pfx") })
    if ($found.Count -gt 0) {
        foreach ($file in $found) { Write-Warning "Possible original keystore: $($file.FullName)" }
        throw "Inspect existing signing files; then rerun with -ExistingKeystore."
    }
    New-Item -ItemType Directory -Path $KeyDirectory -Force | Out-Null
    Write-Host "Creating new permanent release key: $keyFile"
} else {
    Write-Host "Reusing original signing key: $keyFile"
}

$securePassword = Read-Host "Permanent signing password (at least 16 characters)" -AsSecureString
$storePassword = (New-Object System.Management.Automation.PSCredential("local", $securePassword)).GetNetworkCredential().Password
if ($storePassword.Length -lt 16) { throw "Password must contain at least 16 characters." }
$secureAgain = Read-Host "Repeat the exact same signing password" -AsSecureString
$again = (New-Object System.Management.Automation.PSCredential("local", $secureAgain)).GetNetworkCredential().Password
if ($again -cne $storePassword) { throw "Passwords do not match. No secrets uploaded." }
$again = $null

$env:AISALG_STOREPASS = $storePassword
$env:AISALG_KEYPASS = $storePassword
try {
    if ($newKey) {
        & $keytool -genkeypair -v -keystore $keyFile -storetype PKCS12 -keyalg RSA -keysize 4096 -validity 10000 -alias $KeyAlias -dname "CN=AI Salgs Agent, OU=Android, O=H4XTOR, C=DK" -storepass:env AISALG_STOREPASS -keypass:env AISALG_KEYPASS
        if ($LASTEXITCODE -ne 0) { throw "keytool could not generate signing key." }
    }
    & $keytool -list -keystore $keyFile -alias $KeyAlias -storepass:env AISALG_STOREPASS | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Existing key/alias/password did not verify. No secrets uploaded." }

    New-Item -ItemType Directory -Path $backupFull -Force | Out-Null
    $backupPath = Join-Path $backupFull ([IO.Path]::GetFileName($keyFile))
    if ([string]::Equals($keyFile, $backupPath, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Backup and source paths are identical. Choose another -BackupDirectory."
    }
    if (Test-Path -LiteralPath $backupPath) {
        $backupHash = (Get-FileHash -LiteralPath $backupPath -Algorithm SHA256).Hash
        $keyHash = (Get-FileHash -LiteralPath $keyFile -Algorithm SHA256).Hash
        if ($backupHash -ne $keyHash) {
            throw "Different signing key backup already exists: $backupPath. Refusing overwrite."
        }
    }
    Copy-Item -LiteralPath $keyFile -Destination $backupPath -ErrorAction Stop

    Write-Host "Safe public certificate fingerprint:"
    & $keytool -list -v -keystore $keyFile -alias $KeyAlias -storepass:env AISALG_STOREPASS |
        Select-String -Pattern "SHA256:|SHA-256:" | ForEach-Object { Write-Host $_.Line.Trim() }
    Write-Warning "Original: $keyFile"
    Write-Warning "Backup:   $backupPath"
    Write-Warning "Make a SECOND encrypted/off-device backup and save the password in your password manager."
    $confirmation = Read-Host "Type BACKUP after securing the backup and password, otherwise nothing uploads"
    if ($confirmation -cne "BACKUP") { throw "Stopped before uploading GitHub secrets." }

    function Set-SigningSecret {
        param([string]$Name, [string]$SecretValue)
        # Use redirected UTF-8 stdin WITHOUT adding a newline to passwords.
        # Do not put secret bytes into gh command-line arguments or temp files.
        $info = New-Object System.Diagnostics.ProcessStartInfo
        $info.FileName = $gh
        $info.Arguments = "secret set $Name --repo $Repository"
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardInput = $true
        $info.StandardInputEncoding = New-Object System.Text.UTF8Encoding($false)
        $process = New-Object System.Diagnostics.Process
        $process.StartInfo = $info
        try {
            if (-not $process.Start()) { throw "Cannot start GitHub CLI." }
            $process.StandardInput.Write($SecretValue)
            $process.StandardInput.Close()
            $process.WaitForExit()
            if ($process.ExitCode -ne 0) {
                throw "Failed to upload $Name. Use -ResumeExistingSecrets with THIS ORIGINAL keystore to recover."
            }
        }
        finally {
            $process.Dispose()
        }
    }

    $base64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($keyFile))
    if ([Text.Encoding]::ASCII.GetByteCount($base64) -gt 45000) {
        throw "Signing keystore exceeds recommended GitHub secret size."
    }
    Set-SigningSecret "AISALG_KEYSTORE_FILE" $base64
    $base64 = $null
    Set-SigningSecret "AISALG_KEYSTORE_PASSWORD" $storePassword
    Set-SigningSecret "AISALG_KEY_ALIAS" $KeyAlias
    Set-SigningSecret "AISALG_KEY_PASSWORD" $storePassword

    $checkJson = & $gh secret list --repo $Repository --json name
    if ($LASTEXITCODE -ne 0) { throw "Could not recheck GitHub secret names." }
    $uploaded = @(Get-SecretNamesFromJson -JsonLines @($checkJson))
    $missing = @($secretNames | Where-Object { $uploaded -notcontains $_ })
    if ($missing.Count -gt 0) { throw ("Secret metadata is missing: " + ($missing -join ", ")) }

    Write-Host "SUCCESS. Four encrypted signing secrets configured for $Repository." -ForegroundColor Green
    Write-Host "Keep the original key, its backup and password for EVERY future app update."
}
finally {
    Remove-Item Env:AISALG_STOREPASS -ErrorAction SilentlyContinue
    Remove-Item Env:AISALG_KEYPASS -ErrorAction SilentlyContinue
    $storePassword = $null
    $securePassword = $null
    $secureAgain = $null
}
