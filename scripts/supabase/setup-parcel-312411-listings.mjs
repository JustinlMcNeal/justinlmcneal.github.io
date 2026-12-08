#!/usr/bin/env node
/**
 * Listings for the parcel 312411 new products (KK-0067, KK-0069..KK-0073).
 *
 *   node scripts/supabase/setup-parcel-312411-listings.mjs            dry run: titles, prices, images found
 *   node scripts/supabase/setup-parcel-312411-listings.mjs --copy     write website description/sizing/care
 *   node scripts/supabase/setup-parcel-312411-listings.mjs --images   upload tmp/new-listings-images/<CODE>/...
 *   node scripts/supabase/setup-parcel-312411-listings.mjs --push [CODE ...]   publish to eBay + activate on site
 *
 * Image folders (sorted by file name; first file = main photo):
 *   tmp/new-listings-images/KK-0067/01-main.png, 02-lifestyle.png, ...
 *   tmp/new-listings-images/KK-0070/Black/01.png   (per-color photo for variant listings)
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { connectPgClient } from "./dbConnect.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const IMAGE_ROOT = join(ROOT, "tmp/new-listings-images");
const args = process.argv.slice(2);
const MODE = args.find((a) => a.startsWith("--")) || "--dry-run";
const ONLY = args.filter((a) => !a.startsWith("--"));

const FREE_SHIPPING_POLICY_ID = "266551432012";
const CAT_GOOD_LUCK_TOKENS = "175662";
const CAT_KEYCHAINS = "45237";
const CAT_WOMENS_HATS = "45230";

const SMALL_BOX = { width: 4, length: 6, height: 1, unit: "INCH" };

const LISTINGS = [
  {
    code: "KK-0067",
    title: "Elephant Four Leaf Clover Good Luck Coin Gold Lucky Token Lottery Scratcher Gift",
    headline: "Elephant Good Luck Coin",
    tagline: "A gold-tone lucky coin with a raised elephant on one side and a four-leaf clover on the other — a pocket-sized charm for a little extra luck.",
    bullets: [
      "🐘 Raised 3D elephant surrounded by green clovers and gold coins",
      "🍀 Reverse: big green four-leaf clover with LUCKY · GOOD THINGS AHEAD",
      "✨ Gold-tone metal finish with green enamel detail",
      "👛 Pocket-sized token for your wallet, pocket or desk",
      "🎟️ Fun lucky charm for scratchers, game nights and big days",
    ],
    styleIt: ["Keep it in your wallet or pocket", "Flip it before a scratcher or game night", "Tuck it into a card as a good luck gift", "Display it on a desk or shelf"],
    whyLove: "Small, weighty and detailed — an easy way to give someone (or yourself) a little extra luck.",
    sizing: ["Pocket-sized collectible coin"],
    care: ["Wipe with a soft dry cloth", "Avoid water and harsh cleaners to protect the finish"],
    categoryId: CAT_GOOD_LUCK_TOKENS,
    storeCategory: "Accessories",
    priceCents: 1299,
    bestOffer: { autoAcceptPrice: "10.99", autoDeclinePrice: "9.99" },
    aspects: { Theme: ["Good Luck", "Elephant"], "Country/Region of Manufacture": ["China"] },
    weightOz: 2,
    box: SMALL_BOX,
  },
  {
    code: "KK-0069",
    title: "Koi Fish Good Luck Coin Gold Tone Lucky Token Red Koi Feng Shui Collectible Gift",
    headline: "Koi Fish Good Luck Coin",
    tagline: "Two red koi swim across a gold-tone coin stamped GOOD LUCK — a classic symbol of luck, perseverance and prosperity.",
    bullets: [
      "🐟 Two red koi fish in raised relief with color print and GOOD LUCK lettering",
      "🐘 Reverse: lucky elephant, horseshoe and 777 with a good fortune blessing",
      "🍀 Koi symbolize luck, perseverance and prosperity",
      "👛 Gold-tone, pocket-sized token for wallets, desks or altars",
      "🎁 Thoughtful gift for new beginnings, exams, birthdays or the holidays",
    ],
    styleIt: ["Carry it in your wallet for luck", "Set it on your desk or altar", "Gift it with a card for a new chapter", "Add it to a coin or token collection"],
    whyLove: "Bright color, bold relief and real meaning behind the design — it looks great and makes a memorable gift.",
    sizing: ["Pocket-sized collectible coin"],
    care: ["Wipe with a soft dry cloth", "Avoid water and harsh cleaners to protect the color print"],
    categoryId: CAT_GOOD_LUCK_TOKENS,
    storeCategory: "Accessories",
    priceCents: 1399,
    bestOffer: { autoAcceptPrice: "11.99", autoDeclinePrice: "10.49" },
    aspects: { Theme: ["Good Luck", "Koi Fish"], "Country/Region of Manufacture": ["China"] },
    weightOz: 2,
    box: SMALL_BOX,
  },
  {
    code: "KK-0070",
    title: "Women's Hooded Knit Balaclava Beanie Scarf 3-in-1 Pom Pom Winter Hat Neck Warmer",
    headline: "Hooded Knit Balaclava",
    tagline: "Beanie, hood and neck warmer in one plush cable-knit piece with a faux fur trim — the easiest way to stay warm and cute all winter.",
    bullets: [
      "🧣 3-in-1 design: beanie, hood and neck warmer in one piece",
      "❄️ Plush fleece cable knit with a soft lining keeps your head, ears and neck cozy",
      "🎀 Fluffy faux fur brim and pom pom for a trendy winter look",
      "👩 One size fits most with a comfy stretch fit",
      "🎁 Great gift for winter, ski trips and cold commutes",
    ],
    styleIt: ["Pair with a puffer jacket for winter errands", "Wear on ski trips and snowy days", "Pull the neck warmer up on windy commutes", "Match it to your favorite cozy fit"],
    whyLove: "No more juggling a hat and scarf — one piece keeps you warm and looks put together.",
    sizing: ["One size fits most adults", "Stretchy knit fit"],
    care: ["Hand wash cold", "Lay flat to dry", "Do not bleach or tumble dry"],
    categoryId: CAT_WOMENS_HATS,
    storeCategory: "Headwear",
    priceCents: 1999,
    aspects: {
      Brand: ["Unbranded"],
      Style: ["Balaclava"],
      Size: ["One Size"],
      Department: ["Women"],
      "Fabric Type": ["Knit"],
      Season: ["Fall", "Winter"],
      Features: ["Coldproof", "Lined"],
    },
    weightOz: 6,
    box: { width: 8, length: 10, height: 2, unit: "INCH" },
  },
  {
    code: "KK-0071",
    title: "Latte Coffee Cup Keychain Heart Latte Art Bag Charm Coffee Bean Keyring Gift",
    headline: "Latte Cup Charm Keychain",
    tagline: "A mini latte with heart latte art and a little coffee bean charm — made for coffee lovers.",
    bullets: [
      "☕ Mini latte cup charm with heart latte art",
      "🫘 Coffee bean charm dangles alongside",
      "🔗 Clasp clips onto bags, keys and zippers",
      "🪶 Lightweight and easy to carry every day",
      "🎁 Perfect gift for coffee lovers, baristas and teachers",
    ],
    styleIt: ["Clip it to your tote or work bag", "Add it to your keys", "Hang it on a backpack zipper", "Gift it with a coffee gift card"],
    whyLove: "It's tiny, detailed and instantly recognizable — a cute nod to your daily coffee run.",
    sizing: ["Mini charm keychain"],
    care: ["Wipe with a damp cloth", "Avoid prolonged heat and direct sun"],
    categoryId: CAT_KEYCHAINS,
    storeCategory: "Accessories",
    priceCents: 1099,
    bestOffer: { autoAcceptPrice: "9.49", autoDeclinePrice: "8.49" },
    aspects: {
      Brand: ["Unbranded"],
      Type: ["Key Chain"],
      Color: ["Brown"],
      Department: ["Women"],
      Theme: ["Food & Drink"],
      Material: ["Resin", "Metal"],
    },
    weightOz: 1,
    box: SMALL_BOX,
  },
  {
    code: "KK-0072",
    title: "Gummy Bear Keychain Bag Charm Kawaii Candy Bear Bead Keyring Cute Purse Charm",
    headline: "Gummy Bear Charm Keychain",
    tagline: "A sweet candy-colored charm cluster with two glossy gummy bears, a bead strand, a mini drink and a bubble ball — kawaii style for your bag or keys.",
    bullets: [
      "🐻 Two glossy gummy bear charms in candy colors",
      "🫧 Bead strand, mini drink bottle and sprinkle bubble ball charms",
      "✨ Gold-tone clasp clips onto bags, keys and earbud cases",
      "🍬 Sweet kawaii look that stands out",
      "🎁 Cute gift for birthdays, besties and stocking stuffers",
    ],
    styleIt: ["Clip it to your purse or tote", "Add it to your keys", "Hang it on an earbud case", "Stack it with other bag charms"],
    whyLove: "Bright, glossy and playful — it adds instant personality to any bag.",
    sizing: ["Charm keychain"],
    care: ["Wipe with a damp cloth", "Avoid prolonged heat and direct sun"],
    categoryId: CAT_KEYCHAINS,
    storeCategory: "Accessories",
    priceCents: 999,
    aspects: {
      Brand: ["Unbranded"],
      Type: ["Key Chain"],
      Department: ["Women"],
      Theme: ["Bear"],
      Material: ["Acrylic", "Metal"],
    },
    weightOz: 1.5,
    box: SMALL_BOX,
  },
  {
    code: "KK-0073",
    title: "Heart Carabiner Keychain Y2K Gothic Heart Clip Zinc Alloy Keyring Bag Charm",
    headline: "Heart Carabiner Keychain",
    tagline: "A bold spiked heart that works as a real carabiner clip — polished silver Y2K style with solid zinc alloy weight.",
    bullets: [
      "💗 Spiked heart-shaped carabiner with spring gate",
      "⛓️ Heavy zinc alloy with a solid, quality feel",
      "🔑 Clips to keys, belt loops, bags and backpacks",
      "🖤 Y2K / grunge statement piece",
      "🎁 Great gift for anyone who loves edgy accessories",
    ],
    styleIt: ["Clip your keys to a belt loop", "Hang it on a backpack strap", "Pair it with other keychains and charms", "Use it to hold your earbuds or lanyard"],
    whyLove: "It looks like jewelry but works like a carabiner — style and function in one clip.",
    sizing: ["Carabiner keychain"],
    care: ["Wipe with a soft dry cloth", "Keep dry to protect the finish"],
    categoryId: CAT_KEYCHAINS,
    storeCategory: "Accessories",
    priceCents: 1399,
    bestOffer: { autoAcceptPrice: "12.49", autoDeclinePrice: "11.49" },
    aspects: {
      Brand: ["Unbranded"],
      Type: ["Key Chain"],
      Color: ["Silver"],
      Department: ["Unisex"],
      Theme: ["Heart"],
      Material: ["Zinc Alloy"],
    },
    weightOz: 4,
    box: SMALL_BOX,
  },
];

for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!m) continue;
  const val = m[2].replace(/^["']|["']$/g, "").trim();
  if (val && (!process.env[m[1]] || !String(process.env[m[1]]).trim())) process.env[m[1]] = val;
}
const env = process.env;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function descriptionHtml(l) {
  const li = l.bullets.map((b) => `<li style="margin:8px 0">${esc(b)}</li>`).join("");
  return (
    `<div style="max-width:680px;margin:12px auto;font-family:Arial, Helvetica, sans-serif;color:#222;background:#f8f9fa;padding:18px;border-radius:12px;">` +
    `<div style="background: linear-gradient(135deg,#ff9ec9,#8ec5ff); color:#fff; padding:18px; border-radius:10px; text-align:center"><div style="font-size:22px;font-weight:700">Karry Kraze</div><div style="font-size:14px;opacity:0.95;margin-top:6px">Streetwear Meets Cute — Accessories That Stand Out</div></div>` +
    `<div style="background:#ffffff; border-radius:10px; padding:16px; margin-top:14px; border:1px solid #eef2f7">` +
    `<div style="font-size:22px;font-weight:700;margin-bottom:6px">${esc(l.headline)}</div>` +
    `<div style="font-size:14px;color:#555;margin-bottom:12px">${esc(l.tagline)}</div>` +
    `<ul style="padding-left:18px;margin:0;color:#333">${li}</ul>` +
    `<hr style="border:0;height:1px;background:#f0f4ff;margin:14px 0;border-radius:2px">` +
    `<div style="font-size:16px;font-weight:700;margin-bottom:8px">Style It Your Way</div>` +
    `<div style="font-size:14px;color:#444;line-height:1.5">${l.styleIt.map(esc).join("<br>")}</div>` +
    `<div style="margin-top:14px;padding:12px;background:#f8faff;border:1px solid #eef3ff;border-radius:8px"><div style="font-weight:700">Why You'll Love It</div><div style="font-size:14px;color:#444">${esc(l.whyLove)}</div></div>` +
    `<div style="margin-top:14px;font-size:14px;color:#444"><b>Care:</b> ${l.care.map(esc).join(". ")}.</div>` +
    `</div>` +
    `<hr style="border:0;height:1px;background:#eef2f7;margin:16px 0">` +
    `<div style="background:#f0f4ff;padding:12px;border-radius:10px;border:1px solid #e6eefc"><div style="font-size:15px;font-weight:700;margin-bottom:8px">Shop With Confidence</div><div style="font-size:14px;color:#444">New item, shipped from the USA. Carefully packaged by our team to arrive in perfect condition. Message us anytime — we're happy to answer questions.</div></div>` +
    `</div>`
  );
}

const variantSku = (code, option) =>
  `${code}-${String(option).toUpperCase().replace(/[^A-Z0-9]/g, "").substring(0, 6)}`;

function listImages(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.(png|jpe?g|webp)$/i.test(f) && statSync(join(dir, f)).isFile())
    .sort()
    .map((f) => join(dir, f));
}

const db = await connectPgClient();
const selected = LISTINGS.filter((l) => !ONLY.length || ONLY.includes(l.code));

async function loadProduct(code) {
  const { rows: [p] } = await db.query(
    `SELECT id, code, name, price, is_active, primary_image_url, ebay_status, ebay_listing_id
     FROM products WHERE code = $1`,
    [code]
  );
  if (!p) throw new Error(`Missing product ${code}`);
  const { rows: variants } = await db.query(
    `SELECT id, option_value, stock, preview_image_url,
            public.get_channel_sync_available_qty(id) AS available
     FROM product_variants WHERE product_id = $1 AND is_active ORDER BY sort_order`,
    [p.id]
  );
  const { rows: gallery } = await db.query(
    `SELECT url FROM product_gallery_images WHERE product_id = $1 AND is_active ORDER BY position`,
    [p.id]
  );
  return { ...p, variants, gallery: gallery.map((g) => g.url) };
}

if (MODE === "--dry-run") {
  for (const l of selected) {
    const p = await loadProduct(l.code);
    const issues = [];
    if (l.title.length > 80) issues.push(`title ${l.title.length} chars`);
    if (p.variants.some((v) => /^Color \d$/.test(v.option_value))) issues.push("variant colors still placeholders");
    if (!p.gallery.length && !listImages(join(IMAGE_ROOT, l.code)).length) issues.push("no images yet");
    console.log(
      `${l.code}  $${(l.priceCents / 100).toFixed(2)}  ${l.title.length}/80  ${l.title}\n` +
        `   variants: ${p.variants.map((v) => `${v.option_value}=${v.available}`).join(", ")}` +
        `   images: gallery ${p.gallery.length}, folder ${listImages(join(IMAGE_ROOT, l.code)).length}` +
        (issues.length ? `\n   ⚠ ${issues.join("; ")}` : "")
    );
  }
  await db.end();
  process.exit(0);
}

if (MODE === "--copy") {
  for (const l of selected) {
    const p = await loadProduct(l.code);
    await db.query(`DELETE FROM product_section_items WHERE product_id = $1 AND section IN ('description','sizing','care')`, [p.id]);
    const rows = [
      ...[l.tagline, ...l.bullets.map((b) => b.replace(/^\S+\s/, ""))].map((content, i) => ["description", content, i]),
      ...l.sizing.map((content, i) => ["sizing", content, i]),
      ...l.care.map((content, i) => ["care", content, i]),
    ];
    for (const [section, content, position] of rows) {
      await db.query(
        `INSERT INTO product_section_items (product_id, section, content, position) VALUES ($1,$2,$3,$4)`,
        [p.id, section, content, position]
      );
    }
    console.log(`${l.code}: wrote ${rows.length} website copy rows`);
  }
  await db.end();
  process.exit(0);
}

const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function uploadImage(file, code, n) {
  const buf = await sharp(readFileSync(file))
    .rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
  const path = `gallery/${Date.now()}-${code.toLowerCase()}-${n}.jpg`;
  const { error } = await sb.storage.from("products").upload(path, buf, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(`upload ${file}: ${error.message}`);
  return sb.storage.from("products").getPublicUrl(path).data.publicUrl;
}

if (MODE === "--images") {
  for (const l of selected) {
    const dir = join(IMAGE_ROOT, l.code);
    const files = listImages(dir);
    const p = await loadProduct(l.code);
    const variantDirs = p.variants
      .map((v) => ({ v, files: listImages(join(dir, v.option_value)) }))
      .filter((x) => x.files.length);
    if (!files.length && !variantDirs.length) {
      console.log(`${l.code}: no images in ${dir} — skipped`);
      continue;
    }
    const urls = [];
    let n = 1;
    for (const f of files) urls.push(await uploadImage(f, l.code, n++));
    for (const { v, files: vf } of variantDirs) {
      const vUrls = [];
      for (const f of vf) vUrls.push(await uploadImage(f, l.code, n++));
      await db.query(`UPDATE product_variants SET preview_image_url = $2, updated_at = now() WHERE id = $1`, [v.id, vUrls[0]]);
      urls.push(...vUrls);
    }
    await db.query(`DELETE FROM product_gallery_images WHERE product_id = $1`, [p.id]);
    for (const [i, url] of urls.entries()) {
      await db.query(
        `INSERT INTO product_gallery_images (product_id, url, position, is_active) VALUES ($1,$2,$3,true)`,
        [p.id, url, i]
      );
    }
    await db.query(
      `UPDATE products SET primary_image_url = $2, catalog_image_url = $2, catalog_hover_url = $3, updated_at = now()
       WHERE id = $1`,
      [p.id, urls[0], urls[1] || null]
    );
    if (p.variants.length === 1) {
      await db.query(`UPDATE product_variants SET preview_image_url = $2, updated_at = now() WHERE id = $1`, [p.variants[0].id, urls[0]]);
    }
    console.log(`${l.code}: uploaded ${urls.length} images`);
  }
  await db.end();
  process.exit(0);
}

if (MODE !== "--push") throw new Error(`Unknown mode ${MODE}`);

const { rows: [admin] } = await db.query(`
  SELECT email FROM auth.users
  WHERE COALESCE((raw_app_meta_data->>'is_admin')::boolean, false) = true
  ORDER BY created_at LIMIT 1`);
const { data: link, error: linkErr } = await sb.auth.admin.generateLink({ type: "magiclink", email: admin.email });
if (linkErr) throw linkErr;
const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { data: session, error: vErr } = await anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
if (vErr) throw vErr;
const token = session.session.access_token;

async function callFn(name, body) {
  const resp = await fetch(`${env.SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.success === false) {
    throw new Error(`${name} ${body.action || ""} failed (${resp.status}): ${JSON.stringify(data).slice(0, 1500)}`);
  }
  return data;
}
const ebay = (body) => callFn("ebay-manage-listing", body);

const pkg = (l) => ({
  dimensions: l.box,
  weight: { value: l.weightOz, unit: "OUNCE" },
  shippingIrregular: false,
});

for (const l of selected) {
  const p = await loadProduct(l.code);
  if (p.ebay_status === "active" && p.ebay_listing_id) {
    console.log(`${l.code}: already live (${p.ebay_listing_id}) — skipped`);
    continue;
  }
  if (!p.gallery.length) {
    console.log(`${l.code}: no images uploaded yet — skipped`);
    continue;
  }
  if (p.variants.some((v) => /^Color \d$/.test(v.option_value))) {
    console.log(`${l.code}: variant colors are still placeholders — skipped`);
    continue;
  }
  const title = l.title;
  const description = descriptionHtml(l);
  const policies = { fulfillmentPolicyId: FREE_SHIPPING_POLICY_ID };
  const storeCategoryNames = [l.storeCategory];
  let listingId = null;

  if (p.variants.length === 1) {
    const qty = Math.max(0, Number(p.variants[0].available) || 0);
    if (qty < 1) {
      console.log(`${l.code}: no available stock — skipped`);
      continue;
    }
    await ebay({
      action: "create_item",
      sku: l.code,
      product: {
        title,
        description,
        condition: "NEW",
        quantity: qty,
        imageUrls: p.gallery.slice(0, 12),
        aspects: { Brand: ["Unbranded"], ...l.aspects, MPN: [l.code] },
      },
      packageWeightAndSize: pkg(l),
    });
    const offer = await ebay({
      action: "create_offer",
      sku: l.code,
      categoryId: l.categoryId,
      priceCents: l.priceCents,
      quantity: qty,
      policies,
      storeCategoryNames,
      ...(l.bestOffer ? { bestOfferTerms: { bestOfferEnabled: true, ...l.bestOffer } } : {}),
    });
    const pub = await ebay({
      action: "publish",
      offerId: offer.offerId,
      sku: l.code,
      categoryId: l.categoryId,
      priceCents: l.priceCents,
      quantity: qty,
    });
    listingId = pub.listingId;
  } else {
    const groupKey = `${l.code}-GROUP`;
    const variants = p.variants.map((v) => ({
      ...v,
      sku: variantSku(l.code, v.option_value),
      qty: Math.max(0, Number(v.available) || 0),
    }));
    for (const v of variants) {
      await ebay({
        action: "create_item",
        sku: v.sku,
        product: {
          title,
          description,
          condition: "NEW",
          quantity: v.qty,
          imageUrls: [v.preview_image_url, ...p.gallery].filter(Boolean).slice(0, 12),
          aspects: { ...l.aspects, Color: [v.option_value], MPN: [l.code] },
        },
        packageWeightAndSize: pkg(l),
      });
    }
    const variantSKUs = variants.map((v) => v.sku);
    await ebay({
      action: "create_item_group",
      inventoryItemGroupKey: groupKey,
      title,
      description,
      imageUrls: p.gallery.slice(0, 12),
      aspects: { ...l.aspects, MPN: [l.code] },
      variantSKUs,
      variesBy: {
        aspectsImageVariesBy: ["Color"],
        specifications: [{ name: "Color", values: variants.map((v) => v.option_value) }],
      },
      baseProductCode: l.code,
    });
    const variantQuantities = Object.fromEntries(variants.map((v) => [v.sku, v.qty]));
    await ebay({
      action: "create_group_offer",
      inventoryItemGroupKey: groupKey,
      variantSKUs,
      categoryId: l.categoryId,
      variantQuantities,
      priceCents: l.priceCents,
      policies,
      storeCategoryNames,
      baseProductCode: l.code,
    });
    const pub = await ebay({
      action: "publish_group",
      inventoryItemGroupKey: groupKey,
      sku: l.code,
      categoryId: l.categoryId,
      priceCents: l.priceCents,
      variantQuantities,
    });
    listingId = pub.listingId;
  }

  await db.query(
    `UPDATE products SET is_active = true, ebay_sku = COALESCE(ebay_sku, $2), ebay_price_cents = $3,
            ebay_category_id = $4, ebay_store_category = $5, updated_at = now()
     WHERE id = $1`,
    [p.id, l.code, l.priceCents, l.categoryId, l.storeCategory]
  );
  await callFn("sync-ebay-listing-inventory-cache", { productIds: [p.id] }).catch((e) =>
    console.warn(`${l.code}: cache refresh warning ${e.message}`)
  );
  console.log(`${l.code}: LIVE https://www.ebay.com/itm/${listingId}`);
}

await db.end();
