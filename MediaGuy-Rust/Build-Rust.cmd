@echo off
cd /d "%~dp0"
node build.cjs || exit /b 1
"%USERPROFILE%\.cargo\bin\cargo.exe" build --manifest-path desktop\Cargo.toml --release --locked -j 3 || exit /b 1
node desktop\portable.cjs
