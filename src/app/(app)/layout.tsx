import AntreanCetakListener from "@/components/AntreanCetakListener";
import IndikatorKoneksi from "@/components/IndikatorKoneksi";
import Shell from "@/components/Shell";
import { requireProfile } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [profile, settings] = await Promise.all([
    requireProfile(),
    getSettings(),
  ]);
  return (
    <Shell profile={profile} storeName={settings.store_name}>
      {children}
      <AntreanCetakListener />
      <IndikatorKoneksi />
    </Shell>
  );
}
