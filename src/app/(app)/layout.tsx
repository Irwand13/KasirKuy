import AntreanCetakListener from "@/components/AntreanCetakListener";
import Shell from "@/components/Shell";
import TombolAntreanCetak from "@/components/TombolAntreanCetak";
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
      <TombolAntreanCetak />
    </Shell>
  );
}
