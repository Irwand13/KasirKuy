import { requireOwner } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import PengaturanClient from "./PengaturanClient";

export default async function PengaturanPage() {
  await requireOwner();
  const settings = await getSettings();
  return <PengaturanClient initialSettings={settings} />;
}
