import type { Metadata } from "next";
import { getRecordedAtlas } from "@/lib/atlas";
import { formatStamp } from "@/lib/format";

export const metadata: Metadata = { title: "Method" };

export default function MethodPage() {
  const atlas = getRecordedAtlas();
  return (
    <article className="prose">
      <p className="kicker">Method</p>
      <h1>How a number gets on the desk.</h1>
      <p>
        Every figure is computed from a payload that names its source and time. The recorded bundle was captured at {formatStamp(atlas.recordedAt)} from public endpoints, with no API key. When a page says a print is live, that print was replaced by a later Jupiter response and the absorption math ran again. Nothing in the headline is typed by hand.
      </p>
      <p>Data by CoinGecko API.</p>

      <h2>How CoinGecko API is used</h2>
      <p>
        Server-side only. The base URL and key header are <span className="mono">COINGECKO_BASE_URL</span> and <span className="mono">COINGECKO_KEY_HEADER</span>. The public default is <span className="mono">https://api.coingecko.com/api/v3</span>. A Pro or Analyst key uses <span className="mono">https://pro-api.coingecko.com/api/v3</span> and <span className="mono">x-cg-pro-api-key</span>. The key is never sent to the browser.
      </p>
      <ul>
        <li><span className="mono">GET /coins/categories/list</span> — {atlas.totalCategories.toLocaleString("en-US")} categories. Hits whose id or name contains “brl” or “brazilian”: {atlas.brlNameHits.length}.</li>
        <li><span className="mono">GET /coins/markets?category=</span> — one call per fiat stablecoin category. Counts below are the length of those responses.</li>
        <li><span className="mono">GET /coins/markets?ids=</span> — the self-listed BRL ids, plus Real MXN, which has a Solana mint and was absent from the MXN category.</li>
        <li><span className="mono">GET /coins/list?include_platform=true</span> — Solana and other contract addresses. A mint is “on the CoinGecko record” only when this map says so.</li>
        <li><span className="mono">GET /simple/price?ids=usd-coin</span> — the USDC mark applied to Jupiter output. This recording: {atlas.usdc.priceUsd} ({atlas.usdc.source}).</li>
        <li><span className="mono">GET /coins/{"{id}"}</span> — homepage links for a few issuers. A 2xx on that homepage is an observable check, not a reading of a reserve report.</li>
      </ul>
      <p>
        Keyed on-chain routes live under <span className="mono">/onchain/networks/solana/...</span> on the Pro host. This build has no key, so pools, token supply and daily candles come from the public GeckoTerminal host <span className="mono">api.geckoterminal.com/api/v2</span>, which CoinGecko documents as the keyless on-chain API. The UI says so.
      </p>
      <p>Stablecoin categories in the category list at recording time:</p>
      <ul>
        {atlas.stablecoinCategories.map((cat) => (
          <li key={cat.category_id}><span className="mono">{cat.category_id}</span> — {cat.name}</li>
        ))}
      </ul>
      {atlas.emptyCategories.length ? (
        <p>These category calls returned an empty coin list: {atlas.emptyCategories.map((c) => c.categoryId).join(", ")}.</p>
      ) : null}

      <h2>The −1% band</h2>
      <p>
        A Jupiter quote sells the stable for USDC. Execution dollars per fiat unit are <span className="mono">(USDC out × USDC price) / size</span>. The ECB dollar value of one fiat unit is <span className="mono">1 / (fiat per USD)</span>. Deviation is execution divided by that value, minus one. Negative means the seller receives less than the fix.
      </p>
      <p>
        Absorption for one mint is the largest size that still clears strictly better than −1%. Between the two quotes that surround the line, the size is a straight-line interpolation. A failed quote, including “insufficient liquidity”, is not a price: if the last good quote is still inside the band, the desk says “at least” that size. It does not draw a cross it did not see.
      </p>
      <p>
        A currency total adds those per-mint sizes. Mints that are already through contribute zero. Mints with no quote are excluded and labelled. Two routes that spend the same USDC pool are not independent, so the sum is an upper bound on doing it all at once.
      </p>
      <p>
        The 1k / 10k / 100k tiles are the raw quotes at those sizes. Router <span className="mono">priceImpactPct</span> is shown beside the ECB deviation and is not the same number: impact is versus the route&apos;s own mid, the band is versus the central-bank fix.
      </p>

      <h2>FX</h2>
      <p>
        Rates are ECB reference rates republished by Frankfurter (<span className="mono">api.frankfurter.app</span>), USD base, date {atlas.fxDate ?? "—"}. Frankfurter did not return every code we asked for; a missing code is left without a band rather than filled in. This is one official fix so BRL and EUR share a clock. It is not the Central Bank of Brazil PTAX, and the desk says that on the page.
      </p>
      <p>
        The peg chart uses GeckoTerminal daily closes in USD. Weekend and holiday candles reuse the previous ECB observation and the table marks those rows as carried.
      </p>

      <h2>What this desk refuses to score</h2>
      <p>
        There is no 0–100 transparency score. The six checks on a currency page are booleans over the payloads: category membership, whether the mint matches CoinGecko&apos;s platform map, whether GeckoTerminal had a price, whether Jupiter quoted a sell, whether that sell was inside 1% of the ECB rate, and whether an issuer URL returned HTTP 2xx when we requested it. A Circle or Transfero page stating that reserves are attested is their statement. This desk links the page and does not copy a reserve ratio it did not recompute.
      </p>
      <p>
        Additional Solana mints that are not on the CoinGecko platform map are labelled with the registry they came from (the DASMAC Solana stablecoin registry, or Goldsky&apos;s published stablecoin list). If GeckoTerminal has no decimals, no Jupiter quote is requested.
      </p>

      <h2>How Solana is used</h2>
      <p>
        Jupiter Swap API v2, <span className="mono">GET /swap/v2/order</span>, is called without <span className="mono">taker</span>. The documented behaviour is a quote and a null transaction. The client never calls <span className="mono">/swap/v2/execute</span>. Keyless traffic is paced at about one request every 2.1 seconds. An optional <span className="mono">JUPITER_API_KEY</span> is sent as <span className="mono">x-api-key</span> and is not required.
      </p>
      <p>
        Once a day the recorded payload can be hashed with SHA-256 over canonical JSON (keys sorted, no whitespace). The memo program <span className="mono">MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr</span> on Solana devnet can store <span className="mono">lastro-fx.v1 {"<hash>"}</span>. The signer is a devnet key from <span className="mono">SNAPSHOT_SIGNER_SECRET</span> and is never committed. Devnet SOL has no value. The snapshot page shows the hash, and the signature when a memo was sent. Anyone can recompute <span className="mono">npm run hash-snapshot</span> and compare it to the memo.
      </p>
    </article>
  );
}
