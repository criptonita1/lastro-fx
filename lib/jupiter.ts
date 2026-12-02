import { USDC_MINT } from "./fiats";
import type { RawQuote } from "./types";

const GAP_MS = 2_100;

let tail: Promise<unknown> = Promise.resolve();
let lastAt = 0;

type QuoteRequest = {
  key: string;
  mint: string;
  symbol: string;
  fiat: string;
  size: number;
  decimals: number;
};

function schedule<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(async () => {
    const wait = Math.max(0, GAP_MS - (Date.now() - lastAt));
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastAt = Date.now();
    return task();
  });
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function jupiterQuote(request: QuoteRequest): Promise<RawQuote> {
  return schedule(async () => {
    const amountRaw = BigInt(Math.round(request.size * 10 ** request.decimals)).toString();
    const base = process.env.JUPITER_BASE_URL?.replace(/\/$/, "") || "https://api.jup.ag";
    const url = `${base}/swap/v2/order?inputMint=${request.mint}&outputMint=${USDC_MINT}&amount=${amountRaw}`;
    if (url.includes("taker=")) throw new Error("Jupiter quote must not include taker");
    const headers: Record<string, string> = { accept: "application/json" };
    if (process.env.JUPITER_API_KEY) headers["x-api-key"] = process.env.JUPITER_API_KEY;
    const started = new Date().toISOString();
    try {
      const res = await fetch(url, { headers, cache: "no-store" });
      const body = (await res.json()) as Record<string, unknown>;
      const routePlan = Array.isArray(body.routePlan) ? body.routePlan : [];
      const info = (body.info ?? null) as { partialInAmount?: string; partialOutAmount?: string } | null;
      return {
        key: request.key,
        mint: request.mint,
        symbol: request.symbol,
        fiat: request.fiat,
        size: request.size,
        decimals: request.decimals,
        amountRaw,
        fetchedAt: started,
        url,
        httpStatus: res.status,
        outAmount: typeof body.outAmount === "string" ? body.outAmount : null,
        priceImpactPct:
          typeof body.priceImpactPct === "string" || typeof body.priceImpactPct === "number"
            ? body.priceImpactPct
            : null,
        router: typeof body.router === "string" ? body.router : null,
        error: typeof body.error === "string" ? body.error : typeof body.errorMessage === "string" ? body.errorMessage : null,
        partialInAmount: info?.partialInAmount ?? null,
        partialOutAmount: info?.partialOutAmount ?? null,
        venues: routePlan.slice(0, 6).map((leg) => {
          const row = leg as { percent?: number; swapInfo?: { label?: string } };
          return { label: row.swapInfo?.label ?? null, percent: row.percent ?? null };
        }),
        transactionWasNull: body.transaction == null,
        transactionOmitted: Boolean(body.transaction),
        source: "live",
      };
    } catch (error) {
      return {
        key: request.key,
        mint: request.mint,
        symbol: request.symbol,
        fiat: request.fiat,
        size: request.size,
        decimals: request.decimals,
        amountRaw,
        fetchedAt: started,
        url,
        httpStatus: 0,
        error: error instanceof Error ? error.message : "Jupiter request failed",
        transactionWasNull: true,
        source: "live",
      };
    }
  });
}

export const JUPITER_GAP_MS = GAP_MS;
