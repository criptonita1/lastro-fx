import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { buildAtlas, type RecordedFile } from "./atlas";
import { deviationVsOfficial, executionUsdPerUnit } from "./analytics";
import { sha256Hex } from "./snapshot";

const recorded = JSON.parse(readFileSync(new URL("../fixtures/recorded.json", import.meta.url), "utf8")) as RecordedFile;

describe("recorded payload", () => {
  const atlas = buildAtlas(recorded);

  it("proves the BRL category gap from the category list", () => {
    assert.equal(recorded.schema, "lastro-fx.recorded.v1");
    assert.ok(recorded.coingecko.categories.total >= 800);
    assert.equal(recorded.coingecko.categories.brlNameHits.length, 0);
    assert.equal(atlas.brlNameHits.length, 0);
    const brl = atlas.currencies.find((c) => c.code === "BRL");
    assert.ok(brl);
    assert.equal(brl.selfListed, true);
    assert.match(brl.gap ?? "", /self-list/i);
  });

  it("never asked Jupiter for a transaction", () => {
    for (const quote of recorded.jupiter.quotes) {
      if (quote.url) assert.equal(quote.url.includes("taker="), false);
      if (quote.httpStatus === 200) assert.equal(quote.transactionWasNull, true);
    }
  });

  it("recomputes every successful quote against the ECB rate", () => {
    const rates = recorded.frankfurter.latest.body?.rates ?? {};
    const usdc = atlas.usdc.priceUsd;
    for (const desk of atlas.currencies) {
      const fiatPerUsd = rates[desk.code];
      for (const instrument of desk.instruments) {
        for (const quote of instrument.quotes) {
          if (!quote.ok || quote.outUsdc === null || quote.vsOfficial === null) continue;
          assert.ok(fiatPerUsd);
          const exec = executionUsdPerUnit(quote.outUsdc, usdc, quote.size);
          const vs = deviationVsOfficial(exec, fiatPerUsd);
          assert.ok(Math.abs(vs - quote.vsOfficial) < 1e-9, `${instrument.symbol} ${quote.size}`);
        }
      }
    }
  });

  it("does not double-count a coin's global market cap across mints", () => {
    const brl = atlas.currencies.find((c) => c.code === "BRL");
    assert.ok(brl);
    const unique = new Map<string, number>();
    for (const instrument of brl.instruments) {
      if (!instrument.cgId || instrument.cg?.marketCapUsd == null) continue;
      unique.set(instrument.cgId, instrument.cg.marketCapUsd);
    }
    const sum = [...unique.values()].reduce((acc, value) => acc + value, 0);
    assert.ok(brl.instruments.filter((i) => i.symbol === "BRZ").length >= 2);
    assert.equal(brl.globalMarketCapUsd, sum);
  });

  it("computes a finite BRL and EUR absorption from quotes", () => {
    for (const code of ["BRL", "EUR", "MXN"]) {
      const desk = atlas.currencies.find((c) => c.code === code);
      assert.ok(desk, code);
      assert.ok(desk.absorption.size !== null, code);
      assert.ok(desk.instruments.some((i) => i.quotes.some((q) => q.ok)), code);
    }
  });

  it("hashes the payload stably", () => {
    assert.equal(sha256Hex(recorded), sha256Hex(JSON.parse(JSON.stringify(recorded)) as unknown));
  });

  it("keeps the committed anchor on the same hash", () => {
    const anchorPath = new URL("../data/anchors.json", import.meta.url);
    if (!existsSync(anchorPath)) return;
    const anchor = JSON.parse(readFileSync(anchorPath, "utf8")) as { sha256: string; memo: string };
    const hash = sha256Hex(recorded);
    assert.equal(anchor.sha256, hash);
    assert.equal(anchor.memo, `lastro-fx.v1 ${hash}`);
  });
});
