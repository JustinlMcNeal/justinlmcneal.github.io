#!/usr/bin/env node
// KK Brain evals — golden replay (brain/39-brain-evals phase 3).
// Run: node scripts/brain/eval-replay.mjs [path/to/GOLDEN.json] [--json]
// Reads the frozen fixture only. No eBay calls, no DB, no secrets. Exits 0 only when every golden row matches.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { replayGolden } from "../../supabase/functions/_shared/brainEvalCore.ts";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const asJson = args.includes("--json");
const fileArg = args.find((a) => !a.startsWith("--"));
const path = fileArg ? resolve(fileArg) : resolve(here, "../../docs/plans/brain/39-brain-evals/GOLDEN.json");

let doc;
try {
  doc = JSON.parse(readFileSync(path, "utf8"));
} catch (e) {
  console.error("eval-replay: cannot read fixture " + path + ": " + (e && e.message ? e.message : e));
  process.exit(2);
}

const res = replayGolden(doc && doc.cases);
if (asJson) {
  console.log(JSON.stringify({ fixture: path, passed: res.passed, total: res.total, matched: res.matched, mismatches: res.mismatches }));
} else {
  for (const r of res.rows) console.log((r.match ? "ok   " : "FAIL ") + r.slug + " (" + r.sku + ") expected=" + r.expected + " actual=" + r.actual);
  console.log((res.passed ? "PASS" : "FAIL") + " " + res.matched + "/" + res.total + " golden cases match");
}
process.exit(res.passed ? 0 : 1);
