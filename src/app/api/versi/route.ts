import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Penanda versi deployment supaya tab laptop toko bisa memuat ulang
// sendiri sesudah ada push baru, tanpa menunggu refresh manual.
export function GET() {
  return NextResponse.json({
    versi: process.env.VERCEL_GIT_COMMIT_SHA ?? "lokal",
  });
}
