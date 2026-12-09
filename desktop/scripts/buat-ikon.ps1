# Buat build/icon.png (512x512) dari PNG yang tertanam di assets/icon.svg,
# ikon bag yang sama dengan web. Dijalankan workflow sebelum electron-builder.
$ErrorActionPreference = "Stop"
$akar = Split-Path -Parent $PSScriptRoot
$svg = Get-Content -Raw (Join-Path $akar "assets\icon.svg")
if ($svg -notmatch 'data:image/png;base64,([A-Za-z0-9+/=]+)') {
    throw "PNG tertanam tidak ditemukan di assets/icon.svg"
}
$bytes = [Convert]::FromBase64String($Matches[1])
$folderBuild = Join-Path $akar "build"
New-Item -ItemType Directory -Force $folderBuild | Out-Null
$tujuan = Join-Path $folderBuild "icon.png"

Add-Type -AssemblyName System.Drawing
$aliran = New-Object System.IO.MemoryStream(, $bytes)
$sumber = [System.Drawing.Image]::FromStream($aliran)
$kanvas = New-Object System.Drawing.Bitmap(512, 512)
$grafik = [System.Drawing.Graphics]::FromImage($kanvas)
$grafik.Clear([System.Drawing.Color]::FromArgb(9, 82, 71))
$grafik.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
# Sisakan margin seperti icon.svg web (gambar di tengah, latar teal).
$grafik.DrawImage($sumber, 56, 48, 400, 416)
$kanvas.Save($tujuan, [System.Drawing.Imaging.ImageFormat]::Png)
$grafik.Dispose(); $kanvas.Dispose(); $sumber.Dispose(); $aliran.Dispose()
Write-Host "Ikon dibuat: $tujuan"
