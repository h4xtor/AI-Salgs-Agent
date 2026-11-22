#Requires -Version 5.1
<#
.SYNOPSIS
Turns on branch protection for main and develop. Needs GitHub Pro/Team (or a public repo).
.DESCRIPTION
On GitHub Free with a private repository GitHub answers HTTP 403 ("Upgrade to GitHub Pro ...").
In that case this script changes nothing and exits with code 2.
Rules: pull request + 1 approval + CODEOWNERS review, stale approvals dismissed, required checks,
no force-push, no deletion, applies to admins too. Use -DryRun to only print what would be sent.
#>
[CmdletBinding()]
param(
    [string]$Repository = 'h4xtor/AI-Salgs-Agent',
    [string[]]$Branches = @('main', 'develop'),
    [string[]]$RequiredChecks = @('browser', 'android', 'Compile and test Prod + Test'),
    [switch]$DryRun
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$gh = (Get-Command gh.exe -ErrorAction Stop).Source

foreach ($branch in $Branches) {
    $body = [ordered]@{
        required_status_checks           = [ordered]@{ strict = $true; contexts = @($RequiredChecks) }
        enforce_admins                   = $true
        required_pull_request_reviews    = [ordered]@{
            required_approving_review_count = 1
            require_code_owner_reviews      = $true
            dismiss_stale_reviews           = $true
        }
        restrictions                     = $null
        allow_force_pushes               = $false
        allow_deletions                  = $false
        required_conversation_resolution = $true
    } | ConvertTo-Json -Depth 6
    if ($DryRun) { Write-Host "DRY RUN $Repository@$branch"; Write-Host $body; continue }

    $tmp = Join-Path ([IO.Path]::GetTempPath()) ("bp-" + [Guid]::NewGuid().ToString("N") + ".json")
    try {
        [IO.File]::WriteAllText($tmp, $body, (New-Object System.Text.UTF8Encoding($false)))
        $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        $out = @(& $gh api --method PUT "repos/$Repository/branches/$branch/protection" --input $tmp 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
        $ErrorActionPreference = $previous
        if ($code -ne 0) {
            $text = $out -join ' '
            if ($text -match 'Upgrade to GitHub Pro|HTTP 403') {
                Write-Warning "GitHub plan does not allow branch protection on this private repository. Nothing was changed."
                exit 2
            }
            throw "Failed to protect ${branch}: $text"
        }
        Write-Host "Protected $branch"
    }
    finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force } }
}
