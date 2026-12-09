// Rentang satu hari kalender WIB untuk query laporan:
// [tanggalT00:00+07:00, hariBerikutnyaT00:00+07:00).
export function hariBerikutnya(tanggal: string): string {
  const d = new Date(`${tanggal}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function rentangHariWib(tanggal: string): {
  mulai: string;
  selesai: string;
} {
  return {
    mulai: `${tanggal}T00:00:00+07:00`,
    selesai: `${hariBerikutnya(tanggal)}T00:00:00+07:00`,
  };
}

// Rentang laporan fleksibel: dari dan sampai sama-sama hari kalender WIB
// yang ikut terhitung (inklusif). Query memakai [dari 00:00, sampai+1 00:00).
export type PresetRentang = "hari" | "minggu" | "bulan" | "bebas";

export interface RentangTanggal {
  dari: string;
  sampai: string;
}

function geserHari(tanggal: string, hari: number): string {
  const d = new Date(`${tanggal}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + hari);
  return d.toISOString().slice(0, 10);
}

// Minggu berjalan Senin–Minggu yang memuat tanggal acuan.
export function rentangMinggu(tanggal: string): RentangTanggal {
  const hari = new Date(`${tanggal}T00:00:00Z`).getUTCDay(); // 0=Minggu
  const keSenin = hari === 0 ? -6 : 1 - hari;
  const dari = geserHari(tanggal, keSenin);
  return { dari, sampai: geserHari(dari, 6) };
}

// Bulan kalender yang memuat tanggal acuan.
export function rentangBulan(tanggal: string): RentangTanggal {
  const [tahun, bulan] = tanggal.split("-").map(Number);
  const dari = `${tanggal.slice(0, 8)}01`;
  const akhir = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
  return { dari, sampai: `${tanggal.slice(0, 8)}${String(akhir).padStart(2, "0")}` };
}

export function rentangPreset(
  preset: Exclude<PresetRentang, "bebas">,
  hariIni: string,
): RentangTanggal {
  if (preset === "minggu") return rentangMinggu(hariIni);
  if (preset === "bulan") return rentangBulan(hariIni);
  return { dari: hariIni, sampai: hariIni };
}

export function rentangWib(rentang: RentangTanggal): {
  mulai: string;
  selesai: string;
} {
  return {
    mulai: `${rentang.dari}T00:00:00+07:00`,
    selesai: `${hariBerikutnya(rentang.sampai)}T00:00:00+07:00`,
  };
}
