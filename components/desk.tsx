"use client";

import { useEffect, useMemo, useState } from "react";
import { absorptionSentence } from "@/lib/analytics";
import { primaryInstrument } from "@/lib/select";
import { DepthChart, PegChart, Race, seriesColor, SupplyBars } from "@/components/charts";
import { dexLabel, formatBps, formatCompact, formatFiat, formatPct, formatStamp, formatUsd, shortMint } from "@/lib/format";
import type { Atlas, CurrencyDesk, Instrument } from "@/lib/types";

type Phase = "recorded" | "live" | "partial" | "kept";

function findDesk(atlas: Atlas, code: string): CurrencyDesk | undefined {
  return atlas.currencies.find((c) => c.code === code);
}

function headlineAmount(desk: CurrencyDesk): string {
  if (desk.absorption.kind === "below") return formatFiat(desk.code, 0);
  if (desk.absorption.size === null) return "—";
  const prefix = desk.absorption.atLeast ? "≥ " : "";
  return prefix + formatFiat(desk.code, desk.absorption.size);
}

export function Desk({
  initial,
  view,
  code,
}: {
  initial: Atlas;
  view: "home" | "desk";
  code?: string;
}) {
  const [atlas, setAtlas] = useState(initial);
  const [phase, setPhase] = useState<Phase>("recorded");
  const [errors, setErrors] = useState<string[]>([]);
  const [picked, setPicked] = useState(code ?? "BRL");
  const [mintKey, setMintKey] = useState<string | null>(null);

  const refreshCodes = view === "home" ? "BRL,EUR,MXN" : code ?? "BRL";

  useEffect(() => {
    let cancel = false;
    fetch(`/api/depth?codes=${refreshCodes}`)
      .then((res) => res.json())
      .then((body: { atlas?: Atlas; mode?: Phase; errors?: string[] }) => {
        if (cancel || !body.atlas) return;
        setAtlas(body.atlas);
        setPhase(body.mode === "live" || body.mode === "partial" ? body.mode : "kept");
        setErrors(body.errors ?? []);
      })
      .catch(() => {
        if (!cancel) setPhase("kept");
      });
    return () => {
      cancel = true;
    };
  }, [refreshCodes]);

  const active = findDesk(atlas, view === "desk" && code ? code : picked) ?? atlas.currencies[0];
  const instrument = useMemo(() => {
    if (!active) return null;
    return active.instruments.find((i) => i.key === mintKey) ?? primaryInstrument(active);
  }, [active, mintKey]);

  if (!active) return <p className="empty">No currency was built from the recorded payloads.</p>;

  return (
    <div>
      <Banner atlas={atlas} phase={phase} errors={errors} />
      {view === "home" ? <Home atlas={atlas} onPick={(next) => { setPicked(next); setMintKey(null); }} /> : null}
      <CurrencyBlock
        atlas={atlas}
        desk={active}
        instrument={instrument}
        onMint={setMintKey}
        showSwitcher={view === "home"}
        onPick={(next) => { setPicked(next); setMintKey(null); }}
      />
      {view === "home" ? <Index atlas={atlas} /> : <Detail atlas={atlas} desk={active} instrument={instrument} />}
    </div>
  );
}

function Banner({ atlas, phase, errors }: { atlas: Atlas; phase: Phase; errors: string[] }) {
  const live = phase === "live" || phase === "partial" || atlas.generatedFrom === "mixed";
  const cls = phase === "live" ? "banner live" : phase === "partial" ? "banner partial" : "banner";
  return (
    <div className={cls} role="status">
      {live
        ? `Primary-mint Jupiter quotes were refreshed live. CoinGecko rows are the recorded public response from ${formatStamp(atlas.coingeckoFetchedAt)}.`
        : `Recorded public responses from ${formatStamp(atlas.recordedAt)}. No CoinGecko key is set on this process, so those rows are not refetched on each view. ${phase === "kept" ? "A live Jupiter refresh did not return." : ""}`}
      {errors.length ? ` ${errors[0]}.` : ""}
      <div>Data by CoinGecko API.</div>
    </div>
  );
}

function Home({ atlas, onPick }: { atlas: Atlas; onPick: (code: string) => void }) {
  const brl = findDesk(atlas, "BRL");
  const eur = findDesk(atlas, "EUR");
  const ratio =
    brl && eur && brl.absorption.usd && eur.absorption.usd && brl.absorption.usd > 0
      ? eur.absorption.usd / brl.absorption.usd
      : null;
  return (
    <>
      <section className="hero">
        <div>
          <p className="kicker">Inside the −1% band · Solana</p>
          <h1>What the book can actually take.</h1>
          <p className="lede">
            {brl && eur
              ? `Listed BRL on Solana absorbs ${headlineAmount(brl)} before a sell is 1% through the ECB rate. Listed EUR absorbs ${headlineAmount(eur)}.`
              : brl
                ? absorptionSentence("BRL", brl.absorption)
                : "BRL is missing from this payload."}
          </p>
          {ratio !== null ? (
            <p className="note">
              In USD terms the euro book inside the band is {ratio.toFixed(1)}× the real. Both sides use the ECB fix of {atlas.fxDate} and mark USDC at {atlas.usdc.priceUsd.toFixed(6)}
              {atlas.usdc.assumed ? " (assumed)" : ` (${atlas.usdc.source})`}. The cross is a straight line between the two surrounding Jupiter quotes.
            </p>
          ) : brl?.absorption.kind === "below" ? (
            <p className="note">
              BRL capacity inside the band is zero on this probe. {eur ? `EUR is ${headlineAmount(eur)}.` : ""}
            </p>
          ) : null}
          <p className="note">
            ECB fix {atlas.fxDate ?? "—"} via Frankfurter, fetched {formatStamp(atlas.fxFetchedAt)}. This is not the Central Bank of Brazil PTAX. Mints are quoted separately and added; shared USDC pools mean the sum is an upper bound on selling them at once.
          </p>
        </div>
        <div className="pair">
          {brl ? <HeroCard desk={brl} /> : null}
          {eur ? <HeroCard desk={eur} /> : null}
        </div>
      </section>
      {brl?.gap ? (
        <aside className="gapbox">
          <p className="kicker">CoinGecko category gap</p>
          <p>{brl.gap}</p>
        </aside>
      ) : null}
      <section className="section">
        <div className="section-head">
          <div>
            <h2>Capacity, in dollars</h2>
            <p>Sum of per-mint sells that still clear inside 1% of the ECB rate, marked to USD with that fix. Hatched bars did not cross −1% inside the probe. Ordered by Solana pool reserves.</p>
          </div>
        </div>
        <Race
          rows={atlas.currencies.map((desk) => ({
            code: desk.code,
            name: desk.name,
            usd: desk.absorption.usd,
            atLeast: desk.absorption.atLeast,
            kind: desk.absorption.kind,
            detail:
              desk.absorption.kind === "no-fx"
                ? "no ECB rate"
                : desk.absorption.kind === "none"
                  ? "no route"
                  : `${desk.absorption.atLeast ? "≥ " : ""}${formatUsd(desk.absorption.usd)}`,
          }))}
        />
        <div className="tabs" style={{ marginTop: 12 }}>
          {atlas.currencies.map((desk) => (
            <button key={desk.code} className="tab" type="button" onClick={() => onPick(desk.code)}>
              {desk.code}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

function HeroCard({ desk }: { desk: CurrencyDesk }) {
  return (
    <article>
      <div className="code">{desk.code} · {desk.selfListed ? "self-listed" : desk.categoryId}</div>
      <div className="figure" aria-live="polite">
        <b>{headlineAmount(desk)}</b>
        <span>{desk.absorption.atLeast ? "at least this much still inside −1%" : "before execution is 1% through the ECB rate"}</span>
        <span>
          CoinGecko global cap {formatUsd(desk.globalMarketCapUsd)} · Solana pool reserves {formatUsd(desk.solanaReserveUsd)}
        </span>
      </div>
      <div className="parts">
        {desk.absorption.parts.map((part) => (
          <span key={part.key} className="part">
            {part.symbol} {part.kind === "none" ? "no quote" : part.kind === "below" ? "already through" : part.kind === "above" ? `≥ ${formatCompact(part.size)}` : formatCompact(part.size)}
          </span>
        ))}
      </div>
    </article>
  );
}

function CurrencyBlock({
  atlas,
  desk,
  instrument,
  onMint,
  showSwitcher,
  onPick,
}: {
  atlas: Atlas;
  desk: CurrencyDesk;
  instrument: Instrument | null;
  onMint: (key: string) => void;
  showSwitcher: boolean;
  onPick: (code: string) => void;
}) {
  const minted = desk.instruments.filter((item) => item.mint);
  const series = minted
    .filter((item) => item.quotes.some((q) => q.ok && q.vsOfficial !== null))
    .map((item) => ({
      symbol: item.kind === "additional-mint" ? `${item.symbol} legacy` : item.symbol,
      color: seriesColor(minted.indexOf(item)),
      points: item.quotes.filter((q) => q.ok && q.vsOfficial !== null).map((q) => ({ size: q.size, vs: q.vsOfficial as number })),
      fails: item.quotes.filter((q) => !q.ok).map((q) => q.size),
    }));
  return (
    <section className="section">
      <div className="section-head">
        <div>
          <p className="kicker">{desk.name}{desk.selfListed ? " · not a CoinGecko category" : ` · ${desk.categoryId}`}</p>
          <h2>Cost to sell the local stable</h2>
          <p>
            Jupiter <span className="mono">GET /swap/v2/order</span> with no taker, so the response has no transaction. The line is execution versus the ECB rate, after marking USDC at {atlas.usdc.priceUsd.toFixed(6)}. Router price impact is the separate number in each tile.
          </p>
        </div>
        {showSwitcher ? (
          <div className="tabs">
            {atlas.currencies.slice(0, 8).map((item) => (
              <button key={item.code} className="tab" type="button" aria-pressed={item.code === desk.code} onClick={() => onPick(item.code)}>
                {item.code}
              </button>
            ))}
          </div>
        ) : (
          <a href={`/card/${desk.code.toLowerCase()}`}>Tear sheet</a>
        )}
      </div>
      {desk.gap && !showSwitcher ? <aside className="gapbox"><p>{desk.gap}</p></aside> : null}
      <div className="panel">
        <DepthChart series={series} label={`Depth of ${desk.code} stables versus the ECB rate`} />
        <div className="tabs" style={{ padding: "0 8px" }}>
          {minted.map((item, index) => (
            <button key={item.key} className="mint" type="button" aria-pressed={item.key === instrument?.key} onClick={() => onMint(item.key)}>
              <i style={{ background: seriesColor(index), display: "inline-block", width: 8, height: 8, borderRadius: 99, marginRight: 6 }} />
              {item.symbol} {shortMint(item.mint)}
            </button>
          ))}
        </div>
        <div className="tiles">
          {[1000, 10_000, 100_000].map((size) => {
            const quote = instrument?.quotes.find((q) => q.size === size) ?? null;
            return (
              <article key={size} className="tile">
                <div className="sz">Sell {size.toLocaleString("en-US")} {instrument?.symbol ?? desk.code}</div>
                <strong className={quote?.vsOfficial !== null && quote?.vsOfficial !== undefined && quote.vsOfficial <= -0.01 ? "bad" : ""}>
                  {quote?.ok ? formatUsd(quote.outUsdc !== null && atlas.usdc.priceUsd ? quote.outUsdc * atlas.usdc.priceUsd : null) : "no route"}
                </strong>
                <p>{quote?.ok ? `${formatBps(quote.vsOfficial)} vs ECB · impact ${formatBps(quote.priceImpact)}` : quote?.error || "Not quoted"}</p>
                <p>
                  {quote?.router ? `${quote.router}` : ""}
                  {quote?.venues[0]?.label ? ` · ${quote.venues.map((v) => v.label).filter(Boolean).join(", ")}` : ""}
                  {quote ? ` · ${quote.source === "live" ? "live" : "recorded"} ${formatStamp(quote.fetchedAt)}` : ""}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Index({ atlas }: { atlas: Atlas }) {
  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>The book</h2>
          <p>Global market cap is CoinGecko, counted once per coin. Solana reserves are the sum of GeckoTerminal pool reserves. The 10k print is the deepest Solana mint.</p>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Currency</th>
              <th>Category</th>
              <th>Coins</th>
              <th>Solana pools</th>
              <th>Global cap</th>
              <th>10k vs ECB</th>
              <th>Inside −1%</th>
            </tr>
          </thead>
          <tbody>
            {atlas.currencies.map((desk) => {
              const primary = primaryInstrument(desk);
              const ten = primary?.quotes.find((q) => q.size === 10_000);
              return (
                <tr key={desk.code}>
                  <td><a href={`/fx/${desk.code.toLowerCase()}`}>{desk.code}</a> <span className="note">{desk.name}</span></td>
                  <td>{desk.selfListed ? <span className="pill warn">self-listed</span> : desk.categoryId}</td>
                  <td>{desk.instruments.length}</td>
                  <td>{formatUsd(desk.solanaReserveUsd)}</td>
                  <td>{formatUsd(desk.globalMarketCapUsd)}</td>
                  <td className={ten?.vsOfficial !== null && ten?.vsOfficial !== undefined && ten.vsOfficial <= -0.01 ? "bad" : ""}>
                    {ten?.ok ? formatBps(ten.vsOfficial) : "—"}
                  </td>
                  <td>{headlineAmount(desk)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {atlas.emptyCategories.length ? (
        <p className="note">
          CoinGecko categories that returned no coins in this recording: {atlas.emptyCategories.map((c) => c.categoryId).join(", ")}.
        </p>
      ) : null}
    </section>
  );
}

function Detail({
  atlas,
  desk,
  instrument,
}: {
  atlas: Atlas;
  desk: CurrencyDesk;
  instrument: Instrument | null;
}) {
  const byNetwork = new Map<string, number>();
  for (const row of desk.chains) {
    if (row.notionalUsd === null) continue;
    byNetwork.set(row.network, (byNetwork.get(row.network) ?? 0) + row.notionalUsd);
  }
  const bars = [...byNetwork.entries()]
    .map(([network, notionalUsd]) => ({ network, notionalUsd }))
    .sort((a, b) => b.notionalUsd - a.notionalUsd);
  return (
    <>
      <section className="section split">
        <div>
          <h2>Supply by chain</h2>
          <p className="note">GeckoTerminal <span className="mono">normalized_total_supply</span> × its USD price. That is mint supply, not circulating supply, so issuer inventory is included. Chains without a price are listed and not added to the bars.</p>
          <SupplyBars rows={bars} />
        </div>
        <div>
          <h2>Observable checks</h2>
          <p className="note">Six facts this desk can see. They are not a reserve score.</p>
          <ul className="checks">
            {(instrument?.checks ?? []).map((check) => (
              <li key={check.id} className="check">
                <span className={check.pass ? "ok" : "warn"}>{check.pass ? "●" : "○"}</span>
                <div>
                  <b>{check.label}</b>
                  <span>{check.detail}</span>
                </div>
              </li>
            ))}
          </ul>
          {instrument?.issuer?.pages.length ? (
            <p className="note">
              {instrument.issuer.name}:{" "}
              {instrument.issuer.pages.map((page, index) => (
                <span key={page.url}>
                  {index ? " · " : ""}
                  <a href={page.url} target="_blank" rel="noreferrer">
                    {page.url.replace(/^https?:\/\//, "")} (HTTP {page.httpStatus})
                  </a>
                </span>
              ))}
            </p>
          ) : null}
        </div>
      </section>
      <section className="section">
        <div className="section-head">
          <div>
            <h2>Peg versus the ECB fix</h2>
            <p>On-chain daily close from the deepest pool, in USD, against Frankfurter&apos;s ECB series. A carried fix is the previous business day, used for weekends.</p>
          </div>
        </div>
        <div className="panel">
          <PegChart points={instrument?.peg ?? []} />
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Date</th><th>Token USD</th><th>ECB fiat per USD</th><th>Deviation</th><th>Fix</th></tr>
            </thead>
            <tbody>
              {(instrument?.peg ?? []).slice(-12).map((point) => (
                <tr key={point.date}>
                  <td>{point.date}</td>
                  <td>{point.tokenUsd.toFixed(4)}</td>
                  <td>{point.fxFiatPerUsd?.toLocaleString("en-US") ?? "—"}</td>
                  <td className={point.deviation !== null && point.deviation <= -0.01 ? "bad" : ""}>{formatPct(point.deviation)}</td>
                  <td>{point.fxCarried ? "carried" : "same day"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="section">
        <h2>Pools</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Pool</th><th>Dex</th><th>Reserve</th><th>Volume 24h</th><th>Mint</th></tr>
            </thead>
            <tbody>
              {desk.instruments.flatMap((item) => item.pools.map((pool) => (
                <tr key={`${item.key}-${pool.address}`}>
                  <td className="wrap">{pool.name ?? shortMint(pool.address)} <span className="note">{item.symbol}</span></td>
                  <td>{dexLabel(pool.dex)}</td>
                  <td>{formatUsd(pool.reserveUsd)}</td>
                  <td>{formatUsd(pool.volumeH24Usd)}</td>
                  <td className="mono">{shortMint(item.mint)}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
        {!desk.instruments.some((item) => item.pools.length) ? <p className="empty">GeckoTerminal returned no pools for these mints.</p> : null}
      </section>
      <section className="section">
        <h2>Mints</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Token</th><th>Kind</th><th>CoinGecko cap</th><th>This mint</th><th>On-chain price</th><th>Inside −1%</th></tr>
            </thead>
            <tbody>
              {desk.instruments.map((item) => (
                <tr key={item.key}>
                  <td className="wrap">
                    <b>{item.symbol}</b> {item.name}
                    <div className="note">{item.mint ?? "no Solana mint"} · {item.mintSource}</div>
                    {item.sourceNote ? <div className="note">{item.sourceNote}</div> : null}
                  </td>
                  <td>{item.inCategory ? "in category" : item.kind}</td>
                  <td>{formatUsd(item.cg?.marketCapUsd ?? null)}<div className="note">{item.cg?.updatedAt ? formatStamp(item.cg.updatedAt) : ""}</div></td>
                  <td>{item.onchain?.supply !== null && item.onchain?.supply !== undefined ? formatCompact(item.onchain.supply) : "—"}</td>
                  <td>{formatUsd(item.onchain?.priceUsd ?? item.cg?.priceUsd ?? null)}</td>
                  <td>{item.absorption.kind === "crossed" ? formatFiat(desk.code, item.absorption.size) : item.absorption.kind}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Chain lookup</th><th>Token</th><th>Supply</th><th>Price</th><th>Notional</th><th>Status</th></tr>
            </thead>
            <tbody>
              {desk.chains.map((row) => (
                <tr key={`${row.network}-${row.address}-${row.symbol}`}>
                  <td>{row.network}</td>
                  <td>{row.symbol}</td>
                  <td>{formatCompact(row.supply)}</td>
                  <td>{formatUsd(row.priceUsd)}</td>
                  <td>{formatUsd(row.notionalUsd)}</td>
                  <td>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">USDC decimals: {atlas.usdc.decimals} ({atlas.usdc.decimalsSource}). {atlas.attribution}.</p>
      </section>
    </>
  );
}
