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
rem Agen jalan tersembunyi total: tanpa jendela, tanpa ikon taskbar.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$shell = New-Object -ComObject WScript.Shell;" ^
  "$target = 'powershell.exe';" ^
  "$args = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"%TUJUAN%\KasirKuyPrintBridge.ps1\"';" ^
  "foreach ($dir in @([Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('Desktop'))) {" ^
  "  $lnk = $shell.CreateShortcut((Join-Path $dir 'KasirKuy Print Bridge.lnk'));" ^
  "  $lnk.TargetPath = $target; $lnk.Arguments = $args;" ^
  "  $lnk.WorkingDirectory = '%TUJUAN%'; $lnk.WindowStyle = 7;" ^
  "  $lnk.Description = 'Agen cetak lokal KasirKuy'; $lnk.Save();" ^
  "}"

rem Daftarkan protokol kasirkuy-print:// supaya tombol "Nyalakan
rem Jembatan" di web KasirKuy bisa menghidupkan agen. HKCU saja,
rem tanpa akses admin.
reg add "HKCU\Software\Classes\kasirkuy-print" /ve /d "URL:KasirKuy Print Bridge" /f >nul
reg add "HKCU\Software\Classes\kasirkuy-print" /v "URL Protocol" /d "" /f >nul
reg add "HKCU\Software\Classes\kasirkuy-print\shell\open\command" /ve /d "\"powershell.exe\" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"%TUJUAN%\KasirKuyPrintBridge.ps1\"" /f >nul
if errorlevel 1 (
  echo PERINGATAN: protokol tombol web gagal didaftarkan.
  echo Agen tetap jalan otomatis tiap login Windows.
  echo.
)

rem Matikan agen lama yang mungkin masih jalan (mis. jendela versi
rem sebelumnya), supaya agen baru yang tersembunyi yang memegang port.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.CommandLine -like '*KasirKuyPrintBridge.ps1*' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

echo Agen terpasang di %TUJUAN%
echo Jalan otomatis dan tersembunyi setiap login Windows,
echo tanpa jendela terminal dan tanpa ikon taskbar.
echo.
echo Menjalankan agen sekarang...
start "KasirKuy Print Bridge" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%TUJUAN%\KasirKuyPrintBridge.ps1"

timeout /t 3 /nobreak >nul
echo.
echo Selesai. Buka KasirKuy, pilih mode Cetak: Jembatan lokal.
echo Status agen harus terbaca "Agen hidup" beserta nama printer.
echo.
echo Kalau suatu saat agen mati, klik tombol "Nyalakan Jembatan"
echo di KasirKuy. Chrome mungkin bertanya izin pada klik pertama:
echo izinkan dan centang selalu izinkan.
echo.
pause
