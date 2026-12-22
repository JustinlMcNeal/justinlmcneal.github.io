#!/usr/bin/env node
// KK Brain plan 70 phase 7 -- live-DB DRY RUN of listing_diagnose (rules v2) and the multi-buy auto scan.
// Read-only: service client wrapped so insert/update/upsert/delete throw; fetch to any non-Supabase host throws (no eBay).
// Row counts of brain_experiments / brain_act_log / brain_listing_diagnoses are compared before and after.
// Writes docs/plans/brain/70-smart-ctr-and-nonblocking-multibuy/EVIDENCE.md. Never prints keys.
// Run: node scripts/brain/70-live-dry-run.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { registerHooks } from "node:module";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [".env", ".env.local"]) {
  let txt = ""; try { txt = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) { const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim(); }
}
// Deno-style https import of supabase-js -> the repo's npm package (local dry run only).
const STUB = ["inventoryEbayVariationSyncUtils.ts", "inventoryEbaySyncUtils.ts"];
const mbSrc = readFileSync(join(ROOT, "supabase/functions/_shared/brainQtyMultiBuyAuto.ts"), "utf8");
const stubUrl = (file) => { const m = mbSrc.match(new RegExp("import\\s*\\{([^}]*)\\}\\s*from\\s*\"\\./" + file.replace(".", "\\.") + "\"")); const names = (m ? m[1] : "").split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop()).filter(Boolean);
  return "data:text/javascript," + encodeURIComponent(names.map((n) => "export const " + n + " = () => { throw new Error('dry_run_stub'); };").join("\n")); };
registerHooks({ resolve(spec, ctx, next) { if (spec.startsWith("https://esm.sh/@supabase/supabase-js")) return next("@supabase/supabase-js", { ...ctx, parentURL: pathToFileURL(join(ROOT, "package.json")).href }); const r = next(spec, ctx); const hit = STUB.find((f) => r.url.endsWith("/" + f)); if (hit) return { url: stubUrl(hit), shortCircuit: true }; return r; } });
const SUPA = process.env.SUPABASE_URL;
const realFetch = globalThis.fetch;
const blocked = [];
globalThis.fetch = async (input, init) => {
  const url = String(typeof input === "string" ? input : input?.url ?? input);
  if (!url.startsWith(SUPA)) { blocked.push(url.split("?")[0]); throw new Error("dry_run_blocked_fetch"); }
  const method = String(init?.method ?? (typeof input === "object" && input?.method) ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !url.includes("/rest/v1/rpc/")) { blocked.push(method + " " + url.split("?")[0]); throw new Error("dry_run_blocked_write"); }
  return realFetch(input, init);
};
const sb = createClient(SUPA, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const SH = join(ROOT, "supabase/functions/_shared");
const DM = await import(pathToFileURL(join(SH, "listingDiagnosisMode.ts")).href);
const MB = await import(pathToFileURL(join(SH, "brainQtyMultiBuyAuto.ts")).href);
const must = (r, what) => { if (r.error) throw new Error(what + ": " + r.error.message); return r.data ?? []; };
const cnt = async (t) => (await sb.from(t).select("*", { count: "exact", head: true })).count;
const counts = async () => ({ brain_experiments: await cnt("brain_experiments"), brain_act_log: await cnt("brain_act_log"), brain_listing_diagnoses: await cnt("brain_listing_diagnoses") });
const before = await counts();

// ---- diagnosis dry run (new rules)
const io0 = DM.supabaseDiagnosisIo(sb);
const io = { loadSources: io0.loadSources, writeDiagnoses: async () => { throw new Error("dry run is read-only"); } };
const res = await DM.runListingDiagnose(io, { dryRun: true });
if (!res.body.ok) { console.error(JSON.stringify(res.body).slice(0, 500)); process.exit(1); }
const rows = res.body.diagnoses;

// ---- stored (old rules) rows: latest diag_date
const lastDate = must(await sb.from("brain_listing_diagnoses").select("diag_date").order("diag_date", { ascending: false }).limit(1), "last")[0]?.diag_date ?? null;
const old = lastDate ? must(await sb.from("brain_listing_diagnoses").select("ebay_listing_id, sku, cause, lever, rank, expected_profit, rules_version").eq("diag_date", lastDate), "old") : [];
const oldBy = new Map(old.map((r) => [String(r.ebay_listing_id), r]));

// ---- multi-buy scan dry run
let mb = null, mbErr = null;
try { mb = await MB.runQtyMultiBuyAuto(sb, { dryRun: true, supabaseUrl: SUPA, serviceKey: "", cronSecret: null }); } catch (e) { mbErr = String(e?.message ?? e); }
const openMb = must(await sb.from("brain_experiments").select("id, sku, status, created_at, is_test").eq("lever", "multi_buy").in("status", ["proposed", "active"]), "open mb");
const after = await counts();

// ---- tables
const BT = String.fromCharCode(96); const c = (s) => BT + s + BT;
const pct = (v) => (v === null || v === undefined ? "—" : (Number(v) * 100).toFixed(2) + "%");
const n2 = (v) => (v === null || v === undefined ? "—" : Number(v).toFixed(2));
const tr = (r) => r.evidence?.traffic ?? {};
const thr = (r) => { const t = tr(r); return t.ctr_benchmark == null && t.ctr_floor == null ? null : Math.max(0.7 * Number(t.ctr_benchmark ?? 0), Number(t.ctr_floor ?? 0)); };
const L = [];
const tally = (arr, k) => { const m = {}; for (const r of arr) { const v = (typeof k === "function" ? k(r) : r[k]) ?? "none"; m[v] = (m[v] ?? 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([a, b]) => a + " " + b).join(", ") || "none"; };
L.push("# Evidence — plan 70 smart CTR and non-blocking multi-buy", "", "## Phase 7 — selftests + live-DB dry run (" + res.body.diag_date + " ET)", "");
L.push("Read-only. Diagnosis: " + c("runListingDiagnose({ dryRun: true })") + " with rules v" + DM.RULES_VERSION + " over " + c("supabaseDiagnosisIo") + " (writer throws). Multi-buy: " + c("runQtyMultiBuyAuto({ dryRun: true })") + ". Script " + c("scripts/brain/70-live-dry-run.mjs") + " blocks non-GET Supabase calls and every non-Supabase host. Not deployed; local code against live DB.", "");
L.push("- Row counts before / after: " + Object.keys(before).map((k) => k + " " + before[k] + " / " + after[k]).join("; ") + " -> " + (JSON.stringify(before) === JSON.stringify(after) ? "**no change (no write)**" : "**CHANGED**"));
L.push("- Blocked calls (writes or non-Supabase hosts): " + (blocked.length ? blocked.join(", ") : "none"));
L.push("- Diagnosis: active_listings " + res.body.active_listings + ", rows " + rows.length + ", excluded " + (res.body.excluded.join(", ") || "none") + ", missing listing id " + (res.body.missing_listing_id.join(", ") || "none") + ", marketplace_writes " + res.body.marketplace_writes + ", written " + res.body.written);
L.push("- Causes (new): " + tally(rows, "cause"));
L.push("- Causes (stored " + (lastDate ?? "none") + ", rules v" + (old[0]?.rules_version ?? "?") + "): " + tally(old, "cause"));
L.push("- CTR basis: " + tally(rows, (r) => tr(r).ctr_basis) + "; thin (fallback to total-CTR rule): " + rows.filter((r) => tr(r).ctr_thin).length + "; CTR-exhausted: " + (rows.filter((r) => tr(r).ctr_exhausted).map((r) => r.sku).join(", ") || "none"), "");

L.push("### Before vs after cause", "", "| SKU | Listing | Old cause / lever | New cause / lever | CTR basis | Thin | Exhausted |", "|---|---|---|---|---|---|---|");
for (const r of rows) { const o = oldBy.get(String(r.ebay_listing_id)); const t = tr(r);
  L.push("| " + [r.sku, r.ebay_listing_id, o ? o.cause + " / " + (o.lever ?? "none") : "—", r.cause + " / " + (r.lever ?? "none") + (o && o.cause !== r.cause ? " **(changed)**" : ""), t.ctr_basis ?? "—", t.ctr_thin ? "yes" : "no", t.ctr_exhausted ? "yes" : "no"].join(" | ") + " |"); }
const k70 = rows.find((r) => r.sku === "KK-0070");
L.push("", "- KK-0070: " + (k70 ? "old " + (oldBy.get(String(k70.ebay_listing_id))?.cause ?? "—") + " -> new " + k70.cause + (k70.cause !== "healthy" ? " (left healthy: yes)" : " (**still healthy**)") : "no row"), "");

L.push("### Raw vs smoothed search CTR near threshold (within ±40% of threshold, judged listings)", "", "| SKU | Search imp | Search views | Days | Raw | Smoothed | Prior | Benchmark | Floor | Threshold | Basis | Cause |", "|---|---|---|---|---|---|---|---|---|---|---|---|");
const near = rows.filter((r) => { const t = tr(r), th = thr(r); const s = t.smoothed_search_ctr ?? t.search_ctr; return th && s != null && Math.abs(s - th) <= 0.4 * th; });
for (const r of near) { const t = tr(r); L.push("| " + [r.sku, t.search_impressions_30d ?? "—", t.search_views_30d ?? "—", t.search_days ?? "—", pct(t.search_ctr), pct(t.smoothed_search_ctr), pct(t.prior_ctr), pct(t.ctr_benchmark), pct(t.ctr_floor), pct(thr(r)), t.ctr_basis ?? "—", r.cause].join(" | ") + " |"); }
if (!near.length) L.push("| none near threshold | | | | | | | | | | | |");

L.push("", "### Top 20: new priority_score queue vs old expected-profit order", "", "| # | New (priority_score) | Score | Cause | Old (expected_profit) | Expected $ | Stored rank v1 |", "|---|---|---|---|---|---|---|");
const ranked = rows.filter((r) => r.rank != null).sort((a, b) => a.rank - b.rank);
const byOld = [...rows].sort((a, b) => (Number(b.expected_profit ?? 0) - Number(a.expected_profit ?? 0)) || String(a.sku).localeCompare(String(b.sku)));
for (let i = 0; i < Math.min(20, rows.length); i++) { const a = ranked[i], b = byOld[i];
  L.push("| " + [i + 1, a?.sku ?? "—", n2(a?.priority_score), a?.cause ?? "—", b?.sku ?? "—", n2(b?.expected_profit), oldBy.get(String(b?.ebay_listing_id))?.rank ?? "—"].join(" | ") + " |"); }
const nullScore = rows.filter((r) => r.priority_score == null).length;
L.push("", "- Rows with null priority_score: " + nullScore, "");

const lowctr = rows.filter((r) => r.cause === "low_ctr");
const badLow = lowctr.filter((r) => { const lv = r.lever; const al = r.evidence?.allowed_levers ?? []; const scope = r.evidence?.photo_scope ?? r.evidence?.photo_slot ?? null;
  return (lv && !["photos", "title"].includes(lv)) || al.some((x) => !["photos", "title"].includes(x)) || (lv === "photos" && scope && scope !== "hero"); });
L.push("### Lever check", "", "- low_ctr rows: " + lowctr.length + " (" + (lowctr.map((r) => r.sku + ":" + (r.lever ?? "none")).join(", ") || "none") + ")");
L.push("- low_ctr rows naming gallery photo, description, or item specifics: **" + badLow.length + "**" + (badLow.length ? " (" + badLow.map((r) => r.sku).join(", ") + ")" : ""));
L.push("- low_conversion: " + (rows.filter((r) => r.cause === "low_conversion").map((r) => r.sku).join(", ") || "none"), "");

const thinFlip = rows.filter((r) => { const o = oldBy.get(String(r.ebay_listing_id)); return tr(r).ctr_thin && o && o.cause !== r.cause; });
L.push("### Thin search data flips", "", "- Listings on the total-CTR fallback whose cause changed: " + (thinFlip.length ? thinFlip.map((r) => r.sku + " " + oldBy.get(String(r.ebay_listing_id)).cause + "->" + r.cause).join(", ") : "**none**"), "");

L.push("### Multi-buy auto scan (dry run)", "");
if (mbErr) L.push("- **ERROR**: " + mbErr);
else { const m = mb.multi_buy;
  L.push("- ok " + mb.ok + ", enabled " + m.enabled + ", scanned " + m.scanned + ", planned " + m.planned.length + ", written " + m.written.length + ", errors " + (m.errors.join("; ") || "none") + (mb.errors.length ? ", top errors " + mb.errors.join("; ") : ""));
  L.push("- Planned: " + (m.planned.map((p) => p.sku + " buy" + p.tier + " -" + p.pct + "%").join(", ") || "none"));
  L.push("- Skips by reason: " + (Object.entries(m.skip_reasons).map(([a, b]) => a + " " + b).join(", ") || "none"));
  L.push("- Diagnosis gate: " + (m.diagnosis ? JSON.stringify({ held: m.diagnosis.held, skipped: m.diagnosis.skipped }) : "not used (hygiene, no diagnosis lever)"));
  L.push("- Qty lower (same run, dry): planned " + mb.qty_lower.planned.length + ", written " + mb.qty_lower.written.length); }
L.push("", "### Open multi_buy experiments to cancel in phase 8 (closed reason plan70_hygiene)", "", "| Experiment id | SKU | Status | Created | Test |", "|---|---|---|---|---|");
for (const e of openMb) L.push("| " + [e.id, e.sku, e.status, String(e.created_at).slice(0, 10), e.is_test ? "yes" : "no"].join(" | ") + " |");
if (!openMb.length) L.push("| none | | | | |");
L.push("");
const out = join(ROOT, "docs/plans/brain/70-smart-ctr-and-nonblocking-multibuy/EVIDENCE.md");
let prev = ""; try { prev = readFileSync(out, "utf8"); } catch {}
writeFileSync(out, (prev ? prev.trimEnd() + "\n\n" : "") + L.join("\n").replace(/^# Evidence.*\n\n/, prev ? "" : "$&") + "\n");
console.log(JSON.stringify({ rows: rows.length, causes: tally(rows, "cause"), old: tally(old, "cause"), lastDate, near: near.length, lowctr: lowctr.length, badLow: badLow.length, thinFlip: thinFlip.length, k70: k70?.cause, nullScore, openMb: openMb.length, mb: mbErr ?? { planned: mb.multi_buy.planned.length, written: mb.multi_buy.written.length, skips: mb.multi_buy.skip_reasons, errs: mb.multi_buy.errors.concat(mb.errors) }, blocked, same: JSON.stringify(before) === JSON.stringify(after) }));
process.exit(JSON.stringify(before) === JSON.stringify(after) && !badLow.length && !mbErr ? 0 : 2);
