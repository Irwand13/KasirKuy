import type { Workbook } from "exceljs";

// exceljs diimpor dinamis di handler agar tidak membebani bundle awal.
export async function buatWorkbook(): Promise<Workbook> {
  const mod = await import("exceljs");
  const ExcelJS = mod.default ?? mod;
  return new ExcelJS.Workbook();
}

// Cegah formula injection: teks dari database yang diawali = + - @
// (mis. nama produk hasil impor) tidak boleh dieksekusi Excel sebagai rumus.
export function teksAmanExcel(teks: string): string {
  return /^[=+\-@\t\r]/.test(teks) ? `'${teks}` : teks;
}

export function unduhExcel(buffer: ArrayBuffer, namaFile: string): void {
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = namaFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Tebalkan baris header (baris 1) selebar jumlah kolom.
export function tebalkanHeader(
  ws: { getRow: (n: number) => { getCell: (c: number) => { font?: { bold?: boolean } } } },
  jumlahKolom: number,
): void {
  const header = ws.getRow(1);
  for (let c = 1; c <= jumlahKolom; c++) {
    header.getCell(c).font = { bold: true };
  }
}
