import { readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { readRecorded } from "@/lib/atlas";
import { MEMO_PROGRAM } from "@/lib/fiats";
import { sha256Hex, snapshotMemo } from "@/lib/snapshot";

export const metadata: Metadata = { title: "Snapshot" };

type Anchor = {
  sha256?: string;
  memo?: string;
  published?: boolean;
  signature?: string | null;
  signer?: string | null;
  slot?: number | null;
  explorer?: string | null;
  reason?: string | null;
  attemptedAt?: string | null;
  network?: string;
};

function loadAnchor(): Anchor | null {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "data/anchors.json"), "utf8")) as Anchor;
  } catch {
    return null;
  }
}

export default function SnapshotPage() {
  const hash = sha256Hex(readRecorded());
  const memo = snapshotMemo(hash);
  const anchor = loadAnchor();
  const matches = anchor?.sha256 === hash;
  return (
    <article className="prose">
      <p className="kicker">Daily anchor</p>
      <h1>The payload, hashed.</h1>
      <p>
        This hash is SHA-256 of the canonical JSON of the recorded CoinGecko, Frankfurter, GeckoTerminal and Jupiter payloads. Derived percentages are not inside the hash. Recompute them. If they change, the hash changes.
      </p>
      <p className="hash">{hash}</p>
      <p>Memo text: <span className="mono">{memo}</span></p>
      <p>
        Program <span className="mono">{MEMO_PROGRAM}</span> on Solana devnet. The instruction is a memo, not a transfer. No taker, no swap, no mainnet key.
      </p>
      {anchor?.published && anchor.explorer ? (
        <p>
          Anchored {anchor.attemptedAt} by {anchor.signer}. Slot {anchor.slot ?? "—"}. The stored hash {matches ? "matches" : "does not match"} this build.{" "}
          <a href={anchor.explorer}>View the memo on Solana Explorer</a>.
        </p>
      ) : (
        <p>
          {anchor?.reason ?? "No devnet memo has been written in this build."} Set <span className="mono">SNAPSHOT_SIGNER_SECRET</span> to a devnet key and <span className="mono">SNAPSHOT_PUBLISH=true</span>, then run <span className="mono">npm run publish-snapshot</span>. The secret stays out of git.
        </p>
      )}
      <h2>What is committed</h2>
      <ul>
        <li>Category list, including the absence of a BRL stablecoin category, and the market rows used on the desk.</li>
        <li>Platform addresses, GeckoTerminal token and pool rows, and daily candles.</li>
        <li>Frankfurter&apos;s ECB fix and history.</li>
        <li>Each Jupiter quote: mint, size, raw amounts, impact, router, error, time. Transaction fields are omitted. Requests have no taker.</li>
      </ul>
      <p>Data by CoinGecko API. Verify locally with <span className="mono">npm run hash-snapshot</span>.</p>
    </article>
  );
}
