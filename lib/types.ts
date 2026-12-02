import type { AbsorbKind, CurrencyAbsorption, TokenAbsorption } from "./analytics";

export type SlimCoin = {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  current_price: number | null;
  market_cap: number | null;
  total_volume: number | null;
  circulating_supply: number | null;
  total_supply: number | null;
  last_updated: string | null;
  price_change_percentage_24h: number | null;
};

export type RawQuote = {
  key: string;
  mint: string;
  symbol: string;
  fiat: string;
  size: number | null;
  decimals: number | null;
  amountRaw?: string;
  fetchedAt: string;
  url?: string;
  httpStatus: number;
  outAmount?: string | null;
  priceImpactPct?: string | number | null;
  router?: string | null;
  error?: string | null;
  partialInAmount?: string | null;
  partialOutAmount?: string | null;
  venues?: { label: string | null; percent: number | null; ammKey?: string | null }[];
  transactionWasNull?: boolean;
  transactionOmitted?: boolean;
  source?: "recorded" | "live";
};

export type DerivedQuote = {
  size: number;
  amountRaw: string | null;
  fetchedAt: string;
  httpStatus: number;
  ok: boolean;
  outAmountRaw: string | null;
  outUsdc: number | null;
  execUsdPerUnit: number | null;
  vsOfficial: number | null;
  priceImpact: number | null;
  router: string | null;
  error: string | null;
  partialInFiat: number | null;
  venues: { label: string | null; percent: number | null }[];
  source: "recorded" | "live";
  transactionWasNull: boolean;
};

export type PoolRow = {
  address: string | null;
  name: string | null;
  dex: string | null;
  reserveUsd: number | null;
  volumeH24Usd: number | null;
  basePriceUsd: number | null;
  quotePriceUsd: number | null;
};

export type PegPoint = {
  date: string;
  tokenUsd: number;
  fxFiatPerUsd: number | null;
  fxCarried: boolean;
  deviation: number | null;
};

export type ChainRow = {
  network: string;
  address: string;
  status: string;
  supply: number | null;
  priceUsd: number | null;
  notionalUsd: number | null;
  fetchedAt: string | null;
  symbol: string;
};

export type DeskCheck = {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
};

export type IssuerNote = {
  name: string;
  pages: { url: string; httpStatus: number; checkedAt: string }[];
} | null;

export type Instrument = {
  key: string;
  fiat: string;
  symbol: string;
  name: string;
  cgId: string | null;
  kind: string;
  inCategory: boolean;
  mint: string | null;
  mintSource: string;
  sourceNote: string | null;
  decimals: number | null;
  cg: {
    priceUsd: number | null;
    marketCapUsd: number | null;
    volumeUsd: number | null;
    circulating: number | null;
    updatedAt: string | null;
    change24h: number | null;
  } | null;
  onchain: {
    priceUsd: number | null;
    supply: number | null;
    fdvUsd: number | null;
    marketCapUsd: number | null;
    reserveUsd: number | null;
    volumeH24Usd: number | null;
    fetchedAt: string | null;
  } | null;
  pools: PoolRow[];
  poolReserveUsd: number | null;
  peg: PegPoint[];
  quotes: DerivedQuote[];
  absorption: TokenAbsorption;
  checks: DeskCheck[];
  issuer: IssuerNote;
};

export type CurrencyDesk = {
  code: string;
  name: string;
  unit: string;
  categoryId: string | null;
  categoryCount: number | null;
  categoryStatus: number | null;
  selfListed: boolean;
  gap: string | null;
  fx: {
    fiatPerUsd: number;
    usdPerFiat: number;
    fxDate: string;
    fetchedAt: string;
  } | null;
  instruments: Instrument[];
  globalMarketCapUsd: number | null;
  solanaReserveUsd: number | null;
  absorption: CurrencyAbsorption;
  primaryKey: string | null;
  chains: ChainRow[];
};

export type Atlas = {
  schema: "lastro-fx.atlas.v1";
  recordedAt: string;
  generatedFrom: "recorded" | "mixed";
  attribution: "Data by CoinGecko API";
  totalCategories: number;
  brlNameHits: { category_id: string; name: string }[];
  stablecoinCategories: { category_id: string; name: string }[];
  coingeckoFetchedAt: string;
  fxDate: string | null;
  fxFetchedAt: string | null;
  fxSource: string;
  usdc: {
    mint: string;
    decimals: number;
    decimalsSource: string;
    priceUsd: number;
    assumed: boolean;
    source: string;
    fetchedAt: string | null;
  };
  currencies: CurrencyDesk[];
  emptyCategories: { code: string; categoryId: string; httpStatus: number | null }[];
  liveMints: string[];
};

export type { AbsorbKind };
