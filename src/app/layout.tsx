import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KasirKuy — ELSEA GROSIR",
  description: "Sistem kasir online ELSEA GROSIR",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
