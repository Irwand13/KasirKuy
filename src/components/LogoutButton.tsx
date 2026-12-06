"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Ikon from "@/components/Ikon";

export default function LogoutButton({
  variant = "dark",
}: {
  // dark: di atas sidebar pine; light: di atas lembar putih (menu HP).
  variant?: "dark" | "light";
}) {
  const router = useRouter();
  async function logout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }
  return (
    <button
      onClick={logout}
      className={
        variant === "light"
          ? "flex min-h-12 w-full items-center gap-2.5 rounded-md border border-line px-3 py-2 text-left text-[0.95rem] font-semibold text-danger hover:bg-danger/5"
          : "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white"
      }
    >
      <Ikon nama="keluar" ukuran={18} />
      Keluar
    </button>
  );
}
