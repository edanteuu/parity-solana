interface Entry<T> {
  value: T;
  expiresAt: number;
  storedAt: number;
}

const store = new Map<string, Entry<unknown>>();

export function cacheGet<T>(key: string): { value: T; fresh: boolean } | null {
  const e = store.get(key) as Entry<T> | undefined;
  if (!e) return null;
  return { value: e.value, fresh: Date.now() < e.expiresAt };
}

export function cacheSet<T>(key: string, value: T, ttlMs: number): void {
  store.set(key, { value, expiresAt: Date.now() + ttlMs, storedAt: Date.now() });
}

/** Run async tasks with bounded concurrency, preserving order. Failures become null. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<Array<R | null>> {
  const results: Array<R | null> = new Array(items.length).fill(null);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = await fn(items[i], i);
      } catch {
        results[i] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
