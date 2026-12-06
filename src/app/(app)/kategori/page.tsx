import { redirect } from "next/navigation";

// Kategori sekarang dikelola dari card di halaman Produk.
export default function KategoriPage() {
  redirect("/produk");
}
