"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import type { Profile } from "@/lib/types";

interface MenuItem {
  href: string;
  label: string;
  labelPendek?: string;
}

const GRUP_KASIR: { judul: string; items: MenuItem[] }[] = [
  {
    judul: "Transaksi",
    items: [
      { href: "/kasir", label: "Kasir" },
      { href: "/riwayat", label: "Riwayat Transaksi", labelPendek: "Riwayat" },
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
      { href: "/stok", label: "Stok Gudang", labelPendek: "Stok" },
      { href: "/pelanggan", label: "Pelanggan" },
    ],
  },
  {
    judul: "Laporan",
    items: [
      { href: "/laporan", label: "Laporan Harian", labelPendek: "Laporan" },
      { href: "/pengaturan", label: "Pengaturan" },
    ],
  },
];

// Menu yang selalu tampil di navigasi bawah HP; sisanya masuk lembar
// "Lainnya". Kasir dan Riwayat paling sering dipakai, Produk dan
// Barang Masuk menyusul untuk owner.
const HREF_NAV_BAWAH_OWNER = ["/kasir", "/riwayat", "/produk", "/barang-masuk"];
const HREF_NAV_BAWAH_KASIR = ["/kasir", "/riwayat"];

// Ikon garis sederhana, sewarna teks (tanpa emoji, sesuai kontrak).
function IkonMenu({ href }: { href: string }) {
  const umum = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  } as const;
  switch (href) {
    case "/kasir": // struk
      return (
        <svg {...umum}>
          <path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z" />
          <path d="M9 8h6M9 12h6" />
        </svg>
      );
    case "/riwayat": // daftar riwayat
      return (
        <svg {...umum}>
          <path d="M4 6h16M4 12h16M4 18h10" />
        </svg>
      );
    case "/produk": // dus
      return (
        <svg {...umum}>
          <path d="M12 3l8 4v10l-8 4-8-4V7z" />
          <path d="M4 7l8 4 8-4M12 11v10" />
        </svg>
      );
    case "/barang-masuk": // panah masuk ke dus
      return (
        <svg {...umum}>
          <path d="M12 3v10M7.5 8.5L12 13l4.5-4.5" />
          <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
        </svg>
      );
    default: // lainnya: empat kotak
      return (
        <svg {...umum}>
          <rect x="4" y="4" width="7" height="7" rx="1" />
          <rect x="13" y="4" width="7" height="7" rx="1" />
          <rect x="4" y="13" width="7" height="7" rx="1" />
          <rect x="13" y="13" width="7" height="7" rx="1" />
        </svg>
      );
  }
}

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
  const [lainnyaOpen, setLainnyaOpen] = useState(false);
  useEffect(() => {
    setPendingHref(null);
    setLainnyaOpen(false);
  }, [pathname]);
  const grup = profile.role === "owner" ? GRUP_OWNER : GRUP_KASIR;
  const semuaItem = grup.flatMap((g) => g.items);
  const hrefBawah =
    profile.role === "owner" ? HREF_NAV_BAWAH_OWNER : HREF_NAV_BAWAH_KASIR;
  const itemBawah = hrefBawah
    .map((href) => semuaItem.find((item) => item.href === href))
    .filter((item): item is MenuItem => Boolean(item));
  const itemLainnya = semuaItem.filter(
    (item) => !hrefBawah.includes(item.href),
  );
  const lainnyaAktif = itemLainnya.some(
    (item) =>
      pathname === item.href || pathname.startsWith(`${item.href}/`),
  );

  function klikMenu(href: string) {
    if (href !== pathname) setPendingHref(href);
  }
  function itemAktif(item: MenuItem) {
    return (
      pathname === item.href ||
      pathname.startsWith(`${item.href}/`) ||
      pendingHref === item.href
    );
  }

  return (
    <div className="flex min-h-screen">
      {pendingHref && pendingHref !== pathname && (
        <div className="nav-progress" role="progressbar" aria-label="Memuat halaman" />
      )}

      {/* Sidebar: desktop saja. Di HP diganti kop ramping + navigasi
          bawah supaya konten dapat lebar penuh. */}
      <aside className="mobile-hidden sticky top-0 flex h-screen w-48 shrink-0 flex-col bg-pine text-white">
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
            const aktif = itemAktif(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => klikMenu(item.href)}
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

      <div className="min-w-0 flex-1">
        {/* Kop HP: identitas toko + akun, setinggi 3rem. */}
        <header className="desktop-hidden sticky top-0 z-40 flex h-12 items-center justify-between gap-3 border-b-2 border-accent bg-pine px-4 text-white">
          <p className="min-w-0 truncate text-base font-extrabold tracking-tight">
            KasirKuy{" "}
            <span className="text-xs font-semibold text-white/60">
              {storeName}
            </span>
          </p>
          <p className="shrink-0 text-right text-xs leading-tight">
            <span className="block max-w-28 truncate font-semibold">
              {profile.name}
            </span>
            <span className="text-white/60">
              {profile.role === "owner" ? "Owner" : "Kasir"}
            </span>
          </p>
        </header>

        <main className="px-3 pt-3 pb-28 md:px-5 md:py-4">
          <div key={pathname} className="page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Navigasi bawah HP: menu utama selalu terjangkau jempol. */}
      <nav
        aria-label="Menu utama"
        className="desktop-hidden fixed inset-x-0 bottom-0 z-40 border-t-2 border-accent bg-pine text-white"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${itemBawah.length + 1}, minmax(0, 1fr))`,
          }}
        >
          {itemBawah.map((item) => {
            const aktif = itemAktif(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => klikMenu(item.href)}
                aria-current={aktif ? "page" : undefined}
                className={`flex min-h-15 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[0.68rem] leading-tight font-semibold ${
                  aktif
                    ? "bg-white/15 font-bold text-white shadow-[inset_0_3px_0_var(--color-accent)]"
                    : "text-white/80"
                }`}
              >
                <IkonMenu href={item.href} />
                <span className="text-center">
                  {item.labelPendek ?? item.label}
                </span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setLainnyaOpen(true)}
            aria-haspopup="dialog"
            className={`flex min-h-15 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[0.68rem] leading-tight font-semibold ${
              lainnyaAktif
                ? "bg-white/15 font-bold text-white shadow-[inset_0_3px_0_var(--color-accent)]"
                : "text-white/80"
            }`}
          >
            <IkonMenu href="/lainnya" />
            <span>Lainnya</span>
          </button>
        </div>
      </nav>

      {/* Lembar "Lainnya": menu sekunder + akun + keluar. */}
      {lainnyaOpen && (
        <div
          className="desktop-hidden fixed inset-0 z-50 bg-ink/50"
          onClick={() => setLainnyaOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu lainnya"
            className="absolute inset-x-0 bottom-0 rounded-t-xl bg-panel px-4 pt-3 shadow-xl"
            style={{
              paddingBottom: "calc(1rem + env(safe-area-inset-bottom))",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b-2 border-pine pb-2.5">
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold">
                  {profile.name}
                </p>
                <p className="text-xs text-ink-soft">
                  {profile.role === "owner" ? "Owner" : "Kasir"} ·{" "}
                  {storeName}
                </p>
              </div>
              <button
                type="button"
                className="btn shrink-0"
                onClick={() => setLainnyaOpen(false)}
              >
                Tutup
              </button>
            </div>
            {itemLainnya.length > 0 && (
              <div className="py-1">
                {itemLainnya.map((item) => {
                  const aktif = itemAktif(item);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={false}
                      onClick={() => klikMenu(item.href)}
                      aria-current={aktif ? "page" : undefined}
                      className={`flex min-h-12 items-center justify-between border-b border-line px-1 text-[0.95rem] ${
                        aktif
                          ? "font-extrabold text-accent-dark"
                          : "font-semibold text-ink"
                      }`}
                    >
                      {item.label}
                      {aktif && <span className="text-xs">Sedang dibuka</span>}
                    </Link>
                  );
                })}
              </div>
            )}
            <div className="pt-2">
              <LogoutButton variant="light" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
