#!/usr/bin/env node
/**
 * Import parcel 301338: parse waybill → map → save draft → approve CPI → receive.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const WAYBILL = "d:/Downloaded Games Libary/waybill-301338.xls";

for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  const val = m[2].replace(/^["']|["']$/g, "").trim();
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) {
    process.env[m[1]] = val;
  }
}

const { buildSaveDraftPayload } = await import(
  pathToFileURL(join(ROOT, "js/admin/parcelImports/api/parcelImportsMappers.js")).href
);
const { initMappingFromItems, applyProductMappingPatch } = await import(
  pathToFileURL(join(ROOT, "js/admin/parcelImports/mapping/mappingState.js")).href
);
const { ROW_TYPE, MAPPING_STATUS } = await import(
  pathToFileURL(join(ROOT, "js/admin/parcelImports/constants.js")).href
);

async function adminClient() {
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const db = await connectPgClient();
  const { rows } = await db.query(`
    SELECT email FROM auth.users
    WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
    ORDER BY created_at LIMIT 1`);
  await db.end();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: rows[0].email,
  });
  if (error) throw error;
  const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: vErr } = await anon.auth.verifyOtp({
    token_hash: data?.properties?.hashed_token,
    type: "magiclink",
  });
  if (vErr) throw vErr;
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${session.session.access_token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function sha256Text(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

const db = await connectPgClient();
const variants = {};
for (const code of ["KK-0054", "KK-0025", "KK-0034", "KK-0023"]) {
  const { rows } = await db.query(
    `SELECT p.id AS product_id, p.code, p.name, v.id AS variant_id, v.option_value
     FROM products p
     JOIN product_variants v ON v.product_id = p.id AND COALESCE(v.is_active,true)
     WHERE p.code = $1
     ORDER BY v.option_value`,
    [code]
  );
  variants[code] = rows;
  console.log(code, rows.map((r) => `${r.option_value}:${r.variant_id.slice(0, 8)}`).join(", "));
}

const stockBefore = await db.query(`
  SELECT p.code, v.option_value, v.stock
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  WHERE p.code IN ('KK-0054','KK-0025','KK-0034','KK-0023')
  ORDER BY p.code, v.option_value`);
console.log("STOCK BEFORE", stockBefore.rows);

const buf = readFileSync(WAYBILL);
// DOMParser unavailable in Node — build from known waybill + footer metadata.
const parcel = {
  parcelId: "301338",
  parcelWeightGrams: 1960,
  chargedWeightGrams: null,
  totalItemFeeCny: 159.3,
  shipmentFeeCny: 417,
  serviceFeeCny: null,
  insuranceYes: false,
  insuranceCny: 0,
  totalParcelChargeCny: 417,
  effectiveFxRate: null,
  usdEquivalent: null,
  totalItems: 9,
  sourceFileName: "waybill-301338.xls",
  importedAt: new Date().toISOString().slice(0, 10),
};

const RAW_ITEMS = [
  { row: 1, name: "跨境现货 美国250周年纪念收藏 3D浮雕合金硬币 自由女神纪念章", order: "1890149", seller: "义乌市秋收工艺品有限公司", price: 6, qty: 4, weight: 220, freight: 6, total: 30 },
  { row: 2, name: "白色哑光气泡袋加厚自封袋共挤膜泡沫袋防震包装袋快递物流打包袋", order: "1887167", seller: "深圳市煌达包装材料有限公司", price: 1.14, qty: 10, weight: 380, freight: 3, total: 14.4 },
  { row: 3, name: "0116-3 跨境新品现货纪念币独立站热销工厂可定发", order: "1887166", seller: "苍南萤辉工艺品商行", price: 4.5, qty: 5, weight: 200, freight: 5, total: 27.5 },
  { row: 4, name: "0116-3 跨境新品现货纪念币独立站热销工厂可定发", order: "1887165", seller: "苍南萤辉工艺品商行", price: 4.5, qty: 5, weight: 200, freight: 5, total: 27.5 },
  { row: 5, name: "白色哑光气泡袋加厚自封袋共挤膜泡沫袋防震包装袋快递物流打包袋", order: "1882014", seller: "深圳市煌达包装材料有限公司", price: 0.3, qty: 30, weight: 360, freight: 0, total: 9 },
  { row: 6, name: "0116-3 跨境新品现货纪念币独立站热销工厂可定发", order: "1882013", seller: "苍南萤辉工艺品商行", price: 4.5, qty: 5, weight: 200, freight: 5, total: 27.5 },
  { row: 7, name: "可爱变色龙熊钥匙扣潮酷汽车钥匙链情侣卡通小熊创意精致批发礼品", order: "1882012", seller: "浙江岷鑫电子商务有限公司", price: 2.9, qty: 2, weight: 140, freight: 6, total: 11.8 },
  { row: 8, name: "可爱变色龙熊钥匙扣潮酷汽车钥匙链情侣卡通小熊创意精致批发礼品", order: "1882011", seller: "浙江岷鑫电子商务有限公司", price: 2.9, qty: 2, weight: 130, freight: 0, total: 5.8 },
  { row: 9, name: "可爱变色龙熊钥匙扣潮酷汽车钥匙链情侣卡通小熊创意精致批发礼品", order: "1882010", seller: "浙江岷鑫电子商务有限公司", price: 2.9, qty: 2, weight: 130, freight: 0, total: 5.8 },
];

const items = RAW_ITEMS.map((r) => ({
  rowNumber: r.row,
  exportRowNo: r.row,
  sourceItemName: r.name,
  sellerName: r.seller,
  baestaoOrderId: r.order,
  unitPriceCny: r.price,
  quantity: r.qty,
  itemWeightGrams: r.weight,
  sellerFreightCny: r.freight,
  rowTotalCny: r.total,
  lineItemSubtotalCny: Number((r.price * r.qty).toFixed(2)),
  removePackage: false,
  raw: {},
  rowIssues: [],
}));

console.log("parcel", parcel);
console.log("items", items.length);

const xlsBaseline = {
  parcelWeightGrams: 1960,
  chargedWeightGrams: null,
  shipmentFeeCny: 417,
  serviceFeeCny: null,
  insuranceYes: false,
  insuranceCny: 0,
  totalParcelChargeCny: 417,
  effectiveFxRate: null,
  usdEquivalent: null,
};

const overrides = {
  ...xlsBaseline,
  chargedWeightGrams: 4500,
  shipmentFeeCny: 546,
  serviceFeeCny: 1.59,
  insuranceCny: 0,
  insuranceYes: false,
  totalParcelChargeCny: 547.59,
  effectiveFxRate: 7.21,
  dirtyFields: {},
};

let rowMappings = initMappingFromItems(items, [], []);

function mapBusiness(rowNumber, code, optionValue) {
  const row = rowMappings.find((r) => r.rowNumber === rowNumber);
  const hit = variants[code].find((v) => v.option_value === optionValue);
  if (!hit) throw new Error(`Missing variant ${code} ${optionValue}`);
  applyProductMappingPatch(row, {
    rowType: ROW_TYPE.BUSINESS,
    productId: hit.product_id,
    productVariantId: hit.variant_id,
    mappedProductLabel: hit.name,
    mappedVariantLabel: optionValue,
    mappingSource: "manual",
  });
}

function mapSupplies(rowNumber) {
  const row = rowMappings.find((r) => r.rowNumber === rowNumber);
  row.rowType = ROW_TYPE.SUPPLIES;
  row.productId = null;
  row.productVariantId = null;
  row.mappedProductLabel = "Supplies";
  row.mappedVariantLabel = "—";
  row.mappingSource = "manual";
  row.mappingStatus = MAPPING_STATUS.NEEDS_MAPPING;
}

mapBusiness(1, "KK-0054", "Silver & Red");
mapSupplies(2);
mapBusiness(3, "KK-0025", "Silver");
mapBusiness(4, "KK-0034", "Bronze");
mapSupplies(5);
mapBusiness(6, "KK-0034", "Bronze");
mapBusiness(7, "KK-0023", "Red");
mapBusiness(8, "KK-0023", "Blue");
mapBusiness(9, "KK-0023", "Purple");

console.log(
  "mappings",
  rowMappings.map((r) => ({
    row: r.rowNumber,
    type: r.rowType,
    status: r.mappingStatus,
    product: r.mappedProductLabel,
    variant: r.mappedVariantLabel,
  }))
);

const state = {
  currentFile: null,
  parcel,
  items,
  errors: [],
  warnings: [],
  xlsBaseline,
  overrides,
  rowMappings,
  currentImportId: null,
};

const payload = await buildSaveDraftPayload(state);
payload.fileMeta = {
  name: "waybill-301338.xls",
  sizeBytes: buf.length,
  hash: sha256Text(buf),
  sourceFormat: "baestao_html_xls",
};
payload.statusIntent = "ready_to_approve";

console.log("statusIntent", payload.statusIntent);
console.log("cpi ready", payload.cpiPreview?.summary);

const sb = await adminClient();

const { data: saved, error: saveErr } = await sb.rpc("save_parcel_import_draft", { payload });
if (saveErr) {
  console.error("SAVE FAIL", saveErr);
  process.exit(1);
}
console.log("SAVED", saved);
const importId = saved.import_id || saved.importId;
if (!importId) throw new Error("No import_id returned");

const { data: approved, error: apprErr } = await sb.rpc("approve_parcel_import_cpi", {
  p_import_id: importId,
  p_idempotency_key: `approve:301338:${importId}`,
});
if (apprErr) {
  console.error("APPROVE FAIL", apprErr);
  process.exit(1);
}
console.log("APPROVED", approved);

const { data: received, error: recvErr } = await sb.rpc("receive_parcel_import_inventory", {
  p_import_id: importId,
  p_idempotency_key: `receive:301338:${importId}`,
});
if (recvErr) {
  console.error("RECEIVE FAIL", recvErr);
  process.exit(1);
}
console.log("RECEIVED", received);

const stockAfter = await db.query(`
  SELECT p.code, v.option_value, v.stock, v.unit_cost_override_cents
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  WHERE p.code IN ('KK-0054','KK-0025','KK-0034','KK-0023')
  ORDER BY p.code, v.option_value`);
console.log("STOCK AFTER", stockAfter.rows);

const { rows: hdr } = await db.query(
  `SELECT id, parcel_id, status, effective_fx_rate, actual_total_charge_cny,
          actual_charged_weight_grams, actual_shipment_fee_cny, inventory_received_at
   FROM parcel_imports WHERE id = $1`,
  [importId]
);
console.log("HEADER", hdr[0]);

await db.end();
console.log("DONE", { importId });
