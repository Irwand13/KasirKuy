@echo off
chcp 65001 >nul
title Pasang KasirKuy Print Bridge
echo Memasang KasirKuy Print Bridge...
echo.

set "TUJUAN=%LOCALAPPDATA%\KasirKuyPrintBridge"
if not exist "%TUJUAN%" mkdir "%TUJUAN%"
copy /Y "%~dp0KasirKuyPrintBridge.ps1" "%TUJUAN%\KasirKuyPrintBridge.ps1" >nul
if errorlevel 1 (
  echo GAGAL menyalin agen. Pastikan file KasirKuyPrintBridge.ps1 ada di folder yang sama.
  pause
  exit /b 1
)

rem Shortcut jalan otomatis saat login Windows + shortcut desktop.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$shell = New-Object -ComObject WScript.Shell;" ^
  "$target = 'powershell.exe';" ^
  "$args = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File \"%TUJUAN%\KasirKuyPrintBridge.ps1\"';" ^
  "foreach ($dir in @([Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('Desktop'))) {" ^
  "  $lnk = $shell.CreateShortcut((Join-Path $dir 'KasirKuy Print Bridge.lnk'));" ^
  "  $lnk.TargetPath = $target; $lnk.Arguments = $args;" ^
  "  $lnk.WorkingDirectory = '%TUJUAN%'; $lnk.WindowStyle = 7;" ^
  "  $lnk.Description = 'Agen cetak lokal KasirKuy'; $lnk.Save();" ^
  "}"

echo Agen terpasang di %TUJUAN%
echo Jalan otomatis setiap login Windows.
echo.
echo Menjalankan agen sekarang...
start "KasirKuy Print Bridge" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%TUJUAN%\KasirKuyPrintBridge.ps1"

timeout /t 3 /nobreak >nul
echo.
echo Selesai. Buka KasirKuy, pilih mode Cetak: Jembatan lokal.
echo Status agen harus terbaca "Agen hidup" beserta nama printer.
echo.
pause
