// Urutan tabel klik kolom: klik header mengurutkan naik, klik lagi
// membalik arah. Angka dibandingkan sebagai angka, teks abjad
// Indonesia, nilai kosong selalu di bawah, urutan stabil (baris yang
// nilainya sama mempertahankan urutan aslinya).

export type ArahUrutan = "naik" | "turun";

export interface Urutan<K extends string = string> {
  kolom: K;
  arah: ArahUrutan;
}

export type NilaiUrut = string | number | null | undefined;

// Klik kolom yang sama membalik arah; kolom baru mulai dari arah awal
// (teks/nama naik, angka besar seperti total biasanya turun dulu).
export function klikUrutan<K extends string>(
  sekarang: Urutan<K> | null,
  kolom: K,
  arahAwal: ArahUrutan = "naik",
): Urutan<K> {
  if (sekarang && sekarang.kolom === kolom) {
    return { kolom, arah: sekarang.arah === "naik" ? "turun" : "naik" };
  }
  return { kolom, arah: arahAwal };
}

function kosong(nilai: NilaiUrut): boolean {
  return nilai === null || nilai === undefined || nilai === "";
}

export function bandingNilai(a: NilaiUrut, b: NilaiUrut): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "id", {
    sensitivity: "base",
    numeric: true,
  });
}

export function urutkanBaris<T, K extends string>(
  baris: readonly T[],
  urutan: Urutan<K> | null,
  ambilNilai: (baris: T, kolom: K) => NilaiUrut,
): T[] {
  if (!urutan) return [...baris];
  const faktor = urutan.arah === "naik" ? 1 : -1;
  return baris
    .map((item, indeks) => ({ item, indeks }))
    .sort((x, y) => {
      const a = ambilNilai(x.item, urutan.kolom);
      const b = ambilNilai(y.item, urutan.kolom);
      // Kosong selalu di bawah, apa pun arahnya.
      if (kosong(a) && kosong(b)) return x.indeks - y.indeks;
      if (kosong(a)) return 1;
      if (kosong(b)) return -1;
      const hasil = bandingNilai(a, b) * faktor;
      return hasil !== 0 ? hasil : x.indeks - y.indeks;
    })
    .map(({ item }) => item);
}
