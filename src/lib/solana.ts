import { ApiError } from "./coingecko";

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function rpcUrl(): string {
  return process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";
}

export function isValidSolanaAddress(addr: string): boolean {
  // Base58, 32–44 chars, excludes 0 O I l
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr.trim());
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(rpcUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new ApiError(res.status, `Solana RPC ${method} HTTP ${res.status}`);
  const json = (await res.json()) as { result?: T; error?: { message?: string } };
  if (json.error) throw new ApiError(502, `Solana RPC ${method}: ${json.error.message ?? "error"}`);
  return json.result as T;
}

export interface TokenAccountInfo {
  mint: string;
  uiAmount: number;
  decimals: number;
}

interface RpcTokenAccounts {
  value: Array<{
    account: {
      data: {
        parsed: {
          info: {
            mint: string;
            tokenAmount: { uiAmount: number | null; decimals: number };
          };
        };
      };
    };
  }>;
}

export async function getTokenAccounts(owner: string): Promise<TokenAccountInfo[]> {
  const programs = [TOKEN_PROGRAM, TOKEN_2022_PROGRAM];
  const all: TokenAccountInfo[] = [];
  for (const programId of programs) {
    try {
      const result = await rpc<RpcTokenAccounts>("getTokenAccountsByOwner", [
        owner,
        { programId },
        { encoding: "jsonParsed" },
      ]);
      for (const item of result.value ?? []) {
        const info = item.account.data.parsed.info;
        const ui = info.tokenAmount.uiAmount ?? 0;
        if (ui > 0) all.push({ mint: info.mint, uiAmount: ui, decimals: info.tokenAmount.decimals });
      }
    } catch {
      // One program failing (e.g. RPC throttling) should not hide the other.
      continue;
    }
  }
  return all;
}

export async function getSolBalance(owner: string): Promise<number | null> {
  try {
    const result = await rpc<{ value: number }>("getBalance", [owner]);
    return result.value / 1e9;
  } catch {
    return null;
  }
}
