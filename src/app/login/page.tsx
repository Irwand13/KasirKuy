"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { pesanError } from "@/lib/errors";
import Ikon, { LogoKasirKuy } from "@/components/Ikon";
import Spinner from "@/components/Spinner";
import { createClient, supabaseConfigured } from "@/lib/supabase/client";
import { PADI_IMAGE } from "@/lib/padi-image";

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
      {/* Panel merek teal dengan gambar padi pilihan Irwand.
          Di HP panel menyusut jadi pita kop, gambar disembunyikan —
          form yang utama, bukan hiasannya. */}
      <section aria-hidden="true" className="login-panel relative overflow-hidden">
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

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={PADI_IMAGE} alt="" className="login-padi-foto" />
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
