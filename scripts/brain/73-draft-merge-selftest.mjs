#!/usr/bin/env node
// Plan 73 draft-merge core selftest. No I/O. Run: node scripts/brain/73-draft-merge-selftest.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  planDraftDiff,
  resolveUnitPrice,
  resolveWeight,
} from "../../supabase/functions/_shared/parcelDraftCore.ts";

const src = readFileSync(fileURLToPath(new URL("../../supabase/functions/_shared/parcelDraftCore.ts", import.meta.url)), "utf8");
let failed = 0;
let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + ": " + (e && e.message ? e.message : e));
  }
}

const NOW = new Date("2026-12-27T15:00:00Z");
const CFG = { dismiss_snooze_days: 14, quote_max_age_days: 180, cover_days: 45, hard_cap_grams: 8500, volume_factor: 1.25, fx_rate: 7.21, soft_cap_usd: 500 };

const line = (over = {}) => ({
  product_id: "p1",
  variant_label: null,
  code: "KK-0001",
  name: "Beanie",
  qty: 4,
  last_unit_price_cny: 12,
  last_unit_weight_g: 80,
  sell_price_usd: 18,
  days_of_cover: 10,
  units_30d: 6,
  units_90d: 12,
  sellable: 1,
  ...over,
});

check("core has no I/O imports", () => {
  assert.equal(/from\s+["']node:/.test(src), false);
  assert.equal(/from\s+["']https:\/\//.test(src), false);
  assert.equal(/import\s+.*Deno/.test(src), false);
});

check("empty plan inserts crew rows", () => {
  const d = planDraftDiff([line()], [], CFG, NOW);
  assert.equal(d.inserts.length, 1);
  assert.equal(d.inserts[0].source, "brain");
  assert.equal(d.inserts[0].price_source, "parcel_history");
  assert.equal(d.updates.length, 0);
  assert.equal(d.removes.length, 0);
});

check("rerun is a no-op", () => {
  const first = planDraftDiff([line()], [], CFG, NOW);
  const rows = first.inserts.map((r, i) => ({ id: "c" + i, ...r }));
  const second = planDraftDiff([line()], rows, CFG, NOW);
  assert.equal(second.inserts.length, 0);
  assert.equal(second.updates.length, 0);
  assert.equal(second.removes.length, 0);
});

check("manual row untouched", () => {
  const manual = { id: "m1", product_id: "p1", variant_label: null, source: "manual", status: "planned", owner_edited: false, qty: 2, unit_price_cny: 9, unit_weight_g: 70 };
  const d = planDraftDiff([line()], [manual], CFG, NOW);
  assert.equal(d.inserts.length, 0);
  assert.equal(d.updates.length, 0);
  assert.equal(d.removes.length, 0);
});

check("owner-edited crew row untouched", () => {
  const edited = { id: "b1", product_id: "p1", variant_label: null, source: "brain", status: "planned", owner_edited: true, qty: 1, unit_price_cny: 3, unit_weight_g: 10 };
  const d = planDraftDiff([line()], [edited], CFG, NOW);
  assert.equal(d.inserts.length, 0);
  assert.equal(d.updates.length, 0);
  assert.equal(d.removes.length, 0);
});

check("stale crew row removed", () => {
  const stale = { id: "b2", product_id: "p9", variant_label: null, source: "brain", status: "planned", owner_edited: false, qty: 2, unit_price_cny: 5, unit_weight_g: 20 };
  const d = planDraftDiff([line()], [stale], CFG, NOW);
  assert.equal(d.removes.length, 1);
  assert.equal(d.removes[0].id, "b2");
  assert.equal(d.inserts.length, 1);
});

check("dismissed product not re-added within 14 days", () => {
  const dismissed = {
    id: "d1", product_id: "p1", variant_label: null, source: "brain", status: "removed",
    owner_edited: false, dismissed_until: "2027-01-05T15:00:00Z", qty: 4,
  };
  const d = planDraftDiff([line({ days_of_cover: 30 })], [dismissed], CFG, NOW);
  assert.equal(d.inserts.length, 0);
});

check("dismissed product re-added when cover collapses", () => {
  const dismissed = {
    id: "d1", product_id: "p1", variant_label: null, source: "brain", status: "removed",
    owner_edited: false, dismissed_until: "2027-01-05T15:00:00Z", qty: 4,
  };
  const d = planDraftDiff([line({ days_of_cover: 10 })], [dismissed], CFG, NOW);
  assert.equal(d.inserts.length, 1);
});

check("Justin rows fill the cap so crew inserts nothing", () => {
  const heavy = { id: "m2", product_id: "px", variant_label: null, source: "manual", status: "planned", qty: 100, unit_price_cny: 1, unit_weight_g: 90 };
  const d = planDraftDiff([line()], [heavy], CFG, NOW);
  assert.equal(d.inserts.length, 0);
  assert.ok(d.notes.some((n) => /cap/i.test(n)));
});

check("price branch parcel history", () => {
  const r = resolveUnitPrice({ last_unit_price_cny: 8.5, owner_quote_cny: 3, unit_cost: 99 }, CFG, NOW);
  assert.equal(r.price_source, "parcel_history");
  assert.equal(r.unit_price_cny, 8.5);
});

check("price branch owner quote", () => {
  const r = resolveUnitPrice({ last_unit_price_cny: null, owner_quote_cny: 6.2, owner_quote_at: "2026-12-01T00:00:00Z", unit_cost: 99 }, CFG, NOW);
  assert.equal(r.price_source, "owner_quote");
  assert.equal(r.unit_price_cny, 6.2);
});

check("quote older than 180 days needs data", () => {
  const r = resolveUnitPrice({ last_unit_price_cny: null, owner_quote_cny: 6.2, owner_quote_at: "2026-01-01T00:00:00Z", unit_cost: 99 }, CFG, NOW);
  assert.equal(r.needs_data, true);
});

check("unit_cost never used as a yen price", () => {
  const r = resolveUnitPrice({ last_unit_price_cny: null, owner_quote_cny: null, unit_cost: 4.5 }, CFG, NOW);
  assert.equal(r.needs_data, true);
  const d = planDraftDiff([line({ last_unit_price_cny: null, unit_price_cny: null, unit_cost: 4.5 })], [], CFG, NOW);
  assert.equal(d.inserts.length, 0);
  assert.equal(d.needsData.length, 1);
});

check("weight ladder import then product then needs data", () => {
  assert.equal(resolveWeight({ last_unit_weight_g: 40, weight_g: 90 }).weight_source, "parcel_history");
  assert.equal(resolveWeight({ last_unit_weight_g: null, weight_g: 90 }).weight_source, "product");
  assert.equal(resolveWeight({ last_unit_weight_g: null, weight_g: null }).needs_data, true);
});

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
