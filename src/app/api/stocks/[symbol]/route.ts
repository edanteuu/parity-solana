import { NextResponse } from "next/server";
import { getStockDetail } from "@/lib/parity";
import { ApiError } from "@/lib/coingecko";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await ctx.params;
  try {
    const data = await getStockDetail(symbol);
    if (!data) {
      return NextResponse.json({ error: `Unknown stock symbol: ${symbol}` }, { status: 404 });
    }
    return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 502;
    return NextResponse.json(
      { error: "Stock detail is temporarily unavailable. Live providers did not respond.", detail: err instanceof Error ? err.message : "unknown" },
      { status: status >= 400 && status < 600 ? status : 502 },
    );
  }
}
