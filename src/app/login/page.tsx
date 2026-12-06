"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { pesanError } from "@/lib/errors";
import { LogoKasirKuy } from "@/components/Ikon";
import Spinner from "@/components/Spinner";
import { createClient, supabaseConfigured } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    <main className="flex min-h-dvh items-center justify-center px-4 py-6">
      <div className="sheet w-full max-w-sm p-6">
        <div className="text-center">
          <LogoKasirKuy ukuran={56} className="mx-auto text-pine" />
          <h1 className="font-display mt-2 text-2xl font-extrabold tracking-tight">
            KasirKuy
          </h1>
        </div>
        <p className="mt-1 text-center text-sm text-ink-soft">
          Kasir online ELSEA GROSIR. Masuk untuk mulai.
        </p>

        {!configured && (
          <p className="mt-4 rounded-md border border-amber-warn/40 bg-amber-50 p-3 text-sm text-amber-warn">
            Supabase belum terhubung. Isi NEXT_PUBLIC_SUPABASE_URL dan
            NEXT_PUBLIC_SUPABASE_ANON_KEY (lihat README), lalu muat ulang
            halaman ini.
          </p>
        )}

        <form onSubmit={onSubmit} className="mt-5 space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Email</span>
            <input
              className="input"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">
              Kata sandi
            </span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <p
              role="alert"
              className="rounded border border-danger/50 bg-danger/5 px-3 py-2 text-sm font-medium text-danger"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading || !configured}
            aria-busy={loading}
            className="btn btn-primary w-full"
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
      </div>
    </main>
  );
}
