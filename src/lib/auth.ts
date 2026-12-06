import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

// cache(): layout dan halaman dalam satu request berbagi hasil yang sama,
// jadi auth.getUser() + query profiles hanya jalan sekali per request
// (sebelumnya 2-3 kali, ikut menyumbang lambatnya pindah halaman).
const loadProfile = cache(
  async (): Promise<{ hasUser: boolean; profile: Profile | null }> => {
    // Env belum diisi: arahkan ke /login (yang menampilkan peringatan
    // konfigurasi) alih-alih melempar error 500.
    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      return { hasUser: false, profile: null };
    }
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { hasUser: false, profile: null };
    const { data } = await supabase
      .from("profiles")
      .select("id, name, role")
      .eq("id", user.id)
      .maybeSingle();
    return { hasUser: true, profile: (data as Profile) ?? null };
  },
);

export async function getProfile(): Promise<Profile | null> {
  const { profile } = await loadProfile();
  return profile;
}

export async function requireProfile(): Promise<Profile> {
  const { hasUser, profile } = await loadProfile();
  if (!hasUser) redirect("/login");
  if (!profile) redirect("/tanpa-profil");
  return profile;
}

export async function requireOwner(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== "owner") redirect("/kasir");
  return profile;
}
