import { formatPct } from "@/lib/format";

const COLORS = ["#e0a45a", "#8eb7c9", "#e07a5f", "#b7d7a8", "#d7c4f2", "#f3d7a1"];

export function seriesColor(index: number): string {
  return COLORS[index % COLORS.length];
}

type DepthPoint = { size: number; vs: number };
type DepthSeries = { symbol: string; points: DepthPoint[]; fails: number[]; color?: string };

export function DepthChart({ series, label }: { series: DepthSeries[]; label: string }) {
  const width = 760;
  const height = 340;
  const pad = { l: 58, r: 18, t: 18, b: 36 };
  const points = series.flatMap((s) => s.points);
  if (!points.length) {
    return <p className="empty">No successful Jupiter quote to plot.</p>;
  }
  const sizes = points.map((p) => p.size);
  const minSize = Math.min(...sizes);
  const maxSize = Math.max(...sizes, minSize * 1.01);
  const vs = points.map((p) => p.vs);
  const minY = Math.min(-0.02, ...vs, -0.01);
  const maxY = Math.max(0.004, ...vs, 0);
  const xOf = (size: number) => {
    const span = Math.log(maxSize) - Math.log(minSize);
    const t = span === 0 ? 0.5 : (Math.log(size) - Math.log(minSize)) / span;
    return pad.l + t * (width - pad.l - pad.r);
  };
  const yOf = (value: number) => {
    const t = (value - minY) / (maxY - minY || 1);
    return pad.t + (1 - t) * (height - pad.t - pad.b);
  };
  const yTicks = [0, -0.01, -0.02, -0.05, -0.1, -0.2, -0.5].filter((v) => v <= maxY + 0.001 && v >= minY - 0.001);
  const xTicks = [...new Set(sizes)].sort((a, b) => a - b).filter((_, i, arr) => arr.length <= 6 || i % Math.ceil(arr.length / 6) === 0);

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        <rect x={pad.l} y={pad.t} width={width - pad.l - pad.r} height={height - pad.t - pad.b} className="plot" />
        {yTicks.map((tick) => (
          <g key={tick}>
            <line x1={pad.l} x2={width - pad.r} y1={yOf(tick)} y2={yOf(tick)} className={tick === -0.01 ? "band" : "grid"} />
            <text x={pad.l - 8} y={yOf(tick) + 4} className="tick" textAnchor="end">
              {formatPct(tick, tick === 0 ? 0 : 0)}
            </text>
          </g>
        ))}
        <text x={width - pad.r} y={yOf(-0.01) - 6} className="band-label" textAnchor="end">
          −1% vs ECB
        </text>
        {series.map((item, index) => {
          const color = item.color ?? seriesColor(index);
          const ordered = item.points.slice().sort((a, b) => a.size - b.size);
          const d = ordered.map((p, i) => `${i === 0 ? "M" : "L"} ${xOf(p.size).toFixed(1)} ${yOf(p.vs).toFixed(1)}`).join(" ");
          return (
            <g key={item.symbol}>
              <path d={d} fill="none" stroke={color} strokeWidth={2.4} />
              {ordered.map((p) => (
                <circle key={p.size} cx={xOf(p.size)} cy={yOf(p.vs)} r={p.size === 1000 || p.size === 10000 || p.size === 100000 ? 4.5 : 3} fill={color} />
              ))}
              {item.fails.map((size) => (
                <text key={size} x={xOf(Math.min(Math.max(size, minSize), maxSize))} y={height - 8} className="fail" textAnchor="middle">
                  ×
                </text>
              ))}
            </g>
          );
        })}
        {xTicks.map((size) => (
          <text key={size} x={xOf(size)} y={height - 14} className="tick" textAnchor="middle">
            {size >= 1000 ? `${size / 1000}k` : size}
          </text>
        ))}
      </svg>
      <figcaption className="legend">
        {series.map((item, index) => (
          <span key={item.symbol}>
            <i style={{ background: item.color ?? seriesColor(index) }} />
            {item.symbol}
          </span>
        ))}
        <span>Log size. × is a size Jupiter did not quote.</span>
      </figcaption>
    </figure>
  );
}

export function PegChart({
  points,
}: {
  points: { date: string; deviation: number | null }[];
}) {
  const rows = points.filter((p) => p.deviation !== null) as { date: string; deviation: number }[];
  if (rows.length < 2) return <p className="empty">Not enough daily candles to draw the peg.</p>;
  const width = 760;
  const height = 240;
  const pad = { l: 52, r: 12, t: 14, b: 28 };
  const minY = Math.min(-0.02, ...rows.map((r) => r.deviation));
  const maxY = Math.max(0.02, ...rows.map((r) => r.deviation));
  const xOf = (i: number) => pad.l + (i / (rows.length - 1)) * (width - pad.l - pad.r);
  const yOf = (v: number) => pad.t + (1 - (v - minY) / (maxY - minY || 1)) * (height - pad.t - pad.b);
  const d = rows.map((r, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(1)} ${yOf(r.deviation).toFixed(1)}`).join(" ");
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Peg deviation versus the ECB rate">
        <rect x={pad.l} y={pad.t} width={width - pad.l - pad.r} height={height - pad.t - pad.b} className="plot" />
        <line x1={pad.l} x2={width - pad.r} y1={yOf(0)} y2={yOf(0)} className="grid" />
        <line x1={pad.l} x2={width - pad.r} y1={yOf(-0.01)} y2={yOf(-0.01)} className="band" />
        <line x1={pad.l} x2={width - pad.r} y1={yOf(0.01)} y2={yOf(0.01)} className="band" />
        <path d={d} fill="none" stroke="#8eb7c9" strokeWidth={2.2} />
        <text x={pad.l - 8} y={yOf(0) + 4} className="tick" textAnchor="end">0</text>
        <text x={pad.l - 8} y={yOf(-0.01) + 4} className="tick" textAnchor="end">−1%</text>
        <text x={xOf(0)} y={height - 8} className="tick">{rows[0].date.slice(5)}</text>
        <text x={xOf(rows.length - 1)} y={height - 8} className="tick" textAnchor="end">{rows[rows.length - 1].date.slice(5)}</text>
      </svg>
      <figcaption className="legend">
        <span>Daily GeckoTerminal close in USD, minus the ECB dollar value of the peg. Weekends carry the previous ECB fix and are marked in the table.</span>
      </figcaption>
    </figure>
  );
}

export function Race({
  rows,
}: {
  rows: { code: string; name: string; usd: number | null; atLeast: boolean; kind: string; detail: string }[];
}) {
  const max = Math.max(1, ...rows.map((r) => (r.usd && r.usd > 0 ? r.usd : 0)));
  return (
    <ol className="race">
      {rows.map((row) => {
        const usd = row.usd && row.usd > 0 ? row.usd : 0;
        const width = row.kind === "below" || usd === 0 ? 0 : (Math.log10(usd + 1) / Math.log10(max + 1)) * 100;
        return (
          <li key={row.code} className="race-row">
            <a href={`/fx/${row.code.toLowerCase()}`}>{row.code}</a>
            <span className="race-name">{row.name}</span>
            <span className="track" aria-hidden>
              <i className={row.atLeast ? "atleast" : ""} style={{ width: `${width}%` }} />
            </span>
            <span className="race-val">{row.detail}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function SupplyBars({
  rows,
}: {
  rows: { network: string; notionalUsd: number }[];
}) {
  if (!rows.length) return <p className="empty">No on-chain supply was returned for these mints.</p>;
  const max = Math.max(...rows.map((r) => r.notionalUsd), 1);
  return (
    <ul className="bars">
      {rows.map((row) => (
        <li key={row.network}>
          <span>{row.network}</span>
          <span className="track">
            <i style={{ width: `${(row.notionalUsd / max) * 100}%` }} />
          </span>
          <b>{row.notionalUsd.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}</b>
        </li>
      ))}
    </ul>
  );
}
