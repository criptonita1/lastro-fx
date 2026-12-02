import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import { MEMO_PROGRAM } from "../lib/fiats";
import { sha256Hex, snapshotMemo } from "../lib/snapshot";

const root = process.cwd();
const recorded = JSON.parse(readFileSync(path.join(root, "fixtures/recorded.json"), "utf8")) as unknown;
const hash = sha256Hex(recorded);
const memo = snapshotMemo(hash);

type Anchor = {
  schema: "lastro-fx.anchor.v1";
  network: "devnet";
  program: string;
  sha256: string;
  memo: string;
  signer: string | null;
  published: boolean;
  signature: string | null;
  slot: number | null;
  explorer: string | null;
  reason: string | null;
  attemptedAt: string | null;
};

const anchor: Anchor = {
  schema: "lastro-fx.anchor.v1",
  network: "devnet",
  program: MEMO_PROGRAM,
  sha256: hash,
  memo,
  signer: null,
  published: false,
  signature: null,
  slot: null,
  explorer: null,
  reason: null,
  attemptedAt: null,
};

function loadSigner(): Keypair | null {
  if (process.argv.includes("--ephemeral")) return Keypair.generate();
  const secret = process.env.SNAPSHOT_SIGNER_SECRET?.trim();
  if (!secret) return null;
  if (secret.startsWith("[")) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret) as number[]));
  return Keypair.fromSecretKey(bs58.decode(secret));
}

async function main() {
  const signer = loadSigner();
  const publish = process.env.SNAPSHOT_PUBLISH === "true" || process.argv.includes("--ephemeral");
  if (!signer || !publish) {
    anchor.reason = !signer
      ? "SNAPSHOT_SIGNER_SECRET is unset. The hash is computed and nothing was sent."
      : "SNAPSHOT_PUBLISH is not true. The hash is computed and nothing was sent.";
    write();
    console.log(anchor.reason);
    console.log(hash);
    return;
  }

  const rpc = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
  const connection = new Connection(rpc, "confirmed");
  anchor.signer = signer.publicKey.toBase58();
  anchor.attemptedAt = new Date().toISOString();
  console.log(`devnet signer ${anchor.signer}`);

  let funded = false;
  for (let attempt = 1; attempt <= 3 && !funded; attempt += 1) {
    try {
      const drop = await connection.requestAirdrop(signer.publicKey, 1_000_000_000);
      await connection.confirmTransaction(drop, "confirmed");
      funded = true;
    } catch (error) {
      console.log(`airdrop attempt ${attempt} failed: ${error instanceof Error ? error.message : error}`);
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
  if (!funded) {
    const balance = await connection.getBalance(signer.publicKey).catch(() => 0);
    if (balance < 5000) {
      anchor.reason = "Devnet airdrop failed and the signer has no lamports. Hash computed, memo not sent.";
      write();
      console.log(anchor.reason);
      return;
    }
  }

  const ix = new TransactionInstruction({
    programId: new PublicKey(MEMO_PROGRAM),
    keys: [{ pubkey: signer.publicKey, isSigner: true, isWritable: true }],
    data: Buffer.from(memo, "utf8"),
  });
  const signature = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [signer]);
  const tx = await connection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  anchor.published = true;
  anchor.signature = signature;
  anchor.slot = tx?.slot ?? null;
  anchor.explorer = `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
  anchor.reason = null;
  write();
  console.log(anchor.explorer);
}

function write() {
  writeFileSync(path.join(root, "data/anchors.json"), `${JSON.stringify(anchor, null, 2)}\n`);
}

main().catch((error) => {
  anchor.reason = error instanceof Error ? error.message : String(error);
  anchor.attemptedAt = new Date().toISOString();
  write();
  console.error(anchor.reason);
  process.exitCode = 1;
});
