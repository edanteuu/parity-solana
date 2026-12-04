import { NextResponse } from "next/server";
import { dataMode } from "@/lib/coingecko";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "parity",
    dataMode: dataMode(),
    attribution: "Data by CoinGecko API",
    time: new Date().toISOString(),
  });
}
