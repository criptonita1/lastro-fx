import { atlasWithLiveQuotes, getRecordedAtlas } from "./atlas";
import { primaryInstrument } from "./select";
import { jupiterQuote } from "./jupiter";
import type { Atlas, Instrument, RawQuote } from "./types";

function pickSizes(primary: Instrument): number[] {
  const sizes = [...new Set(primary.quotes.map((q) => q.size))].sort((a, b) => a - b);
  if (sizes.length <= 6) return sizes;
  const wanted = new Set(
    [1000, 10_000, 100_000, primary.absorption.fromSize, primary.absorption.toSize].filter(
      (s): s is number => typeof s === "number",
    ),
  );
  const picked = sizes.filter((s) => wanted.has(s));
  for (const size of sizes) {
    if (picked.length >= 6) break;
    if (!picked.includes(size)) picked.push(size);
  }
  return picked.sort((a, b) => a - b).slice(0, 6);
}

const TTL_MS = 10 * 60 * 1000;
const BUDGET_MS = 48_000;

type CacheEntry = { at: number; atlas: Atlas; mode: "live" | "partial"; errors: string[] };

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<{ atlas: Atlas; mode: "live" | "partial" | "recorded"; errors: string[] }>>();

function jobsFor(codes: string[]) {
  const atlas = getRecordedAtlas();
  const wanted = new Set(codes.map((c) => c.toUpperCase()));
  const jobs: {
    key: string;
    mint: string;
    symbol: string;
    fiat: string;
    size: number;
    decimals: number;
  }[] = [];
  for (const desk of atlas.currencies) {
    if (!wanted.has(desk.code)) continue;
    const primary = primaryInstrument(desk);
    if (!primary?.mint || primary.decimals === null) continue;
    for (const size of pickSizes(primary)) {
      jobs.push({
        key: primary.key,
        mint: primary.mint,
        symbol: primary.symbol,
        fiat: primary.fiat,
        size,
        decimals: primary.decimals,
      });
    }
  }
  return jobs;
}

export async function refreshDepth(codes: string[]): Promise<{
  atlas: Atlas;
  mode: "live" | "partial" | "recorded";
  errors: string[];
}> {
  const key = [...new Set(codes.map((c) => c.toUpperCase()))].sort().join(",");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return { atlas: hit.atlas, mode: hit.mode, errors: hit.errors };
  }
  const pending = inflight.get(key);
  if (pending) return pending;

  const promise = (async () => {
    const jobs = jobsFor(key ? key.split(",") : []);
    const live: RawQuote[] = [];
    const errors: string[] = [];
    const started = Date.now();
    for (const job of jobs) {
      if (Date.now() - started > BUDGET_MS) {
        errors.push("Stopped before every size: the keyless Jupiter budget for this request ran out.");
        break;
      }
      const quote = await jupiterQuote(job);
      if (quote.httpStatus === 200 && quote.outAmount) live.push(quote);
      else {
        if (quote.httpStatus !== 0) live.push(quote);
        else errors.push(`${job.symbol} ${job.size}: ${quote.error || "request failed"}`);
      }
    }
    if (!live.length) {
      return {
        atlas: getRecordedAtlas(),
        mode: "recorded" as const,
        errors: errors.length ? errors : ["Jupiter returned no quote."],
      };
    }
    const atlas = atlasWithLiveQuotes(live);
    const mode = errors.length ? ("partial" as const) : ("live" as const);
    cache.set(key, { at: Date.now(), atlas, mode, errors });
    return { atlas, mode, errors };
  })();

  inflight.set(key, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(key);
  }
}
