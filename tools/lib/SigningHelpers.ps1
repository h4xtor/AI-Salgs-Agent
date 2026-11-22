#Requires -Version 5.1
# Helpers shared by tools/setup-android-signing.ps1 and its tests.
# Written for Windows PowerShell 5.1 (.NET Framework 4.x): no ProcessStartInfo.StandardInputEncoding,
# no `?:`, no `??`, and no assumptions about how an empty JSON array is enumerated.

function Get-SecretNamesFromJson {
    <#
    .SYNOPSIS
    Parses the output of `gh secret list --json name` into a plain string[] of names.
    An empty list ("[]") yields an empty array. Never throws on an empty list.
    #>
    param([string[]]$JsonLines)
    $jsonText = [string]::Join([Environment]::NewLine, @($JsonLines))
    if ([string]::IsNullOrWhiteSpace($jsonText)) {
        throw "GitHub CLI returned empty output instead of a JSON secret list."
    }
    $entries = ConvertFrom-Json -InputObject $jsonText
    $names = New-Object 'System.Collections.Generic.List[string]'
    foreach ($entry in @($entries)) {
        if ($null -ne $entry -and $null -ne $entry.PSObject.Properties['name']) {
            $names.Add([string]$entry.name)
        }
    }
    # Callers wrap the call in @( ) so an empty list stays an empty array.
    return $names.ToArray()
}

function Invoke-ProcessWithStdin {
    <#
    .SYNOPSIS
    Starts a process, writes Text to its stdin as UTF-8 WITHOUT BOM and WITHOUT a trailing
    newline, closes stdin and returns the exit code. The text never appears on a command line.
    #>
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string]$Arguments,
        [Parameter(Mandatory = $true)][AllowEmptyString()][string]$Text
    )
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $FilePath
    $info.Arguments = $Arguments
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $info
    # .NET Framework builds the stdin StreamWriter from the console code page and writes that
    # encoding's preamble immediately. With code page 65001 that is a UTF-8 BOM, which would
    # silently become part of the secret. Use a preamble-free code page while the process starts;
    # the real bytes are written to the raw pipe below, so the code page never alters them.
    $savedInputEncoding = $null
    try {
        $savedInputEncoding = [Console]::InputEncoding
        [Console]::InputEncoding = [System.Text.Encoding]::GetEncoding(1252)
    }
    catch { $savedInputEncoding = $null }   # no console attached: nothing to change
    try {
        $started = $process.Start()
        if ($null -ne $savedInputEncoding) {
            try { [Console]::InputEncoding = $savedInputEncoding } catch { }
            $savedInputEncoding = $null
        }
        if (-not $started) { throw "Cannot start $FilePath." }
        $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($Text)
        # Write to the raw pipe and close IT. Closing process.StandardInput instead would flush the
        # StreamWriter, which in .NET Framework prepends a UTF-8 BOM and would corrupt the secret.
        $stream = $process.StandardInput.BaseStream
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush()
        $stream.Close()
        $process.WaitForExit()
        return [int]$process.ExitCode
    }
    finally {
        if ($null -ne $savedInputEncoding) { try { [Console]::InputEncoding = $savedInputEncoding } catch { } }
        $process.Dispose()
    }
}
