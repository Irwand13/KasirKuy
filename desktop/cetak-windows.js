// Cetak RAW ke printer Windows lewat spooler, cara yang sama dengan
// agen PowerShell lama (print-bridge/): datatype RAW, driver tidak
// diganti, aplikasi vendor lama tetap bisa memakai printer yang sama.

const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SKRIP_PS = String.raw`
param(
    [string]$Mode = "ping",
    [string]$Berkas = "",
    [string]$PrinterName = ""
)
$ErrorActionPreference = "Stop"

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
        return $null
    }
    $epson = $printers |
        Where-Object { $_.Name -match "TM-U220|EPSON" } |
        Select-Object -First 1
    if ($epson) { return $epson.Name }
    # Tanpa fallback printer default: di laptop tanpa Epson, struk
    # pernah jatuh ke printer virtual dan spooler melapor sukses,
    # antrean berstatus Tercetak padahal tidak ada yang tercetak.
    return $null
}

$printer = Find-Printer -Wanted $PrinterName
if (-not $printer) {
    [Console]::Out.WriteLine("")
    exit 3
}
if ($Mode -eq "ping") {
    [Console]::Out.WriteLine($printer)
    exit 0
}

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

$bytes = [System.IO.File]::ReadAllBytes($Berkas)
[KasirKuy.RawPrinter]::Print($printer, $bytes)
[Console]::Out.WriteLine($printer)
`;

let berkasSkrip = null;
function pastikanSkrip() {
  if (!berkasSkrip) {
    berkasSkrip = path.join(os.tmpdir(), "kasirkuy-cetak.ps1");
    fs.writeFileSync(berkasSkrip, SKRIP_PS, "utf8");
  }
  return berkasSkrip;
}

function jalankanPs(args) {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", pastikanSkrip(), ...args],
      { timeout: 20000, windowsHide: true },
      (err, stdout, stderr) => {
        resolve({
          kode: err && typeof err.code === "number" ? err.code : err ? 1 : 0,
          keluar: String(stdout || "").trim(),
          galat: String(stderr || "").trim(),
        });
      },
    );
  });
}

// Pilih printer toko dari daftar nama printer Windows: hanya
// TM-U220/EPSON. Printer default/virtual tidak pernah dipakai.
function pilihPrinterToko(daftarNama) {
  const nama = (daftarNama || []).find((n) => /TM-U220|EPSON/i.test(n));
  return nama || null;
}

// Nama printer yang akan dipakai, atau null bila tidak ditemukan.
async function cariPrinter() {
  if (process.platform !== "win32") return null;
  const hasil = await jalankanPs(["-Mode", "ping"]);
  return hasil.kode === 0 && hasil.keluar ? hasil.keluar : null;
}

// Cetak byte ESC/POS. Melempar Error berbahasa jelas bila gagal.
async function cetakRaw(bytes) {
  if (process.platform !== "win32") {
    throw new Error("Cetak hanya jalan di Windows laptop toko.");
  }
  const berkas = path.join(
    os.tmpdir(),
    `kasirkuy-struk-${process.pid}-${Date.now()}.bin`,
  );
  fs.writeFileSync(berkas, bytes);
  try {
    const hasil = await jalankanPs(["-Mode", "print", "-Berkas", berkas]);
    if (hasil.kode === 3) {
      const e = new Error(
        "Printer toko (Epson TM-U220) tidak ditemukan di perangkat ini.",
      );
      e.printerTidakAda = true;
      throw e;
    }
    if (hasil.kode !== 0) {
      throw new Error(
        hasil.galat.split(/\r?\n/)[0] || "Gagal mencetak ke printer.",
      );
    }
    return hasil.keluar;
  } finally {
    fs.rmSync(berkas, { force: true });
  }
}

module.exports = { cariPrinter, cetakRaw, pilihPrinterToko };
