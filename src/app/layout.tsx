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
        {/* Pasang mode gelap sebelum tampil supaya tidak kedip.
            Bawaan awal selalu terang; gelap hanya bila pengguna
            sendiri pernah memilihnya (tersimpan kasirkuy-tema). */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('kasirkuy-tema')==='gelap')document.documentElement.classList.add('dark')}catch(e){}",
          }}
        />
        <PenjagaTab />
        {children}
      </body>
    </html>
  );
}
