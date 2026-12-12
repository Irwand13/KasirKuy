import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_SETTINGS,
  type StoreSettings,
  type UkuranHurufNota,
} from "@/lib/types";

function ukuranHuruf(nilai: string | undefined): UkuranHurufNota {
  return nilai === "besar" || nilai === "sangat_besar" ? nilai : "normal";
}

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
    receipt_header_1:
      map.get("receipt_header_1") ?? DEFAULT_SETTINGS.receipt_header_1,
    receipt_header_2:
      map.get("receipt_header_2") ?? DEFAULT_SETTINGS.receipt_header_2,
    receipt_font_header: ukuranHuruf(map.get("receipt_font_header")),
    receipt_font_items: ukuranHuruf(map.get("receipt_font_items")),
    receipt_font_total: ukuranHuruf(map.get("receipt_font_total")),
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
