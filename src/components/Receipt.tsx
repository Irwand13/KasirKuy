import { buildReceiptLines, type ReceiptData } from "@/lib/receipt";
import type { StoreSettings } from "@/lib/types";

export type { ReceiptData };

// Struk teks monospace 40 kolom untuk Epson TM-U220B (kertas 76mm,
// area cetak ±63mm). Baris-barisnya sudah diformat pas selebar kolom
// di lib/receipt.ts; komponen ini hanya menampilkannya apa adanya.
export default function Receipt({
  settings,
  data,
}: {
  settings: StoreSettings;
  data: ReceiptData;
}) {
  const lines = buildReceiptLines(settings, data);
  // Area cetak TM-U220B ±63mm pada kertas 76mm (margin ±6,5mm per sisi).
  const contentMm = Math.max(40, settings.paper_width_mm - 13);
  return (
    <div
      className="receipt-print"
      style={
        {
          "--paper-width": `${settings.paper_width_mm}mm`,
          "--receipt-content": `${contentMm}mm`,
          "--receipt-columns": settings.receipt_columns,
        } as React.CSSProperties
      }
    >
      {lines.map((line, i) => (
        <div
          key={i}
          style={{
            whiteSpace: "pre",
            textAlign: line.align === "center" ? "center" : undefined,
            fontWeight: line.bold ? 700 : 400,
            fontSize: line.big ? "1.333em" : undefined,
          }}
        >
          {line.text === "" ? " " : line.align === "center" ? line.text.trim() : line.text}
        </div>
      ))}
    </div>
  );
}
