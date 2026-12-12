export type Role = "owner" | "kasir";
export type CustomerType = "umum" | "reseller";
export type PaymentMethod = "tunai" | "transfer" | "edc";
export type TxStatus = "pending" | "completed" | "void";

export interface Profile {
  id: string;
  name: string;
  role: Role;
}

export interface Category {
  id: string;
  name: string;
}

export interface Product {
  id: string;
  category_id: string | null;
  name: string;
  merk: string | null;
  barcode: string | null;
  price: number;
  cost_price: number;
  stock_good: number;
  stock_bad: number;
  is_active: boolean;
  // Hubungan buka eceran: 1 unit produk ini = retail_qty_per_unit
  // unit produk retail_product_id. Keduanya null bila tidak terhubung.
  retail_product_id: string | null;
  retail_qty_per_unit: number | null;
  categories?: { name: string } | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  type: CustomerType;
}

export interface TransactionItem {
  id: string;
  transaction_id: string;
  product_id: string;
  product_name: string;
  price_master: number;
  price_sold: number;
  cost_price: number;
  qty: number;
  discount: number;
  subtotal: number;
}

export interface Transaction {
  id: string;
  invoice_no: string | null;
  user_id: string;
  customer_id: string | null;
  status: TxStatus;
  subtotal: number;
  discount_total: number;
  total: number;
  paid: number;
  change_amount: number;
  payment_method: PaymentMethod | null;
  created_at: string;
  completed_at: string | null;
  customers?: { name: string; type?: CustomerType } | null;
  profiles?: { name: string } | null;
  transaction_items?: TransactionItem[];
}

export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface StockReceipt {
  id: string;
  supplier_id: string;
  receipt_date: string;
  note: string | null;
  total_qty: number;
  total_cost: number;
  created_by: string | null;
  created_at: string;
  suppliers?: { name: string } | null;
  profiles?: { name: string } | null;
  stock_movements?: StockMovement[];
}

export interface StockMovement {
  id: string;
  product_id: string;
  type:
    | "in"
    | "to_bad"
    | "correction"
    | "sale"
    | "void_in"
    | "buka_eceran_keluar"
    | "buka_eceran_masuk";
  qty: number;
  note: string | null;
  receipt_id: string | null;
  unit_cost: number | null;
  created_at: string;
  products?: { name: string } | null;
  profiles?: { name: string } | null;
}

export type UkuranHurufNota = "normal" | "besar" | "sangat_besar";

export interface StoreSettings {
  store_name: string;
  store_address: string;
  store_phone: string;
  receipt_header_1: string;
  receipt_header_2: string;
  receipt_font_header: UkuranHurufNota;
  receipt_font_items: UkuranHurufNota;
  receipt_font_total: UkuranHurufNota;
  receipt_footer_1: string;
  receipt_footer_2: string;
  paper_width_mm: number;
  receipt_columns: number;
}

export const DEFAULT_SETTINGS: StoreSettings = {
  store_name: "ELSEA GROSIR",
  store_address: "Jl Balai Desa Kepuharjo Ds. Ngijo Karangploso Malang",
  store_phone: "085854634726",
  receipt_header_1: "",
  receipt_header_2: "",
  receipt_font_header: "sangat_besar",
  receipt_font_items: "normal",
  receipt_font_total: "sangat_besar",
  receipt_footer_1: "Terimakasih Atas Kunjungan Anda",
  receipt_footer_2: "Brg Yg Sdh Dibeli Tdk Dpt Dikembalikan",
  // Printer toko: Epson TM-U220B dot matrix, kertas roll 76mm,
  // area cetak ±63mm = 40 kolom karakter Font A.
  paper_width_mm: 76,
  receipt_columns: 40,
};
