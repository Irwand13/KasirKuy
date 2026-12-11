// Deklarasi tipe minimal untuk exceljs (instalasi ini tidak membawa .d.ts).
// Hanya mencakup API yang dipakai KasirKuy: buat workbook, tulis baris,
// baca sheet pertama untuk impor.
declare module "exceljs" {
  export type CellValue =
    | string
    | number
    | boolean
    | Date
    | null
    | undefined
    | {
        text?: string;
        result?: string | number;
        richText?: { text: string }[];
        hyperlink?: string;
      };

  export interface Cell {
    value: CellValue;
    font?: { bold?: boolean; size?: number };
    numFmt?: string;
  }

  export interface Row {
    number: number;
    getCell(column: number): Cell;
  }

  export interface Column {
    header?: string;
    key?: string;
    width?: number;
  }

  export interface Worksheet {
    name: string;
    columns: Column[];
    rowCount: number;
    addRow(values: (string | number | null)[]): Row;
    getRow(rowNumber: number): Row;
    getCell(address: string): Cell;
  }

  export class Workbook {
    addWorksheet(name: string): Worksheet;
    worksheets: Worksheet[];
    xlsx: {
      writeBuffer(): Promise<ArrayBuffer>;
      load(buffer: ArrayBuffer): Promise<Workbook>;
    };
  }

  const ExcelJS: { Workbook: typeof Workbook };
  export default ExcelJS;
}
