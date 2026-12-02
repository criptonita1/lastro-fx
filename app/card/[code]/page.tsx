import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DepthChart } from "@/components/charts";
import { absorptionSentence } from "@/lib/analytics";
import { getRecordedAtlas } from "@/lib/atlas";
import { deskByCode, primaryInstrument } from "@/lib/select";
import { formatBps, formatStamp, formatUsd } from "@/lib/format";

export function generateStaticParams() {
  return getRecordedAtlas().currencies.map((desk) => ({ code: desk.code.toLowerCase() }));
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  return { title: `${code.toUpperCase()} tear sheet` };
}

export default async function CardPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const atlas = getRecordedAtlas();
  const desk = deskByCode(atlas.currencies, code);
  if (!desk) notFound();
  const primary = primaryInstrument(desk);
  const ten = primary?.quotes.find((q) => q.size === 10_000);
  const series = desk.instruments
    .filter((item) => item.quotes.some((q) => q.ok && q.vsOfficial !== null))
    .map((item) => ({
      symbol: item.symbol,
      points: item.quotes.filter((q) => q.ok && q.vsOfficial !== null).map((q) => ({ size: q.size, vs: q.vsOfficial as number })),
      fails: item.quotes.filter((q) => !q.ok).map((q) => q.size),
    }));
  const amount =
    desk.absorption.size === null
      ? "—"
      : `${desk.absorption.atLeast ? "≥ " : ""}${desk.absorption.size.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${desk.code}`;
  return (
    <article className="card-sheet">
      <div className="sheet-top">
        <span>Lastro FX · Solana</span>
        <span>{formatStamp(atlas.recordedAt)}</span>
      </div>
      <p className="kicker">{desk.name}</p>
      <h1>{amount}</h1>
      <p className="lede">{absorptionSentence(desk.code, desk.absorption)}</p>
      <p className="note">
        Sell 10,000 {primary?.symbol ?? desk.code}: {ten?.ok ? `${formatUsd(ten.outUsdc)} · ${formatBps(ten.vsOfficial)} vs ECB` : "no route"}.
        ECB fix {atlas.fxDate}. USDC {formatUsd(atlas.usdc.priceUsd)}.
      </p>
      <DepthChart series={series} label={`${desk.code} depth`} />
      <p className="note">
        Data by CoinGecko API. Computed from Jupiter quotes with no taker. Not a simultaneous print if mints share a USDC pool.{" "}
        <a href={`/fx/${desk.code.toLowerCase()}`}>Open the desk</a>
      </p>
    </article>
  );
}
