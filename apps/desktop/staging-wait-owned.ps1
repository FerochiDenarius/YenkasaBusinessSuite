param(
    [Parameter(Mandatory = $true)][string] $InstallRoot,
    [Parameter(Mandatory = $true)][string] $LogPath
)

$ErrorActionPreference = 'Stop'
try {
    $prefix = [IO.Path]::GetFullPath($InstallRoot).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    do {
        $owned = @(Get-Process -Name 'YenkasaBusinessSuite','local-api' -ErrorAction SilentlyContinue |
            ForEach-Object {
                try { $image = $_.MainModule.FileName }
                catch {
                    if ($_.HasExited) { return }
                    throw
                }
                if (-not $image) {
                    if ($_.HasExited) { return }
                    throw "Cannot read the executable path for $($_.ProcessName), PID $($_.Id)."
                }
                if ($image.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
                    [pscustomobject]@{ Name = $_.ProcessName; ProcessId = $_.Id; ExecutablePath = $image }
                }
            })
        if ($owned.Count -eq 0) { exit 0 }
        Start-Sleep -Milliseconds 500
    } while ([DateTime]::UtcNow -lt $deadline)
    Add-Content -LiteralPath $LogPath -Value ('Processes still running: ' + (($owned | ForEach-Object { "$($_.Name) PID=$($_.ProcessId) $($_.ExecutablePath)" }) -join ', '))
    exit 3
}
catch {
    Add-Content -LiteralPath $LogPath -Value ('Process enumeration failed: ' + $_.Exception.Message)
    exit 6
}
