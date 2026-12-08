#!/usr/bin/env node
/**
 * Phase 10AC — Virtual bundle channel qty sync verification.
 * Run: node scripts/verify-inventory-phase10aa-virtual-bundle-channel-sync.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPgClient } from "./supabase/dbConnect.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const MAX_LINES = 500;

function loadEnv() {
  try {
    for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m) continue;
      const val = m[2].replace(/^["']|["']$/g, "").trim();
      if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) {
        process.env[m[1]] = val;
      }
    }
  } catch {
    // optional
  }
}

function read(rel) {
  return readFileSync(join(ROOT, rel), "utf8");
}

function lineCount(rel) {
  return read(rel).split("\n").length;
}

loadEnv();

const errors = [];
const notes = [];

const required = [
  "supabase/migrations/20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql",
  "supabase/functions/_shared/virtualBundleChannelQty.ts",
  "supabase/functions/_shared/marketplaceSaleSyncAfterHold.ts",
  "supabase/functions/_shared/marketplaceSaleSyncAfterRelease.ts",
  "js/admin/inventory/api/virtualBundleParentApi.js",
  "js/admin/inventory/services/virtualBundleParentChannelSync.js",
  "js/admin/inventory/services/restockChannelSyncFollowup.js",
  "js/admin/inventory/services/channelSyncForVariant.js",
  "docs/pages/admin/inventory/implementation/063_phase_10ac_virtual_bundle_channel_qty.md",
  "docs/pages/admin/inventory/ops/kk0034b-coin-bundle-channel-matrix.md",
];

const lineLimitFiles = [
  "js/admin/inventory/api/virtualBundleParentApi.js",
  "js/admin/inventory/services/virtualBundleParentChannelSync.js",
  "js/admin/inventory/services/restockChannelSyncFollowup.js",
  "js/admin/inventory/services/channelSyncForVariant.js",
  "js/admin/inventory/ui/bundleReturnRestockPanel.js",
  "js/admin/inventory/ui/restockFollowupChecklist.js",
];

for (const rel of required) {
  if (!existsSync(join(ROOT, rel))) errors.push(`Missing: ${rel}`);
  else notes.push(`OK file: ${rel}`);
}

for (const rel of lineLimitFiles) {
  if (!existsSync(join(ROOT, rel))) continue;
  const n = lineCount(rel);
  if (n > MAX_LINES) errors.push(`${rel} exceeds ${MAX_LINES} lines (${n})`);
  else notes.push(`${rel}: ${n} lines`);
}

const mig = read("supabase/migrations/20260930_inventory_phase10ac_virtual_bundle_channel_qty.sql");
for (const needle of [
  "get_channel_sync_available_qty",
  "list_live_virtual_bundle_parents_for_component",
  "v_inventory_channel_sync_candidates",
  "virtual_bundle_available",
  "is_bundle_live_deduction_enabled",
]) {
  if (!mig.includes(needle)) errors.push(`Migration missing: ${needle}`);
}

const hold = read("supabase/functions/_shared/marketplaceSaleSyncAfterHold.ts");
if (!hold.includes("bundle_parent_push")) {
  errors.push("Sale hold missing bundle_parent_push fan-out");
}
if (!hold.includes("listLiveVirtualBundleParentsForComponent")) {
  errors.push("Sale hold missing parent lookup helper");
}

const release = read("supabase/functions/_shared/marketplaceSaleSyncAfterRelease.ts");
if (!release.includes("enqueueLiveVirtualBundleParentsAfterComponentChange")) {
  errors.push("Sale release missing parent fan-out");
}

const channelSync = read("js/admin/inventory/services/channelSyncForVariant.js");
if (!channelSync.includes("skipVirtualParentFanout")) {
  errors.push("channelSyncForVariant missing skipVirtualParentFanout");
}
if (!channelSync.includes("virtualBundleParentChannelSync")) {
  errors.push("channelSyncForVariant missing parent fan-out import");
}

const matrix = read("docs/pages/admin/inventory/ops/kk0034b-coin-bundle-channel-matrix.md");
if (!matrix.includes("[x] Automate virtual-bundle channel qty sync")) {
  errors.push("KK-0034B ops matrix follow-up not marked done");
}
if (!matrix.includes("Phase 10AC")) {
  errors.push("KK-0034B ops matrix missing Phase 10AC note");
}

const client = await connectPgClient();
try {
  const fn = await client.query(`
    SELECT proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND proname IN (
        'get_channel_sync_available_qty',
        'list_live_virtual_bundle_parents_for_component'
      )
    ORDER BY 1
  `);
  if (fn.rows.length < 2) {
    errors.push("DB missing get_channel_sync_available_qty / list_live_virtual_bundle_parents_for_component");
  } else {
    notes.push(`DB functions: ${fn.rows.map((r) => r.proname).join(", ")}`);
  }

  const bundle = await client.query(`
    SELECT pv.id AS variant_id, p.is_active,
           public.get_channel_sync_available_qty(pv.id)::int AS channel_qty,
           s.virtual_bundle_available::int AS virtual_avail
    FROM product_variants pv
    JOIN products p ON p.id = pv.product_id
    LEFT JOIN v_inventory_bundle_summary_preview s ON s.bundle_variant_id = pv.id
    WHERE pv.sku = 'KK-0034B' OR p.code = 'KK-0034B'
    LIMIT 1
  `);

  if (!bundle.rows[0]) {
    errors.push("KK-0034B variant not found");
  } else {
    const row = bundle.rows[0];
    notes.push(
      `KK-0034B channel_qty=${row.channel_qty} virtual_avail=${row.virtual_avail} is_active=${row.is_active}`,
    );
    if (Number(row.channel_qty) !== Number(row.virtual_avail ?? row.channel_qty)) {
      errors.push("KK-0034B channel qty != virtual_bundle_available");
    }
    if (row.is_active === true) {
      notes.push("KK-0034B is_active=true (marketplace-only inactive expected, but not required)");
    }

    const cand = await client.query(
      `
      SELECT variant_id, available_qty, ebay_sync_action, amazon_sync_action, ebay_listing_id
      FROM v_inventory_channel_sync_candidates
      WHERE variant_id = $1
      LIMIT 1
      `,
      [row.variant_id],
    );
    if (!cand.rows[0]) {
      errors.push("KK-0034B missing from v_inventory_channel_sync_candidates (inactive marketplace-only should be included)");
    } else {
      notes.push(
        `Candidate available_qty=${cand.rows[0].available_qty} ebay=${cand.rows[0].ebay_sync_action} amazon=${cand.rows[0].amazon_sync_action}`,
      );
      if (Number(cand.rows[0].available_qty) !== Number(row.channel_qty)) {
        errors.push("Candidate available_qty != get_channel_sync_available_qty");
      }
    }

    const comps = await client.query(
      `
      SELECT r.component_variant_id
      FROM inventory_bundle_rules r
      WHERE r.bundle_variant_id = $1
        AND r.rule_type = 'virtual_bundle'
        AND r.is_active
      LIMIT 1
      `,
      [row.variant_id],
    );
    if (!comps.rows[0]) {
      errors.push("KK-0034B has no active virtual_bundle rules");
    } else {
      const parents = await client.query(
        `SELECT * FROM list_live_virtual_bundle_parents_for_component($1)`,
        [comps.rows[0].component_variant_id],
      );
      const hit = parents.rows.find(
        (p) => String(p.bundle_variant_id) === String(row.variant_id),
      );
      if (!hit) {
        errors.push("Component → parent reverse lookup did not return KK-0034B");
      } else {
        notes.push(
          `Parent fan-out lookup OK sku=${hit.sku} qty=${hit.virtual_bundle_available}`,
        );
      }
    }
  }
} finally {
  await client.end();
}

console.log(notes.map((n) => `  · ${n}`).join("\n"));
if (errors.length) {
  console.error("\nFAIL:");
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("\nPASS — Phase 10AC virtual bundle channel qty sync OK");
