#Requires -Version 5.1
# Shared helpers for tools/android/*.ps1 (Windows PowerShell 5.1 compatible).
# Read-only inspection of APKs and connected devices. Nothing here uninstalls or resets an app.

$script:KnownPackages = @{
    'dk.lense.salgsrobot'         = 'prod'
    'dk.lense.salgsrobot.preview' = 'test'
}

function Get-EnvironmentForPackage {
    param([Parameter(Mandatory = $true)][string]$Package)
    if ($script:KnownPackages.ContainsKey($Package)) { return $script:KnownPackages[$Package] }
    return $null
}

function Find-AndroidTool {
    <# Finds apksigner.bat, aapt.exe or adb.exe in PATH or in a standard Android SDK location. #>
    param([Parameter(Mandatory = $true)][string]$Name)
    $inPath = Get-Command $Name -ErrorAction SilentlyContinue
    if ($null -ne $inPath) { return $inPath.Source }
    $sdkRoots = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, 'C:\Android\sdk', (Join-Path $env:LOCALAPPDATA 'Android\Sdk')) |
        Where-Object { $_ -and (Test-Path -LiteralPath $_) }
    foreach ($sdk in $sdkRoots) {
        if ($Name -eq 'adb.exe') {
            $candidate = Join-Path $sdk 'platform-tools\adb.exe'
            if (Test-Path -LiteralPath $candidate) { return $candidate }
        }
        else {
            $buildTools = Join-Path $sdk 'build-tools'
            if (Test-Path -LiteralPath $buildTools) {
                $dirs = @(Get-ChildItem -LiteralPath $buildTools -Directory | Sort-Object { try { [version]$_.Name } catch { [version]'0.0' } } -Descending)
                foreach ($dir in $dirs) {
                    $candidate = Join-Path $dir.FullName $Name
                    if (Test-Path -LiteralPath $candidate) { return $candidate }
                }
            }
        }
    }
    throw "Cannot find $Name. Install the Android SDK (platform-tools + build-tools) or set ANDROID_HOME."
}

function Invoke-Tool {
    param([string]$Path, [string[]]$Arguments)
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'   # native stderr must not become a terminating error in 5.1
    try { $output = @(& $Path @Arguments 2>&1 | ForEach-Object { "$_" }) }
    finally { $ErrorActionPreference = $previous }
    return [pscustomobject]@{ ExitCode = $LASTEXITCODE; Output = $output }
}

function Get-ApkInfo {
    <# Package ID, versionCode/Name, label, signer certificate SHA-256 and signature validity of an APK. #>
    param([Parameter(Mandatory = $true)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "APK not found: $Path" }
    $aapt = Find-AndroidTool 'aapt.exe'
    $apksigner = Find-AndroidTool 'apksigner.bat'

    $badging = Invoke-Tool $aapt @('dump', 'badging', $Path)
    if ($badging.ExitCode -ne 0) { throw "aapt could not read $Path : $($badging.Output -join ' ')" }
    $packageLine = $badging.Output | Where-Object { $_ -like 'package:*' } | Select-Object -First 1
    if (-not $packageLine) { throw "No package line in aapt output for $Path" }
    $package = [regex]::Match($packageLine, "name='([^']+)'").Groups[1].Value
    $versionCode = [int64][regex]::Match($packageLine, "versionCode='(\d+)'").Groups[1].Value
    $versionName = [regex]::Match($packageLine, "versionName='([^']*)'").Groups[1].Value
    $labelLine = $badging.Output | Where-Object { $_ -like 'application-label:*' } | Select-Object -First 1
    $label = if ($labelLine) { [regex]::Match($labelLine, "'([^']*)'").Groups[1].Value } else { '' }

    $verify = Invoke-Tool $apksigner @('verify', '--print-certs', $Path)
    $signatureValid = ($verify.ExitCode -eq 0)
    $certSha = ''
    $certDn = ''
    foreach ($line in $verify.Output) {
        if ($line -match 'Signer #1 certificate SHA-256 digest: ([0-9a-fA-F]+)') { $certSha = $Matches[1].ToLowerInvariant() }
        if ($line -match 'Signer #1 certificate DN: (.+)$') { $certDn = $Matches[1] }
    }
    return [pscustomobject]@{
        Path           = (Resolve-Path -LiteralPath $Path).Path
        Package        = $package
        VersionCode    = $versionCode
        VersionName    = $versionName
        Label          = $label
        Environment    = (Get-EnvironmentForPackage $package)
        SignatureValid = $signatureValid
        CertSha256     = $certSha
        CertDn         = $certDn
        IsDebugCert    = ($certDn -match 'CN=Android Debug')
        Sha256         = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
    }
}

function Get-AdbDevices {
    $adb = Find-AndroidTool 'adb.exe'
    $result = Invoke-Tool $adb @('devices')
    $serials = New-Object 'System.Collections.Generic.List[string]'
    foreach ($line in $result.Output) {
        if ($line -match '^(\S+)\s+device\b') { $serials.Add($Matches[1]) }
    }
    return $serials.ToArray()
}

function Get-InstalledPackageInfo {
    <# Reads versionCode and signer of an app installed on a device by pulling its base APK. Returns $null if not installed. #>
    param([Parameter(Mandatory = $true)][string]$Serial, [Parameter(Mandatory = $true)][string]$Package)
    $adb = Find-AndroidTool 'adb.exe'
    # --user 0 = the owner profile. Without it pm fails ("Shell does not have permission to access
    # user 150") when a secondary profile such as Secure Folder is the current user.
    $pathResult = Invoke-Tool $adb @('-s', $Serial, 'shell', 'pm', 'path', '--user', '0', $Package)
    $baseLine = $pathResult.Output | Where-Object { $_ -match '^package:.*base\.apk' } | Select-Object -First 1
    if (-not $baseLine) { return $null }
    $remote = ($baseLine -replace '^package:', '').Trim()
    $temp = Join-Path ([IO.Path]::GetTempPath()) ("installed-" + [Guid]::NewGuid().ToString("N") + ".apk")
    try {
        $pull = Invoke-Tool $adb @('-s', $Serial, 'pull', $remote, $temp)
        if ($pull.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $temp)) { throw "Could not read installed APK: $($pull.Output -join ' ')" }
        return Get-ApkInfo -Path $temp
    }
    finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
    }
}

function Get-CheckoutRoot {
    <# Root of the main checkout (Prod or Test folder), even when called from a linked worktree. #>
    param([string]$Start = $PSScriptRoot)
    $common = & git -C $Start rev-parse --path-format=absolute --git-common-dir 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $common) { throw "Not inside a Git checkout: $Start" }
    return (Split-Path -Parent ($common.Trim() -replace '/', '\'))
}
