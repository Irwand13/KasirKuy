import Link from "next/link";
import LogoutButton from "@/components/LogoutButton";
import type { Profile } from "@/lib/types";

const MENU_KASIR = [
  { href: "/kasir", label: "Kasir" },
  { href: "/riwayat", label: "Riwayat Transaksi" },
];

const MENU_OWNER = [
  { href: "/produk", label: "Produk" },
  { href: "/barang-masuk", label: "Barang Masuk" },
  { href: "/stok", label: "Stok Gudang" },
  { href: "/kategori", label: "Kategori" },
  { href: "/pelanggan", label: "Pelanggan" },
  { href: "/laporan", label: "Laporan Harian" },
  { href: "/pengaturan", label: "Pengaturan" },
];

export default function Shell({
  profile,
  storeName,
  children,
}: {
  profile: Profile;
  storeName: string;
  children: React.ReactNode;
}) {
  const menu =
    profile.role === "owner" ? [...MENU_KASIR, ...MENU_OWNER] : MENU_KASIR;
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-52 shrink-0 flex-col bg-pine text-white">
        <div className="border-b border-white/10 px-4 py-4">
          <p className="text-lg font-extrabold tracking-tight">KasirKuy</p>
          <p className="text-xs text-white/60">{storeName}</p>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          {menu.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="block rounded-md px-3 py-2 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-white/10 px-2 py-3">
          <p className="px-3 pb-1 text-sm font-semibold">{profile.name}</p>
          <p className="px-3 pb-2 text-xs text-white/60">
            {profile.role === "owner" ? "Owner" : "Kasir"}
          </p>
          <LogoutButton />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-5 py-5">{children}</main>
    </div>
  );
}
