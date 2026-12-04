import { NextResponse } from "next/server";
import { getStocksOverview } from "@/lib/parity";
import { ApiError } from "@/lib/coingecko";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getStocksOverview();
    return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 502;
    return NextResponse.json(
      { error: "Stock overview is temporarily unavailable. Live providers did not respond.", detail: err instanceof Error ? err.message : "unknown" },
      { status: status >= 400 && status < 600 ? status : 502 },
    );
  }
}
