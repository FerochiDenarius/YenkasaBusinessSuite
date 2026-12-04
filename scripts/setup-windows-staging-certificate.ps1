[CmdletBinding()]
param([switch]$Cleanup)

$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'Staging certificate setup is restricted to disposable GitHub-hosted Windows runners.'
}
$state = Join-Path $env:RUNNER_TEMP 'yenkasa-signing-state'
$pfx = Join-Path $state 'signing.pfx'
$pinFile = Join-Path $state 'pin'
$rootMarker = Join-Path $state 'remove-root'

if ($Cleanup) {
    Write-Host '[certificate] Removing disposable signing probe and temporary PFX if present.'
    $probe = Join-Path $state 'signing-probe.exe'
    if (Test-Path -LiteralPath $probe) { Remove-Item -LiteralPath $probe -Force }
    if (Test-Path -LiteralPath $pfx) { Remove-Item -LiteralPath $pfx -Force }
    Write-Host '[certificate] Temporary PFX cleanup finished.'
    if (!(Test-Path -LiteralPath $pinFile)) { return }
    $pin = (Get-Content -LiteralPath $pinFile -Raw).Trim()
    if ($pin -notmatch '^[0-9A-Fa-f]{40}$') { throw 'Invalid cleanup certificate pin.' }
    try {
        if (Test-Path -LiteralPath $rootMarker) {
            Write-Host '[certificate] Removing pinned public certificate from LocalMachine Root.'
            $root = "Cert:\LocalMachine\Root\$pin"
            if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root }
            Write-Host '[certificate] Root cleanup finished.'
        }
    } finally {
        Write-Host '[certificate] Removing imported CurrentUser certificate and private key.'
        $personal = "Cert:\CurrentUser\My\$pin"
        if (Test-Path -LiteralPath $personal) { Remove-Item -LiteralPath $personal -DeleteKey }
        Write-Host '[certificate] Personal store cleanup finished.'
    }
    if (Test-Path -LiteralPath $rootMarker) { Remove-Item -LiteralPath $rootMarker }
    Remove-Item -LiteralPath $pinFile
    return
}

$thumbprint = $env:YENKASA_WINDOWS_SIGNING_THUMBPRINT
if ($thumbprint -notmatch '^[0-9A-Fa-f]{40}$') { throw 'Missing Windows certificate thumbprint.' }
if (!$env:WINDOWS_PFX -or !$env:WINDOWS_PASSWORD) { throw 'Windows signing secrets are missing.' }
if (Test-Path -LiteralPath "Cert:\CurrentUser\My\$thumbprint") {
    throw 'The pinned certificate already exists in CurrentUser My. Use a clean runner.'
}
New-Item -ItemType Directory -Path $state | Out-Null
try {
    Write-Host '[certificate] Writing temporary PFX for the Windows certificate importer.'
    try {
        [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINDOWS_PFX))
        $password = ConvertTo-SecureString $env:WINDOWS_PASSWORD -AsPlainText -Force
    } catch {
        throw 'Unable to prepare the staging PFX. Check its encoding and password.'
    }
    Write-Host '[certificate] Temporary PFX is ready. Checking its public certificates.'
    try {
        $bundle = Get-PfxData -FilePath $pfx -Password $password
    } catch {
        throw 'Unable to read the staging PFX. Check its format and password.'
    }
    $leaves = @($bundle.EndEntityCertificates | Where-Object { $_ })
    $other = @($bundle.OtherCertificates | Where-Object { $_ })
    if ($leaves.Count -ne 1 -or $other.Count -ne 0 -or $leaves[0].Thumbprint -ne $thumbprint) {
        throw 'Expected a single staging certificate matching the configured pin.'
    }
    $eku = $leaves[0].Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.37' }
    if ('1.3.6.1.5.5.7.3.3' -notin @($eku.EnhancedKeyUsages | ForEach-Object Value)) {
        throw 'The pinned certificate does not include the code-signing usage.'
    }
    Write-Host '[certificate] PFX public certificate pin and code-signing usage verified.'
    Set-Content -LiteralPath $pinFile -Value $thumbprint
    Write-Host '[certificate] Importing the pinned private certificate into CurrentUser My.'
    try {
        Import-PfxCertificate -FilePath $pfx -CertStoreLocation Cert:\CurrentUser\My -Password $password | Out-Null
    } catch {
        throw 'Windows could not import the pinned PFX into CurrentUser My.'
    }
    Write-Host '[certificate] Windows PFX import finished.'
} finally {
    if ($password) { $password.Dispose() }
    Write-Host '[certificate] Removing temporary PFX and secret environment values.'
    if (Test-Path -LiteralPath $pfx) { Remove-Item -LiteralPath $pfx -Force }
    Remove-Item Env:WINDOWS_PFX, Env:WINDOWS_PASSWORD -ErrorAction SilentlyContinue
    Write-Host '[certificate] Temporary PFX and secret environment cleanup finished.'
}

Write-Host '[certificate] Verifying the imported private key with a signing probe.'
$cert = Get-Item -LiteralPath "Cert:\CurrentUser\My\$thumbprint"
if ($cert.Thumbprint -ne $thumbprint -or !$cert.HasPrivateKey) { throw 'Imported certificate failed pin or private-key verification.' }
$key = $null
$publicKey = $null
try {
    $challenge = [guid]::NewGuid().ToByteArray()
    $hash = [Security.Cryptography.HashAlgorithmName]::SHA256
    $key = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
    if ($key) {
        $publicKey = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPublicKey($cert)
        $padding = [Security.Cryptography.RSASignaturePadding]::Pkcs1
        $matches = $publicKey.VerifyData($challenge, $key.SignData($challenge, $hash, $padding), $hash, $padding)
    } else {
        $key = [Security.Cryptography.X509Certificates.ECDsaCertificateExtensions]::GetECDsaPrivateKey($cert)
        if (!$key) { throw 'The staging certificate requires an accessible RSA or ECDSA private key.' }
        $publicKey = [Security.Cryptography.X509Certificates.ECDsaCertificateExtensions]::GetECDsaPublicKey($cert)
        $matches = $publicKey.VerifyData($challenge, $key.SignData($challenge, $hash), $hash)
    }
    if (!$matches) { throw 'The imported signing key did not match the pinned public certificate.' }
} finally {
    if ($key) { $key.Dispose() }
    if ($publicKey) { $publicKey.Dispose() }
}
Write-Host '[certificate] Imported signing key verified.'

if ($cert.Subject -eq $cert.Issuer) {
    Write-Host '[certificate] Checking LocalMachine Root for the pinned public certificate.'
    $store = [Security.Cryptography.X509Certificates.X509Store]::new('Root', 'LocalMachine')
    $trusted = [Security.Cryptography.X509Certificates.X509Certificate2]::new($cert.RawData)
    try {
        $store.Open('ReadWrite')
        Write-Host '[certificate] LocalMachine Root opened for the disposable runner.'
        if (!($store.Certificates | Where-Object Thumbprint -eq $thumbprint)) {
            Set-Content -LiteralPath $rootMarker -Value 'added-by-workflow'
            Write-Host '[certificate] Adding pinned public certificate to LocalMachine Root.'
            $store.Add($trusted)
            Write-Host '[certificate] Pinned public certificate added.'
        } else {
            Write-Host '[certificate] Pinned public certificate already present.'
        }
        if (!($store.Certificates | Where-Object Thumbprint -eq $thumbprint)) {
            throw 'The pinned public certificate was not found after installing trust.'
        }
        Write-Host '[certificate] Pinned certificate trust store entry verified.'
    } finally {
        $store.Close()
        $trusted.Dispose()
    }
}
Write-Host '[certificate] Validating the imported certificate chain for code signing.'
$chain = [Security.Cryptography.X509Certificates.X509Chain]::new()
try {
    $chain.ChainPolicy.UrlRetrievalTimeout = [TimeSpan]::FromSeconds(15)
    $chain.ChainPolicy.ApplicationPolicy.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.3')) | Out-Null
    if (!$chain.Build($cert)) {
        $statuses = $chain.ChainStatus | ForEach-Object { $_.Status }
        throw "Code-signing certificate chain verification failed: $($statuses -join ', ')."
    }
    Write-Host '[certificate] Code-signing certificate chain validated.'
} finally {
    $chain.Dispose()
    $cert.Dispose()
}
