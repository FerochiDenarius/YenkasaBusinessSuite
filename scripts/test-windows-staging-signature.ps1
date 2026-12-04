$ErrorActionPreference = 'Stop'
$probe = Join-Path (Join-Path $env:RUNNER_TEMP 'yenkasa-signing-state') 'signing-probe.exe'
try {
    Write-Host '[diagnostic] Compiling a disposable executable.'
    Add-Type -TypeDefinition 'public static class YenkasaSigningProbe { public static void Main() {} }' -OutputAssembly $probe -OutputType ConsoleApplication
    Write-Host '[diagnostic] Disposable executable compiled.'

    $timestamp = $env:YENKASA_TIMESTAMP_URL
    if (!$timestamp) { $timestamp = 'http://timestamp.digicert.com' }
    $uri = [uri]$timestamp
    $socket = [Net.Sockets.TcpClient]::new()
    try {
        Write-Host '[diagnostic] Checking TCP connectivity to the configured timestamp server.'
        if (!$socket.ConnectAsync($uri.DnsSafeHost, $uri.Port).Wait(15000)) {
            throw 'Timestamp server TCP connection timed out after 15 seconds.'
        }
        Write-Host '[diagnostic] Timestamp server TCP connection succeeded.'
    } finally {
        $socket.Dispose()
    }

    & (Join-Path $PSScriptRoot 'sign-windows.ps1') -Path $probe -RequiredPublisher
    & (Join-Path $PSScriptRoot 'sign-windows.ps1') -Path $probe -RequiredPublisher -VerifyOnly
    Write-Host '[diagnostic] Disposable executable passed pinned Authenticode and timestamp verification.'
} finally {
    Write-Host '[diagnostic] Removing disposable executable.'
    if (Test-Path -LiteralPath $probe) { Remove-Item -LiteralPath $probe -Force }
    Write-Host '[diagnostic] Disposable executable cleanup finished.'
}
