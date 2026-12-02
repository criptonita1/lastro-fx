import { readFileSync } from "node:fs";
import path from "node:path";
import {
  absorbQuotes,
  aggregateAbsorption,
  deviationVsOfficial,
  executionUsdPerUnit,
  type AbsorptionPart,
} from "./analytics";
import { FIATS, USDC_MINT } from "./fiats";
import { num } from "./format";
import type {
  Atlas,
  ChainRow,
  CurrencyDesk,
  DerivedQuote,
  DeskCheck,
  Instrument,
  PegPoint,
  PoolRow,
  RawQuote,
  SlimCoin,
} from "./types";

type PlatformCoin = {
  id: string;
  symbol: string;
  name: string;
  platforms: Record<string, string>;
};

type TokenRow = {
  fetchedAt: string;
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  priceUsd: string | null;
  normalizedTotalSupply: string | null;
  fdvUsd: string | null;
  marketCapUsd: string | null;
  reserveUsd: string | null;
  volumeH24Usd: string | null;
};

type PoolBlock = {
  mint: string;
  pools: {
    address: string | null;
    name: string | null;
    dex: string | null;
    reserveUsd: string | null;
    volumeH24Usd: string | null;
    basePriceUsd: string | null;
    quotePriceUsd: string | null;
  }[];
};

type OhlcvBlock = {
  mint: string;
  pool: string;
  candles: number[][];
};

type ChainSupply = {
  cgId: string;
  network: string;
  address: string;
  fetchedAt: string;
  status: string;
  priceUsd: string | null;
  normalizedTotalSupply: string | null;
};

type IssuerPage = {
  match: string;
  issuer: string;
  pages: { url: string; httpStatus: number; checkedAt: string }[];
};

type Job = {
  key: string;
  fiat: string;
  cgId?: string | null;
  symbol: string;
  name: string;
  mint: string;
  mintSource: string;
  sourceNote?: string;
  kind: string;
};

type MarketBlock = {
  fiat: string;
  fetchedAt: string;
  httpStatus: number;
  coins: SlimCoin[];
};

export type RecordedFile = {
  schema: string;
  recordedAt: string;
  usdcMint: string;
  coingecko: {
    categories: {
      fetchedAt: string;
      total: number;
      brlNameHits: { category_id: string; name: string }[];
      stablecoinCategories: { category_id: string; name: string }[];
    };
    marketsByCategory: Record<string, MarketBlock>;
    extraMarkets: { coins: SlimCoin[] };
    platforms: { coins: Record<string, PlatformCoin> };
    usdc: { fetchedAt: string; httpStatus: number; body: { "usd-coin"?: { usd?: number } } | null };
  };
  frankfurter: {
    latest: {
      fetchedAt: string;
      status: number;
      body: { date?: string; rates?: Record<string, number> } | null;
    };
    history: {
      fetchedAt: string;
      body: { rates?: Record<string, Record<string, number>> } | null;
    };
  };
  geckoterminal: {
    tokens: TokenRow[];
    pools: PoolBlock[];
    ohlcv: OhlcvBlock[];
    chainSupplies: ChainSupply[];
  };
  jupiter: { quotes: RawQuote[] };
  instruments: {
    selfListed: Record<string, string[]>;
    also: { fiat: string; cgId: string; reason: string }[];
  };
  issuerPages: IssuerPage[];
  jobs: Job[];
};

const FX_SOURCE = "ECB reference rates, USD base, via Frankfurter";

function coinIndex(recorded: RecordedFile): Map<string, SlimCoin> {
  const map = new Map<string, SlimCoin>();
  for (const block of Object.values(recorded.coingecko.marketsByCategory)) {
    for (const coin of block.coins) map.set(coin.id, coin);
  }
  for (const coin of recorded.coingecko.extraMarkets.coins) map.set(coin.id, coin);
  return map;
}

function categoryIds(recorded: RecordedFile): Set<string> {
  const ids = new Set<string>();
  for (const block of Object.values(recorded.coingecko.marketsByCategory)) {
    for (const coin of block.coins) ids.add(coin.id);
  }
  return ids;
}

function deriveQuote(
  quote: RawQuote,
  fiatPerUsd: number | null,
  usdcUsd: number,
  usdcDecimals: number,
): DerivedQuote | null {
  if (quote.size === null || !(quote.size > 0)) return null;
  const outRaw = quote.outAmount ?? null;
  const outAtoms = outRaw !== null ? num(outRaw) : null;
  const outUsdc =
    outAtoms !== null ? outAtoms / 10 ** usdcDecimals : null;
  const ok = quote.httpStatus === 200 && outUsdc !== null && outUsdc > 0;
  const exec = ok && outUsdc !== null ? executionUsdPerUnit(outUsdc, usdcUsd, quote.size) : null;
  const vs =
    exec !== null && fiatPerUsd !== null && fiatPerUsd > 0
      ? deviationVsOfficial(exec, fiatPerUsd)
      : null;
  const partialRaw = quote.partialInAmount ? num(quote.partialInAmount) : null;
  const partialInFiat =
    partialRaw !== null && quote.decimals !== null ? partialRaw / 10 ** quote.decimals : null;
  return {
    size: quote.size,
    amountRaw: quote.amountRaw ?? null,
    fetchedAt: quote.fetchedAt,
    httpStatus: quote.httpStatus,
    ok,
    outAmountRaw: outRaw,
    outUsdc,
    execUsdPerUnit: exec,
    vsOfficial: vs,
    priceImpact: num(quote.priceImpactPct ?? null),
    router: quote.router ?? null,
    error: quote.error ?? null,
    partialInFiat,
    venues: (quote.venues ?? []).map((v) => ({ label: v.label, percent: num(v.percent) })),
    source: quote.source ?? "recorded",
    transactionWasNull: quote.transactionWasNull !== false,
  };
}

function rateOn(
  day: string,
  code: string,
  history: Record<string, Record<string, number>>,
  latestDate: string | null,
  latestRate: number | null,
): { rate: number; carried: boolean } | null {
  const direct = history[day]?.[code];
  if (direct) return { rate: direct, carried: false };
  const prior = Object.keys(history)
    .filter((d) => d <= day && history[d]?.[code])
    .sort();
  const last = prior[prior.length - 1];
  if (last) return { rate: history[last][code], carried: true };
  if (latestRate && latestDate && latestDate <= day) return { rate: latestRate, carried: true };
  return null;
}

function pegSeries(
  candles: number[][],
  code: string,
  history: Record<string, Record<string, number>>,
  latestDate: string | null,
  latestRate: number | null,
): PegPoint[] {
  const byDay = new Map<string, { ts: number; close: number }>();
  for (const candle of candles) {
    if (!Array.isArray(candle) || candle.length < 5) continue;
    const ts = candle[0] > 1e12 ? candle[0] : candle[0] * 1000;
    const close = candle[4];
    if (!Number.isFinite(ts) || !Number.isFinite(close)) continue;
    const date = new Date(ts).toISOString().slice(0, 10);
    const prev = byDay.get(date);
    if (!prev || ts >= prev.ts) byDay.set(date, { ts, close });
  }
  return [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, row]) => {
      const fx = rateOn(date, code, history, latestDate, latestRate);
      const deviation =
        fx && fx.rate > 0 ? deviationVsOfficial(row.close, fx.rate) : null;
      return {
        date,
        tokenUsd: row.close,
        fxFiatPerUsd: fx?.rate ?? null,
        fxCarried: fx?.carried ?? false,
        deviation,
      };
    });
}

function poolsFor(mint: string | null, blocks: PoolBlock[]): PoolRow[] {
  if (!mint) return [];
  const block = blocks.find((b) => b.mint === mint);
  if (!block) return [];
  return block.pools
    .map((p) => ({
      address: p.address,
      name: p.name,
      dex: p.dex,
      reserveUsd: num(p.reserveUsd),
      volumeH24Usd: num(p.volumeH24Usd),
      basePriceUsd: num(p.basePriceUsd),
      quotePriceUsd: num(p.quotePriceUsd),
    }))
    .sort((a, b) => (b.reserveUsd ?? -1) - (a.reserveUsd ?? -1));
}

function checksFor(input: {
  inCategory: boolean;
  categoryId: string | null;
  mint: string | null;
  cgPlatformMint: string | null;
  onchainPrice: number | null;
  quotes: DerivedQuote[];
  issuer: IssuerPage | undefined;
  kind: string;
}): DeskCheck[] {
  const headline =
    input.quotes.find((q) => q.size === 1000 && q.ok) ??
    input.quotes.find((q) => q.ok) ??
    input.quotes.find((q) => q.size === 1000) ??
    null;
  const mintMatches =
    input.mint !== null && input.cgPlatformMint !== null && input.mint === input.cgPlatformMint;
  const pageOk = (input.issuer?.pages ?? []).some((p) => p.httpStatus >= 200 && p.httpStatus < 400);
  return [
    {
      id: "category",
      label: "In the CoinGecko category response",
      pass: input.inCategory,
      detail: input.inCategory
        ? `Present in ${input.categoryId}.`
        : input.kind === "self-listed"
          ? "Self-listed. CoinGecko has no BRL stablecoin category."
          : "Not in the category market response recorded for this fiat.",
    },
    {
      id: "cg-mint",
      label: "Solana mint matches the CoinGecko platform map",
      pass: mintMatches,
      detail: input.cgPlatformMint
        ? mintMatches
          ? input.cgPlatformMint
          : `CoinGecko lists ${input.cgPlatformMint}. This row is ${input.mint ?? "not a Solana mint"}.`
        : "The CoinGecko coin record has no solana platform.",
    },
    {
      id: "onchain-price",
      label: "GeckoTerminal returned a USD price",
      pass: input.onchainPrice !== null,
      detail: input.onchainPrice === null ? "No price_usd on the token payload." : "price_usd is present.",
    },
    {
      id: "route",
      label: "Jupiter quoted a sell with no taker",
      pass: Boolean(headline?.ok),
      detail: headline
        ? headline.ok
          ? `${headline.size.toLocaleString("en-US")} units · HTTP ${headline.httpStatus}`
          : `HTTP ${headline.httpStatus}${headline.error ? ` · ${headline.error}` : ""}`
        : "No quote was recorded.",
    },
    {
      id: "band",
      label: "That quote is inside 1% of the ECB rate",
      pass: Boolean(headline?.ok && headline.vsOfficial !== null && headline.vsOfficial > -0.01),
      detail:
        headline?.vsOfficial === null || headline?.vsOfficial === undefined
          ? "No official-rate deviation for the quote."
          : "Compared with execution USDC value, not with the router's own mid.",
    },
    {
      id: "issuer-page",
      label: "An issuer page answered HTTP 2xx when recorded",
      pass: pageOk,
      detail: pageOk
        ? "The link is the issuer's page, not a reserve audit by this desk."
        : "No 2xx issuer page was recorded for this coin.",
    },
  ];
}

type Seed = {
  key: string;
  fiat: string;
  cgId: string | null;
  symbol: string;
  name: string;
  mint: string | null;
  mintSource: string;
  sourceNote: string | null;
  kind: string;
  inCategory: boolean;
};

function seedsFrom(recorded: RecordedFile, coins: Map<string, SlimCoin>, inCategory: Set<string>): Seed[] {
  const seeds: Seed[] = [];
  const seen = new Set<string>();
  const push = (seed: Seed) => {
    if (seen.has(seed.key)) return;
    seen.add(seed.key);
    seeds.push(seed);
  };

  for (const [cat, block] of Object.entries(recorded.coingecko.marketsByCategory)) {
    const meta = FIATS.find((f) => f.categoryId === cat);
    if (!meta) continue;
    for (const coin of block.coins) {
      const mint = recorded.coingecko.platforms.coins[coin.id]?.platforms?.solana || null;
      push({
        key: coin.id,
        fiat: meta.code,
        cgId: coin.id,
        symbol: coin.symbol.toUpperCase(),
        name: coin.name,
        mint,
        mintSource: mint ? "coingecko-platforms" : "none",
        sourceNote: null,
        kind: "category",
        inCategory: true,
      });
    }
  }

  for (const [fiat, ids] of Object.entries(recorded.instruments.selfListed)) {
    for (const id of ids) {
      const coin = coins.get(id);
      const platform = recorded.coingecko.platforms.coins[id];
      const mint = platform?.platforms?.solana || null;
      push({
        key: id,
        fiat,
        cgId: id,
        symbol: (coin?.symbol ?? platform?.symbol ?? id).toUpperCase(),
        name: coin?.name ?? platform?.name ?? id,
        mint,
        mintSource: mint ? "coingecko-platforms" : "none",
        sourceNote: null,
        kind: "self-listed",
        inCategory: inCategory.has(id),
      });
    }
  }

  for (const row of recorded.instruments.also) {
    const coin = coins.get(row.cgId);
    const platform = recorded.coingecko.platforms.coins[row.cgId];
    const mint = platform?.platforms?.solana || null;
    push({
      key: row.cgId,
      fiat: row.fiat,
      cgId: row.cgId,
      symbol: (coin?.symbol ?? platform?.symbol ?? row.cgId).toUpperCase(),
      name: coin?.name ?? platform?.name ?? row.cgId,
      mint,
      mintSource: mint ? "coingecko-platforms" : "none",
      sourceNote: row.reason,
      kind: "outside-category",
      inCategory: inCategory.has(row.cgId),
    });
  }

  for (const job of recorded.jobs) {
    if (job.kind !== "additional-mint" && job.kind !== "outside-category") continue;
    if (job.cgId && job.kind !== "additional-mint" && seen.has(job.cgId)) continue;
    push({
      key: job.key,
      fiat: job.fiat,
      cgId: job.cgId ?? null,
      symbol: job.symbol.toUpperCase(),
      name: job.name,
      mint: job.mint,
      mintSource: job.mintSource,
      sourceNote: job.sourceNote ?? null,
      kind: job.kind,
      inCategory: job.cgId ? inCategory.has(job.cgId) : false,
    });
  }

  return seeds;
}

function gapText(
  code: string,
  instruments: Instrument[],
  categoryId: string | null,
  categoryCount: number | null,
  totalCategories: number,
  brlHits: number,
): string | null {
  if (code === "BRL") {
    return `CoinGecko's category list had ${totalCategories.toLocaleString("en-US")} entries and ${brlHits} whose id or name contains “brl” or “brazilian”. There is no BRL stablecoin category. This desk self-lists CoinGecko coin records that name a real peg, and labels every one of them as self-listed.`;
  }
  const outside = instruments.filter((i) => !i.inCategory);
  if (!outside.length || !categoryId) return null;
  const names = outside.map((i) => i.symbol).join(", ");
  return `${names} ${outside.length === 1 ? "is" : "are"} not in the ${categoryId} response (${categoryCount ?? 0} coins). The row stays on the desk because a Solana mint was on the coin record or on the cited registry, and it is marked outside the category.`;
}

export function buildAtlas(recorded: RecordedFile, liveQuotes: RawQuote[] = []): Atlas {
  const coins = coinIndex(recorded);
  const inCategory = categoryIds(recorded);
  const tokens = new Map(recorded.geckoterminal.tokens.map((t) => [t.address, t]));
  const usdcToken = tokens.get(recorded.usdcMint || USDC_MINT);
  const usdcDecimals = Number.isInteger(usdcToken?.decimals) ? Number(usdcToken?.decimals) : 6;
  const cgUsdc = num(recorded.coingecko.usdc.body?.["usd-coin"]?.usd);
  const gtUsdc = num(usdcToken?.priceUsd);
  const usdcPrice = cgUsdc ?? gtUsdc ?? 1;
  const usdcAssumed = cgUsdc === null && gtUsdc === null;
  const usdcSource = cgUsdc !== null ? "coingecko simple/price usd-coin" : gtUsdc !== null ? "geckoterminal USDC mint" : "assumed 1 because neither source returned a price";

  const latest = recorded.frankfurter.latest.body;
  const history = recorded.frankfurter.history.body?.rates ?? {};
  const fxDate = latest?.date ?? null;
  const rates = latest?.rates ?? {};

  const quotePool = new Map<string, RawQuote>();
  for (const quote of recorded.jupiter.quotes) {
    if (quote.size === null) continue;
    quotePool.set(`${quote.key}:${quote.size}`, { ...quote, source: quote.source ?? "recorded" });
  }
  const liveMints = new Set<string>();
  for (const quote of liveQuotes) {
    if (quote.size === null) continue;
    quotePool.set(`${quote.key}:${quote.size}`, { ...quote, source: "live" });
    liveMints.add(quote.mint);
  }

  const seeds = seedsFrom(recorded, coins, inCategory);
  const byFiat = new Map<string, Seed[]>();
  for (const seed of seeds) {
    const list = byFiat.get(seed.fiat) ?? [];
    list.push(seed);
    byFiat.set(seed.fiat, list);
  }

  const currencies: CurrencyDesk[] = [];
  const emptyCategories: Atlas["emptyCategories"] = [];

  for (const meta of FIATS) {
    const block = meta.categoryId ? recorded.coingecko.marketsByCategory[meta.categoryId] : null;
    const group = byFiat.get(meta.code) ?? [];
    if (!group.length) {
      if (meta.categoryId) {
        emptyCategories.push({
          code: meta.code,
          categoryId: meta.categoryId,
          httpStatus: block?.httpStatus ?? null,
        });
      }
      continue;
    }

    const fiatPerUsd = num(rates[meta.code]);
    const fx =
      fiatPerUsd && fiatPerUsd > 0 && fxDate
        ? {
            fiatPerUsd,
            usdPerFiat: 1 / fiatPerUsd,
            fxDate,
            fetchedAt: recorded.frankfurter.latest.fetchedAt,
          }
        : null;

    const instruments: Instrument[] = group.map((seed) => {
      const coin = seed.cgId ? coins.get(seed.cgId) ?? null : null;
      const token = seed.mint ? tokens.get(seed.mint) : undefined;
      const pools = poolsFor(seed.mint, recorded.geckoterminal.pools);
      const poolReserve = pools.reduce((sum, p) => sum + (p.reserveUsd ?? 0), 0);
      const poolReserveUsd = pools.some((p) => p.reserveUsd !== null)
        ? poolReserve
        : num(token?.reserveUsd);
      const rawQuotes = [...quotePool.values()].filter((q) => q.key === seed.key);
      const quotes = rawQuotes
        .map((q) => deriveQuote(q, fiatPerUsd, usdcPrice, usdcDecimals))
        .filter((q): q is DerivedQuote => q !== null)
        .sort((a, b) => a.size - b.size);
      const absorption = fx
        ? absorbQuotes(quotes.map((q) => ({ size: q.size, ok: q.ok, vsOfficial: q.vsOfficial })))
        : {
            kind: "no-fx" as const,
            size: null,
            fromSize: null,
            toSize: null,
            smallestSize: quotes[0]?.size ?? null,
            smallestDeviation: null,
          };
      const candles = recorded.geckoterminal.ohlcv.find((o) => o.mint === seed.mint)?.candles ?? [];
      const issuer = recorded.issuerPages.find((p) => p.match === seed.cgId);
      const cgPlatformMint = seed.cgId
        ? recorded.coingecko.platforms.coins[seed.cgId]?.platforms?.solana || null
        : null;
      return {
        key: seed.key,
        fiat: seed.fiat,
        symbol: token?.symbol || seed.symbol.toUpperCase(),
        name: token?.name || seed.name,
        cgId: seed.cgId,
        kind: seed.kind,
        inCategory: seed.inCategory,
        mint: seed.mint,
        mintSource: seed.mintSource,
        sourceNote: seed.sourceNote,
        decimals: token?.decimals ?? null,
        cg: coin
          ? {
              priceUsd: num(coin.current_price),
              marketCapUsd: num(coin.market_cap),
              volumeUsd: num(coin.total_volume),
              circulating: num(coin.circulating_supply),
              updatedAt: coin.last_updated,
              change24h: num(coin.price_change_percentage_24h),
            }
          : null,
        onchain: token
          ? {
              priceUsd: num(token.priceUsd),
              supply: num(token.normalizedTotalSupply),
              fdvUsd: num(token.fdvUsd),
              marketCapUsd: num(token.marketCapUsd),
              reserveUsd: num(token.reserveUsd),
              volumeH24Usd: num(token.volumeH24Usd),
              fetchedAt: token.fetchedAt,
            }
          : null,
        pools,
        poolReserveUsd,
        peg: pegSeries(candles, seed.fiat, history, fxDate, fiatPerUsd),
        quotes,
        absorption,
        issuer: issuer
          ? {
              name: issuer.issuer,
              pages: issuer.pages ?? [],
            }
          : null,
        checks: checksFor({
          inCategory: seed.inCategory,
          categoryId: meta.categoryId,
          mint: seed.mint,
          cgPlatformMint,
          onchainPrice: num(token?.priceUsd),
          quotes,
          issuer,
          kind: seed.kind,
        }),
      };
    });

    const mcapIds = new Set<string>();
    let globalMarketCapUsd = 0;
    let anyMcap = false;
    for (const instrument of instruments) {
      if (!instrument.cgId || mcapIds.has(instrument.cgId)) continue;
      mcapIds.add(instrument.cgId);
      if (instrument.cg?.marketCapUsd !== null && instrument.cg?.marketCapUsd !== undefined) {
        globalMarketCapUsd += instrument.cg.marketCapUsd;
        anyMcap = true;
      }
    }

    let solanaReserveUsd = 0;
    let anyReserve = false;
    for (const instrument of instruments) {
      if (instrument.poolReserveUsd !== null) {
        solanaReserveUsd += instrument.poolReserveUsd;
        anyReserve = true;
      }
    }

    const parts: AbsorptionPart[] = instruments
      .filter((i) => i.mint)
      .map((i) => ({
        key: i.key,
        symbol: i.kind === "additional-mint" ? `${i.symbol} legacy` : i.symbol,
        mint: i.mint,
        kind: i.absorption.kind,
        size: i.absorption.size,
      }));
    const absorption = aggregateAbsorption(parts, fx?.usdPerFiat ?? null);

    const primary =
      [...instruments].filter((i) => i.mint).sort((a, b) => (b.poolReserveUsd ?? -1) - (a.poolReserveUsd ?? -1))[0] ??
      null;

    const chains: ChainRow[] = [];
    for (const instrument of instruments) {
      if (instrument.mint && instrument.onchain) {
        const supply = instrument.onchain.supply;
        const price = instrument.onchain.priceUsd;
        chains.push({
          network: "solana",
          address: instrument.mint,
          status: "ok",
          supply,
          priceUsd: price,
          notionalUsd: supply !== null && price !== null ? supply * price : null,
          fetchedAt: instrument.onchain.fetchedAt,
          symbol: instrument.symbol,
        });
      }
      if (!instrument.cgId) continue;
      for (const row of recorded.geckoterminal.chainSupplies.filter((c) => c.cgId === instrument.cgId)) {
        const supply = num(row.normalizedTotalSupply);
        const price = num(row.priceUsd);
        chains.push({
          network: row.network,
          address: row.address,
          status: row.status,
          supply,
          priceUsd: price,
          notionalUsd: supply !== null && price !== null ? supply * price : null,
          fetchedAt: row.fetchedAt,
          symbol: instrument.symbol,
        });
      }
    }

    currencies.push({
      code: meta.code,
      name: meta.name,
      unit: meta.unit,
      categoryId: meta.categoryId,
      categoryCount: block ? block.coins.length : null,
      categoryStatus: block?.httpStatus ?? null,
      selfListed: meta.code === "BRL",
      gap: gapText(
        meta.code,
        instruments,
        meta.categoryId,
        block ? block.coins.length : null,
        recorded.coingecko.categories.total,
        recorded.coingecko.categories.brlNameHits.length,
      ),
      fx,
      instruments,
      globalMarketCapUsd: anyMcap ? globalMarketCapUsd : null,
      solanaReserveUsd: anyReserve ? solanaReserveUsd : null,
      absorption,
      primaryKey: primary?.key ?? null,
      chains,
    });
  }

  currencies.sort((a, b) => (b.solanaReserveUsd ?? -1) - (a.solanaReserveUsd ?? -1));

  return {
    schema: "lastro-fx.atlas.v1",
    recordedAt: recorded.recordedAt,
    generatedFrom: liveMints.size ? "mixed" : "recorded",
    attribution: "Data by CoinGecko API",
    totalCategories: recorded.coingecko.categories.total,
    brlNameHits: recorded.coingecko.categories.brlNameHits,
    stablecoinCategories: recorded.coingecko.categories.stablecoinCategories,
    coingeckoFetchedAt: recorded.coingecko.categories.fetchedAt,
    fxDate,
    fxFetchedAt: recorded.frankfurter.latest.fetchedAt,
    fxSource: FX_SOURCE,
    usdc: {
      mint: recorded.usdcMint || USDC_MINT,
      decimals: usdcDecimals,
      decimalsSource: usdcToken?.decimals != null ? "geckoterminal" : "assumed-6",
      priceUsd: usdcPrice,
      assumed: usdcAssumed,
      source: usdcSource,
      fetchedAt: cgUsdc !== null ? recorded.coingecko.usdc.fetchedAt : usdcToken?.fetchedAt ?? null,
    },
    currencies,
    emptyCategories,
    liveMints: [...liveMints],
  };
}

let recordedFile: RecordedFile | null = null;
let recordedAtlas: Atlas | null = null;

export function readRecorded(): RecordedFile {
  if (!recordedFile) {
    const file = path.join(process.cwd(), "fixtures/recorded.json");
    recordedFile = JSON.parse(readFileSync(file, "utf8")) as RecordedFile;
  }
  return recordedFile;
}

export function getRecordedAtlas(): Atlas {
  if (!recordedAtlas) recordedAtlas = buildAtlas(readRecorded());
  return recordedAtlas;
}

export function atlasWithLiveQuotes(liveQuotes: RawQuote[]): Atlas {
  return buildAtlas(readRecorded(), liveQuotes);
}
