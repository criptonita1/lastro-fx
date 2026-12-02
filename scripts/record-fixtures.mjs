/**
 * Records public CoinGecko, GeckoTerminal, Frankfurter and Jupiter responses.
 * No API key. Jupiter calls omit `taker` (quote only). Safe to re-run.
 *
 * Usage: node scripts/record-fixtures.mjs
 */
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const instruments = JSON.parse(
  await readFile(path.join(root, "data/instruments.json"), "utf8"),
);

const CG = process.env.COINGECKO_BASE_URL ?? "https://api.coingecko.com/api/v3";
const GT = process.env.GECKOTERMINAL_BASE_URL ?? "https://api.geckoterminal.com/api/v2";
const FX = process.env.FRANKFURTER_BASE_URL ?? "https://api.frankfurter.app";
const JUP = process.env.JUPITER_BASE_URL ?? "https://api.jup.ag";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const CATEGORIES = {
  EUR: "eur-stablecoin",
  MXN: "mxn-stablecoin",
  GBP: "gbp-stablecoin",
  JPY: "jpy-stablecoin",
  TRY: "try-stablecoins",
  CHF: "chf-stablecoin",
  AUD: "aud-stablecoin",
  SGD: "sgd-stablecoin",
  IDR: "idr-stablecoin",
  KRW: "krw-stablecoin",
  CNY: "cny-stablecoin",
  RUB: "rub-stablecoin",
  AED: "aed-stablecoin",
  HKD: "hkd-stablecoin",
  ILS: "ils-stablecoin",
};

const FX_CODES = ["BRL", "EUR", "MXN", "GBP", "JPY", "TRY", "CHF", "AUD", "SGD", "IDR", "KRW", "CNY", "RUB"];

const UA = {
  accept: "application/json",
  "user-agent": "lastro-fx/0.1 (public-data recorder; CoinGecko hackathon)",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

async function get(url, headers = {}, attempt = 0) {
  const res = await fetch(url, { headers: { ...UA, ...headers } });
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    const wait = res.status === 429 ? 15000 * (attempt + 1) : 2000 * (attempt + 1);
    console.log(`  retry ${res.status} in ${wait}ms ${url.slice(0, 100)}`);
    await sleep(wait);
    return get(url, headers, attempt + 1);
  }
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { unparsed: text.slice(0, 400) };
  }
  return { status: res.status, body, fetchedAt: now(), url };
}

function slimCoin(d) {
  return {
    id: d.id,
    symbol: d.symbol,
    name: d.name,
    image: d.image ?? null,
    current_price: d.current_price ?? null,
    market_cap: d.market_cap ?? null,
    total_volume: d.total_volume ?? null,
    circulating_supply: d.circulating_supply ?? null,
    total_supply: d.total_supply ?? null,
    last_updated: d.last_updated ?? null,
    price_change_percentage_24h:
      d.price_change_percentage_24h_in_currency ?? d.price_change_percentage_24h ?? null,
  };
}

function fiatOfId(id, marketsByCategory, selfListed, also) {
  for (const [code, ids] of Object.entries(selfListed)) {
    if (ids.includes(id)) return code;
  }
  const extra = also.find((row) => row.cgId === id);
  if (extra) return extra.fiat;
  for (const [code, cat] of Object.entries(CATEGORIES)) {
    const coins = marketsByCategory[cat]?.coins ?? [];
    if (coins.some((c) => c.id === id)) return code;
  }
  return null;
}

console.log("categories");
const catRes = await get(`${CG}/coins/categories/list`);
if (catRes.status !== 200 || !Array.isArray(catRes.body)) {
  throw new Error(`categories ${catRes.status}`);
}
const categories = catRes.body;
const brlNameHits = categories.filter((c) =>
  /brl|brazilian/i.test(`${c.category_id} ${c.name}`),
);
const stableCategories = categories.filter((c) => /stablecoin/i.test(`${c.category_id} ${c.name}`));
console.log(`  ${categories.length} categories, brl-name hits: ${brlNameHits.length}`);

const marketsByCategory = {};
for (const [fiat, cat] of Object.entries(CATEGORIES)) {
  await sleep(1300);
  const url = `${CG}/coins/markets?vs_currency=usd&category=${encodeURIComponent(cat)}&order=market_cap_desc&per_page=250&page=1&sparkline=false&price_change_percentage=24h`;
  const res = await get(url);
  const coins = Array.isArray(res.body) ? res.body.map(slimCoin) : [];
  marketsByCategory[cat] = {
    fiat,
    fetchedAt: res.fetchedAt,
    url,
    httpStatus: res.status,
    coins,
  };
  console.log(`  ${cat} ${res.status} ${coins.length}`);
}

const selfIds = Object.values(instruments.selfListed).flat();
const alsoIds = instruments.also.map((r) => r.cgId);
const extraIds = [...new Set([...selfIds, ...alsoIds])];
await sleep(1300);
const brlUrl = `${CG}/coins/markets?vs_currency=usd&ids=${extraIds.join(",")}&per_page=250&sparkline=false&price_change_percentage=24h`;
const brlRes = await get(brlUrl);
const extraMarkets = Array.isArray(brlRes.body) ? brlRes.body.map(slimCoin) : [];
console.log(`extra markets ${brlRes.status} ${extraMarkets.length}`);

console.log("platforms from coin list");
await sleep(1300);
const listRes = await get(`${CG}/coins/list?include_platform=true`);
if (listRes.status !== 200 || !Array.isArray(listRes.body)) {
  throw new Error(`coin list ${listRes.status}`);
}
const wanted = new Set([
  ...Object.values(marketsByCategory).flatMap((m) => m.coins.map((c) => c.id)),
  ...extraIds,
]);
const platforms = {};
for (const coin of listRes.body) {
  if (!wanted.has(coin.id)) continue;
  platforms[coin.id] = {
    id: coin.id,
    symbol: coin.symbol,
    name: coin.name,
    platforms: coin.platforms ?? {},
  };
}
console.log(`  platforms for ${Object.keys(platforms).length} coins`);

await sleep(1300);
const usdcCg = await get(`${CG}/simple/price?ids=usd-coin&vs_currencies=usd`);
console.log("usdc cg", usdcCg.status, JSON.stringify(usdcCg.body));

console.log("fx");
const fxLatest = await get(`${FX}/latest?from=USD&to=${FX_CODES.join(",")}`);
const historyStart = "2026-10-15";
const historyEnd = now().slice(0, 10);
const fxHistory = await get(`${FX}/${historyStart}..${historyEnd}?from=USD&to=${FX_CODES.join(",")}`);
console.log("  latest", fxLatest.status, fxLatest.body?.date, "history", fxHistory.status);

const fxRates = fxLatest.body?.rates ?? {};

function roughVs(fiat, size, outAmount) {
  const perUsd = fxRates[fiat];
  if (!perUsd || !outAmount) return null;
  const exec = Number(outAmount) / 1e6 / size;
  const fair = 1 / perUsd;
  return exec / fair - 1;
}

const quoteJobs = [];

function pushJob(job) {
  if (!job.mint) return;
  if (quoteJobs.some((j) => j.mint === job.mint)) return;
  quoteJobs.push(job);
}

for (const [id, row] of Object.entries(platforms)) {
  const mint = row.platforms?.solana;
  if (!mint) continue;
  const fiat = fiatOfId(id, marketsByCategory, instruments.selfListed, instruments.also);
  if (!fiat) continue;
  pushJob({
    key: id,
    fiat,
    cgId: id,
    symbol: row.symbol?.toUpperCase() ?? id,
    name: row.name,
    mint,
    mintSource: "coingecko-platforms",
    kind: instruments.selfListed.BRL?.includes(id)
      ? "self-listed"
      : instruments.also.some((a) => a.cgId === id)
        ? "outside-category"
        : "category",
  });
}
for (const row of instruments.additionalMints) {
  pushJob({ ...row, key: `mint:${row.mint}`, kind: "additional-mint" });
}
for (const row of instruments.outsideCategory) {
  pushJob({ ...row, key: `mint:${row.mint}`, cgId: null, kind: "outside-category" });
}

console.log(`quote jobs ${quoteJobs.length}`);

const solMints = [...new Set([...quoteJobs.map((j) => j.mint), USDC])];
console.log("geckoterminal tokens", solMints.length);
const tokenByMint = {};
for (let i = 0; i < solMints.length; i += 25) {
  const chunk = solMints.slice(i, i + 25);
  const url = `${GT}/networks/solana/tokens/multi/${chunk.join(",")}`;
  const res = await get(url);
  const rows = res.body?.data ?? [];
  console.log(`  multi ${res.status} ${rows.length}`);
  for (const row of rows) {
    const a = row.attributes ?? {};
    tokenByMint[a.address] = {
      fetchedAt: res.fetchedAt,
      url,
      address: a.address,
      name: a.name ?? null,
      symbol: a.symbol ?? null,
      decimals: a.decimals ?? null,
      coingeckoCoinId: a.coingecko_coin_id ?? null,
      priceUsd: a.price_usd ?? null,
      totalSupplyRaw: a.total_supply ?? null,
      normalizedTotalSupply: a.normalized_total_supply ?? null,
      fdvUsd: a.fdv_usd ?? null,
      marketCapUsd: a.market_cap_usd ?? null,
      reserveUsd: a.total_reserve_in_usd ?? null,
      volumeH24Usd: a.volume_usd?.h24 ?? null,
    };
  }
  await sleep(400);
}

console.log("pools + ohlcv");
const pools = [];
const ohlcv = [];
for (const job of quoteJobs) {
  await sleep(400);
  const url = `${GT}/networks/solana/tokens/${job.mint}/pools?page=1`;
  const res = await get(url);
  const list = (res.body?.data ?? []).slice(0, 8).map((p) => {
    const a = p.attributes ?? {};
    return {
      address: a.address ?? null,
      name: a.name ?? null,
      dex: p.relationships?.dex?.data?.id ?? null,
      reserveUsd: a.reserve_in_usd ?? null,
      volumeH24Usd: a.volume_usd?.h24 ?? null,
      basePriceUsd: a.base_token_price_usd ?? null,
      quotePriceUsd: a.quote_token_price_usd ?? null,
      baseTokenId: p.relationships?.base_token?.data?.id ?? null,
      quoteTokenId: p.relationships?.quote_token?.data?.id ?? null,
      priceChangeH24: a.price_change_percentage?.h24 ?? null,
      createdAt: a.pool_created_at ?? null,
    };
  });
  pools.push({ mint: job.mint, fetchedAt: res.fetchedAt, url, httpStatus: res.status, pools: list });
  console.log(`  pools ${job.symbol} ${res.status} ${list.length}`);

  const top = [...list].sort((a, b) => Number(b.reserveUsd ?? 0) - Number(a.reserveUsd ?? 0))[0];
  if (!top?.address) continue;
  const baseIsMint = String(top.baseTokenId ?? "").endsWith(job.mint);
  const quoteIsMint = String(top.quoteTokenId ?? "").endsWith(job.mint);
  const tokenSide = quoteIsMint && !baseIsMint ? "quote" : "base";
  await sleep(400);
  const oUrl = `${GT}/networks/solana/pools/${top.address}/ohlcv/day?aggregate=1&limit=30&currency=usd&token=${tokenSide}`;
  const oRes = await get(oUrl);
  const candles = oRes.body?.data?.attributes?.ohlcv_list ?? [];
  ohlcv.push({
    mint: job.mint,
    pool: top.address,
    poolName: top.name,
    tokenSide,
    fetchedAt: oRes.fetchedAt,
    url: oUrl,
    httpStatus: oRes.status,
    candles,
  });
  console.log(`  ohlcv ${job.symbol} ${oRes.status} ${candles.length} side=${tokenSide}`);
}

console.log("other-chain supplies");
const chainMap = {
  ethereum: "eth",
  "polygon-pos": "polygon_pos",
  base: "base",
  celo: "celo",
  "arbitrum-one": "arbitrum",
};
const chainTargets = [];
const heroIds = new Set([
  ...selfIds,
  ...alsoIds,
  ...quoteJobs.map((j) => j.cgId).filter(Boolean),
]);
for (const id of heroIds) {
  const plats = platforms[id]?.platforms ?? {};
  for (const [cgNet, gtNet] of Object.entries(chainMap)) {
    const address = plats[cgNet];
    if (!address) continue;
    chainTargets.push({
      cgId: id,
      cgNetwork: cgNet,
      network: gtNet,
      address: address.toLowerCase(),
    });
  }
}
const chainSupplies = [];
const byNet = Map.groupBy(chainTargets, (t) => t.network);
for (const [network, rows] of byNet) {
  for (let i = 0; i < rows.length; i += 20) {
    const chunk = rows.slice(i, i + 20);
    await sleep(450);
    const url = `${GT}/networks/${network}/tokens/multi/${chunk.map((c) => c.address).join(",")}`;
    const res = await get(url);
    const found = new Map();
    for (const row of res.body?.data ?? []) {
      const a = row.attributes ?? {};
      if (a.address) found.set(String(a.address).toLowerCase(), a);
    }
    for (const target of chunk) {
      const a = found.get(target.address);
      chainSupplies.push({
        ...target,
        fetchedAt: res.fetchedAt,
        url,
        httpStatus: res.status,
        status: a ? "ok" : res.status === 200 ? "missing" : "error",
        decimals: a?.decimals ?? null,
        priceUsd: a?.price_usd ?? null,
        normalizedTotalSupply: a?.normalized_total_supply ?? null,
        reserveUsd: a?.total_reserve_in_usd ?? null,
      });
    }
    console.log(`  ${network} ${res.status} matched ${found.size}/${chunk.length}`);
  }
}

console.log("issuer pages");
const issuerPages = [];
for (const row of instruments.issuerPages) {
  let pages = [...row.pages];
  if (row.match === "nora-brazil-real" || row.match === "real-mxn") {
    await sleep(1300);
    const detail = await get(
      `${CG}/coins/${row.match}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`,
    );
    const home = detail.body?.links?.homepage?.find((h) => h);
    if (home) pages.push(home);
    issuerPages.push({
      match: row.match,
      issuer: row.issuer,
      coingeckoLinks: detail.status === 200 ? detail.body?.links ?? null : null,
      coingeckoStatus: detail.status,
      pages: [],
    });
  } else {
    issuerPages.push({ match: row.match, issuer: row.issuer, pages: [] });
  }
  const bucket = issuerPages[issuerPages.length - 1];
  for (const page of pages) {
    await sleep(250);
    let status = 0;
    try {
      const res = await fetch(page, {
        method: "GET",
        redirect: "follow",
        headers: { "user-agent": UA["user-agent"] },
      });
      status = res.status;
      await res.arrayBuffer();
    } catch (error) {
      status = 0;
      bucket.pages.push({ url: page, httpStatus: 0, error: String(error).slice(0, 180), checkedAt: now() });
      continue;
    }
    bucket.pages.push({ url: page, httpStatus: status, checkedAt: now() });
    console.log(`  ${status} ${page}`);
  }
}

function sizesFor(job) {
  const headline = [1000, 10000, 100000];
  const extra = [];
  const symbol = (job.symbol || "").toUpperCase();
  if (symbol === "BRS") extra.push(100, 5000, 15000, 20000, 30000, 40000, 55000);
  if (symbol === "MXNE") extra.push(5000, 20000, 40000, 60000);
  if (symbol === "EURC") extra.push(5000, 20000, 40000, 60000);
  if (job.kind === "additional-mint") extra.push(100, 500, 5000);
  if (job.fiat === "JPY") extra.push(1_000_000);
  return [...new Set([...headline, ...extra])].sort((a, b) => a - b);
}

console.log("jupiter quotes (no taker)");
const quotes = [];
let jupCount = 0;
for (const job of quoteJobs) {
  const token = tokenByMint[job.mint];
  const decimals = Number(token?.decimals);
  if (!Number.isInteger(decimals)) {
    quotes.push({
      key: job.key,
      mint: job.mint,
      symbol: job.symbol,
      fiat: job.fiat,
      size: null,
      decimals: null,
      httpStatus: 0,
      error: "GeckoTerminal did not return decimals; no quote was requested.",
      fetchedAt: now(),
    });
    console.log(`  skip ${job.symbol} no decimals`);
    continue;
  }
  const sizes = sizesFor(job);
  let stopLarger = false;
  for (const size of sizes) {
    if (stopLarger && size > 100000) continue;
    const amountRaw = BigInt(Math.round(size * 10 ** decimals)).toString();
    const url = `${JUP}/swap/v2/order?inputMint=${job.mint}&outputMint=${USDC}&amount=${amountRaw}`;
    if (url.includes("taker=")) throw new Error("taker must not be set");
    await sleep(jupCount === 0 ? 0 : 2150);
    jupCount += 1;
    const res = await get(url);
    const body = res.body && typeof res.body === "object" ? res.body : {};
    const transactionPresent = Boolean(body.transaction);
    const venues = Array.isArray(body.routePlan)
      ? body.routePlan.slice(0, 6).map((leg) => ({
          label: leg.swapInfo?.label ?? null,
          percent: leg.percent ?? null,
          ammKey: leg.swapInfo?.ammKey ?? null,
        }))
      : [];
    const entry = {
      key: job.key,
      mint: job.mint,
      symbol: token?.symbol || job.symbol,
      fiat: job.fiat,
      size,
      decimals,
      amountRaw,
      fetchedAt: res.fetchedAt,
      url,
      httpStatus: res.status,
      outAmount: body.outAmount ?? null,
      priceImpactPct: body.priceImpactPct ?? null,
      router: body.router ?? null,
      error: body.error ?? body.errorMessage ?? null,
      partialInAmount: body.info?.partialInAmount ?? null,
      partialOutAmount: body.info?.partialOutAmount ?? null,
      venues,
      transactionWasNull: body.transaction == null,
      transactionOmitted: transactionPresent,
    };
    quotes.push(entry);
    const vs = roughVs(job.fiat, size, body.outAmount);
    console.log(
      `  ${String(job.symbol).padEnd(6)} ${String(size).padStart(8)} ${res.status} vs=${vs === null ? "—" : (vs * 100).toFixed(2) + "%"} ${entry.error ?? entry.router ?? ""}`,
    );
    if (res.status !== 200 && size >= 10000) stopLarger = true;
  }
}

const recorded = {
  schema: "lastro-fx.recorded.v1",
  recordedAt: now(),
  note: "Recorded from public endpoints with no API key. Jupiter requests omit taker. Numbers in the UI are computed from this file or from a later live quote, never typed.",
  usdcMint: USDC,
  coingecko: {
    baseUrl: CG,
    categories: {
      fetchedAt: catRes.fetchedAt,
      url: catRes.url,
      total: categories.length,
      brlNameHits: brlNameHits.map((c) => ({ category_id: c.category_id, name: c.name })),
      stablecoinCategories: stableCategories.map((c) => ({
        category_id: c.category_id,
        name: c.name,
      })),
    },
    marketsByCategory,
    extraMarkets: {
      fetchedAt: brlRes.fetchedAt,
      url: brlUrl,
      httpStatus: brlRes.status,
      ids: extraIds,
      coins: extraMarkets,
    },
    platforms: {
      fetchedAt: listRes.fetchedAt,
      url: listRes.url,
      httpStatus: listRes.status,
      coins: platforms,
    },
    usdc: {
      fetchedAt: usdcCg.fetchedAt,
      url: usdcCg.url,
      httpStatus: usdcCg.status,
      body: usdcCg.body,
    },
  },
  frankfurter: {
    latest: fxLatest,
    history: { ...fxHistory, body: fxHistory.body },
  },
  geckoterminal: {
    baseUrl: GT,
    tokens: Object.values(tokenByMint),
    pools,
    ohlcv,
    chainSupplies,
  },
  jupiter: {
    baseUrl: JUP,
    outputMint: USDC,
    takerOmitted: true,
    quotes,
  },
  instruments,
  issuerPages,
  jobs: quoteJobs,
};

await mkdir(path.join(root, "fixtures"), { recursive: true });
const out = path.join(root, "fixtures/recorded.json");
await writeFile(out, `${JSON.stringify(recorded, null, 2)}\n`);
const info = await stat(out);
console.log(`wrote ${out} ${(info.size / 1024).toFixed(0)} KB quotes=${quotes.length}`);
