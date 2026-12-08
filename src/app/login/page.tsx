"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { pesanError } from "@/lib/errors";
import Ikon, { LogoKasirKuy } from "@/components/Ikon";
import Spinner from "@/components/Spinner";
import { createClient, supabaseConfigured } from "@/lib/supabase/client";
import { LOGO_ELSEA } from "@/lib/logo-elsea";

// Baris contoh di lembar nota panel kiri: barang grosir ELSEA apa
// adanya, angka tabular rata kanan seperti nota cetak toko.
const CONTOH_NOTA = [
  { nama: "Beras Premium 25 kg", rincian: "20 × 370.000", jumlah: "7.400.000" },
  { nama: "Beras Medium 25 kg", rincian: "15 × 335.000", jumlah: "5.025.000" },
  { nama: "Gula Pasir 50 kg", rincian: "4 × 785.000", jumlah: "3.140.000" },
];

// Motif padi khas ELSEA: setangkai malai melengkung dengan biji
// berpasangan di cabang-cabangnya, digambar garis sewarna teks.
// Posisi biji dihitung dari kurva tangkai supaya lengkungnya alami.
function PadiMotif({ className }: { className?: string }) {
  const titik = (t: number) => ({
    x: (1 - t) ** 2 * 70 + 2 * (1 - t) * t * 60 + t ** 2 * 135,
    y: (1 - t) ** 2 * 340 + 2 * (1 - t) * t * 170 + t ** 2 * 36,
  });
  const biji: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < 11; i++) {
    const { x, y } = titik(0.4 + i * 0.056);
    const panjang = 42 - i * 2.7;
    for (const arah of [-1, 1]) {
      for (let j = 1; j <= 4; j++) {
        const f = j / 4;
        biji.push({
          x: x + arah * panjang * f,
          y: y - 13 * f + 30 * f * f,
          r: arah * (34 + f * 30),
        });
      }
    }
  }
  const ujung = titik(1);
  biji.push({ x: ujung.x + 5, y: ujung.y - 7, r: 22 });
  return (
    <svg
      viewBox="0 0 220 340"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M70 340 Q60 170 135 36" />
      <path d="M69 306 Q24 268 10 196 Q54 228 68 272" />
      <path d="M71 322 Q118 292 138 226 Q96 252 72 292" />
      {biji.map((b, i) => (
        <ellipse
          key={i}
          cx={b.x}
          cy={b.y}
          rx="3.4"
          ry="8.6"
          fill="currentColor"
          fillOpacity="0.3"
          transform={`rotate(${b.r} ${b.x} ${b.y})`}
        />
      ))}
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [lihatSandi, setLihatSandi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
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
    <main className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[1.05fr_1fr] lg:grid-rows-1">
      {/* Panel merek: meja pine dengan lembar nota ELSEA di atasnya.
          Di HP panel menyusut jadi pita kop, nota disembunyikan —
          form yang utama, bukan hiasannya. */}
      <section aria-hidden="true" className="login-panel relative overflow-hidden">
        <PadiMotif className="login-padi" />
        <div className="relative flex items-center gap-2.5">
          <LogoKasirKuy ukuran={30} className="text-paper" />
          <span className="font-display text-lg font-extrabold tracking-tight text-paper">
            KasirKuy
          </span>
          <span className="ml-1 hidden text-xs font-semibold tracking-[0.14em] text-paper/60 uppercase sm:inline">
            ELSEA Grosir
          </span>
          {/* Logo resmi CV. ELSEA di atas plat putih, kanan atas panel. */}
          <span className="login-logo-elsea">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_ELSEA} alt="" width={160} height={172} />
          </span>
        </div>

        <div className="login-panel-isi relative">
          <p className="text-xs font-bold tracking-[0.18em] text-[#8fd0ab] uppercase">
            Grosir pangan · Karangploso, Malang
          </p>
          <p className="font-display mt-3 max-w-md text-4xl leading-[1.12] font-extrabold tracking-tight text-paper">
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
              <span>15.565.000</span>
            </div>
            <p className="mt-2 text-center text-[11px] text-ink-soft">
              Terima kasih sudah belanja di ELSEA.
            </p>
          </div>
        </div>

        <p className="login-panel-kaki relative">
          <span className="font-semibold text-paper/80">
            TOKO ELSEA — Bersama Membangun Kehidupan
          </span>
          <br />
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
