#!/usr/bin/env node
// KK Brain plan 64 family listing learning -- phase 4 selftest (close-path pattern writer).
// Module: supabase/functions/_shared/familyListingLearningClose.ts
// Run: node scripts/brain/64-family-close-writer-selftest.mjs
// In-memory store only. No network, no eBay, no model, no DB.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const P = join(ROOT, "supabase", "functions", "_shared", "familyListingLearningClose.ts");
const SRC = readFileSync(P, "utf8");
const W = await import(pathToFileURL(P).href);

let failed = 0, passed = 0;
const results = [];
async function check(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; results.push("ok   " + name); }
  catch (e) { failed++; results.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };
const NOW = "2026-12-20T12:00:00.000Z";

function memStore(exps) {
  const s = { patterns: [], refusals: [], transfers: [], n: 0 };
  s.store = {
    async loadExperiments(ids) { return exps.filter((e) => ids.includes(e.id)).map((e) => ({ ...e })); },
    async findPattern(f, l, k) { return s.patterns.find((p) => p.family_key === f && p.lever === l && p.pattern_key === k) ?? null; },
    async findPatternById(id) { return s.patterns.find((p) => p.id === id) ?? null; },
    async insertPattern(row) {
      if (s.patterns.some((p) => p.family_key === row.family_key && p.lever === row.lever && p.pattern_key === row.pattern_key)) throw new Error("unique");
      s.patterns.push({ id: "p" + (++s.n), keep_count: 1, demoted_experiment_id: null, ...row });
    },
    async updatePattern(id, patch) { Object.assign(s.patterns.find((p) => p.id === id), patch); },
    async refusalExists(eid, f, l, k) { return s.refusals.some((r) => r.refused_experiment_id === eid || (r.active && r.family_key === f && r.lever === l && r.pattern_key === k)); },
    async insertRefusal(row) { s.refusals.push({ id: "r" + (++s.n), ...row }); },
    async updateTransferByExperiment(eid, patch) { const t = s.transfers.filter((x) => x.experiment_id === eid && x.status === "active"); t.forEach((x) => Object.assign(x, patch)); return t.length; },
  };
  return s;
}
const exp = (o) => ({ status: "closed", is_test: false, change_text: "Front-load design keyword", policy_flags: { listing_lever: "front_load" }, ...o });
const closeRows = (ids, extra = {}) => ({ dry_run: false, rows: ids.map((id) => ({ experiment_id: id, is_test: false, action: "close", closed_written: true, ...extra })) });

// ---- purity ----
await check("no node:, no Deno, no fetch, no esm.sh in module", () => {
  if (/from\s+["']node:/.test(SRC) || /\bDeno\./.test(SRC) || /\bfetch\(/.test(SRC) || /esm\.sh/.test(SRC)) throw new Error("impure import");
  const imps = [...SRC.matchAll(/^import .* from "(.+)";$/gm)].map((m) => m[1]);
  eq(imps, ["./familyListingLearningCore.ts"]);
});

// ---- pure plan shape ----
await check("dry close: target_keep plans the expected pattern row shape", () => {
  const op = W.planFamilyClose(exp({ id: "e1", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep" }), NOW);
  eq(op.op, "pattern");
  eq(op.row, { family_key: "beanie", lever: "title", pattern_key: "title:front_load", pattern: { change_kind: "front_load", teacher_change_text: "Front-load design keyword", source: "plan64_close_writer" },
    photo_prior_kind: null, strength: "target_keep", status: "active", teacher_sku: "KK-0016", teacher_experiment_id: "e1", taught_closed_reason: "target_keep", is_test: false });
});
for (const r of ["neutral_keep", "neutral_revert", "not_enough_traffic"]) {
  await check(r + " does not teach", () => {
    const o = r === "neutral_revert" ? "revert" : r === "not_enough_traffic" ? "inconclusive" : "keep";
    const op = W.planFamilyClose(exp({ id: "x", sku: "KK-0016", lever: "title", outcome: o, closed_reason: r }), NOW);
    eq(op.op, "none");
  });
}
await check("inconclusive, cancelled, is_test do not teach", () => {
  eq(W.planFamilyClose(exp({ id: "a", sku: "KK-0016", lever: "title", outcome: "inconclusive", closed_reason: null }), NOW).op, "none");
  eq(W.planFamilyClose(exp({ id: "b", sku: "KK-0016", lever: "title", outcome: "cancelled", status: "cancelled", closed_reason: "stale_proposal" }), NOW).op, "none");
  eq(W.planFamilyClose(exp({ id: "c", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep", is_test: true }), NOW).op, "none");
});
await check("keep without target_keep (legacy v1 keep) does not teach", () => {
  eq(W.planFamilyClose(exp({ id: "d", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "window_keep" }), NOW).op, "none");
});
await check("real revert plans a family refusal", () => {
  const op = W.planFamilyClose(exp({ id: "e2", sku: "KK-0017", lever: "title", outcome: "revert", closed_reason: "window_harm" }), NOW);
  eq(op.op, "refusal"); eq(op.row.refusal_reason, "revert"); eq(op.row.family_key, "beanie"); eq(op.demote_same_key.demoted_reason, "sibling_revert");
});
await check("frozen coin and do-not-list never teach a keep", () => {
  eq(W.planFamilyClose(exp({ id: "f", sku: "KK-0067", lever: "title", outcome: "keep", closed_reason: "target_keep" }), NOW).op, "none");
  eq(W.planFamilyClose(exp({ id: "g", sku: "KK-0025", lever: "title", outcome: "keep", closed_reason: "target_keep" }), NOW).op, "none");
});
await check("price lever out of scope", () => {
  eq(W.planFamilyClose(exp({ id: "h", sku: "KK-0016", lever: "price", outcome: "keep", closed_reason: "target_keep" }), NOW).op, "none");
});
await check("photo: main_image_swap teaches as lever photo; retired reorder does not", () => {
  const a = W.planFamilyClose(exp({ id: "i", sku: "KK-0016", lever: "photos", outcome: "keep", closed_reason: "target_keep", policy_flags: { listing_lever: "main_image_swap" } }), NOW);
  eq(a.op, "pattern"); eq(a.row.lever, "photo"); eq(a.row.photo_prior_kind, "main_image_swap");
  eq(W.planFamilyClose(exp({ id: "j", sku: "KK-0016", lever: "photos", outcome: "keep", closed_reason: "target_keep", policy_flags: { listing_lever: "reorder" } }), NOW).op, "none");
});
await check("weak observational prior row is never a keep", () => {
  const r = W.weakPriorRow({ family_key: "beanie", lever: "title", pattern_key: "title:front_load", teacher_sku: "KK-0067" });
  eq(r.strength, "observational"); eq(r.taught_closed_reason, null); eq(r.teacher_experiment_id, null);
});

// ---- writer ----
await check("writer: keep writes one pattern, idempotent on experiment id", async () => {
  const s = memStore([exp({ id: "e1", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep" })]);
  const r1 = await W.writeFamilyCloses(s.store, closeRows(["e1"]), new Date(NOW));
  const r2 = await W.writeFamilyCloses(s.store, closeRows(["e1"]), new Date(NOW));
  eq(s.patterns.length, 1); eq(r1.wrote, 1); eq(r2.wrote, 0); eq(r2.rows[0].result, "pattern_exists"); eq(r1.errors, []);
});
await check("writer: dry run and not-written closes write nothing", async () => {
  const s = memStore([exp({ id: "e1", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep" })]);
  const r = await W.writeFamilyCloses(s.store, { ...closeRows(["e1"]), dry_run: true }, new Date(NOW));
  eq(r.rows[0].result, "planned"); eq(s.patterns.length, 0);
  await W.writeFamilyCloses(s.store, closeRows(["e1"], { closed_written: false }), new Date(NOW));
  eq(s.patterns.length, 0);
});
await check("writer: neutral / not_enough_traffic / is_test closes write nothing", async () => {
  const s = memStore([
    exp({ id: "n1", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "neutral_keep" }),
    exp({ id: "n2", sku: "KK-0017", lever: "title", outcome: "inconclusive", closed_reason: "not_enough_traffic" }),
    exp({ id: "n3", sku: "KK-0022", lever: "title", outcome: "revert", closed_reason: "neutral_revert" }),
  ]);
  const r = await W.writeFamilyCloses(s.store, closeRows(["n1", "n2", "n3"]), new Date(NOW));
  const t = await W.writeFamilyCloses(s.store, closeRows(["n1"], { is_test: true }), new Date(NOW));
  eq(s.patterns.length + s.refusals.length, 0); eq(r.wrote, 0); eq(t.considered, 0);
});
await check("writer: sibling revert refuses and demotes the same-key pattern", async () => {
  const s = memStore([
    exp({ id: "e1", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep" }),
    exp({ id: "e2", sku: "KK-0017", lever: "title", outcome: "revert", closed_reason: "window_harm" }),
  ]);
  await W.writeFamilyCloses(s.store, closeRows(["e1"]), new Date(NOW));
  const r = await W.writeFamilyCloses(s.store, closeRows(["e2"]), new Date(NOW));
  eq(s.refusals.length, 1); eq(s.patterns[0].status, "demoted"); eq(s.patterns[0].demoted_reason, "sibling_revert");
  eq(r.rows[0].result, "refusal_inserted+pattern_demoted");
  await W.writeFamilyCloses(s.store, closeRows(["e2"]), new Date(NOW));
  eq(s.refusals.length, 1, "idempotent refusal");
});
await check("writer: family-watch harm demotes the pattern, refuses, reverts the transfer", async () => {
  const s = memStore([
    exp({ id: "e1", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep" }),
    exp({ id: "w1", sku: "KK-0022", lever: "title", outcome: "revert", closed_reason: "early_harm", policy_flags: { listing_lever: "front_load", family_watch: true, family_pattern_id: "p1" } }),
  ]);
  await W.writeFamilyCloses(s.store, closeRows(["e1"]), new Date(NOW));
  s.transfers.push({ id: "t1", experiment_id: "w1", status: "active" });
  const r = await W.writeFamilyCloses(s.store, closeRows(["w1"]), new Date(NOW));
  eq(s.patterns[0].status, "demoted"); eq(s.patterns[0].demoted_reason, "family_watch_harm"); eq(s.patterns[0].demoted_experiment_id, "w1");
  eq(s.refusals[0].refusal_reason, "family_watch_harm"); eq(s.transfers[0].status, "reverted"); eq(s.transfers[0].harm, true);
  eq(r.rows[0].result, "pattern_demoted+refusal_inserted+transfer_reverted");
  const again = await W.writeFamilyCloses(s.store, closeRows(["w1"]), new Date(NOW));
  eq(again.rows[0].result, "demote_exists+refusal_exists+no_transfer_row"); eq(s.refusals.length, 1);
});
await check("writer: family-watch keep confirms the transfer only (no new teacher)", async () => {
  const s = memStore([exp({ id: "w2", sku: "KK-0022", lever: "title", outcome: "keep", closed_reason: "target_keep", policy_flags: { family_watch: true, family_pattern_id: "p1" } })]);
  s.transfers.push({ id: "t2", experiment_id: "w2", status: "active" });
  await W.writeFamilyCloses(s.store, closeRows(["w2"]), new Date(NOW));
  eq(s.patterns.length, 0); eq(s.transfers[0].status, "kept");
});
await check("writer: later target_keep restores a demoted pattern", async () => {
  const s = memStore([
    exp({ id: "e1", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep" }),
    exp({ id: "e2", sku: "KK-0017", lever: "title", outcome: "revert", closed_reason: "window_harm" }),
    exp({ id: "e3", sku: "KK-0035", lever: "title", outcome: "keep", closed_reason: "target_keep" }),
  ]);
  for (const id of ["e1", "e2", "e3"]) await W.writeFamilyCloses(s.store, closeRows([id]), new Date(NOW));
  eq(s.patterns[0].status, "active"); eq(s.patterns[0].keep_count, 2); eq(s.patterns[0].teacher_experiment_id, "e3");
});
await check("writer: missing tables -> skipped tables_missing, never throws", async () => {
  const s = memStore([exp({ id: "e1", sku: "KK-0016", lever: "title", outcome: "keep", closed_reason: "target_keep" })]);
  s.store.findPattern = async () => { throw new Error('relation "public.brain_family_patterns" does not exist'); };
  const r = await W.writeFamilyCloses(s.store, closeRows(["e1"]), new Date(NOW));
  eq(r.skipped, "tables_missing"); eq(r.errors, []);
});

for (const l of results) console.log(l);
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
