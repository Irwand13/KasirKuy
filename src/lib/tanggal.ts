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
