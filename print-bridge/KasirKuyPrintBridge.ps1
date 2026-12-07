# KasirKuy Print Bridge
# Agen cetak lokal untuk ELSEA GROSIR: menerima byte ESC/POS dari
# KasirKuy (https://kasirelsea.vercel.app) lewat http://127.0.0.1:8917
# lalu mencetak RAW ke printer Epson TM-U220B lewat Windows spooler.
# Driver Windows TIDAK diganti, jadi aplikasi vendor lama tetap bisa
# memakai printer yang sama.
#
# Keamanan: hanya mendengarkan 127.0.0.1, hanya menerima permintaan
# dari origin KasirKuy, payload dibatasi 64 KB.

param(
    [int]$Port = 8917,
    [string]$PrinterName = ""
)

$ErrorActionPreference = "Stop"
$AllowedOrigin = "https://kasirelsea.vercel.app"
$MaxPayload = 65536

# --- Cari printer: nama diberikan, atau Epson/TM-U220, atau default ---
function Find-Printer {
    param([string]$Wanted)
    $printers = @()
    try {
        $printers = @(Get-CimInstance Win32_Printer -ErrorAction Stop)
    } catch {
        try { $printers = @(Get-WmiObject Win32_Printer) } catch { }
    }
    if ($Wanted) {
        $match = $printers | Where-Object { $_.Name -eq $Wanted } | Select-Object -First 1
        if ($match) { return $match.Name }
        return $Wanted
    }
    $epson = $printers |
        Where-Object { $_.Name -match "TM-U220|EPSON" } |
        Select-Object -First 1
    if ($epson) { return $epson.Name }
    $default = $printers | Where-Object { $_.Default } | Select-Object -First 1
    if ($default) { return $default.Name }
    return $null
}

# --- Cetak RAW lewat winspool (datatype RAW, tanpa rendering) ---
if (-not ("KasirKuy.RawPrinter" -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

namespace KasirKuy {
    public static class RawPrinter {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public class DOCINFO {
            [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
            [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
            [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
        }

        [DllImport("winspool.Drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
        public static extern bool OpenPrinter(string printerName, out IntPtr hPrinter, IntPtr defaults);

        [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
        public static extern bool ClosePrinter(IntPtr hPrinter);

        [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
        public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO docInfo);

        [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
        public static extern bool EndDocPrinter(IntPtr hPrinter);

        [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
        public static extern bool StartPagePrinter(IntPtr hPrinter);

        [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
        public static extern bool EndPagePrinter(IntPtr hPrinter);

        [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
        public static extern bool WritePrinter(IntPtr hPrinter, IntPtr data, int count, out int written);

        public static void Print(string printerName, byte[] bytes) {
            IntPtr hPrinter;
            if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
                throw new Exception("Printer tidak bisa dibuka: " + printerName +
                    " (kode " + Marshal.GetLastWin32Error() + ")");
            }
            try {
                DOCINFO doc = new DOCINFO();
                doc.pDocName = "Struk KasirKuy";
                doc.pOutputFile = null;
                doc.pDataType = "RAW";
                if (!StartDocPrinter(hPrinter, 1, doc)) {
                    throw new Exception("Gagal memulai dokumen cetak (kode " +
                        Marshal.GetLastWin32Error() + ")");
                }
                try {
                    if (!StartPagePrinter(hPrinter)) {
                        throw new Exception("Gagal memulai halaman cetak (kode " +
                            Marshal.GetLastWin32Error() + ")");
                    }
                    IntPtr unmanaged = Marshal.AllocCoTaskMem(bytes.Length);
                    try {
                        Marshal.Copy(bytes, 0, unmanaged, bytes.Length);
                        int written;
                        if (!WritePrinter(hPrinter, unmanaged, bytes.Length, out written) ||
                            written != bytes.Length) {
                            throw new Exception("Gagal mengirim data ke printer (kode " +
                                Marshal.GetLastWin32Error() + ")");
                        }
                    } finally {
                        Marshal.FreeCoTaskMem(unmanaged);
                    }
                    EndPagePrinter(hPrinter);
                } finally {
                    EndDocPrinter(hPrinter);
                }
            } finally {
                ClosePrinter(hPrinter);
            }
        }
    }
}
"@
}

function Send-Json {
    param($Response, [int]$Status, [string]$Json)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Json)
    $Response.StatusCode = $Status
    $Response.ContentType = "application/json; charset=utf-8"
    $Response.ContentLength64 = $bytes.Length
    $Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $Response.OutputStream.Close()
}

function Add-CorsHeaders {
    param($Request, $Response)
    $origin = $Request.Headers["Origin"]
    if ($origin -eq $AllowedOrigin) {
        $Response.Headers.Add("Access-Control-Allow-Origin", $AllowedOrigin)
        $Response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        $Response.Headers.Add("Access-Control-Allow-Headers", "Content-Type")
        # Chrome: halaman HTTPS publik memanggil localhost butuh
        # izin Private Network Access pada preflight.
        if ($Request.Headers["Access-Control-Request-Private-Network"] -eq "true") {
            $Response.Headers.Add("Access-Control-Allow-Private-Network", "true")
        }
        $Response.Headers.Add("Vary", "Origin")
    }
}

$printer = Find-Printer -Wanted $PrinterName
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()

Write-Host "KasirKuy Print Bridge jalan di http://127.0.0.1:$Port/"
if ($printer) {
    Write-Host "Printer: $printer"
} else {
    Write-Host "PERINGATAN: printer tidak ditemukan. Pasang printer Epson dulu."
}
Write-Host "Jangan tutup jendela ini selama kasir dipakai. Ctrl+C untuk berhenti."

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response
        try {
            Add-CorsHeaders -Request $request -Response $response
            $origin = $request.Headers["Origin"]
            $path = $request.Url.AbsolutePath

            if ($request.HttpMethod -eq "OPTIONS") {
                $response.StatusCode = 204
                $response.ContentLength64 = 0
                $response.OutputStream.Close()
                continue
            }

            # Hanya KasirKuy yang boleh; permintaan tanpa Origin
            # (mis. cek manual dari browser lokal) hanya untuk /ping.
            if ($origin -and $origin -ne $AllowedOrigin) {
                Send-Json $response 403 '{"ok":false,"error":"Origin tidak diizinkan."}'
                continue
            }

            if ($path -eq "/ping" -and $request.HttpMethod -eq "GET") {
                $current = Find-Printer -Wanted $PrinterName
                $name = if ($current) { $current.Replace('"', "'") } else { "" }
                $ok = if ($current) { "true" } else { "false" }
                Send-Json $response 200 "{`"ok`":$ok,`"printer`":`"$name`"}"
                continue
            }

            if ($path -eq "/print" -and $request.HttpMethod -eq "POST") {
                if ($origin -ne $AllowedOrigin) {
                    Send-Json $response 403 '{"ok":false,"error":"Origin tidak diizinkan."}'
                    continue
                }
                if ($request.ContentLength64 -gt $MaxPayload) {
                    Send-Json $response 413 '{"ok":false,"error":"Struk terlalu besar."}'
                    continue
                }
                $stream = New-Object System.IO.MemoryStream
                $buffer = New-Object byte[] 8192
                $total = 0
                while (($read = $request.InputStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
                    $total += $read
                    if ($total -gt $MaxPayload) { break }
                    $stream.Write($buffer, 0, $read)
                }
                if ($total -gt $MaxPayload -or $total -eq 0) {
                    Send-Json $response 413 '{"ok":false,"error":"Struk kosong atau terlalu besar."}'
                    continue
                }
                $current = Find-Printer -Wanted $PrinterName
                if (-not $current) {
                    Send-Json $response 503 '{"ok":false,"error":"Printer tidak ditemukan di Windows. Periksa kabel dan driver Epson."}'
                    continue
                }
                try {
                    [KasirKuy.RawPrinter]::Print($current, $stream.ToArray())
                    Write-Host ("{0} Struk tercetak ke {1} ({2} byte)" -f (Get-Date -Format "HH:mm:ss"), $current, $total)
                    Send-Json $response 200 '{"ok":true}'
                } catch {
                    $msg = $_.Exception.Message.Replace('"', "'")
                    Write-Host "Gagal cetak: $msg"
                    Send-Json $response 500 "{`"ok`":false,`"error`":`"$msg`"}"
                }
                continue
            }

            Send-Json $response 404 '{"ok":false,"error":"Tidak ditemukan."}'
        } catch {
            try { Send-Json $response 500 '{"ok":false,"error":"Kesalahan agen cetak."}' } catch { }
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
