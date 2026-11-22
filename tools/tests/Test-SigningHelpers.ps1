#Requires -Version 5.1
# Self-contained tests for tools/lib/SigningHelpers.ps1. Run in Windows PowerShell 5.1:
#   powershell.exe -NoProfile -File tools\tests\Test-SigningHelpers.ps1
# Exit code 0 = all passed. Nothing here touches GitHub, keys or the network.
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "..\lib\SigningHelpers.ps1")

$script:failed = 0
function Assert-Equal {
    param([string]$Name, $Expected, $Actual)
    if ("$Expected" -ceq "$Actual") { Write-Host "PASS $Name" }
    else { Write-Host "FAIL $Name : expected [$Expected] got [$Actual]"; $script:failed++ }
}

# --- Get-SecretNamesFromJson -------------------------------------------------
# The exact shapes `gh secret list --json name` can produce under Windows PowerShell 5.1.
$r = @(Get-SecretNamesFromJson -JsonLines @("[]"))
Assert-Equal "empty array '[]' -> 0 names" 0 $r.Count

$r = @(Get-SecretNamesFromJson -JsonLines @("[", "]"))
Assert-Equal "empty array split over lines -> 0 names" 0 $r.Count

$r = @(Get-SecretNamesFromJson -JsonLines ([string[]]@("[]")))
Assert-Equal "typed string[] '[]' -> 0 names" 0 $r.Count

$r = @(Get-SecretNamesFromJson -JsonLines @('[{"name":"A"}]'))
Assert-Equal "one secret -> 1 name" 1 $r.Count
Assert-Equal "one secret -> name A" "A" $r[0]

$r = @(Get-SecretNamesFromJson -JsonLines @('[{"name":"A"},{"name":"B"}]'))
Assert-Equal "two secrets -> 2 names" 2 $r.Count

$r = @(Get-SecretNamesFromJson -JsonLines @('[{"other":"x"}]'))
Assert-Equal "object without name is ignored" 0 $r.Count

$threw = $false
try { Get-SecretNamesFromJson -JsonLines @("") | Out-Null } catch { $threw = $true }
Assert-Equal "empty output throws (gh failure must not look like 'no secrets')" $true $threw

$threw = $false
try { Get-SecretNamesFromJson -JsonLines @($null) | Out-Null } catch { $threw = $true }
Assert-Equal "null output throws" $true $threw

# Same filtering the setup script performs, with StrictMode on.
$wanted = @("AISALG_KEYSTORE_FILE", "AISALG_KEY_ALIAS")
$all = @(Get-SecretNamesFromJson -JsonLines @("[]"))
$present = @($all | Where-Object { $wanted -contains $_ })
Assert-Equal "empty list -> present.Count is 0 under StrictMode" 0 $present.Count

# --- Invoke-ProcessWithStdin ---------------------------------------------------
# A child PowerShell writes the raw bytes it receives on stdin to a file.
$out = Join-Path ([IO.Path]::GetTempPath()) ("stdin-test-" + [Guid]::NewGuid().ToString("N") + ".bin")
$child = '$s=[Console]::OpenStandardInput();$m=New-Object IO.MemoryStream;$s.CopyTo($m);[IO.File]::WriteAllBytes(''' + $out + ''',$m.ToArray())'
$psExe = Join-Path $PSHOME "powershell.exe"
try {
    $secret = "pa55-w0rd-" + [char]0x00E6 + [char]0x00F8 + [char]0x00E5   # contains Danish characters
    $code = Invoke-ProcessWithStdin -FilePath $psExe -Arguments ('-NoProfile -NonInteractive -Command "' + $child + '"') -Text $secret
    Assert-Equal "child exit code" 0 $code
    $bytes = [IO.File]::ReadAllBytes($out)
    $expected = (New-Object System.Text.UTF8Encoding($false)).GetBytes($secret)
    Assert-Equal "stdin byte length (no BOM, no newline)" $expected.Length $bytes.Length
    Assert-Equal "stdin bytes identical" ([BitConverter]::ToString($expected)) ([BitConverter]::ToString($bytes))
}
finally {
    if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
}

if ($script:failed -gt 0) { Write-Host "$($script:failed) test(s) FAILED"; exit 1 }
Write-Host "All signing helper tests passed on PowerShell $($PSVersionTable.PSVersion)"
