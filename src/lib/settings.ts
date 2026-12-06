import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_SETTINGS, type StoreSettings } from "@/lib/types";

// cache(): layout + halaman berbagi satu query settings per request.
export const getSettings = cache(async (): Promise<StoreSettings> => {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return DEFAULT_SETTINGS;
  }
  const supabase = await createClient();
  const { data } = await supabase.from("settings").select("key, value");
  const map = new Map((data ?? []).map((row) => [row.key, row.value]));
  return {
    store_name: map.get("store_name") ?? DEFAULT_SETTINGS.store_name,
    store_address: map.get("store_address") ?? DEFAULT_SETTINGS.store_address,
    store_phone: map.get("store_phone") ?? DEFAULT_SETTINGS.store_phone,
    receipt_footer_1:
      map.get("receipt_footer_1") ?? DEFAULT_SETTINGS.receipt_footer_1,
    receipt_footer_2:
      map.get("receipt_footer_2") ?? DEFAULT_SETTINGS.receipt_footer_2,
    paper_width_mm:
      Number(map.get("paper_width_mm")) || DEFAULT_SETTINGS.paper_width_mm,
    receipt_columns:
      Number(map.get("receipt_columns")) || DEFAULT_SETTINGS.receipt_columns,
  };
});
