param(
    [Parameter(Mandatory)][string]$Path,
    [switch]$RequiredPublisher, [switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'

Write-Host '[signing] Loading Windows PowerShell security module.'

Import-Module Microsoft.PowerShell.Security -ErrorAction Stop

Write-Host '[signing] Security module loaded successfully.'
$Path = (Resolve-Path -LiteralPath $Path).Path
$thumbprint = $env:YENKASA_WINDOWS_SIGNING_THUMBPRINT
if ($thumbprint -notmatch '^[0-9a-fA-F]{40}$') {
    throw 'Set YENKASA_WINDOWS_SIGNING_THUMBPRINT to the Windows signing certificate thumbprint.'
}
$tool = $env:YENKASA_SIGNTOOL
if (!$tool) {
    $sdk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
    $tool = Get-ChildItem -LiteralPath $sdk -Directory |
        Sort-Object { [version]($_.Name -as [version]) } -Descending |
        ForEach-Object { Join-Path $_.FullName 'x64\signtool.exe' } |
        Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if (!$tool -or !(Test-Path -LiteralPath $tool)) { throw 'Set YENKASA_SIGNTOOL to the Windows SDK SignTool.' }
function Invoke-StagingSignTool([string[]]$Arguments, [string]$Operation) {
    Write-Host "[signing] Starting $Operation."
    $child = [System.Diagnostics.Process]::new()
    $child.StartInfo.FileName = $tool
    $child.StartInfo.Arguments = ($Arguments -join ' ')
    $child.StartInfo.UseShellExecute = $false
    $child.StartInfo.CreateNoWindow = $true
    if (!$child.Start()) {
        $child.Dispose()
        throw "Unable to start SignTool."
    }
    try {
        if (!$child.WaitForExit(180000)) {
            try { $child.Kill() } catch { if (!$child.HasExited) { throw } }
            throw "SignTool $Operation exceeded three minutes."
        }
        if ($child.ExitCode -ne 0) { throw "SignTool $Operation failed (exit $($child.ExitCode))." }
    } finally {
        $child.Dispose()
    }
    Write-Host "[signing] Finished $Operation."
}

$name = Split-Path -Leaf $Path
Write-Host "[signing] Checking existing Authenticode signature for $name."
$signature = Get-AuthenticodeSignature -LiteralPath $Path
if ($signature.Status -eq 'Valid' -and $signature.SignerCertificate.Thumbprint -ne $thumbprint) {
    if ($RequiredPublisher) { throw "Unexpected publisher for $Path" }
    Write-Host "[signing] Preserved valid third-party signature on $name."
    return
}
if ($signature.Status -ne 'Valid' -and $signature.Status -ne 'NotSigned') {
    throw "Existing signature on $Path has status $($signature.Status)."
}
if ($signature.Status -eq 'NotSigned') {
    if ($VerifyOnly) { throw "Required signature is missing on $Path." }
    $certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$thumbprint" -ErrorAction SilentlyContinue
    if (!$certificate -or !$certificate.HasPrivateKey) {
        throw "CurrentUser\My lacks signing certificate $thumbprint with an accessible private key."
    }
    $timestamp = $env:YENKASA_TIMESTAMP_URL
    if (!$timestamp) { $timestamp = 'http://timestamp.digicert.com' }
    $timestampUri = $null
    if (![uri]::TryCreate($timestamp, [UriKind]::Absolute, [ref]$timestampUri) -or
        $timestampUri.Scheme -notin @('https', 'http') -or $timestamp -match '[\s"]') {
        throw 'Timestamp URL must be an absolute HTTP or HTTPS URI.'
    }
    Invoke-StagingSignTool @('sign', '/sha1', $thumbprint, '/fd', 'SHA256', '/tr', $timestamp,
        '/td', 'SHA256', ('"' + $Path + '"')) "signing and requesting an RFC 3161 timestamp for $name"
}
Invoke-StagingSignTool @('verify', '/pa', '/all', '/tw', ('"' + $Path + '"')) "Authenticode and timestamp verification for $name"
Write-Host "[signing] Checking the verified signer pin and timestamp for $name."
$verified = Get-AuthenticodeSignature -LiteralPath $Path
if ($verified.Status -ne 'Valid' -or $verified.SignerCertificate.Thumbprint -ne $thumbprint -or !$verified.TimeStamperCertificate) {
    throw "Expected a valid, timestamped Yenkasa signature on $Path."
}
Write-Host "[signing] Verified the pinned timestamped Authenticode signature for $name."
