@echo off
setlocal
rem Double-click to decrypt and open the confidential Vapesooo sales-script handbook.
rem Uses the local private key at %USERPROFILE%\.config\vapesooo-pricing\private.pem
set "NODE=%USERPROFILE%\.local\node-v20.18.0\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" "%~dp0scripts\vault.mjs" open %*
if errorlevel 1 pause
