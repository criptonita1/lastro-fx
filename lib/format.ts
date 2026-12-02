import { FIAT_BY_CODE } from "./fiats";

export function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function formatStamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  return match ? `${match[1]} ${match[2]} UTC` : iso;
}

export function formatPct(fraction: number | null, digits = 2): string {
  if (fraction === null || !Number.isFinite(fraction)) return "—";
  const pct = fraction * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(digits)}%`;
}

export function formatBps(fraction: number | null): string {
  if (fraction === null || !Number.isFinite(fraction)) return "—";
  const bps = fraction * 10_000;
  const sign = bps > 0 ? "+" : "";
  return `${sign}${bps.toFixed(0)} bps`;
}

export function formatCompact(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(digits)}k`;
  if (abs >= 1_000) return `${sign}${abs.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (abs >= 1) return `${sign}${abs.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return `${sign}${abs.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
}

export function formatUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 10_000) return `$${formatCompact(value)}`;
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: abs >= 100 ? 0 : 2,
  });
}

export function formatFiat(code: string, value: number | null, digits?: number): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const unit = FIAT_BY_CODE[code]?.unit ?? `${code} `;
  const abs = Math.abs(value);
  const d = digits ?? (abs >= 100 ? 0 : 2);
  const body =
    abs >= 1_000_000
      ? formatCompact(value, 2).replace("-", "")
      : abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${value < 0 ? "-" : ""}${unit}${body}`;
}

export function shortMint(mint: string | null): string {
  if (!mint) return "—";
  if (mint.length <= 12) return mint;
  return `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

export function dexLabel(dex: string | null): string {
  if (!dex) return "—";
  return dex.replace(/^solana_/, "").replaceAll("-", " ");
}
