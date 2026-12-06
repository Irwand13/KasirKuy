"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import type { Profile } from "@/lib/types";

interface MenuItem {
  href: string;
  label: string;
}

const GRUP_KASIR: { judul: string; items: MenuItem[] }[] = [
  {
    judul: "Transaksi",
    items: [
      { href: "/kasir", label: "Kasir" },
      { href: "/riwayat", label: "Riwayat Transaksi" },
    ],
  },
];

const GRUP_OWNER: { judul: string; items: MenuItem[] }[] = [
  ...GRUP_KASIR,
  {
    judul: "Gudang & Data",
    items: [
      { href: "/produk", label: "Produk" },
      { href: "/barang-masuk", label: "Barang Masuk" },
      { href: "/stok", label: "Stok Gudang" },
      { href: "/pelanggan", label: "Pelanggan" },
    ],
  },
  {
    judul: "Laporan",
    items: [
      { href: "/laporan", label: "Laporan Harian" },
      { href: "/pengaturan", label: "Pengaturan" },
    ],
  },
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
  const grup = profile.role === "owner" ? GRUP_OWNER : GRUP_KASIR;
  return (
    <div className="flex min-h-screen">
      {pendingHref && pendingHref !== pathname && (
        <div className="nav-progress" role="progressbar" aria-label="Memuat halaman" />
      )}
      <aside className="sticky top-0 flex h-screen w-36 shrink-0 flex-col bg-pine text-white sm:w-48">
        <div className="border-b-2 border-accent px-4 py-3">
          <p className="text-lg font-extrabold tracking-tight">KasirKuy</p>
          <p className="truncate text-xs text-white/60">{storeName}</p>
        </div>
        <nav aria-label="Menu utama" className="flex-1 overflow-y-auto px-2 py-2">
          {grup.map((g) => (
            <div key={g.judul} className="mb-3 last:mb-0">
              <p className="px-3 pt-1 pb-1.5 text-[0.68rem] font-bold tracking-[0.14em] text-white/45 uppercase">
                {g.judul}
              </p>
              <div className="space-y-0.5">
          {g.items.map((item) => {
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
                    ? "block rounded bg-white/15 px-3 py-2 text-sm font-bold text-white shadow-[inset_3px_0_0_var(--color-accent)]"
                    : "block rounded px-3 py-2 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white"
                }
              >
                {item.label}
              </Link>
            );
          })}
              </div>
            </div>
          ))}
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
      <main className="min-w-0 flex-1 px-3 py-4 sm:px-5">
        <div key={pathname} className="page-enter">
          {children}
        </div>
      </main>
    </div>
  );
}
