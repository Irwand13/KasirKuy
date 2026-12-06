import type { ReactNode } from "react";
import { pesanError } from "@/lib/errors";

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight">{title}</h1>
        {description && (
          <p className="mt-0.5 text-sm text-ink-soft">{description}</p>
        )}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded-md border border-danger/40 bg-danger/5 px-3 py-2 text-sm font-medium text-danger"
    >
      {pesanError(message)}
    </div>
  );
}

export function SuccessBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="mb-4 rounded-md border border-accent/40 bg-accent/5 px-3 py-2 text-sm font-medium text-accent-dark"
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
      <span className="mb-1 block text-xs font-semibold tracking-wide text-ink-soft uppercase">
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
