"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function TanpaProfilPage() {
  const router = useRouter();

  async function logout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-md p-6">
        <h1 className="font-display text-xl font-extrabold tracking-tight">
          Profil belum dibuat
        </h1>
        <p className="mt-2 text-sm text-ink-soft">
          Akun ini berhasil masuk, tetapi belum punya profil (peran owner atau
          kasir) di tabel <code>profiles</code>. Jalankan{" "}
          <code>supabase/create-profiles.sql</code> di SQL Editor Supabase
          dengan email akun ini, lalu masuk lagi.
        </p>
        <button onClick={logout} className="btn btn-primary mt-4 w-full">
          Keluar
        </button>
      </div>
    </main>
  );
}
