param(
    [Parameter(Mandatory)][string]$Path,
    [switch]$RequiredPublisher, [switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'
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
$signature = Get-AuthenticodeSignature -LiteralPath $Path
if ($signature.Status -eq 'Valid' -and $signature.SignerCertificate.Thumbprint -ne $thumbprint) {
    if ($RequiredPublisher) { throw "Unexpected publisher for $Path" }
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
    & $tool sign /sha1 $thumbprint /fd SHA256 /tr $timestamp /td SHA256 $Path
    if ($LASTEXITCODE -ne 0) { throw "SignTool signing failed for $Path (exit $LASTEXITCODE)." }
}
& $tool verify /pa /all /tw $Path
if ($LASTEXITCODE -ne 0) { throw "SignTool verification failed for $Path (exit $LASTEXITCODE)." }
$verified = Get-AuthenticodeSignature -LiteralPath $Path
if ($verified.Status -ne 'Valid' -or $verified.SignerCertificate.Thumbprint -ne $thumbprint -or !$verified.TimeStamperCertificate) {
    throw "Expected a valid, timestamped Yenkasa signature on $Path."
}
