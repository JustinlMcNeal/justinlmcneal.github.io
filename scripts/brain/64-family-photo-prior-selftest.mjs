#!/usr/bin/env node
// KK Brain plan 64 family listing learning -- phase 6 selftest (photo optimizer prior).
// Module: supabase/functions/_shared/familyListingLearningPhoto.ts. Pure. No network, eBay, model, or DB.
// Run: node scripts/brain/64-family-photo-prior-selftest.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const SRC = readFileSync(join(SH, "familyListingLearningPhoto.ts"), "utf8");
const P = await import(pathToFileURL(join(SH, "familyListingLearningPhoto.ts")).href);
const C = await import(pathToFileURL(join(SH, "familyListingLearningCore.ts")).href);

let failed = 0, passed = 0;
const out = [];
function check(name, fn) {
  try { if (fn() === false) throw new Error("assertion false"); passed++; out.push("ok   " + name); }
  catch (e) { failed++; out.push("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); };

const FAM = Object.keys(C.DEFAULT_FAMILY_MAP).find((f) => C.DEFAULT_FAMILY_MAP[f].filter((s) => !C.isFrozenTeacher(s) && !C.isDnlSku(s)).length >= 3);
const MEM = C.DEFAULT_FAMILY_MAP[FAM].filter((s) => !C.isFrozenTeacher(s) && !C.isDnlSku(s));
const [TEACH, SIB, SIB2] = MEM;
const own = (sku, n = 3, extra = 1) => {
  const urls = Array.from({ length: n }, (_, i) => "https://img.kk/" + sku + "/" + (i + 1) + ".jpg");
  const pool = urls.concat(Array.from({ length: extra }, (_, i) => "https://img.kk/" + sku + "/x" + (i + 1) + ".jpg"));
  return { urls, real_pool: pool };
};
const pat = (o = {}) => ({ id: "p1", family_key: FAM, lever: "photo", pattern_key: "photo:main_image_swap", photo_prior_kind: "main_image_swap", strength: "target_keep", status: "active", teacher_sku: TEACH, ...o });
const base = (o = {}) => ({ target: { sku: SIB, stock: 5 }, patterns: [pat()], refusals: [], probes: [], own: own(SIB), sibling_urls: own(TEACH).real_pool, cap_remaining: 3, ...o });

check("no generator / network / node: imports in module", () => !/from\s+["'](node:|https?:)/.test(SRC) && !/generateImage|fetch\(/.test(SRC));
check("prior pick: proven main swap -> apply_watch with own photo 2 as main", () => {
  const r = P.planFamilyPhoto(base());
  eq(r.mode, "apply_watch"); eq(r.kind, "main_image_swap"); eq(r.edit, { op: "reorder", params: { order: [1, 0, 2] } });
  eq(r.source_url, own(SIB).urls[1]); eq(r.rules_version, 2); eq(r.family_watch, true);
});
check("prior pick: proven append uses this SKU's unused real photo", () => {
  const r = P.planFamilyPhoto(base({ patterns: [pat({ photo_prior_kind: "unused_real_append", pattern_key: "photo:unused_real_append" })] }));
  eq(r.mode, "apply_watch"); eq(r.edit, { op: "append", params: { url: "https://img.kk/" + SIB + "/x1.jpg" } });
});
check("prior pick: weak observational prior only prefers own experiment edit", () => {
  const r = P.planFamilyPhoto(base({ patterns: [pat({ strength: "observational" })] }));
  eq(r.mode, "weak_prior"); eq(r.rules_version, undefined);
});
check("prior pick: proven beats weak", () => eq(P.planFamilyPhoto(base({ patterns: [pat({ id: "w", strength: "observational" }), pat()] })).pattern_id, "p1"));
check("retired kinds (brighten / secondary reorder) never transfer", () => {
  for (const k of ["brighten", "secondary_reorder", "crop", null]) eq(P.planFamilyPhoto(base({ patterns: [pat({ photo_prior_kind: k })] })).mode, "none", String(k));
});
check("refusal and demoted pattern ignored", () => {
  eq(P.planFamilyPhoto(base({ refusals: [{ family_key: FAM, lever: "photo", pattern_key: "photo:main_image_swap", active: true }] })).mode, "none");
  eq(P.planFamilyPhoto(base({ patterns: [pat({ status: "demoted" })] })).mode, "none");
});
check("teacher does not receive its own pattern", () => eq(P.planFamilyPhoto(base({ target: { sku: TEACH, stock: 5 }, own: own(TEACH) })).mode, "none"));
check("group listing is one listing and is eligible", () => {
  const r = P.planFamilyPhoto(base({ target: { sku: SIB2, stock: 4, is_variation_group: true }, own: own(SIB2, 4) }));
  eq(r.mode, "apply_watch"); eq(r.edit.params.order, [1, 0, 2, 3]);
});
check("real-photo refuse: sibling photo in pool is never used", () => {
  const o = own(SIB, 3, 0); const t = own(TEACH);
  o.real_pool = o.real_pool.concat(t.real_pool[0]);
  const r = P.planFamilyPhoto(base({ patterns: [pat({ photo_prior_kind: "unused_real_append" })], own: o }));
  eq(r.mode, "none"); eq(r.reason, "real_photo_refuse_no_unused_own_real");
});
check("real-photo refuse: generated / non-real provenance in gallery", () => {
  const o = own(SIB); o.provenance = { [o.urls[1]]: "generated" };
  const r = P.planFamilyPhoto(base({ own: o })); eq(r.mode, "none"); eq(r.reason, "real_photo_refuse_gallery_not_all_own_real");
});
check("real-photo refuse: gallery url outside own pool", () => {
  const o = own(SIB); o.urls = [o.urls[0], "https://cdn.other/abc.jpg"];
  eq(P.planFamilyPhoto(base({ own: o })).mode, "none");
});
check("single-photo listing cannot main swap", () => eq(P.planFamilyPhoto(base({ own: own(SIB, 1, 0) })).reason, "real_photo_refuse_too_few_photos"));
check("frozen coin / DNL / backorder / 0-stock never get a write", () => {
  for (const s of C.FAMILY_FROZEN_SKUS) eq(P.planFamilyPhoto(base({ target: { sku: s, stock: 3 } })).mode === "apply_watch", false, s);
  eq(P.planFamilyPhoto(base({ target: { sku: SIB, stock: 5, ebay_do_not_list: true } })).reason, "protected_do_not_list");
  eq(P.planFamilyPhoto(base({ target: { sku: SIB, stock: 5, backorder: true } })).reason, "protected_backorder");
  eq(P.planFamilyPhoto(base({ target: { sku: SIB, stock: 0 } })).reason, "protected_zero_stock");
});
check("cause-first, near-duplicate, probe freeze, cap hold", () => {
  eq(P.planFamilyPhoto(base({ target: { sku: SIB, stock: 5, cause_hold: "low_image" } })).reason, "cause_first_low_image");
  eq(P.planFamilyPhoto(base({ near_duplicate_hold: true })).reason, "near_duplicate_hold");
  eq(P.planFamilyPhoto(base({ probes: [{ sku: SIB2, lever: "photos", family: FAM }] })).reason, "family_probe_freeze");
  eq(P.planFamilyPhoto(base({ cap_remaining: 0 })).reason, "nightly_cap");
});

for (const l of out) console.log(l);
console.log((failed ? "FAIL" : "PASS") + " " + passed + "/" + (passed + failed));
process.exit(failed ? 1 : 0);
