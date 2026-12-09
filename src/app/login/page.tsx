"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { pesanError } from "@/lib/errors";
import Ikon, { LogoKasirKuy } from "@/components/Ikon";
import Spinner from "@/components/Spinner";
import { createClient, supabaseConfigured } from "@/lib/supabase/client";
import {
  EMAIL_LOGIN_BAWAAN,
  KUNCI_EMAIL_TERAKHIR,
  pilihEmailLogin,
} from "@/lib/login-default";

// Baris contoh di lembar nota panel kiri: barang grosir ELSEA apa
// adanya, angka tabular rata kanan seperti nota cetak toko.
const CONTOH_NOTA = [
  { nama: "Beras Premium 25 kg", rincian: "20 × 385.000", jumlah: "7.700.000" },
  { nama: "Minyak Sunco 2 L", rincian: "10 × 262.000", jumlah: "2.620.000" },
  { nama: "Gula KBA 50 kg", rincian: "5 × 880.000", jumlah: "4.400.000" },
];

// Ikon padi besar di panel: ikon "wheat" Lucide (lisensi ISC),
// referensi dari pencarian ikon 21st.dev yang mengindeks Lucide.
// Garisnya ditipiskan karena ditampilkan jauh lebih besar dari
// ukuran ikon aslinya.
function PadiMotif({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="0.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M2 22 16 8" />
      <path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" />
      <path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" />
      <path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" />
      <path d="M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4Z" />
      <path d="M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" />
      <path d="M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" />
      <path d="M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  // Email terisi bawaan akun toko; email terakhir yang berhasil
  // login di perangkat ini didahulukan. Kata sandi selalu kosong.
  const [email, setEmail] = useState(EMAIL_LOGIN_BAWAAN);
  const [password, setPassword] = useState("");
  useEffect(() => {
    try {
      setEmail(pilihEmailLogin(localStorage.getItem(KUNCI_EMAIL_TERAKHIR)));
    } catch {
      // Penyimpanan diblokir: bawaan akun toko tetap terisi.
    }
  }, []);
  const [lihatSandi, setLihatSandi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const panelRef = useRef<HTMLElement>(null);

  // Panel mengikuti mouse seperti maskot MetaMask: motif padi
  // bergeser, lembar nota miring mengikuti arah kursor. Nilai
  // ditulis ke CSS variable supaya tidak render ulang tiap gerak.
  function ikutiMouse(e: React.MouseEvent) {
    const panel = panelRef.current;
    if (!panel || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const r = panel.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    panel.style.setProperty("--mx", x.toFixed(3));
    panel.style.setProperty("--my", y.toFixed(3));
  }
  function lepasMouse() {
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.setProperty("--mx", "0");
    panel.style.setProperty("--my", "0");
  }
  const configured = supabaseConfigured();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setError(
          /invalid login credentials/i.test(error.message)
            ? "Email atau kata sandi salah. Coba lagi."
            : pesanError(error),
        );
        return;
      }
      try {
        localStorage.setItem(KUNCI_EMAIL_TERAKHIR, email.trim());
      } catch {
        // Gagal simpan tidak menggagalkan login.
      }
    } catch (err) {
      setError(pesanError(err));
      return;
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
    router.push("/kasir");
    router.refresh();
  }

  return (
    <main className="login-latar mx-auto grid min-h-dvh w-full max-w-[1500px] grid-rows-[auto_1fr] lg:grid-cols-[1.05fr_1fr] lg:grid-rows-1">
      {/* Panel merek: meja pine dengan lembar nota ELSEA di atasnya.
          Di HP panel menyusut jadi pita kop, nota disembunyikan —
          form yang utama, bukan hiasannya. */}
      <section
        aria-hidden="true"
        ref={panelRef}
        onMouseMove={ikutiMouse}
        onMouseLeave={lepasMouse}
        className="login-panel relative overflow-hidden"
      >
        <PadiMotif className="login-padi" />
        <div className="relative flex items-center gap-2.5">
          <LogoKasirKuy ukuran={30} className="text-[#e7ebe8]" />
          <span className="font-display text-lg font-extrabold tracking-tight text-[#e7ebe8]">
            KasirKuy
          </span>
          <span className="ml-1 hidden text-xs font-semibold tracking-[0.14em] text-[#e7ebe8]/60 uppercase sm:inline">
            ELSEA Grosir
          </span>
        </div>

        <div className="login-panel-isi relative">
          <p className="text-xs font-bold tracking-[0.18em] text-[#8fd0ab] uppercase">
            Toko ElseA — Bersama Membangun Kehidupan
          </p>
          <p className="font-display mt-3 max-w-md text-4xl leading-[1.12] font-extrabold tracking-tight text-[#e7ebe8]">
            Sembako lengkap untuk warung dan toko.
          </p>

          <div className="login-nota">
            <p className="font-display text-center text-sm font-extrabold tracking-wide">
              ELSEA GROSIR
            </p>
            <p className="mt-0.5 text-center text-[11px] leading-snug text-ink-soft">
              Jl. Balai Desa Kepuharjo, Ngijo
              <br />
              Karangploso, Malang
            </p>
            <div className="login-nota-garis" />
            <dl className="space-y-2 text-[13px]">
              {CONTOH_NOTA.map((baris) => (
                <div key={baris.nama}>
                  <dt className="font-medium">{baris.nama}</dt>
                  <dd className="flex items-baseline justify-between text-ink-soft">
                    <span>{baris.rincian}</span>
                    <span className="font-medium text-ink">
                      {baris.jumlah}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            <div className="login-nota-total">
              <span>TOTAL</span>
              <span>14.720.000</span>
            </div>
            <p className="mt-2 text-center text-[11px] text-ink-soft">
              Terima kasih sudah belanja di ELSEA.
            </p>
          </div>
        </div>

        <p className="login-panel-kaki relative">
          Jl. Balai Desa Kepuharjo, Ngijo, Karangploso, Malang ·
          0858-5463-4726
        </p>
      </section>

      {/* Form di atas kertas polos, satu tombol utama. */}
      <section className="flex items-start justify-center px-4 py-8 sm:items-center lg:py-6">
        <div className="w-full max-w-sm">
          <h1 className="login-masuk font-display text-[28px] font-extrabold tracking-tight">
            Masuk
          </h1>
          <p className="login-masuk login-urutan-1 mt-1 text-sm text-ink-soft">
            Pakai akun kasir atau owner yang terdaftar.
          </p>

          {!configured && (
            <p className="login-masuk login-urutan-1 mt-4 rounded-md border border-amber-warn/40 bg-amber-50 p-3 text-sm text-amber-warn">
              Supabase belum terhubung. Isi NEXT_PUBLIC_SUPABASE_URL dan
              NEXT_PUBLIC_SUPABASE_ANON_KEY (lihat README), lalu muat ulang
              halaman ini.
            </p>
          )}

          <form onSubmit={onSubmit} className="mt-5 space-y-3.5">
            <label className="login-masuk login-urutan-1 block">
              <span className="mb-1 block text-xs font-bold tracking-wide text-ink-soft uppercase">
                Email
              </span>
              <input
                className="input login-input"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                autoComplete="email"
                placeholder="nama@email.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <div className="login-masuk login-urutan-2">
              <label
                htmlFor="login-sandi"
                className="mb-1 block text-xs font-bold tracking-wide text-ink-soft uppercase"
              >
                Kata sandi
              </label>
              <div className="relative">
                <input
                  id="login-sandi"
                  className="input login-input login-input-sandi"
                  type={lihatSandi ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Kata sandi akun"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setLihatSandi((v) => !v)}
                  aria-label={
                    lihatSandi
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                  aria-pressed={lihatSandi}
                  className="login-mata"
                >
                  <Ikon nama={lihatSandi ? "mata-tutup" : "mata"} ukuran={19} />
                </button>
              </div>
            </div>
            {error && (
              <p
                role="alert"
                className="login-error rounded border border-danger/50 bg-danger/5 px-3 py-2 text-sm font-medium text-danger"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading || !configured}
              aria-busy={loading}
              className="btn btn-primary login-masuk login-urutan-3 login-tombol w-full"
            >
              {loading ? (
                <>
                  <Spinner /> Memeriksa…
                </>
              ) : (
                "Masuk"
              )}
            </button>
          </form>

          <p className="login-masuk login-urutan-3 mt-5 border-t border-line/50 pt-3 text-xs leading-relaxed text-ink-soft">
            Tutup tab atau browser, akun otomatis logout — login lagi
            untuk lanjut jualan.
          </p>
        </div>
      </section>
    </main>
  );
}
