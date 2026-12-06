import { requireProfile } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import KasirClient from "./KasirClient";

export default async function KasirPage() {
  const [profile, settings] = await Promise.all([
    requireProfile(),
    getSettings(),
  ]);
  return <KasirClient profile={profile} settings={settings} />;
}
