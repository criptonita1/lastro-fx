import { PEG_THRESHOLD } from "./fiats";
import { formatFiat } from "./format";

export type AbsorbKind = "none" | "below" | "crossed" | "above" | "no-fx";

export type QuoteInput = {
  size: number;
  ok: boolean;
  vsOfficial: number | null;
};

export type TokenAbsorption = {
  kind: AbsorbKind;
  size: number | null;
  fromSize: number | null;
  toSize: number | null;
  smallestSize: number | null;
  smallestDeviation: number | null;
};

export type AbsorptionPart = {
  key: string;
  symbol: string;
  mint: string | null;
  kind: AbsorbKind;
  size: number | null;
};

export type CurrencyAbsorption = {
  kind: AbsorbKind;
  size: number | null;
  atLeast: boolean;
  usd: number | null;
  parts: AbsorptionPart[];
};

/** Execution price versus the ECB USD value of one fiat unit. Negative means the seller receives less. */
export function deviationVsOfficial(execUsdPerUnit: number, fiatPerUsd: number): number {
  if (!(fiatPerUsd > 0) || !Number.isFinite(execUsdPerUnit)) {
    throw new Error("deviationVsOfficial requires a positive FX rate and a finite execution price");
  }
  const fairUsd = 1 / fiatPerUsd;
  return execUsdPerUnit / fairUsd - 1;
}

export function executionUsdPerUnit(outUsdc: number, usdcUsd: number, sizeFiat: number): number {
  if (!(sizeFiat > 0) || !(usdcUsd > 0)) {
    throw new Error("executionUsdPerUnit requires positive size and USDC price");
  }
  return (outUsdc * usdcUsd) / sizeFiat;
}

/**
 * Largest sell that still clears strictly better than 1% through the official rate.
 * The cross between two quotes is a straight line in size. Failed quotes are ignored,
 * so a later "insufficient liquidity" does not invent a price.
 */
export function absorbQuotes(points: QuoteInput[]): TokenAbsorption {
  const sorted = points.filter((p) => p.size > 0).slice().sort((a, b) => a.size - b.size);
  const ok = sorted.filter((p) => p.ok && p.vsOfficial !== null);
  if (!ok.length) {
    return {
      kind: "none",
      size: null,
      fromSize: null,
      toSize: null,
      smallestSize: null,
      smallestDeviation: null,
    };
  }
  const smallest = ok[0];
  if (smallest.vsOfficial! <= PEG_THRESHOLD) {
    return {
      kind: "below",
      size: 0,
      fromSize: smallest.size,
      toSize: null,
      smallestSize: smallest.size,
      smallestDeviation: smallest.vsOfficial,
    };
  }
  for (let i = 1; i < ok.length; i += 1) {
    const prev = ok[i - 1];
    const cur = ok[i];
    if (prev.vsOfficial! > PEG_THRESHOLD && cur.vsOfficial! <= PEG_THRESHOLD) {
      const hole = sorted.some((p) => !p.ok && p.size > prev.size && p.size < cur.size);
      if (hole) {
        return {
          kind: "above",
          size: prev.size,
          fromSize: prev.size,
          toSize: cur.size,
          smallestSize: smallest.size,
          smallestDeviation: smallest.vsOfficial,
        };
      }
      const span = cur.vsOfficial! - prev.vsOfficial!;
      const t = span === 0 ? 0 : (PEG_THRESHOLD - prev.vsOfficial!) / span;
      const size = prev.size + t * (cur.size - prev.size);
      return {
        kind: "crossed",
        size,
        fromSize: prev.size,
        toSize: cur.size,
        smallestSize: smallest.size,
        smallestDeviation: smallest.vsOfficial,
      };
    }
  }
  const last = ok[ok.length - 1];
  return {
    kind: "above",
    size: last.size,
    fromSize: last.size,
    toSize: null,
    smallestSize: smallest.size,
    smallestDeviation: smallest.vsOfficial,
  };
}

export function aggregateAbsorption(
  parts: AbsorptionPart[],
  usdPerFiat: number | null,
): CurrencyAbsorption {
  const usable = parts.filter((p) => p.kind !== "none");
  if (!usable.length) {
    return { kind: "none", size: null, atLeast: false, usd: null, parts };
  }
  if (usable.every((p) => p.kind === "no-fx")) {
    return { kind: "no-fx", size: null, atLeast: false, usd: null, parts };
  }
  const priced = usable.filter((p) => p.kind !== "no-fx");
  let size = 0;
  let atLeast = false;
  let allBelow = true;
  for (const part of priced) {
    if (part.kind === "below") continue;
    allBelow = false;
    if (part.kind === "above") atLeast = true;
    size += part.size ?? 0;
  }
  if (allBelow) {
    return { kind: "below", size: 0, atLeast: false, usd: 0, parts };
  }
  const usd = usdPerFiat !== null && usdPerFiat > 0 ? size * usdPerFiat : null;
  return {
    kind: atLeast ? "above" : "crossed",
    size,
    atLeast,
    usd,
    parts,
  };
}

export function absorptionSentence(code: string, absorption: CurrencyAbsorption): string {
  if (absorption.kind === "none" || absorption.size === null) {
    return `No successful Jupiter quote for ${code}, so the size inside the −1% band is not computed.`;
  }
  if (absorption.kind === "no-fx") {
    return `The Frankfurter payload has no ECB rate for ${code}, so the −1% band is not computed.`;
  }
  if (absorption.kind === "below") {
    return `Every probed ${code} sell on Solana already clears 1% or more through the ECB rate. Capacity inside the band is 0.`;
  }
  const amount = formatFiat(code, absorption.size, absorption.size >= 100 ? 0 : 2);
  if (absorption.kind === "above" || absorption.atLeast) {
    return `At least ${amount} ${code}, summed across listed mints, still clears inside 1% of the ECB rate. A larger probe did not cross the band, or did not return a route.`;
  }
  return `${amount} ${code}, summed across listed mints, is where a sell reaches 1% through the ECB rate. The cross is a straight line between the two surrounding Jupiter quotes.`;
}

export function quoteAt(points: { size: number; ok: boolean }[], size: number) {
  return points.find((p) => p.size === size) ?? null;
}
