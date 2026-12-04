$ErrorActionPreference = 'Stop'
$probe = Join-Path (Join-Path $env:RUNNER_TEMP 'yenkasa-signing-state') 'signing-probe.exe'
try {
    Write-Host '[diagnostic] Compiling a disposable executable.'
    $compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'

    if (!(Test-Path -LiteralPath $compiler)) {
        throw 'Windows C# compiler not found.'
    }

    $source = [System.IO.Path]::ChangeExtension($probe, '.cs')

    try {
        Set-Content -LiteralPath $source -Encoding ASCII -Value 'public static class YenkasaSigningProbe { public static void Main() {} }'

        & $compiler /nologo /target:exe "/out:$probe" $source

        if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $probe)) {
            throw 'Disposable executable compilation failed.'
        }
    } finally {
        if (Test-Path -LiteralPath $source) {
            Remove-Item -LiteralPath $source -Force
        }
    }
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

    Write-Host '[diagnostic] Testing the actual Node.js signing wrapper.'

    $wrapper = Join-Path $PSScriptRoot 'sign-windows.cjs'

    & node -e 'require(process.argv[1]).signWindows(process.argv[2], true, false)' $wrapper $probe

    if ($LASTEXITCODE -ne 0) {
        throw "Node signing wrapper failed with exit code $LASTEXITCODE."
    }

    & node -e 'require(process.argv[1]).signWindows(process.argv[2], true, true)' $wrapper $probe

    if ($LASTEXITCODE -ne 0) {
        throw "Node signature verification failed with exit code $LASTEXITCODE."
    }
    Write-Host '[diagnostic] Disposable executable passed pinned Authenticode and timestamp verification.'
} finally {
    Write-Host '[diagnostic] Removing disposable executable.'
    if (Test-Path -LiteralPath $probe) { Remove-Item -LiteralPath $probe -Force }
    Write-Host '[diagnostic] Disposable executable cleanup finished.'
}
