import type { StockConfig } from "./types";

/**
 * Parity stock universe.
 * RWA ids and xStock coin ids verified live against CoinGecko on 2026-12-02.
 * Solana mints verified in the Day-1 spike (spike/mints.json) and cross-checked
 * against CoinGecko issuer token platforms at runtime; the static mint below is
 * only a fallback if issuer discovery is unavailable.
 */
export const STOCKS: StockConfig[] = [
  { symbol: "NVDA", name: "Nvidia", rwaId: "nvidia", xstockSymbol: "NVDAx", xstockCoinId: "nvidia-xstock", xstockMint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", backpackSymbol: "NVDA", backpackMintFallback: "NVDAVuiB7hwd3m5Wa1JuHNovPaPG6BH1QNztbKFxNjv", assetType: "stock" },
  { symbol: "TSLA", name: "Tesla", rwaId: "tesla", xstockSymbol: "TSLAx", xstockCoinId: "tesla-xstock", xstockMint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB", backpackSymbol: "TSLA", backpackMintFallback: "TSLAqBbv4CNCnzWFeB7LmydAyEiNMJtve7DYKLpdK4S", assetType: "stock" },
  { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", rwaId: "spdr-s-p-500-etf-trust", xstockSymbol: "SPYx", xstockCoinId: "sp500-xstock", xstockMint: "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W", backpackSymbol: "SPY", backpackMintFallback: "SPYBo66VJPFjh1pXMb9Le53kDYWTK1zzYVDeVRWtsbi", assetType: "etf" },
  { symbol: "AAPL", name: "Apple", rwaId: "apple", xstockSymbol: "AAPLx", xstockCoinId: "apple-xstock", xstockMint: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", backpackSymbol: "AAPL", assetType: "stock" },
  { symbol: "MSFT", name: "Microsoft", rwaId: "microsoft", xstockSymbol: "MSFTx", xstockCoinId: "microsoft-xstock", xstockMint: "XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX", backpackSymbol: "MSFT", assetType: "stock" },
  { symbol: "AMZN", name: "Amazon", rwaId: "amazon", xstockSymbol: "AMZNx", xstockCoinId: "amazon-xstock", xstockMint: "Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg", backpackSymbol: "AMZN", assetType: "stock" },
  { symbol: "META", name: "Meta Platforms", rwaId: "meta-platforms", xstockSymbol: "METAx", xstockCoinId: "meta-xstock", xstockMint: "Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu", backpackSymbol: "META", assetType: "stock" },
  { symbol: "GOOGL", name: "Alphabet Class A", rwaId: "alphabet-class-a", xstockSymbol: "GOOGLx", xstockCoinId: "alphabet-xstock", xstockMint: "XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN", backpackSymbol: "GOOGL", assetType: "stock" },
  { symbol: "COIN", name: "Coinbase", rwaId: "coinbase", xstockSymbol: "COINx", xstockCoinId: "coinbase-xstock", xstockMint: "Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu", backpackSymbol: "COIN", assetType: "stock" },
  { symbol: "MSTR", name: "Strategy (MicroStrategy)", rwaId: "microstrategy", xstockSymbol: "MSTRx", xstockCoinId: "microstrategy-xstock", xstockMint: "XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ", backpackSymbol: "MSTR", assetType: "stock" },
  { symbol: "QQQ", name: "Invesco QQQ ETF", rwaId: "invesco-qqq-etf", xstockSymbol: "QQQx", xstockCoinId: "nasdaq-xstock", xstockMint: "Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ", backpackSymbol: "QQQ", assetType: "etf" },
];

export const STOCK_BY_SYMBOL = new Map(STOCKS.map((s) => [s.symbol, s]));

export const ISSUERS = {
  xstocks: { id: "xstocks-ecosystem", name: "xStocks (Backed)" },
  backpack: { id: "backpack-securities-ecosystem", name: "Backpack Securities" },
  ondo: { id: "ondo-tokenized-assets", name: "Ondo Finance" },
} as const;

export const DEX_NAMES: Record<string, string> = {
  "raydium-clmm": "Raydium CLMM",
  raydium: "Raydium",
  orca: "Orca",
  meteora: "Meteora",
  byreal: "Byreal",
  hadron: "Hadron",
  zerofi: "ZeroFi",
  "pancakeswap-v3-solana": "PancakeSwap v3",
  jupiter: "Jupiter",
  "pump-fun": "Pump.fun",
  pumpswap: "PumpSwap",
  lifinity: "Lifinity",
  fluxbeam: "FluxBeam",
  openbook: "OpenBook",
  phoenix: "Phoenix",
  stabble: "Stabble",
  saros: "Saros",
  "invariant": "Invariant",
  "crema-finance": "Crema",
  "goosefx": "GooseFX",
};

export function dexName(id: string): string {
  return DEX_NAMES[id] ?? id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
