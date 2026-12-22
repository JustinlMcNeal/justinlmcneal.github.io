#!/usr/bin/env node
import assert from "node:assert/strict";
import { runCoverageAction, parseImageDimensions } from "../../supabase/functions/_shared/photoCoverageAct.ts";

// Minimal 600x600 PNG header bytes (valid IHDR)
function makeFakePngBase64(w, h) {
  const b = new Uint8Array(24);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  return Buffer.from(b).toString("base64");
}

function makeMock(state) {
  function builder(table) {
    const filters = [];
    const chain = {
      select(_cols, opts) { chain._countOpts = opts; return chain; },
      eq(col, val) { filters.push((r) => r[col] === val); return chain; },
      in(col, vals) { filters.push((r) => vals.includes(r[col])); return chain; },
      gte(col, val) { filters.push((r) => String(r[col] || "9999") >= String(val)); return chain; },
      limit() { return chain; },
      maybeSingle() {
        const rows = (state[table] || []).filter((r) => filters.every((f) => f(r)));
        return Promise.resolve({ data: rows[0] || null, error: null });
      },
      then(resolve) {
        const rows = (state[table] || []).filter((r) => filters.every((f) => f(r)));
        if (chain._countOpts?.count === "exact") resolve({ count: rows.length, data: null, error: null });
        else resolve({ data: rows, error: null });
      },
      insert(row) {
        const withId = { id: "id-" + ((state[table] || []).length + 1), created_at: new Date().toISOString(), ...row };
        (state[table] = state[table] || []).push(withId);
        return {
          select() { return { maybeSingle: () => Promise.resolve({ data: withId, error: null }) }; },
          then(res) { res({ data: withId, error: null }); },
        };
      },
      upsert(row) {
        const withId = { id: "lbl-" + ((state[table] || []).length + 1), ...row };
        (state[table] = state[table] || []).push(withId);
        return { select() { return { maybeSingle: () => Promise.resolve({ data: withId, error: null }) }; } };
      },
      update(patch) {
        const updFilters = [];
        const uChain = {
          eq(col, val) { updFilters.push((r) => r[col] === val); return uChain; },
          then(resolve) {
            for (const r of (state[table] || [])) if (updFilters.every((f) => f(r))) Object.assign(r, patch);
            resolve({ data: null, error: null });
          },
        };
        return uChain;
      },
      delete() {
        const delFilters = [];
        const dChain = {
          eq(col, val) { delFilters.push((r) => r[col] === val); return dChain; },
          then(resolve) {
            state[table] = (state[table] || []).filter((r) => !delFilters.every((f) => f(r)));
            resolve({ data: null, error: null });
          },
        };
        return dChain;
      },
    };
    return chain;
  }
  return { from: builder };
}

let pass = 0;
async function test(name, fn) { await fn(); pass++; }

await test("parseImageDimensions parses PNG 600x600", () => {
  const d = parseImageDimensions(new Uint8Array(Buffer.from(makeFakePngBase64(600, 600), "base64")));
  assert.deepEqual(d, { width: 600, height: 600, format: "png" });
});

await test("used item refuses generated main upload", async () => {
  const svc = makeMock({
    products: [{ id: "p1", code: "KK-0099", ebay_sku: "KK-0099", ebay_item_group_key: null, ebay_do_not_list: false, site_only_backorder: false, is_active: true }],
  });
  const r = await runCoverageAction(svc, {
    action: "coverage_upload", product_id: "p1", shot_type: "main", origin: "generated", image_base64: makeFakePngBase64(800, 800),
  }, {
    callManageListing: async () => ({ item: { condition: "USED_EXCELLENT", product: { imageUrls: ["https://cdn.test/m.jpg"] }, quantity: 2 } }),
  });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "used_item_real_only");
});

await test("upload with open experiment queues instead of adding", async () => {
  const state = {
    products: [{ id: "p1", code: "KK-0099", ebay_sku: "KK-0099", ebay_item_group_key: null, ebay_do_not_list: false, site_only_backorder: false, is_active: true }],
    brain_experiments: [{ id: "e1", product_id: "p1", lever: "title", status: "active" }],
    brain_image_originals: [],
    brain_photo_labels: [],
  };
  const r = await runCoverageAction(makeMock(state), {
    action: "coverage_upload", product_id: "p1", shot_type: "back", origin: "generated", image_base64: makeFakePngBase64(800, 800),
  }, {
    callManageListing: async () => ({ item: { condition: "NEW", product: { imageUrls: ["https://cdn.test/m.jpg"] }, quantity: 2 } }),
    uploadStorageJpeg: async (p) => ({ ok: true, publicUrl: "https://cdn.test/" + p }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.queued, true);
  assert.equal(r.body.added, false);
  assert.equal(state.brain_image_originals[0].source, "coverage_upload");
});

await test("coverage_add refuses when flag off, kill switch off, or cap reached", async () => {
  const base = {
    products: [{ id: "p1", code: "KK-0099", ebay_sku: "KK-0099", ebay_item_group_key: null, ebay_do_not_list: false, site_only_backorder: false, is_active: true }],
    brain_experiments: [],
    brain_act_log: [],
  };
  const rFlag = await runCoverageAction(makeMock({ ...base, brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: { photo_coverage_ebay: false }, daily_caps: { photo_coverage: 10 } }] }),
    { action: "coverage_add", product_id: "p1", live_url: "https://cdn.test/b.jpg", shot_type: "back" }, { callManageListing: async () => ({}) });
  assert.equal(rFlag.body.error, "act_type_disabled");

  const rKill = await runCoverageAction(makeMock({ ...base, brain_settings: [{ id: 1, acts_enabled: false, act_type_enabled: { photo_coverage_ebay: true }, daily_caps: { photo_coverage: 10 } }] }),
    { action: "coverage_add", product_id: "p1", live_url: "https://cdn.test/b.jpg", shot_type: "back" }, { callManageListing: async () => ({}) });
  assert.equal(rKill.body.error, "kill_switch_off");

  const rCap = await runCoverageAction(makeMock({
    ...base,
    brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: { photo_coverage_ebay: true }, daily_caps: { photo_coverage: 1 } }],
    brain_act_log: [{ id: "a1", act_type: "photo_coverage", status: "applied", created_at: new Date().toISOString() }],
  }), { action: "coverage_add", product_id: "p1", live_url: "https://cdn.test/b.jpg", shot_type: "back" }, { callManageListing: async () => ({}) });
  assert.equal(rCap.body.error, "daily_cap_reached");
});

await test("coverage_add writes at shot position, copies to site, and coverage_undo restores (and refuses if live changed)", async () => {
  let liveUrls = ["https://cdn.test/m.jpg", "https://cdn.test/life.jpg"];
  const state = {
    brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: { photo_coverage_ebay: true }, daily_caps: { photo_coverage: 10 } }],
    products: [{ id: "p1", code: "KK-0099", ebay_sku: "KK-0099", ebay_item_group_key: null, ebay_do_not_list: false, site_only_backorder: false, is_active: true }],
    brain_experiments: [],
    brain_photo_labels: [
      { product_id: "p1", live_url: "https://cdn.test/m.jpg", shot_type: "main" },
      { product_id: "p1", live_url: "https://cdn.test/life.jpg", shot_type: "lifestyle" },
      { product_id: "p1", live_url: "https://cdn.test/back.jpg", shot_type: "back", queued_for_add: true },
    ],
    brain_act_log: [],
    product_gallery_images: [],
  };
  const deps = {
    callManageListing: async (b) => {
      if (b.action === "get_item") return { item: { condition: "NEW", product: { imageUrls: [...liveUrls] }, quantity: 3 } };
      if (b.action === "update_item") { liveUrls = [...b.product.imageUrls]; return { ok: true }; }
      return { ok: true };
    },
  };
  const svc = makeMock(state);
  const add = await runCoverageAction(svc, { action: "coverage_add", product_id: "p1", live_url: "https://cdn.test/back.jpg", shot_type: "back" }, deps);
  assert.equal(add.status, 200);
  assert.equal(add.body.written, true);
  assert.equal(add.body.read_back_ok, true);
  assert.equal(add.body.site_copied, true);
  assert.deepEqual(liveUrls, ["https://cdn.test/m.jpg", "https://cdn.test/back.jpg", "https://cdn.test/life.jpg"]);
  assert.equal(state.product_gallery_images.length, 1);

  // If live changed, undo refuses
  const savedLive = [...liveUrls];
  liveUrls = ["https://cdn.test/m.jpg", "https://cdn.test/other.jpg"];
  const badUndo = await runCoverageAction(svc, { action: "coverage_undo", act_log_id: add.body.act_log_id }, deps);
  assert.equal(badUndo.status, 409);
  assert.equal(badUndo.body.error, "live_changed_since_apply");

  // Restore liveUrls and undo succeeds (even if photo_coverage_ebay flag is flipped off!)
  liveUrls = savedLive;
  state.brain_settings[0].act_type_enabled.photo_coverage_ebay = false;
  const undo = await runCoverageAction(svc, { action: "coverage_undo", act_log_id: add.body.act_log_id }, deps);
  assert.equal(undo.status, 200);
  assert.equal(undo.body.restored, true);
  assert.deepEqual(liveUrls, ["https://cdn.test/m.jpg", "https://cdn.test/life.jpg"]);
  assert.equal(state.product_gallery_images.length, 0);
});

await test("variation group: coverage_add keeps title, description, aspects, variants and variesBy; incomplete group refuses", async () => {
  let group = {
    title: "Charm Keychain", description: "<p>desc</p>", aspects: { Brand: ["Unbranded"] },
    variantSKUs: ["KK-0070-RED", "KK-0070-BLUE"], variesBy: { specifications: [{ name: "Color", values: ["Red", "Blue"] }] },
    imageUrls: ["https://cdn.test/m.jpg"],
  };
  const writes = [];
  const state = {
    brain_settings: [{ id: 1, acts_enabled: true, act_type_enabled: { photo_coverage_ebay: true }, daily_caps: { photo_coverage: 10 } }],
    products: [{ id: "g1", code: "KK-0070", ebay_sku: "KK-0070", ebay_item_group_key: "KK-0070-GROUP", ebay_do_not_list: false, site_only_backorder: false, is_active: false }],
    brain_experiments: [],
    brain_photo_labels: [{ product_id: "g1", live_url: "https://cdn.test/m.jpg", shot_type: "main" }],
    brain_act_log: [],
  };
  const deps = {
    callManageListing: async (b) => {
      if (b.action === "get_item_group") return { httpStatus: 200, data: { success: true, itemGroup: { ...group, imageUrls: [...group.imageUrls] } }, threw: null };
      if (b.action === "get_item") return { httpStatus: 200, data: { success: true, item: { condition: "NEW" } }, threw: null };
      if (b.action === "update_item_group") { writes.push(b); group = { ...group, imageUrls: [...b.imageUrls] }; return { httpStatus: 200, data: { success: true }, threw: null }; }
      return { httpStatus: 0, data: null, threw: "unexpected " + b.action };
    },
  };
  const add = await runCoverageAction(makeMock(state), { action: "coverage_add", product_id: "g1", live_url: "https://cdn.test/scale.jpg", shot_type: "scale" }, deps);
  assert.equal(add.status, 200, JSON.stringify(add.body));
  assert.equal(add.body.read_back_ok, true);
  assert.equal(writes.length, 1);
  const w = writes[0];
  assert.equal("itemGroup" in w, false);
  assert.deepEqual(
    [w.inventoryItemGroupKey, w.title, w.description, w.aspects, w.variantSKUs, w.variesBy],
    ["KK-0070-GROUP", group.title, group.description, group.aspects, group.variantSKUs, group.variesBy],
  );
  assert.ok(w.imageUrls.includes("https://cdn.test/scale.jpg"));

  group = { ...group, title: "" };
  const bad = await runCoverageAction(makeMock({ ...state, brain_act_log: [] }), { action: "coverage_add", product_id: "g1", live_url: "https://cdn.test/back.jpg", shot_type: "back" }, deps);
  assert.equal(bad.status, 502);
  assert.equal(bad.body.reason, "group_snapshot_incomplete");
  assert.equal(writes.length, 1);
});

await test("upload drops the shot from the open Needs image item; last shot (or not applicable) closes it", async () => {
  const decision = {
    id: "d1", sku: "KK-0099", dedupe_key: "photo-coverage:p1", status: "proposed",
    metrics_before: { name: "Charm", required: 7, present: 5, missing_shots: ["back", "scale"],
      shots: [{ shot_type: "back", prompt: "b" }, { shot_type: "scale", prompt: "s" }] },
  };
  const state = {
    products: [{ id: "p1", code: "KK-0099", ebay_sku: "KK-0099", ebay_item_group_key: null, ebay_do_not_list: false, site_only_backorder: false, is_active: true }],
    brain_experiments: [{ id: "e1", product_id: "p1", lever: "title", status: "active" }],
    brain_image_originals: [], brain_photo_labels: [], brain_photo_shot_overrides: [],
    brain_decisions: [decision],
  };
  const deps = {
    callManageListing: async () => ({ item: { condition: "NEW", product: { imageUrls: ["https://cdn.test/m.jpg"] }, quantity: 2 } }),
    uploadStorageJpeg: async (p) => ({ ok: true, publicUrl: "https://cdn.test/" + p }),
  };
  const svc = makeMock(state);
  const r = await runCoverageAction(svc, { action: "coverage_upload", product_id: "p1", shot_type: "back", origin: "generated", image_base64: makeFakePngBase64(800, 800) }, deps);
  assert.equal(r.body.ok, true);
  assert.deepEqual(r.body.needs_image, { open: true, closed: false, remaining: ["scale"] });
  assert.equal(decision.status, "proposed");
  assert.deepEqual(decision.metrics_before.missing_shots, ["scale"]);
  assert.deepEqual(decision.metrics_before.shots.map((s) => s.shot_type), ["scale"]);
  assert.equal(decision.metrics_before.present, 6);

  state.brain_photo_shot_overrides.push({ product_id: "p1", shot_type: "scale", not_applicable: true });
  const ref = await runCoverageAction(svc, { action: "coverage_refresh", product_id: "p1" }, deps);
  assert.equal(ref.body.needs_image.closed, true);
  assert.equal(decision.status, "acted");
});

console.log(`68-photo-coverage-act-selftest: ${pass}/${pass} passed`);
