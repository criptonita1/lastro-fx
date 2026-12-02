import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  absorbQuotes,
  absorptionSentence,
  aggregateAbsorption,
  deviationVsOfficial,
  executionUsdPerUnit,
} from "./analytics";
import { canonicalJson, sha256Hex, snapshotMemo } from "./snapshot";

describe("peg math", () => {
  it("measures execution against the ECB dollar value", () => {
    const brlPerUsd = 5.5566;
    const outUsdc = 178.67327;
    const exec = executionUsdPerUnit(outUsdc, 1, 1000);
    const vs = deviationVsOfficial(exec, brlPerUsd);
    assert.ok(Math.abs(exec - 0.17867327) < 1e-9);
    assert.ok(vs < 0);
    assert.ok(Math.abs(vs - (exec / (1 / brlPerUsd) - 1)) < 1e-12);
  });

  it("applies a USDC price that is not one dollar", () => {
    const exec = executionUsdPerUnit(100, 0.999, 100);
    assert.ok(Math.abs(exec - 0.999) < 1e-12);
  });
});

describe("absorption", () => {
  it("interpolates the −1% cross between two real quotes", () => {
    const result = absorbQuotes([
      { size: 10_000, ok: true, vsOfficial: -0.004 },
      { size: 20_000, ok: true, vsOfficial: -0.016 },
    ]);
    assert.equal(result.kind, "crossed");
    assert.ok(result.size !== null && result.size > 10_000 && result.size < 20_000);
    const t = (-0.01 - -0.004) / (-0.016 - -0.004);
    assert.ok(Math.abs((result.size ?? 0) - (10_000 + t * 10_000)) < 1e-6);
  });

  it("returns zero when the smallest probe is already through the band", () => {
    const result = absorbQuotes([{ size: 100, ok: true, vsOfficial: -0.1 }]);
    assert.equal(result.kind, "below");
    assert.equal(result.size, 0);
  });

  it("does not interpolate across a failed quote sitting between two fills", () => {
    const result = absorbQuotes([
      { size: 20_000, ok: true, vsOfficial: 0.009 },
      { size: 40_000, ok: false, vsOfficial: null },
      { size: 100_000, ok: true, vsOfficial: -0.77 },
    ]);
    assert.equal(result.kind, "above");
    assert.equal(result.size, 20_000);
  });

  it("does not invent a cross past a failed larger quote", () => {
    const result = absorbQuotes([
      { size: 10_000, ok: true, vsOfficial: -0.009 },
      { size: 100_000, ok: false, vsOfficial: null },
    ]);
    assert.equal(result.kind, "above");
    assert.equal(result.size, 10_000);
  });

  it("sums mints and treats a mint that is already through as zero", () => {
    const sum = aggregateAbsorption(
      [
        { key: "a", symbol: "BRS", mint: "a", kind: "crossed", size: 12_000 },
        { key: "b", symbol: "BRZ", mint: "b", kind: "below", size: 0 },
        { key: "c", symbol: "X", mint: null, kind: "none", size: null },
      ],
      0.18,
    );
    assert.equal(sum.kind, "crossed");
    assert.equal(sum.size, 12_000);
    assert.ok(sum.usd !== null && Math.abs(sum.usd - 2160) < 1e-9);
  });

  it("marks the sum as a lower bound when any mint never crossed", () => {
    const sum = aggregateAbsorption(
      [
        { key: "a", symbol: "EURC", mint: "a", kind: "above", size: 100_000 },
        { key: "b", symbol: "EUROP", mint: "b", kind: "crossed", size: 4_000 },
      ],
      1.09,
    );
    assert.equal(sum.atLeast, true);
    assert.equal(sum.size, 104_000);
  });

  it("writes the headline from the computed size", () => {
    const sentence = absorptionSentence("BRL", {
      kind: "crossed",
      size: 12345,
      atLeast: false,
      usd: 2000,
      parts: [],
    });
    assert.match(sentence, /12,345/);
    assert.match(sentence, /BRL/);
    assert.doesNotMatch(sentence, /R\$ 50/);
  });
});

describe("snapshot hash", () => {
  it("is stable under key order", () => {
    const a = sha256Hex({ b: 1, a: { d: 2, c: 3 } });
    const b = sha256Hex({ a: { c: 3, d: 2 }, b: 1 });
    assert.equal(a, b);
    assert.equal(snapshotMemo(a), `lastro-fx.v1 ${a}`);
    assert.equal(canonicalJson({ b: 1, a: 2 }), '{"a":2,"b":1}');
  });
});
