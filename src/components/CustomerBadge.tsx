import type { CustomerType } from "@/lib/types";

// Badge tipe pelanggan: Reseller menonjol (amber), Umum redup.
export default function CustomerBadge({
  type,
}: {
  type: CustomerType | null | undefined;
}) {
  if (type === "reseller") {
    return (
      <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 align-middle text-xs font-bold text-amber-warn">
        Reseller
      </span>
    );
  }
  return (
    <span className="inline-block rounded-full bg-paper px-2 py-0.5 align-middle text-xs font-semibold text-ink-soft">
      Umum
    </span>
  );
}
