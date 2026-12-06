"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
  const pathname = usePathname();
  // Indikator pindah halaman: progress bar sampai pathname berubah.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);
  const menu =
    profile.role === "owner" ? [...MENU_KASIR, ...MENU_OWNER] : MENU_KASIR;
  return (
    <div className="flex min-h-screen">
      {pendingHref && pendingHref !== pathname && (
        <div className="nav-progress" role="progressbar" aria-label="Memuat halaman" />
      )}
      <aside className="sticky top-0 flex h-screen w-40 shrink-0 flex-col bg-pine text-white sm:w-52">
        <div className="border-b border-white/10 px-4 py-4">
          <p className="text-lg font-extrabold tracking-tight">KasirKuy</p>
          <p className="truncate text-xs text-white/60">{storeName}</p>
        </div>
        <nav aria-label="Menu utama" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          {menu.map((item) => {
            const aktif =
              pathname === item.href ||
              pathname.startsWith(`${item.href}/`) ||
              pendingHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => {
                  if (item.href !== pathname) setPendingHref(item.href);
                }}
                aria-current={aktif ? "page" : undefined}
                className={
                  aktif
                    ? "block rounded-md bg-white/15 px-3 py-2 text-sm font-bold text-white"
                    : "block rounded-md px-3 py-2 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-white/10 px-2 py-3">
          <p className="truncate px-3 pb-1 text-sm font-semibold">
            {profile.name}
          </p>
          <p className="px-3 pb-2 text-xs text-white/60">
            {profile.role === "owner" ? "Owner" : "Kasir"}
          </p>
          <LogoutButton />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-5 sm:px-5">{children}</main>
    </div>
  );
}
