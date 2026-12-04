import { cacheGet, cacheSet, sleep } from "./cache";
import { ApiError, hasAnalystKey } from "./coingecko";

/**
 * GeckoTerminal on-chain data for Solana.
 * - With an Analyst key, the same surface is served through CoinGecko's
 *   on-chain API (pro-api.coingecko.com/api/v3/onchain/...).
 * - Without, the free GeckoTerminal public API (api.geckoterminal.com/api/v2).
 * Both return the same JSON:API shapes.
 */
export interface GtResult<T> {
  data: T;
  stale: boolean;
  source: "coingecko-onchain" | "geckoterminal-public";
}

export async function gtFetch<T>(path: string, ttlMs: number): Promise<GtResult<T>> {
  const key = `gt:${path}`;
  const cached = cacheGet<T>(key);
  const pro = hasAnalystKey();
  const source = pro ? ("coingecko-onchain" as const) : ("geckoterminal-public" as const);
  if (cached?.fresh) return { data: cached.value, stale: false, source };

  const url = pro
    ? `https://pro-api.coingecko.com/api/v3/onchain${path}`
    : `https://api.geckoterminal.com/api/v2${path}`;
  const headers: Record<string, string> = {
    accept: "application/json",
    "User-Agent": "Parity/0.1 (Long Tail hackathon)",
  };
  if (pro) headers["x-cg-pro-api-key"] = process.env.COINGECKO_API_KEY as string;

  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(20_000) });
      lastStatus = res.status;
      if (res.ok) {
        const json = (await res.json()) as T;
        cacheSet(key, json, ttlMs);
        return { data: json, stale: false, source };
      }
      if (res.status === 404) throw new ApiError(404, `GeckoTerminal ${path} not found`);
      // Public GeckoTerminal rate-limits around 30 calls/min; back off harder on 429.
      if (attempt < 2) await sleep(res.status === 429 ? 2000 * (attempt + 1) : 700 * (attempt + 1));
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (attempt < 2) await sleep(700 * (attempt + 1));
    }
  }
  if (cached) return { data: cached.value, stale: true, source };
  throw new ApiError(lastStatus || 502, `GeckoTerminal ${path} unavailable (last status ${lastStatus || "network"})`);
}
