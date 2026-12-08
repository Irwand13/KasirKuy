import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import PenjagaTab from "@/components/PenjagaTab";
import "./globals.css";

// Satu font yang sama di semua perangkat: Inter diunduh saat build dan
// disajikan dari domain sendiri, tanpa request font eksternal saat
// runtime. --font-sans di globals.css menunjuk variabel ini lebih dulu,
// fallback-nya font sistem.
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

// Plus Jakarta Sans khusus judul/kop/angka total besar (--font-display
// di globals.css); isi, tabel, tombol, dan label tetap Inter.
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "KasirKuy — ELSEA GROSIR",
  description: "Sistem kasir online ELSEA GROSIR",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" suppressHydrationWarning className={`${inter.variable} ${jakarta.variable}`}>
      <body>
        {/* Pasang mode gelap sebelum tampil supaya tidak kedip:
            pilihan tersimpan menang, kalau belum ada ikut sistem. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('kasirkuy-tema');if(t==='gelap'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}",
          }}
        />
        <PenjagaTab />
        {children}
      </body>
    </html>
  );
}
