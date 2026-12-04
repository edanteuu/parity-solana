import { cacheGet, cacheSet, sleep } from "./cache";

/**
 * Server-side CoinGecko client.
 * - With COINGECKO_API_KEY: Pro base + x-cg-pro-api-key header (Analyst plan).
 * - Without: public base, rate-limited. The key never reaches the browser.
 */
export function hasAnalystKey(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY && process.env.COINGECKO_API_KEY.trim().length > 0);
}

export function dataMode(): "analyst" | "public" {
  return hasAnalystKey() ? "analyst" : "public";
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface FetchResult<T> {
  data: T;
  stale: boolean;
  source: "coingecko-pro" | "coingecko-public";
}

async function rawFetch(url: string, headers: Record<string, string>): Promise<{ status: number; json: unknown }> {
  const res = await fetch(url, {
    headers: { accept: "application/json", ...headers },
    // Next.js fetch cache is bypassed; we run our own TTL cache with stale fallback.
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

export async function cgFetch<T>(path: string, ttlMs: number): Promise<FetchResult<T>> {
  const key = `cg:${path}`;
  const cached = cacheGet<T>(key);
  if (cached?.fresh) {
    return { data: cached.value, stale: false, source: hasAnalystKey() ? "coingecko-pro" : "coingecko-public" };
  }

  const pro = hasAnalystKey();
  const base = pro ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
  const headers: Record<string, string> = pro
    ? { "x-cg-pro-api-key": process.env.COINGECKO_API_KEY as string }
    : {};

  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { status, json } = await rawFetch(`${base}${path}`, headers);
      lastStatus = status;
      if (status >= 200 && status < 300 && json != null) {
        cacheSet(key, json as T, ttlMs);
        return { data: json as T, stale: false, source: pro ? "coingecko-pro" : "coingecko-public" };
      }
      if (status === 401 || status === 403 || status === 404) {
        throw new ApiError(status, `CoinGecko ${path} returned ${status}`);
      }
      // 429 / 5xx: back off and retry, then fall back to stale cache below.
      if (attempt < 2) await sleep(600 * (attempt + 1));
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (attempt < 2) await sleep(600 * (attempt + 1));
    }
  }

  if (cached) {
    return { data: cached.value, stale: true, source: pro ? "coingecko-pro" : "coingecko-public" };
  }
  throw new ApiError(lastStatus || 502, `CoinGecko ${path} unavailable (last status ${lastStatus || "network"})`);
}
