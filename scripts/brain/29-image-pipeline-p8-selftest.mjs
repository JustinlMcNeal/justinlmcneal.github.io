#!/usr/bin/env node
// KK Brain image pipeline -- experiment window helper self-test (brain/29-image-pipeline phase 8).
// Run: node scripts/brain/29-image-pipeline-p8-selftest.mjs
// Imports _shared/brainImageExperiment.ts (Node 24 type stripping). No network. Exits 1 on failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FILE = join(ROOT, "supabase", "functions", "_shared", "brainImageExperiment.ts");
const CORE = join(ROOT, "supabase", "functions", "_shared", "brainExperimentCore.ts");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SRC = strip(readFileSync(FILE, "utf8"));
const X = await import(pathToFileURL(FILE).href);
const C = await import(pathToFileURL(CORE).href);

let failed = 0, passed = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}

// Source locks
await check("only import is ./brainExperimentCore.ts", () => {
  const imps = [...SRC.matchAll(/^\s*import\s[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  return imps.length === 1 && imps[0] === "./brainExperimentCore.ts";
});
await check("no node: / URL imports / Deno / fetch", () => !/node:|https?:\/\/|\bDeno\b|\bfetch\s*\(/.test(SRC));
await check("no hardcoded 7 or 10 window", () => !/\b(7|10)\b/.test(SRC));
await check("uses windowFor and canonicalLever", () => /windowFor\(/.test(SRC) && /canonicalLever\(/.test(SRC));
await check("never creates brain_experiments", () => !/create\s+table|\.insert\(|\.upsert\(|\.rpc\(/i.test(SRC));
await check("no eBay calls", () => !/update_item|ebay-manage-listing|get_item/.test(SRC));

// Lever + window
await check("canonicalLever('images') is image", () => C.canonicalLever("images") === "image" && X.imageLever("images") === "image");
await check("imageLever('image') is image", () => X.imageLever("image") === "image");
await check("imageLever('title') is null", () => X.imageLever("title") === null);
await check("window days equal windowFor('image')", () => X.imageWindowDays() === C.windowFor("image") && typeof X.imageWindowDays() === "number");

const plan = (o) => X.planImageExperiment({ sku: "KK-1", ...o });
await check("clean plan ok, lever image, days from windowFor", () => {
  const r = plan({});
  return r.ok && r.payload.lever === "image" && r.payload.window_days === C.windowFor("image") && r.payload.started_at === null;
});
await check("lever 'images' accepted -> image", () => { const r = plan({ lever: "images" }); return r.ok && r.payload.lever === "image"; });
await check("lever 'price' refused", () => { const r = plan({ lever: "price" }); return !r.ok && r.reason === "lever_not_image"; });
await check("missing table -> blocked_no_experiments", () => { const r = plan({ experimentsMissing: true }); return !r.ok && r.reason === "blocked_no_experiments"; });
await check("empty sku refused", () => { const r = X.planImageExperiment({ sku: "  " }); return !r.ok && r.reason === "sku_missing"; });
await check("lookup error fails closed", () => { const r = plan({ openLookupError: true }); return !r.ok && r.reason === "open_lookup_failed"; });
await check("open active image row refuses", () => {
  const r = plan({ existing: [{ id: "e1", sku: "KK-1", lever: "image", status: "active" }] });
  return !r.ok && r.reason === "open_image_experiment_exists" && r.open_experiment_id === "e1";
});
await check("open proposed 'images' row refuses", () => !plan({ existing: [{ id: "e2", sku: "KK-1", lever: "images", status: "proposed" }] }).ok);
await check("closed image row does not block", () => plan({ existing: [{ sku: "KK-1", lever: "image", status: "kept" }] }).ok);
await check("open title row does not block", () => plan({ existing: [{ sku: "KK-1", lever: "title", status: "active" }] }).ok);
await check("other SKU open image row does not block", () => plan({ existing: [{ sku: "KK-2", lever: "image", status: "active" }] }).ok);
await check("startedAt sets window_ends_at = start + windowFor days", () => {
  const r = plan({ startedAt: "2026-12-01T00:00:00.000Z" });
  const d = C.windowFor("image");
  return r.ok && r.payload.started_at === "2026-12-01T00:00:00.000Z" &&
    Date.parse(r.payload.window_ends_at) - Date.parse(r.payload.started_at) === d * 86400000;
});

// Client path (fake client, no network)
function fakeClient(result, record) {
  const q = { cols: null, eq: [], in: [] };
  record && record(q);
  const tail = { in(c, v) { q.in.push([c, v]); return { in(c2, v2) { q.in.push([c2, v2]); return Promise.resolve(result); } }; } };
  return { from(t) { q.table = t; return { select(c) { q.cols = c; return { eq(c, v) { q.eq.push([c, v]); return tail; } }; } }; } };
}
await check("client: missing table (42P01) -> blocked_no_experiments", async () => {
  const r = await X.planImageExperimentForSku(fakeClient({ data: null, error: { code: "42P01", message: "relation \"public.brain_experiments\" does not exist" } }), "KK-1");
  return !r.ok && r.reason === "blocked_no_experiments";
});
await check("client: PGRST205 -> blocked_no_experiments", async () => {
  const r = await X.planImageExperimentForSku(fakeClient({ data: null, error: { code: "PGRST205", message: "Could not find the table" } }), "KK-1");
  return !r.ok && r.reason === "blocked_no_experiments";
});
await check("client: other error fails closed", async () => {
  const r = await X.planImageExperimentForSku(fakeClient({ data: null, error: { code: "57014", message: "timeout" } }), "KK-1");
  return !r.ok && r.reason === "open_lookup_failed";
});
await check("client: open row refuses", async () => {
  const r = await X.planImageExperimentForSku(fakeClient({ data: [{ id: "e9", sku: "KK-1", lever: "image", status: "active" }], error: null }), "KK-1");
  return !r.ok && r.reason === "open_image_experiment_exists";
});
await check("client: no rows -> ok, filters sku/lever/status", async () => {
  let q; const r = await X.planImageExperimentForSku(fakeClient({ data: [], error: null }, (x) => (q = x)), "KK-1");
  const levers = q.in.find((p) => p[0] === "lever")?.[1] ?? [];
  const sts = q.in.find((p) => p[0] === "status")?.[1] ?? [];
  return r.ok && q.table === "brain_experiments" && q.eq[0][0] === "sku" && q.eq[0][1] === "KK-1" &&
    levers.includes("image") && levers.includes("images") && sts.includes("proposed") && sts.includes("active");
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
