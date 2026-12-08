#!/usr/bin/env node
/**
 * Import parcel 312411 (Oct 2026 eBay research picks).
 *
 * 1. Create new products (inactive until photos/listings): KK-0067 elephant coin, KK-0069 koi coin,
 *    KK-0070 hooded balaclava, KK-0071 latte charm, KK-0072 gummy bear charm, KK-0073 heart carabiner.
 * 2. Parse waybill → map rows → save draft → approve CPI → receive inventory.
 * 3. KKO-962796: repoint the bag line (stored with product UUID) to KK-0004 and hold 1 bag for it.
 *
 * Usage: node scripts/supabase/import-parcel-312411.mjs [--apply]
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const APPLY = process.argv.includes("--apply");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const WAYBILL = "d:/Downloaded Games Libary/waybill-312411.xls";
const PARCEL_ID = "312411";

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
const { ROW_TYPE } = await import(
  pathToFileURL(join(ROOT, "js/admin/parcelImports/constants.js")).href
);

const CAT_ACCESSORIES = "bd6fbe9b-a1d1-4467-bf57-d8965fd19fdd";
const CAT_HEADWEAR = "72599556-a85f-4b4d-988a-4a63606633d7";
const FX = 7.21;

const NEW_PRODUCTS = [
  {
    code: "KK-0067",
    name: "Elephant Four-Leaf Clover Good Luck Coin",
    price: 12.99,
    weightG: 38,
    unitCny: 3.8,
    categoryId: CAT_ACCESSORIES,
    supplierUrl: "https://detail.1688.com/offer/1087574722444.html",
    variants: ["Default"],
  },
  {
    code: "KK-0069",
    name: "Koi Fish Good Luck Coin",
    price: 13.99,
    weightG: 37,
    unitCny: 3.5,
    categoryId: CAT_ACCESSORIES,
    supplierUrl: "https://detail.1688.com/offer/784663984692.html",
    variants: ["Default"],
  },
  {
    code: "KK-0070",
    name: "Women's Hooded Knit Balaclava with Pom Pom",
    price: 19.99,
    weightG: 135,
    unitCny: 4.2,
    categoryId: CAT_HEADWEAR,
    supplierUrl: "https://detail.1688.com/offer/1073366688927.html",
    variants: ["Off-White", "Black", "Pink"],
  },
  {
    code: "KK-0071",
    name: "Latte Cup Charm Keychain",
    price: 10.99,
    weightG: 13,
    unitCny: 1.1,
    categoryId: CAT_ACCESSORIES,
    supplierUrl: "https://detail.1688.com/offer/996041055113.html",
    variants: ["Default"],
  },
  {
    code: "KK-0072",
    name: "Gummy Bear Charm Keychain",
    price: 9.99,
    weightG: 20,
    unitCny: 1.88,
    categoryId: CAT_ACCESSORIES,
    supplierUrl: "https://detail.1688.com/offer/903580370162.html",
    variants: ["Color 1", "Color 2", "Color 3"],
  },
  {
    code: "KK-0073",
    name: "Heart Carabiner Keychain",
    price: 13.99,
    weightG: 104,
    unitCny: 12.8,
    categoryId: CAT_ACCESSORIES,
    supplierUrl: "https://detail.1688.com/offer/988050283333.html",
    variants: ["Default"],
  },
];

const RAW_ITEMS = [
  { row: 1, name: "跨境专供男士个性时尚不锈钢十字架吊坠项链嘻哈百搭珍珠链批发", order: "1978001", seller: "东莞市暮三饰品有限公司", price: 7.45, qty: 2, weight: 80, freight: 5, total: 19.9 },
  { row: 2, name: "流行语单肩包斜挎包2023新款印刷女包手提包流行跨境百搭bags批发", order: "1978000", seller: "白沟新城嘉展箱包厂", price: 27.6, qty: 1, weight: 520, freight: 4.5, total: 32.1 },
  { row: 3, name: "跨境新款大象四叶草财富好运金币浮雕纪念币胸针硬币徽章收藏品钥", order: "1977999", seller: "东莞市东城铭鸿若汇选百货店", price: 3.8, qty: 10, weight: 380, freight: 8, total: 46 },
  { row: 4, name: "跨境可贴标女帽子冬季保暖针织帽子围脖口罩三合一体男女通用户外", order: "1977998", seller: "义乌市冠途电子商务商行", price: 4.2, qty: 5, weight: 640, freight: 0, total: 21 },
  { row: 5, name: "跨境可贴标女帽子冬季保暖针织帽子围脖口罩三合一体男女通用户外", order: "1977997", seller: "义乌市冠途电子商务商行", price: 4.2, qty: 4, weight: 560, freight: 0, total: 16.8 },
  { row: 6, name: "跨境可贴标女帽子冬季保暖针织帽子围脖口罩三合一体男女通用户外", order: "1977996", seller: "义乌市冠途电子商务商行", price: 4.2, qty: 3, weight: 420, freight: 7.06, total: 19.66 },
  { row: 7, name: "外贸纪念币 锦鲤立体浮雕彩印纪念币 金属工艺品制作徽章 跨境", order: "1977995", seller: "温州诚惠工艺品有限公司", price: 3.5, qty: 10, weight: 370, freight: 10, total: 45 },
  { row: 8, name: "跨境复古潮流包包挂件台球8四芒星骰子钥匙扣DIY配饰跨境礼品", order: "1977994", seller: "义乌市万璐饰品有限公司", price: 3.9, qty: 10, weight: 390, freight: 4, total: 43 },
  { row: 9, name: "跨境咖啡杯咖啡豆钥匙扣创意包包小挂件节日小礼物车钥匙扣挂饰", order: "1977993", seller: "义乌市炫果电子商务有限公司", price: 1.1, qty: 10, weight: 130, freight: 5, total: 16 },
  { row: 10, name: "ins可爱少女心糖果小熊钥匙扣软糖airpods耳机保护套包挂件甜酷", order: "1977992", seller: "义乌市奕家贸易商行", price: 1.88, qty: 4, weight: 80, freight: 0, total: 7.52 },
  { row: 11, name: "ins可爱少女心糖果小熊钥匙扣软糖airpods耳机保护套包挂件甜酷", order: "1977991", seller: "义乌市奕家贸易商行", price: 1.88, qty: 4, weight: 80, freight: 0, total: 7.52 },
  { row: 12, name: "ins可爱少女心糖果小熊钥匙扣软糖airpods耳机保护套包挂件甜酷", order: "1977990", seller: "义乌市奕家贸易商行", price: 1.88, qty: 4, weight: 80, freight: 7, total: 14.52 },
  { row: 13, name: "艾恩沃斯新款跨境重工爱心心脏几何钥匙扣登山扣锌合金饰品配件", order: "1977989", seller: "汕头市潮阳区和平艾恩沃斯服饰商行", price: 12.8, qty: 5, weight: 520, freight: 4, total: 68 },
];

const ROW_MAP = {
  1: ["KK-0015", "Black"],
  2: ["KK-0004", "Default"],
  3: ["KK-0067", "Default"],
  4: ["KK-0070", "Off-White"],
  5: ["KK-0070", "Black"],
  6: ["KK-0070", "Pink"],
  7: ["KK-0069", "Default"],
  8: ["KK_0066", "Black"],
  9: ["KK-0071", "Default"],
  10: ["KK-0072", "Color 1"],
  11: ["KK-0072", "Color 2"],
  12: ["KK-0072", "Color 3"],
  13: ["KK-0073", "Default"],
};

const KKO_SESSION = "cs_live_b1FdC8mtcycsHUiHKXmHVTeiv1tMztGuW9D0iWXFnazGUSvsHQysO1Zq13";
const BAG_LINE_ID = "li_1UGRAgLzNgqX2t8Kpa73A4Qc";
const BAG_PRODUCT_UUID = "5fe76b99-783c-4ef5-a824-80729fc40273";
const BAG_VARIANT_ID = "ef841004-f21c-4e1c-b116-5c91758c9233";

const slugify = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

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

const db = await connectPgClient();

const existingImport = await db.query(
  `SELECT id, status, inventory_received_at FROM parcel_imports WHERE parcel_id = $1`,
  [PARCEL_ID]
);
if (existingImport.rows[0]) {
  console.log("Parcel already imported:", existingImport.rows[0]);
  await db.end();
  process.exit(0);
}

async function ensureProduct(p) {
  const found = await db.query(`SELECT id FROM products WHERE code = $1`, [p.code]);
  let productId = found.rows[0]?.id;
  if (!productId) {
    if (!APPLY) {
      console.log(`[dry-run] would create ${p.code} ${p.name} (${p.variants.join(", ")})`);
      return null;
    }
    const ins = await db.query(
      `INSERT INTO products (code, name, slug, category_id, price, weight_g, unit_cost,
                             supplier_url, is_active, ebay_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,'not_listed') RETURNING id`,
      [p.code, p.name, slugify(p.name), p.categoryId, p.price, p.weightG,
       Number((p.unitCny / FX).toFixed(2)), p.supplierUrl]
    );
    productId = ins.rows[0].id;
    console.log("Created product", p.code, productId);
  }
  let sort = 0;
  for (const value of p.variants) {
    const v = await db.query(
      `SELECT id FROM product_variants WHERE product_id = $1 AND option_name = 'Color' AND option_value = $2`,
      [productId, value]
    );
    if (!v.rows[0] && APPLY) {
      await db.query(
        `INSERT INTO product_variants (product_id, option_name, option_value, option_values, title,
                                       stock, sort_order, is_active, is_default)
         VALUES ($1,'Color',$2,$3,$2,0,$4,true,$5)`,
        [productId, value, JSON.stringify({ Color: value }), sort, p.variants.length === 1]
      );
    }
    sort += 1;
  }
  return productId;
}

for (const p of NEW_PRODUCTS) await ensureProduct(p);

const codes = [...new Set(Object.values(ROW_MAP).map(([code]) => code))];
const { rows: variantRows } = await db.query(
  `SELECT p.id AS product_id, p.code, p.name, v.id AS variant_id, v.option_value, v.stock
   FROM products p JOIN product_variants v ON v.product_id = p.id AND COALESCE(v.is_active, true)
   WHERE p.code = ANY($1)`,
  [codes]
);

if (!APPLY) {
  console.log("\n[dry-run] row mapping:");
  for (const r of RAW_ITEMS) {
    const [code, opt] = ROW_MAP[r.row];
    const hit = variantRows.find((v) => v.code === code && v.option_value === opt);
    console.log(`  row ${r.row} x${r.qty} → ${code} ${opt}${hit ? ` (stock now ${hit.stock})` : " (new)"}`);
  }
  console.log("\n[dry-run] parcel charges: shipping ¥540, service+vacuum ¥18.57, total ¥558.57, charged 3800 g, FX", FX);
  console.log("[dry-run] KKO-962796: repoint bag line to KK-0004 and reserve 1 after receive");
  await db.end();
  process.exit(0);
}

const buf = readFileSync(WAYBILL);
const parcel = {
  parcelId: PARCEL_ID,
  parcelWeightGrams: 4250,
  chargedWeightGrams: null,
  totalItemFeeCny: 357.02,
  shipmentFeeCny: 645,
  serviceFeeCny: null,
  insuranceYes: false,
  insuranceCny: 0,
  totalParcelChargeCny: 645,
  effectiveFxRate: null,
  usdEquivalent: null,
  totalItems: 72,
  sourceFileName: "waybill-312411.xls",
  importedAt: new Date().toISOString().slice(0, 10),
};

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

const xlsBaseline = {
  parcelWeightGrams: 4250,
  chargedWeightGrams: null,
  shipmentFeeCny: 645,
  serviceFeeCny: null,
  insuranceYes: false,
  insuranceCny: 0,
  totalParcelChargeCny: 645,
  effectiveFxRate: null,
  usdEquivalent: null,
};

const overrides = {
  ...xlsBaseline,
  chargedWeightGrams: 3800,
  shipmentFeeCny: 540,
  serviceFeeCny: 18.57,
  insuranceCny: 0,
  insuranceYes: false,
  totalParcelChargeCny: 558.57,
  effectiveFxRate: FX,
  dirtyFields: {},
};

const rowMappings = initMappingFromItems(items, [], []);
for (const r of RAW_ITEMS) {
  const [code, opt] = ROW_MAP[r.row];
  const hit = variantRows.find((v) => v.code === code && v.option_value === opt);
  if (!hit) throw new Error(`Missing variant ${code} ${opt}`);
  applyProductMappingPatch(
    rowMappings.find((m) => m.rowNumber === r.row),
    {
      rowType: ROW_TYPE.BUSINESS,
      productId: hit.product_id,
      productVariantId: hit.variant_id,
      mappedProductLabel: hit.name,
      mappedVariantLabel: opt,
      mappingSource: "manual",
    }
  );
}

const payload = await buildSaveDraftPayload({
  currentFile: null,
  parcel,
  items,
  errors: [],
  warnings: [],
  xlsBaseline,
  overrides,
  rowMappings,
  currentImportId: null,
});
payload.fileMeta = {
  name: "waybill-312411.xls",
  sizeBytes: buf.length,
  hash: createHash("sha256").update(buf).digest("hex"),
  sourceFormat: "baestao_html_xls",
};
payload.statusIntent = "ready_to_approve";
console.log("cpi summary", payload.cpiPreview?.summary);

const sb = await adminClient();

const { data: saved, error: saveErr } = await sb.rpc("save_parcel_import_draft", { payload });
if (saveErr) throw new Error(`SAVE FAIL ${saveErr.message}`);
const importId = saved.import_id || saved.importId;
if (!importId) throw new Error("No import_id returned");
console.log("SAVED", importId);

const { error: apprErr } = await sb.rpc("approve_parcel_import_cpi", {
  p_import_id: importId,
  p_idempotency_key: `approve:${PARCEL_ID}:${importId}`,
});
if (apprErr) throw new Error(`APPROVE FAIL ${apprErr.message}`);
console.log("APPROVED");

const { data: received, error: recvErr } = await sb.rpc("receive_parcel_import_inventory", {
  p_import_id: importId,
  p_idempotency_key: `receive:${PARCEL_ID}:${importId}`,
});
if (recvErr) throw new Error(`RECEIVE FAIL ${recvErr.message}`);
console.log("RECEIVED", JSON.stringify(received).slice(0, 400));

await db.query(
  `UPDATE line_items_raw
   SET product_id = 'KK-0004', variant_id = $2, variant = 'Default', variant_title = 'Default',
       selected_options = '{"Color":"Default"}'::jsonb, item_weight_g = 400, updated_at = now()
   WHERE stripe_checkout_session_id = $1 AND stripe_line_item_id = $3 AND product_id = $4`,
  [KKO_SESSION, BAG_VARIANT_ID, BAG_LINE_ID, BAG_PRODUCT_UUID]
);
await db.query(
  `INSERT INTO inventory_reservations (channel, order_id, order_item_id, variant_id, product_id,
                                       quantity, status, idempotency_key, source_reference, notes,
                                       is_shadow, reservation_kind)
   VALUES ('kk', $1, $2, $3, $4, 1, 'reserved', $5, $1,
           'Backfilled hold for KKO-962796 bag (line saved without variant at checkout)', false, 'normal')
   ON CONFLICT DO NOTHING`,
  [KKO_SESSION, BAG_LINE_ID, BAG_VARIANT_ID, BAG_PRODUCT_UUID, `kk:${KKO_SESSION}:${BAG_LINE_ID}:reserve`]
);
console.log("KKO-962796 bag line repointed + reserved");

const { rows: after } = await db.query(
  `SELECT p.code, v.option_value, v.stock, v.unit_cost_override_cents,
          (SELECT COALESCE(sum(ir.quantity), 0) FROM inventory_reservations ir
           WHERE ir.variant_id = v.id AND ir.status = 'reserved' AND NOT ir.is_shadow) AS held
   FROM products p JOIN product_variants v ON v.product_id = p.id
   WHERE p.code = ANY($1) ORDER BY p.code, v.sort_order`,
  [codes]
);
console.table(after);

await db.end();
console.log("DONE", { importId });
