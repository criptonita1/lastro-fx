# Lastro FX

An atlas of non-USD stablecoins on Solana. It answers three questions for treasuries, fintechs and LPs: how much of each local-currency stable exists, how much the Solana book can absorb, and whether a sell still clears near the ECB reference rate.

The headline is computed. Jupiter quotes (no taker, no transaction) are turned into a depth curve, and the size that reaches 1% through the ECB rate is interpolated between the two surrounding quotes. CoinGecko market rows are never typed in.

Lastro is the collateral behind a coin.

![Home desk: BRL versus EUR absorption](docs/screenshots/home.png)

![BRL depth curve: BRS against the legacy BRZ mint](docs/screenshots/brl.png)

![Euro depth curve, including mints outside the CoinGecko category](docs/screenshots/eur.png)

![Daily snapshot hash](docs/screenshots/snapshot.png)

Screenshots are of the production build on 2 December 2026. Jupiter numbers move when the primary mint is re-quoted. The hash in the snapshot screenshot matches `npm run hash-snapshot` for the committed payload.

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The app renders without any API key. CoinGecko, GeckoTerminal, Frankfurter and a Jupiter ladder are already recorded in `fixtures/recorded.json`, with the time and URL of each call. Pages say when a figure is that recording. With the server running, `/api/depth` re-quotes the primary Solana mint of BRL, EUR and MXN (paced at the keyless Jupiter limit) and the headline is recomputed. If that refresh fails, the recorded ladder stays on screen.

```bash
npm test          # peg math, absorption, and a check that the fixture recomputes
npm run lint
npm run build
npm run hash-snapshot
```

`npm run record` refreshes `fixtures/recorded.json` from the public endpoints. It is slow on purpose (CoinGecko and Jupiter rate limits). Re-run `npm run hash-snapshot` afterwards. The committed hash will no longer match until you update `data/anchors.json`.

## How CoinGecko API is used

All CoinGecko calls are server-side. The browser never sees `COINGECKO_API_KEY`.

| Env | Role |
| --- | --- |
| `COINGECKO_BASE_URL` | Default `https://api.coingecko.com/api/v3`. Pro / Analyst: `https://pro-api.coingecko.com/api/v3`. |
| `COINGECKO_API_KEY` | Empty in this build. Sent only as the header named below. |
| `COINGECKO_KEY_HEADER` | `x-cg-demo-api-key` for the public demo host, `x-cg-pro-api-key` for Pro. |

Recorded calls, all against the public host with no key:

- `GET /coins/categories/list` — 858 categories. Zero ids or names contain “brl” or “brazilian”. There is no BRL stablecoin category. EUR and MXN categories exist; the desk says so and self-lists BRL from coin records.
- `GET /coins/markets?category=` — one request per fiat stablecoin category (`eur-stablecoin`, `mxn-stablecoin`, `gbp-stablecoin`, `jpy-stablecoin`, `try-stablecoins`, `chf-stablecoin`, `aud-stablecoin`, `sgd-stablecoin`, `idr-stablecoin`, `krw-stablecoin`, `cny-stablecoin`, `rub-stablecoin`, plus AED, HKD and ILS, which returned no coins).
- `GET /coins/markets?ids=` — the self-listed BRL ids, plus Real MXN, which has a Solana mint on its coin record and was absent from `mxn-stablecoin`.
- `GET /coins/list?include_platform=true` — contract addresses. A “matches CoinGecko” check compares the Solana mint to `platforms.solana`.
- `GET /simple/price?ids=usd-coin&vs_currencies=usd` — USDC mark applied to Jupiter output. This payload: about 0.999477. The UI prints the full figure.
- `GET /coins/{id}` — homepage links for a few issuers. HTTP status is stored. A 2xx is not a reserve audit.

Keyed on-chain routes (`/onchain/networks/solana/...`) need a Pro host. This build has no key, so pools, mint supply and daily candles come from the public GeckoTerminal host `GECKOTERMINAL_BASE_URL` (default `https://api.geckoterminal.com/api/v2`), which CoinGecko documents as the keyless on-chain API. The UI says when a number is from that recording.

Every screen that shows these figures includes **Data by CoinGecko API**.

## How Solana is used

**Quotes.** Jupiter Swap API v2, `GET {JUPITER_BASE_URL}/swap/v2/order`, with `inputMint`, `outputMint` (USDC) and `amount` only. `taker` is never set, so the response has no transaction and nothing is signed or sent to `/swap/v2/execute`. Keyless traffic is paced at one request every 2.1 seconds. `JUPITER_API_KEY`, when set, is sent as `x-api-key`.

The depth curve plots execution price against the ECB rate, not the router's own mid. `priceImpactPct` is shown beside it and is a different number. The −1% size for one mint is a straight line between the two quotes that surround the threshold. A failed quote is not a price: if a failure sits between the last good quote inside the band and a later awful fill, the desk says “at least” the last good size. Currency totals add the mints. Shared USDC pools mean that sum is an upper bound on selling them at once.

**Anchor.** `npm run publish-snapshot` SHA-256s the canonical JSON of the recorded payload (keys sorted, no whitespace) and can write `lastro-fx.v1 <hash>` through the Memo program `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr` on devnet. The signer is `SNAPSHOT_SIGNER_SECRET` (base58 or a JSON byte array), or `--ephemeral` for a one-shot key that is not stored. No mainnet key, no transfer. Devnet SOL has no value.

On 2 December 2026 the public devnet RPC `requestAirdrop` returned HTTP 410 (“faucet closed”). The hash is computed and committed in `data/anchors.json`. The memo was not sent. Fund a devnet signer from [faucet.solana.com](https://faucet.solana.com), set the env vars, and run `npm run publish-snapshot`. `npm run hash-snapshot` reprints the hash to compare with the memo.

## Env vars for Vercel

Set these in the project settings. Leave secrets empty until you have them. Do not prefix any of them with `NEXT_PUBLIC_`.

| Name | Example | Required |
| --- | --- | --- |
| `COINGECKO_BASE_URL` | `https://api.coingecko.com/api/v3` | no (this default) |
| `COINGECKO_API_KEY` | | no |
| `COINGECKO_KEY_HEADER` | `x-cg-demo-api-key` | no |
| `GECKOTERMINAL_BASE_URL` | `https://api.geckoterminal.com/api/v2` | no |
| `FRANKFURTER_BASE_URL` | `https://api.frankfurter.app` | no |
| `JUPITER_BASE_URL` | `https://api.jup.ag` | no |
| `JUPITER_API_KEY` | | no |
| `SOLANA_RPC_URL` | `https://api.devnet.solana.com` | only to publish a memo |
| `SNAPSHOT_SIGNER_SECRET` | devnet secret, never committed | only to publish a memo |
| `SNAPSHOT_PUBLISH` | `false` | set `true` only for `npm run publish-snapshot` |

`vercel.json` sets `"framework": "nextjs"`. The depth route sets `maxDuration` to 60 because a keyless Jupiter walk is paced. On a plan that kills the function sooner, the page keeps the recorded ladder and says the refresh did not return.

Pro CoinGecko, when you have a key:

```
COINGECKO_BASE_URL=https://pro-api.coingecko.com/api/v3
COINGECKO_KEY_HEADER=x-cg-pro-api-key
COINGECKO_API_KEY=...
```

## What is recorded

`fixtures/recorded.json` is the public capture used for CoinGecko categories, markets, platforms, the USDC mark, ECB rates (Frankfurter, date on the payload), GeckoTerminal tokens, pools, daily candles, other-chain supply lookups, issuer-page HTTP statuses, and the Jupiter ladder. Derived percentages are not stored. Tests recompute them.

FX is the ECB reference rate via Frankfurter, USD base. It is one official fix so BRL and EUR share a clock. It is not the Central Bank of Brazil PTAX, and the desk says that.

Mints that are not on the CoinGecko platform map (the legacy BRZ mint, VEUR, EUROe) are labelled with the public registry they came from. If GeckoTerminal returns no decimals, no Jupiter quote is requested.

There is no 0–100 transparency score. The six checks on a currency page are booleans over the payloads.

## License

MIT. See [LICENSE](LICENSE).
