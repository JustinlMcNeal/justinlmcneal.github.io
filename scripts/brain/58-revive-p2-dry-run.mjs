#!/usr/bin/env node
// KK Brain plan 58 phase 2 -- revive pass DRY RUN against live data (read-only).
// Run: node scripts/brain/58-revive-p2-dry-run.mjs
// runRevivePass({ dryRun: true }) writes nothing and calls no optimizer. Flags mirror brain-ebay-pulse.
// Never prints keys.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
for (const f of [".env", ".env.local"]) {
  let txt = ""; try { txt = readFileSync(join(ROOT, f), "utf8"); } catch { continue; }
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
  }
}
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const R = await import(pathToFileURL(join(ROOT, "supabase/functions/_shared/brainRevive.ts")).href);

const countDecisions = async () => (await sb.from("brain_decisions").select("id", { count: "exact", head: true }).eq("actor", "revive")).count;
const st = await sb.from("brain_settings").select("acts_enabled, act_type_enabled").eq("id", 1).maybeSingle();
const on = st.data?.acts_enabled === true;
const ate = on ? (st.data.act_type_enabled ?? {}) : {};
const flags = {
  listing_text_auto: ate.ebay_listing_text_auto === true, price_auto: ate.ebay_price_optimize_auto === true,
  ads_auto: ate.ebay_ads_optimize_auto === true, best_offer_auto: ate.ebay_best_offer_optimize_auto === true,
  image_auto: ate.image_optimize_ebay === true, bundle_auto: ate.bundle_listing_auto === true,
};
const before = await countDecisions();
const r = await R.runRevivePass(sb, { dryRun: true, cap: 5, flags, handoff: null });
const after = await countDecisions();
const bells = await sb.from("brain_notifications").select("sku, dedupe_key").eq("theme", "revive").is("dismissed_at", null);
const perSku = {};
for (const b of bells.data ?? []) { const k = b.sku ?? b.dedupe_key; perSku[k] = (perSku[k] ?? 0) + 1; }
const maxPerSku = Math.max(0, ...Object.values(perSku));
console.log(JSON.stringify({
  acts_enabled: on, flags,
  scanned: r.scanned, handoff_steps: r.handoff_steps, optimizer_off: r.optimizer_off, proposals: r.proposals, propose_ends: r.propose_ends,
  graduated: r.graduated, over_cap: r.over_cap, rows_written: r.rows_written, handoffs_called: r.handoffs,
  paused: r.paused, blocked: r.blocked,
  items: r.items.map((i) => ({ sku: i.sku, kind: i.kind, step: i.step, lever: i.lever, route: i.route, note: i.note })),
  revive_decisions_before: before, revive_decisions_after: after, new_proposal_rows: after - before,
  open_revive_bells: (bells.data ?? []).length, open_bell_keys: Object.keys(perSku).length, max_open_bells_per_sku: maxPerSku,
}, null, 2));
const ok = r.rows_written === 0 && after === before && r.proposals === 0 && maxPerSku <= 1;
console.log(ok ? "DRY RUN OK" : "DRY RUN CHECK FAILED");
process.exit(ok ? 0 : 1);
