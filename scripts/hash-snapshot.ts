import { readFileSync } from "node:fs";
import path from "node:path";
import { sha256Hex, snapshotMemo } from "../lib/snapshot";

const file = path.join(process.cwd(), "fixtures/recorded.json");
const recorded = JSON.parse(readFileSync(file, "utf8")) as unknown;
const hash = sha256Hex(recorded);
console.log(hash);
console.log(snapshotMemo(hash));
