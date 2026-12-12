import { buildEscPosBytes } from "./escpos";
import type { ReceiptData } from "./receipt";
import type { StoreSettings } from "./types";

// Jembatan cetak lokal: agen PowerShell kecil di laptop toko
// (print-bridge/) mendengarkan 127.0.0.1:8917 dan mencetak byte
// ESC/POS RAW lewat Windows spooler. Driver Windows tidak diganti,
// jadi aplikasi vendor lama tetap bisa memakai printer yang sama.

export const BRIDGE_URL = "http://127.0.0.1:8917";

export interface BridgeStatus {
  ok: boolean;
  printer?: string;
  // Agen menjawab tapi printer toko tidak ditemukan di perangkat ini.
  menjawab?: boolean;
  error?: string;
}

async function fetchBridge(
  path: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${BRIDGE_URL}${path}`, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

// Cek agen hidup; mengembalikan nama printer yang akan dipakai.
export async function pingPrintBridge(): Promise<BridgeStatus> {
  try {
    const res = await fetchBridge("/ping", { method: "GET" }, 2500);
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      ok?: boolean;
      printer?: string;
      error?: string;
    };
    return {
      ok: Boolean(data.ok),
      printer: data.printer,
      menjawab: true,
      error: data.error,
    };
  } catch {
    return { ok: false };
  }
}

// Kirim struk ke agen. Melempar Error berbahasa jelas bila gagal;
// pemanggil wajib menawarkan fallback browser print. Transaksi yang
// sudah selesai tidak boleh dianggap gagal hanya karena cetak gagal.
export async function printReceiptBridge(
  settings: StoreSettings,
  data: ReceiptData,
  opsi?: { potong?: boolean; kopSudahTercetak?: boolean },
): Promise<void> {
  const bytes = buildEscPosBytes(settings, data, opsi);
  let res: Response;
  try {
    res = await fetchBridge(
      "/print",
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: bytes as BodyInit,
      },
      10000,
    );
  } catch {
    throw new Error(
      "Jembatan cetak tidak menjawab. Pastikan agen KasirKuy Print Bridge " +
        "jalan di laptop ini, atau cetak lewat Browser.",
    );
  }
  if (!res.ok) {
    let pesan = "";
    try {
      const data = (await res.json()) as { error?: string };
      pesan = data.error ?? "";
    } catch {
      // abaikan, pakai pesan umum di bawah
    }
    throw new Error(
      pesan ||
        "Jembatan cetak gagal mencetak. Periksa printer menyala dan kertas terpasang, atau cetak lewat Browser.",
    );
  }
}
