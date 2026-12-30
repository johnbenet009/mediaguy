# Build the native Windows x64 installer. Run from a Windows x64 developer machine.
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$env:NSISDIR = if ($env:NSISDIR) { $env:NSISDIR } else { "$env:LOCALAPPDATA\electron-builder\Cache\nsis\nsis-3.0.4.1" }
$compiler = Join-Path $env:NSISDIR 'Bin\makensis.exe'
if (!(Test-Path $compiler)) { $compiler = Join-Path $env:NSISDIR 'makensis.exe' }
if (!(Test-Path $compiler)) { throw 'Install NSIS 3 and set NSISDIR to its installation directory.' }
if ((node -p "process.platform + '-' + process.arch") -ne 'win32-x64') { throw 'Use Windows x64 Node.js.' }
New-Item -ItemType Directory -Force target | Out-Null
$runtime = Join-Path $PSScriptRoot 'target\MicrosoftEdgeWebview2Setup.exe'
if (!(Test-Path $runtime)) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $runtime
}
$signature = Get-AuthenticodeSignature $runtime
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '^CN=Microsoft Corporation,') {
    throw 'Microsoft WebView2 bootstrapper signature check failed.'
}
npm.cmd --prefix ../vite-core run typecheck
if ($LASTEXITCODE) { throw 'Type check failed.' }
& "$env:USERPROFILE\.cargo\bin\cargo.exe" build --locked --release --manifest-path desktop\Cargo.toml
if ($LASTEXITCODE) { throw 'Native build failed.' }
node build.cjs
if ($LASTEXITCODE) { throw 'UI build failed.' }
node desktop/portable.cjs --installer
if ($LASTEXITCODE) { throw 'Dependency packaging failed.' }
& $compiler /V3 desktop\setup.nsi
if ($LASTEXITCODE) { throw 'Installer compilation failed.' }
$version=(Get-Content ../package.json -Raw | ConvertFrom-Json).version
Get-FileHash "MediaGuy-Setup-$version-x64.exe"
