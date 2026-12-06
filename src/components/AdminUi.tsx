"use client";

import { useEffect, useState, type ReactNode } from "react";
import { pesanError } from "@/lib/errors";
import Ikon, { type NamaIkon } from "@/components/Ikon";

export function PageHeader({
  title,
  description,
  ikon,
  children,
}: {
  title: string;
  description?: string;
  ikon?: NamaIkon;
  children?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b-[3px] border-pine pb-2.5">
      <div className="flex items-center gap-3">
        {ikon && (
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pine text-white"
          >
            <Ikon nama={ikon} ukuran={20} />
          </span>
        )}
        <div>
          <h1 className="text-[1.35rem] leading-tight font-extrabold tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="mt-0.5 text-[0.83rem] text-ink-soft">{description}</p>
          )}
        </div>
      </div>
      {children && (
        <div className="page-head-actions flex flex-wrap gap-2 max-md:w-full">
          {children}
        </div>
      )}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded border border-danger/50 bg-danger/5 px-3.5 py-2.5 text-sm font-medium text-danger"
    >
      {pesanError(message)}
    </div>
  );
}

// Pesan sukses hilang sendiri sesudah 15 detik. Pesan error
// (ErrorBanner) tidak: error harus tetap terlihat sampai ditangani.
export function SuccessBanner({ message }: { message: string | null }) {
  const [tampil, setTampil] = useState(true);

  useEffect(() => {
    if (!message) return;
    setTampil(true);
    const timer = setTimeout(() => setTampil(false), 15_000);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message || !tampil) return null;
  return (
    <div
      role="status"
      className="mb-4 rounded border border-accent/50 bg-accent/5 px-3.5 py-2.5 text-sm font-medium text-accent-dark"
    >
      {message}
    </div>
  );
}

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[0.83rem] font-semibold text-ink">
        {label}
      </span>
      {children}
    </label>
  );
}

export function StatusBadge({ aktif }: { aktif: boolean }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
        aktif ? "bg-accent/10 text-accent-dark" : "bg-paper text-ink-soft"
      }`}
    >
      {aktif ? "Aktif" : "Nonaktif"}
    </span>
  );
}
