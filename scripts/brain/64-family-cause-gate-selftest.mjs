#!/usr/bin/env node
// KK Brain plan 64 family listing learning -- phase 7 selftest (cause-first gate).
// Module: supabase/functions/_shared/familyListingLearningGate.ts. Pure. No network, eBay, model, or DB.
// Run: node scripts/brain/64-family-cause-gate-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const GATE_PATH = join(SH, "familyListingLearningGate.ts");
const SRC = readFileSync(GATE_PATH, "utf8");
const G = await import(pathToFileURL(GATE_PATH).href);
let S67 = null;
try { S67 = await import(pathToFileURL(join(SH, "brainExperimentStopCore.ts")).href); } catch { S67 = null; }

let failed = 0, passed = 0;
const out = [];
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; out.push("ok   " + name); }
  catch (e) { failed++; out.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const imp = { "KK-1012": 3, "KK-0017": 900, "KK-1013": 120, "KK-0022": 40 };
const gate = (listing, extra = {}) => G.causeFirstGate({ listing, lever: "title", impressions_by_sku: imp, ...extra });

check("purity: no imports, no node:, no Deno, no fetch", () => {
  if (/^\s*import\s/m.test(SRC)) throw new Error("has import");
  if (/node:|Deno\.|\bfetch\(/.test(SRC)) throw new Error("node/Deno/fetch");
});

check("clean listing passes", () => { const r = gate({ sku: "KK-1013", family: "beanie", impressions_30d: 120 }); eq([r.allow, r.reason], [true, null]); });

for (const cause of ["category", "aspects", "stock", "duplicate", "low_image"]) {
  check("open plan 61 " + cause + " cause blocks title experiment", () => {
    const r = gate({ sku: "KK-1013", family: "beanie", impressions_30d: 120, causes: [{ cause, status: "open" }] });
    eq([r.allow, r.reason], [false, "cause_first_" + cause]);
  });
}
check("photo lever also blocked by low_image_count flag name", () => {
  const r = G.causeFirstGate({ listing: { sku: "KK-1013", family: "beanie", causes: ["low_image_count"] }, lever: "photos" });
  eq([r.allow, r.reason], [false, "cause_first_low_image"]);
});
for (const status of ["cleared", "held", "no_lever"]) {
  check("category cause " + status + " releases the gate", () => {
    const r = gate({ sku: "KK-1013", family: "beanie", causes: [{ cause: "category", status }] });
    eq(r.allow, true);
  });
}
check("category cause routes to plan 61 path with family-category inherit, then experiments after clear", () => {
  const open = gate({ sku: "KK-0019", family: "hardware", causes: [{ cause: "category" }] });
  eq([open.allow, open.category_inherit_via], [false, "plan_61"]);
  eq(open.routes, [{ cause: "category", path: "plan_61" }]);
  const after = gate({ sku: "KK-0019", family: "hardware", causes: [{ cause: "category", status: "cleared" }] });
  eq(after.allow, true);
});
check("title_front / price causes are not cause-first blocks", () => {
  eq(gate({ sku: "KK-1013", causes: ["title_front", "price"] }).allow, true);
});

check("KK-1012 duplicate hold (weaker near-duplicate, no canonical marked)", () => {
  const r = gate({ sku: "KK-1012", family: "beanie", impressions_30d: 3 });
  eq([r.allow, r.reason], [false, "near_duplicate_hold"]);
});
check("KK-1012 stays held for transfer too", () => {
  eq(gate({ sku: "KK-1012", family: "beanie" }, { intent: "transfer" }).reason, "near_duplicate_hold");
});
check("owner marks KK-0017 canonical: KK-1012 held, KK-0017 free", () => {
  eq(gate({ sku: "KK-1012", family: "beanie" }, { canonical_marked: ["KK-0017"] }).reason, "near_duplicate_hold");
  eq(gate({ sku: "KK-0017", family: "beanie" }, { canonical_marked: ["KK-0017"] }).allow, true);
});
check("owner marks KK-1012 canonical: KK-1012 free", () => {
  eq(gate({ sku: "KK-1012", family: "beanie" }, { canonical_marked: ["KK-1012"] }).allow, true);
});

check("qty mismatch (plan 61 stock cause, owner 48) not treated as a title cause", () => {
  const r = gate({ sku: "KK-0022", family: "beanie", impressions_30d: 80, causes: [{ cause: "stock", owner: "48", reason: "eBay qty 0 vs site stock 3 (qty sync)" }] });
  eq([r.allow, r.reason], [true, null]);
  eq(r.routes, [{ cause: "qty_mismatch", path: "plan_48" }]);
  if (!r.notes.includes("qty_mismatch_plan_48_not_a_title_cause")) throw new Error("note missing");
});
check("qty_mismatch cause name not a title cause", () => {
  eq(gate({ sku: "KK-0022", family: "beanie", causes: ["qty_mismatch"] }).allow, true);
});
check("real out-of-stock cause (not qty mismatch) still blocks", () => {
  eq(gate({ sku: "KK-0035", family: "beanie", causes: [{ cause: "stock", owner: "none", reason: "out of stock" }] }).reason, "cause_first_stock");
});

check("starved hold: experiment refused by plan 67 start gate (visibility_first)", () => {
  const r = gate({ sku: "KK-1013", family: "beanie", impressions_30d: 12 }, { start_gate: { allowed: false, hold_reason: "visibility_first" } });
  eq([r.allow, r.reason], [false, "visibility_first"]);
});
check("starved hold via real plan 67 startGate (zero pace -> visibility_first)", () => {
  if (!S67 || typeof S67.startGate !== "function") throw new Error("plan 67 startGate not loadable");
  const sg = S67.startGate({ step: "click", rows: [], as_of: "2026-12-19", imported_days: 7 });
  eq(sg.allowed, false);
  eq(gate({ sku: "KK-1013", family: "beanie", impressions_30d: 0 }, { start_gate: sg }).reason, "visibility_first");
});
check("experiment passes when plan 67 start gate allows", () => {
  eq(gate({ sku: "KK-1013", family: "beanie", impressions_30d: 300 }, { start_gate: { allowed: true } }).allow, true);
});
check("transfer lands on a quiet (< 50 impressions) listing once cause-first is clear", () => {
  const r = gate({ sku: "KK-1013", family: "beanie", impressions_30d: 4 }, { intent: "transfer", start_gate: { allowed: false, hold_reason: "visibility_first" } });
  eq([r.allow, r.intent], [true, "transfer"]);
  if (!r.notes.includes("quiet_listing_transfer_allowed_cause_first_clear")) throw new Error("note missing");
});
check("transfer still blocked by an open cause-first cause", () => {
  eq(gate({ sku: "KK-1013", family: "beanie", causes: ["aspects"] }, { intent: "transfer" }).reason, "cause_first_aspects");
});
check("cause-first wins over start gate reason", () => {
  eq(gate({ sku: "KK-1013", causes: ["category"] }, { start_gate: { allowed: false } }).reason, "cause_first_category");
});

check("season rank: in-season families first among listings that passed the gate", () => {
  const mk = (sku, family, causes) => ({ sku, family, gate: gate({ sku, family, causes }, { canonical_marked: ["KK-0017"] }) });
  const items = [
    mk("KK-0008", "charm_keychain"),
    mk("KK-1013", "beanie"),
    mk("KK-0023", "charm_keychain", ["category"]),
    mk("KK-0017", "beanie"),
    mk("KK-0002", "bag"),
  ];
  const ranked = G.rankGatePassed(items, ["beanie"]).map((x) => x.sku);
  eq(ranked, ["KK-1013", "KK-0017", "KK-0008", "KK-0002"]);
});

const probes = [{ sku: "KK-0017", lever: "title", family: "beanie" }];
check("revive wait: family probe freeze holds the lever", () => {
  eq(G.reviveGate({ sku: "KK-1013", family: "beanie" }, "title", probes), { wait: true, reason: "family_probe_freeze", group_listing: false });
  eq(gate({ sku: "KK-1013", family: "beanie" }, { probes }).reason, "family_probe_freeze");
});
check("revive proceeds when no family freeze on that lever", () => {
  eq(G.reviveGate({ sku: "KK-1013", family: "beanie" }, "photos", probes).wait, false);
  eq(G.reviveGate({ sku: "KK-0008", family: "charm_keychain" }, "title", probes).wait, false);
  eq(G.reviveGate({ sku: "KK-0017", family: "beanie" }, "title", probes).wait, false);
});

check("group listing uses the same gate (same result as single)", () => {
  const cases = [
    [{ sku: "KK-1013", family: "beanie", causes: ["aspects"] }, {}],
    [{ sku: "KK-1012", family: "beanie" }, {}],
    [{ sku: "KK-0022", family: "beanie", causes: [{ cause: "stock", owner: "48" }] }, {}],
    [{ sku: "KK-1013", family: "beanie" }, { probes }],
    [{ sku: "KK-1013", family: "beanie" }, { start_gate: { allowed: false } }],
  ];
  for (const [l, extra] of cases) {
    const single = gate({ ...l, is_variation_group: false }, extra);
    const group = gate({ ...l, is_variation_group: true }, extra);
    eq([group.allow, group.reason, group.open_causes], [single.allow, single.reason, single.open_causes], l.sku);
    eq(group.group_listing, true);
  }
  eq(G.reviveGate({ sku: "KK-1013", family: "beanie", is_variation_group: true }, "title", probes).wait, true);
});

check("protected listings hold (frozen coin, DNL)", () => {
  eq(gate({ sku: "KK-0067", family: "coin" }).reason, "protected_frozen_coin");
  eq(gate({ sku: "KK-0025" }).reason, "protected_do_not_list");
});
check("gate never ends, merges, or withdraws", () => {
  if (/\b(end_listing|endItem|merge|withdraw)\b/i.test(SRC)) throw new Error("end/merge action present");
});

console.log(out.join("\n"));
console.log((failed ? "FAIL" : "PASS") + " " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
