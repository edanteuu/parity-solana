import { NextResponse } from "next/server";
import { getWallet } from "@/lib/parity";
import { ApiError } from "@/lib/coingecko";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { address?: unknown };
  try {
    body = (await req.json()) as { address?: unknown };
  } catch {
    return NextResponse.json({ error: "Send JSON: { \"address\": \"<solana address>\" }" }, { status: 400 });
  }
  if (typeof body.address !== "string" || body.address.trim().length === 0) {
    return NextResponse.json({ error: "Missing address." }, { status: 400 });
  }
  try {
    const data = await getWallet(body.address);
    return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 502;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Wallet lookup failed." },
      { status: status >= 400 && status < 600 ? status : 502 },
    );
  }
}
