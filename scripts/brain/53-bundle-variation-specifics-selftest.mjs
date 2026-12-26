#!/usr/bin/env node
// KK Brain bundle listing create: variation-group specifics + revive marker on hold.
// Run: node scripts/brain/53-bundle-variation-specifics-selftest.mjs
// Fake DB + fake get_item. No network, no live eBay, no deploy.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SHARED = join(ROOT, "supabase", "functions", "_shared");
const C = await import(pathToFileURL(join(SHARED, "bundleListingCreateCore.ts")).href);
const R = await import(pathToFileURL(join(SHARED, "bundleListingCreate.ts")).href);
const RUN_SRC = readFileSync(join(SHARED, "bundleListingCreate.ts"), "utf8");

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
async function checkAsync(name, fn) {
  try { const r = await fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const CHILD_ASPECTS = {
  Brand: ["Unbranded"], Type: ["Bracelet"], Department: ["Unisex Adults"],
  Color: ["Silver"], Style: ["Chain"], Material: ["Titanium Steel"],
};
const SIZE_ASPECTS = {
  Brand: ["Unbranded"], Type: ["Bracelet"], Department: ["Unisex Adults"],
  Size: ["18CM"], Style: ["Chain"], Material: ["Titanium Steel"],
};

check("sku candidates: parent first, then cache children, then constructed child SKUs", () => {
  const skus = C.specificsSkuCandidates({
    ebaySku: null, code: "KK-0014", groupKey: "KK-0014-GROUP",
    cacheRows: [
      { ebay_sku: "KK-0014-SILVER", listing_status: "active" },
      { ebay_sku: "KK-0014-GOLD", listing_status: "ended" },
      { ebay_sku: "KK-0014-BLACK", listing_status: "active" },
    ],
    variantOptionValues: ["Silver", "Gold", "Black"],
  });
  return skus[0] === "KK-0014" && skus.includes("KK-0014-SILVER") && skus.includes("KK-0014-BLACK")
    && skus.indexOf("KK-0014-SILVER") < skus.indexOf("KK-0014-GOLD");
});
check("sku candidates: single-SKU listing does not add children", () =>
  eq(C.specificsSkuCandidates({ ebaySku: "KK-0013", code: "KK-0013", cacheRows: [{ ebay_sku: "KK-0013-RED", listing_status: "active" }], variantOptionValues: ["Red"] }), ["KK-0013"]));
check("sku candidates: constructed child SKU when cache is empty", () => {
  const skus = C.specificsSkuCandidates({ code: "KK-0014", groupKey: "KK-0014-GROUP", cacheRows: [], variantOptionValues: ["Silver"] });
  return skus.includes("KK-0014-SILVER");
});

check("variation axis Color is omitted; Brand/Type/Material stay", () => {
  const r = C.packAspectsFromSingle({
    singleAspects: CHILD_ASPECTS, categoryAspectNames: ["Brand", "Type", "Color", "Department"],
    packCode: "KK-0014B", kind: "same_2pack", memberNames: ["Titanium Steel Crocodile Chain Bracelet"], memberQtyTotal: 2,
    variationAxis: "Color",
  });
  return r.ok && r.aspects.Brand[0] === "Unbranded" && r.aspects.Type[0] === "Bracelet" && r.aspects.Material[0] === "Titanium Steel"
    && !("Color" in r.aspects);
});
check("variation axis Size is omitted; other specifics stay", () => {
  const r = C.packAspectsFromSingle({
    singleAspects: SIZE_ASPECTS, categoryAspectNames: ["Brand", "Type", "Size"],
    packCode: "KK-0010B", kind: "same_2pack", memberNames: ["Bracelet"], memberQtyTotal: 2,
    variationAxis: "Size",
  });
  return r.ok && r.aspects.Type[0] === "Bracelet" && !("Size" in r.aspects);
});
check("single-SKU pack still copies Color (axis not a variation)", () => {
  const r = C.packAspectsFromSingle({
    singleAspects: { Type: ["Keychain"], Color: ["Red"], Department: ["Women"] },
    categoryAspectNames: ["Type", "Color"], packCode: "KK-0013B", kind: "same_2pack",
    memberNames: ["Cherry Bag Charm"], memberQtyTotal: 2,
  });
  return r.ok && r.aspects.Color[0] === "Red";
});
check("never invents specifics when the child has none", () => {
  const r = C.packAspectsFromSingle({
    singleAspects: null, categoryAspectNames: ["Brand"], packCode: "KK-0014B", kind: "same_2pack",
    memberNames: [], memberQtyTotal: 2, variationAxis: "Color",
  });
  return r.ok === false && r.reason === "single_specifics_unavailable";
});
check("revive marker kept when a hold replaces last_result", () => {
  const next = C.preserveReviveLastResult({ step: "queued", by: "revive", plan: "brain/58" }, { step: "held", reason: "no_real_photos", detail: null });
  return next.by === "revive" && next.plan === "brain/58" && next.step === "held" && R.isReviveQueuedMark({ last_result: next }) === true;
});
check("non-revive last_result is not tagged revive", () => {
  const next = C.preserveReviveLastResult({ step: "queued" }, { step: "held", reason: "no_stock" });
  return next.by === undefined && R.isReviveQueuedMark({ last_result: next }) === false;
});
check("open experiment still refused", () =>
  C.checkGuards({ packCode: "KK-0010B", packTitle: "2-Pack Bracelet", packDoNotList: false, members: [{ code: "KK-0010", name: "Bracelet", ebayDoNotList: false, backorder: false, openExperiment: true }] }).reason === "open_experiment");
check("runner falls back to child SKUs and preserves revive on last_result writes", () =>
  /specificsSkuCandidates\(/.test(RUN_SRC) && /ebay_listing_inventory_cache/.test(RUN_SRC)
  && /preserveReviveLastResult\(/.test(RUN_SRC) && /variationAxis/.test(RUN_SRC));

function fakeDb(tables) {
  const updates = [];
  const chain = (table) => {
    const q = { _t: table, _filters: [], _patch: null, _op: "select" };
    const rows = () => {
      let data = Array.isArray(tables[table]) ? tables[table].slice() : [];
      for (const f of q._filters) data = data.filter(f);
      return data;
    };
    const apply = () => ({ data: rows(), error: tables[table + "__error"] || null });
    q.select = () => q;
    q.eq = (k, v) => { q._filters.push((r) => r[k] === v); return q; };
    q.in = (k, vs) => { q._filters.push((r) => vs.includes(r[k])); return q; };
    q.gte = () => q;
    q.gt = () => q;
    q.is = () => q;
    q.order = () => q;
    q.limit = () => q;
    q.update = (patch) => { q._op = "update"; q._patch = patch; return q; };
    q.insert = (row) => { q._op = "insert"; q._patch = row; return q; };
    q.upsert = () => q;
    q.delete = () => q;
    q.maybeSingle = async () => {
      if (q._op === "update") {
        updates.push({ table, patch: q._patch });
        return { data: rows()[0] ?? null, error: null };
      }
      if (q._op === "insert") {
        updates.push({ table, patch: q._patch });
        return { data: { id: "new-id", ...(q._patch || {}) }, error: null };
      }
      const data = rows();
      return { data: data[0] ?? null, error: tables[table + "__error"] || null };
    };
    q.then = (res, rej) => {
      try {
        if (q._op === "update" || q._op === "insert") {
          updates.push({ table, patch: q._patch });
          return Promise.resolve({ data: rows(), error: null }).then(res, rej);
        }
        return Promise.resolve(apply()).then(res, rej);
      } catch (e) { return Promise.reject(e).then(res, rej); }
    };
    return q;
  };
  return {
    updates,
    from: (t) => chain(t),
    rpc: async () => ({ data: 2, error: null }),
  };
}

const single = {
  id: "p-0014", code: "KK-0014", name: "Titanium Steel Crocodile Chain Bracelet",
  ebay_sku: null, ebay_item_group_key: "KK-0014-GROUP", ebay_status: "active",
  ebay_do_not_list: false, site_only_backorder: false, ebay_category_id: "261987",
  unit_cost: 3, weight_g: 40, price: 19.99, ebay_price_cents: 1999,
  primary_image_url: null, catalog_image_url: null,
};
const variants = [
  { id: "v-silver", product_id: "p-0014", option_name: "Color", option_value: "Silver", is_active: true },
  { id: "v-gold", product_id: "p-0014", option_name: "Color", option_value: "Gold", is_active: true },
  { id: "v-black", product_id: "p-0014", option_name: "Color", option_value: "Black", is_active: true },
];
const cache = [
  { product_id: "p-0014", ebay_sku: "KK-0014-SILVER", listing_status: "active" },
  { product_id: "p-0014", ebay_sku: "KK-0014-GOLD", listing_status: "active" },
  { product_id: "p-0014", ebay_sku: "KK-0014-BLACK", listing_status: "active" },
];

await checkAsync("loadPackSpecifics: parent SKU 404 still copies child inventory specifics", async () => {
  const tried = [];
  const svc = fakeDb({
    ebay_listing_inventory_cache: cache,
    product_variants: variants,
    ebay_category_cache: [{ category_id: "261987", aspects: [{ name: "Brand" }, { name: "Type" }, { name: "Color" }] }],
    product_section_items: [],
  });
  const r = await R.loadPackSpecifics(svc, {
    publish: async () => ({ http: 200, body: {} }),
    readItem: async (sku) => {
      tried.push(sku);
      if (sku === "KK-0014") return { ok: false, aspects: null };
      if (sku === "KK-0014-SILVER") return { ok: true, aspects: CHILD_ASPECTS };
      return { ok: false, aspects: null };
    },
  }, single, null, "KK-0014B", { kind: "same_2pack", members: [{ code: "KK-0014", qty: 2 }] }, [single], "Color");
  return tried[0] === "KK-0014" && tried.includes("KK-0014-SILVER") && r.ok === true
    && r.aspects.Brand[0] === "Unbranded" && r.aspects.Type[0] === "Bracelet" && r.aspects.Material[0] === "Titanium Steel"
    && !("Color" in r.aspects);
});

await checkAsync("loadPackSpecifics: no parent and no child specifics -> unavailable (nothing invented)", async () => {
  const svc = fakeDb({ ebay_listing_inventory_cache: cache, product_variants: variants, ebay_category_cache: [], product_section_items: [] });
  const r = await R.loadPackSpecifics(svc, {
    publish: async () => ({ http: 200, body: {} }),
    readItem: async () => ({ ok: false, aspects: null }),
  }, single, null, "KK-0014B", { kind: "same_2pack", members: [{ code: "KK-0014", qty: 2 }] }, [single], "Color");
  return r.ok === false && r.reason === "single_specifics_unavailable";
});

const NOW = Date.parse("2026-12-26T15:00:00Z");
function holdTables(over = {}) {
  return {
    brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: { bundle_listing_auto: true }, daily_caps: { bundle_listing_auto: 2 } }],
    brain_bundle_pack_marks: [{
      id: "bc124640-c1a3-4dc1-ac57-c36fdcca5513", single_product_id: "p-0014", member_product_ids: ["p-0014", "p-0014"],
      kind: "same_2pack", source: "team_mark", status: "marked",
      last_result: { step: "queued", by: "revive", plan: "brain/58" },
    }],
    products: [single],
    product_variants: variants,
    product_gallery_images: [],
    brain_experiments: over.experiments ?? [],
    brain_listing_diagnoses: [{
      sku: "KK-0014", cause: "healthy", lever: "pack", rank: 1, review_status: "confirmed",
      reviewed_lever: "pack", reviewed_rank: 1, ebay_item_group_key: "KK-0014-GROUP", evidence: {},
      diag_date: "2026-12-26",
    }],
    v_brain_label_cost: [],
    line_items_raw: [],
    ebay_listing_inventory_cache: cache,
    ebay_category_cache: [],
    product_section_items: [],
    brain_choice_snoozes: [],
    brain_notifications: [],
    brain_decisions: [],
    ...over,
  };
}

await checkAsync("hold write keeps last_result.by = revive", async () => {
  const svc = fakeDb(holdTables());
  const r = await R.runBundleCreateAuto(svc, { mark_id: "bc124640-c1a3-4dc1-ac57-c36fdcca5513", is_test: true }, {
    nowMs: NOW,
    publish: async () => ({ http: 200, body: { outcome: "published" } }),
    readItem: async (sku) => sku === "KK-0014-SILVER" ? { ok: true, aspects: CHILD_ASPECTS } : { ok: false, aspects: null },
  });
  const hold = svc.updates.find((u) => u.table === "brain_bundle_pack_marks" && u.patch?.status === "held");
  const item = (r.body.items || [])[0] || {};
  return item.outcome === "held" && hold && hold.patch.last_result?.by === "revive" && hold.patch.last_result?.plan === "brain/58"
    && R.isReviveQueuedMark({ last_result: hold.patch.last_result }) === true;
});

await checkAsync("KK-0010 open experiment still refused (revive does not bypass)", async () => {
  const p10 = { ...single, id: "p-0010", code: "KK-0010", ebay_item_group_key: "KK-0010-GROUP", name: "Titanium Steel Bracelet" };
  const svc = fakeDb(holdTables({
    products: [p10],
    brain_bundle_pack_marks: [{
      id: "mark-0010", single_product_id: "p-0010", member_product_ids: ["p-0010", "p-0010"],
      kind: "same_2pack", source: "team_mark", status: "marked",
      last_result: { step: "queued", by: "revive", plan: "brain/58" },
    }],
    product_variants: [
      { id: "v-18", product_id: "p-0010", option_name: "Size", option_value: "18CM", is_active: true },
      { id: "v-22", product_id: "p-0010", option_name: "Size", option_value: "22CM", is_active: true },
    ],
    brain_experiments: [{ sku: "KK-0010", lever: "image", status: "active", policy_flags: {}, is_test: false }],
    brain_listing_diagnoses: [{
      sku: "KK-0010", cause: "healthy", lever: "pack", rank: 1, review_status: "confirmed",
      reviewed_lever: "pack", reviewed_rank: 1, ebay_item_group_key: "KK-0010-GROUP", evidence: {},
      diag_date: "2026-12-26",
    }],
    ebay_listing_inventory_cache: [
      { product_id: "p-0010", ebay_sku: "KK-0010-18CM", listing_status: "active" },
      { product_id: "p-0010", ebay_sku: "KK-0010-22CM", listing_status: "active" },
    ],
  }));
  const r = await R.runBundleCreateAuto(svc, { mark_id: "mark-0010", dry_run: true, is_test: true }, {
    nowMs: NOW,
    publish: async () => ({ http: 200, body: { outcome: "published" } }),
    readItem: async () => ({ ok: true, aspects: SIZE_ASPECTS }),
  });
  const item = (r.body.items || [])[0] || {};
  return item.outcome === "refused" && item.reason === "open_experiment";
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
