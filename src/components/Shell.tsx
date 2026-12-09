"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import TemaToggle from "@/components/TemaToggle";
import Ikon, { LogoKasirKuy, type NamaIkon } from "@/components/Ikon";
import type { Profile } from "@/lib/types";

interface MenuItem {
  href: string;
  label: string;
  labelPendek?: string;
  ikon: NamaIkon;
}

const GRUP_KASIR: { judul: string; items: MenuItem[] }[] = [
  {
    judul: "Transaksi",
    items: [
      { href: "/kasir", label: "Kasir", ikon: "kasir" },
      { href: "/riwayat", label: "Riwayat Transaksi", labelPendek: "Riwayat", ikon: "riwayat" },
    ],
  },
];

const GRUP_OWNER: { judul: string; items: MenuItem[] }[] = [
  ...GRUP_KASIR,
  {
    judul: "Gudang & Data",
    items: [
      { href: "/produk", label: "Produk", ikon: "produk" },
      { href: "/barang-masuk", label: "Barang Masuk", labelPendek: "Masuk", ikon: "barang-masuk" },
      { href: "/stok", label: "Stok Gudang", labelPendek: "Stok", ikon: "stok" },
      { href: "/pelanggan", label: "Pelanggan", ikon: "pelanggan" },
    ],
  },
  {
    judul: "Laporan",
    items: [
      { href: "/laporan", label: "Laporan Keuangan", labelPendek: "Laporan", ikon: "laporan" },
      { href: "/pengaturan", label: "Pengaturan", ikon: "pengaturan" },
    ],
  },
];

// Menu yang selalu tampil di navigasi bawah HP; sisanya masuk lembar
// "Lainnya". Kasir dan Riwayat paling sering dipakai, Produk dan
// Barang Masuk menyusul untuk owner.
const HREF_NAV_BAWAH_OWNER = ["/kasir", "/riwayat", "/produk", "/barang-masuk"];
const HREF_NAV_BAWAH_KASIR = ["/kasir", "/riwayat"];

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
  // Sidebar desktop bisa dilipat supaya konten dapat lebar penuh;
  // pilihan tersimpan di perangkat ini. HP tidak terpengaruh.
  const [sidebarTutup, setSidebarTutup] = useState(false);
  useEffect(() => {
    try {
      setSidebarTutup(
        window.localStorage.getItem("kasirkuy:sidebar-tutup") === "1",
      );
    } catch {
      // Penyimpanan tidak tersedia: sidebar tetap terbuka.
    }
  }, []);
  function lipatSidebar(tutup: boolean) {
    setSidebarTutup(tutup);
    try {
      window.localStorage.setItem("kasirkuy:sidebar-tutup", tutup ? "1" : "0");
    } catch {
      // Abaikan: keadaan sesi ini tetap berlaku.
    }
  }
  useEffect(() => {
    setPendingHref(null);
    setLainnyaOpen(false);
  }, [pathname]);
  // Lembar "Lainnya" bisa ditutup dengan Escape, sama seperti dialog lain.
  useEffect(() => {
    if (!lainnyaOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setLainnyaOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lainnyaOpen]);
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
      {!sidebarTutup && (
      <aside className="mobile-hidden sticky top-0 flex h-screen w-48 shrink-0 flex-col bg-pine text-white">
        <div className="flex items-center gap-2.5 border-b-2 border-accent px-3 py-3">
          <LogoKasirKuy ukuran={34} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg leading-tight font-extrabold tracking-tight">
              KasirKuy
            </p>
            <p className="truncate text-xs text-white/60">{storeName}</p>
          </div>
          <button
            type="button"
            onClick={() => lipatSidebar(true)}
            aria-label="Sembunyikan sidebar"
            title="Sembunyikan sidebar"
            aria-expanded={true}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-white/85 hover:bg-white/10 hover:text-white"
          >
            <Ikon nama="lipat-kiri" ukuran={19} />
          </button>
        </div>
        <nav aria-label="Menu utama" className="menu-utama flex-1 overflow-y-auto px-2 py-2">
          {grup.map((g) => (
            <div key={g.judul} className="mb-3 last:mb-0">
              {/* white/65 = 6,5:1 di pine; white/45 lama hanya 4,0:1. */}
              <p className="px-3 pt-1 pb-1.5 text-[0.68rem] font-bold tracking-[0.14em] text-white/65 uppercase">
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
                    ? "flex items-center gap-2.5 rounded bg-white/15 px-3 py-2 text-sm font-bold text-white shadow-[inset_3px_0_0_var(--color-accent)]"
                    : "flex items-center gap-2.5 rounded px-3 py-2 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white"
                }
              >
                <Ikon nama={item.ikon} ukuran={19} />
                {item.label}
              </Link>
            );
          })}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 px-2 py-3">
          <div className="flex items-center gap-2.5 px-3 pb-2">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/15 text-sm font-extrabold"
            >
              {profile.name.trim().charAt(0).toUpperCase() || "K"}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm leading-tight font-semibold">
                {profile.name}
              </p>
              <p className="text-xs text-white/60">
                {profile.role === "owner" ? "Owner" : "Kasir"}
              </p>
            </div>
          </div>
          <TemaToggle />
          <LogoutButton />
        </div>
      </aside>
      )}

      <div className="min-w-0 flex-1">
        {/* Kop HP: identitas toko + akun, setinggi 3rem. */}
        <header className="desktop-hidden sticky top-0 z-40 flex h-12 items-center justify-between gap-3 border-b-2 border-accent bg-pine px-3 text-white">
          <p className="font-display flex min-w-0 items-center gap-2 text-base font-extrabold tracking-tight">
            <LogoKasirKuy ukuran={28} />
            <span className="truncate">
              KasirKuy{" "}
              <span className="text-xs font-semibold text-white/60">
                {storeName}
              </span>
            </span>
          </p>
          <TemaToggle varian="kop" />
          <p className="shrink-0 truncate text-right leading-tight">
            <span className="block truncate text-sm font-semibold">
              {profile.name}
            </span>
            <span className="block text-xs text-white/60">
              {profile.role === "owner" ? "Owner" : "Kasir"}
            </span>
          </p>
        </header>

        {/* Tombol munculkan sidebar lagi (desktop, saat terlipat). */}
        {sidebarTutup && (
          <div className="mobile-hidden sticky top-0 z-40 flex items-center gap-2 border-b-2 border-accent bg-pine px-3 py-1.5 text-white">
            <button
              type="button"
              onClick={() => lipatSidebar(false)}
              aria-label="Tampilkan sidebar"
              title="Tampilkan sidebar"
              aria-expanded={false}
              className="flex h-9 w-9 items-center justify-center rounded text-white/85 hover:bg-white/10 hover:text-white"
            >
              <Ikon nama="lipat-kanan" ukuran={19} />
            </button>
            <span className="font-display text-sm font-extrabold tracking-tight">
              KasirKuy
            </span>
            <span className="truncate text-xs text-white/60">{storeName}</span>
          </div>
        )}

        <main className="px-3 pt-2.5 pb-28 md:px-5 md:py-4">
          <div key={pathname} className="page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Navigasi bawah HP: menu utama selalu terjangkau jempol. */}
      <nav
        aria-label="Menu utama"
        className="menu-utama desktop-hidden fixed inset-x-0 bottom-0 z-40 border-t-2 border-accent bg-pine text-white"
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
                className={`flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 px-1 py-1 text-xs leading-tight font-semibold ${
                  aktif
                    ? "bg-white/15 font-bold text-white shadow-[inset_0_3px_0_var(--color-accent)]"
                    : "text-white/80"
                }`}
              >
                <Ikon nama={item.ikon} ukuran={22} />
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
            aria-expanded={lainnyaOpen}
            className={`flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 px-1 py-1 text-xs leading-tight font-semibold ${
              lainnyaAktif
                ? "bg-white/15 font-bold text-white shadow-[inset_0_3px_0_var(--color-accent)]"
                : "text-white/80"
            }`}
          >
            <Ikon nama="lainnya" ukuran={22} />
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
                <p className="truncate text-sm font-extrabold">
                  {profile.name}
                </p>
                <p className="text-xs text-ink-soft">
                  {profile.role === "owner" ? "Owner" : "Kasir"} ·{" "}
                  {storeName}
                </p>
              </div>
              <button
                type="button"
                autoFocus
                className="btn shrink-0"
                onClick={() => setLainnyaOpen(false)}
              >
                Tutup
              </button>
            </div>
            {itemLainnya.length > 0 && (
              <div className="menu-utama py-1">
                {itemLainnya.map((item) => {
                  const aktif = itemAktif(item);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={false}
                      onClick={() => klikMenu(item.href)}
                      aria-current={aktif ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-3 border-b border-line px-1 text-sm ${
                        aktif
                          ? "font-extrabold text-accent-dark"
                          : "font-semibold text-ink"
                      }`}
                    >
                      <Ikon nama={item.ikon} ukuran={20} />
                      <span className="flex-1">{item.label}</span>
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
