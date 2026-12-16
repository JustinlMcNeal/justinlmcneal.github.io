#!/usr/bin/env node
// KK Brain plan 52 listing create after receive -- pure core self-test (phase 3) + listing_create_auto source checks (phase 4).
// Run: node scripts/brain/52-listing-create-after-receive-selftest.mjs
// Imports the pure core (Node 24 type stripping). No network, no eBay calls.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CORE_PATH = join(ROOT, "supabase", "functions", "_shared", "listingCreateAfterReceiveCore.ts");
const SRC = readFileSync(CORE_PATH, "utf8").replace(/\r\n/g, "\n");
const C = await import(pathToFileURL(CORE_PATH).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Purity
check("core has no imports", () => !SRC.split("\n").some((l) => /^\s*import\s/.test(l)));
check("no Deno, node:, URL imports, fetch, jsr or npm", () => !/Deno\.|from "node:|from "https?:|\bfetch\(|jsr:|npm:|require\(/.test(SRC));

// Hold reason order
check("hold reason order matches README", () => eq(C.HOLD_REASON_ORDER, ["product_not_ready", "missing_landed_cost", "do_not_list", "backorder", "ip_risk", "no_category", "missing_specifics", "floor_refused", "no_stock", "variation_manual"]));
check("queue statuses", () => eq(C.QUEUE_STATUSES, ["pending", "processing", "published", "held", "skipped", "dead"]));

// IP risk: positives
const POS = [
  ["Labubu Keychain Plush", "labubu"], ["Pokemon Pikachu Charm", "pokemon"], ["Pokémon Card Sleeve", "pokemon"],
  ["Disney Mickey Ears", "disney"], ["Sanrio Kuromi Bag Charm", "sanrio"], ["Hello Kitty Tote", "hello kitty"],
  ["Marvel Avengers Pin", "marvel"], ["Spider-Man Keyring", "marvel"], ["Demon Slayer Earrings", "demon slayer"],
  ["Naruto Headband", "naruto"], ["Jujutsu Kaisen Pin", "jujutsu"], ["One Piece Luffy Hat", "one piece"],
  ["Dragon Ball Z Charm", "dragon ball"], ["Studio Ghibli Totoro Plush", "ghibli"],
  ["Genuine Apple Charging Cable", "apple"], ["Apple Logo Sticker", "apple"], ["iPhone Logo Case", "apple"],
  ["BMW Keychain", "car_brand:bmw"], ["Ferrari Logo Hat", "car_brand:ferrari"], ["Ford Mustang Badge", "car_brand:ford"],
  ["US Army Challenge Coin", "military_coin"], ["Navy Seal Team Coin", "military_coin"],
  ["Replica Morgan Silver Dollar Coin", "replica_us_coin"], ["1893 US Double Eagle Copy Coin", "replica_us_coin"],
];
for (const [n, t] of POS) check("ip risk + " + n, () => { const r = C.matchIpRisk(n); return r.risk === true && r.term === t; });
// IP risk: negatives
const NEG = ["Elephant Novelty Lucky Coin", "Koi Fish Good Luck Coin", "Pineapple Charm Bracelet", "Apple Green Canvas Tote",
  "Faux Leather Belt Black", "Rainbow Kitty Keychain", "Silver Chain Bracelet", "Heads I Get Tail Coin Silver", "Fordable Mini Bag", "Piece of Cake Earrings", ""];
for (const n of NEG) check("ip risk - " + JSON.stringify(n), () => C.matchIpRisk(n).risk === false);

// Existing listing ladder
check("not_listed creates", () => C.existingListingAction("not_listed").action === "create");
check("null status creates", () => C.existingListingAction(null).action === "create");
check("active skips to qty sync", () => eq(C.existingListingAction("active"), { action: "skip", reason: "active_qty_sync" }));
check("ended skips to relist", () => eq(C.existingListingAction("ended"), { action: "skip", reason: "ended_relist" }));
check("draft with applied confirm resumes", () => C.existingListingAction("draft", { hasResumableConfirmAct: true }).action === "resume_publish");
check("draft without act holds", () => eq(C.existingListingAction("draft"), { action: "hold", reason: "draft_not_resumable" }));
check("unknown status holds", () => C.existingListingAction("weird").action === "hold");
check("ACTIVE case-insensitive", () => C.existingListingAction("ACTIVE").action === "skip");

// Category order
check("product category first", () => eq(C.chooseCategory({ productCategoryId: 3003, peers: [{ ebay_category_id: "1", count: 9 }], suggestions: ["2"] }), { categoryId: "3003", source: "product" }));
check("peer most used second", () => eq(C.chooseCategory({ peers: [{ ebay_category_id: "10", count: 1 }, { ebay_category_id: "20", count: 3 }, { ebay_category_id: "10", count: 1 }], suggestions: ["2"] }), { categoryId: "20", source: "peer" }));
check("peer tie is deterministic", () => C.chooseCategory({ peers: [{ ebay_category_id: "50", count: 2 }, { ebay_category_id: "40", count: 2 }] }).categoryId === "40");
check("taxonomy third (object)", () => eq(C.chooseCategory({ peers: [], suggestions: [{ categoryId: "261987" }, { categoryId: "1" }] }), { categoryId: "261987", source: "taxonomy" }));
check("taxonomy third (string)", () => C.chooseCategory({ suggestions: ["3003"] }).source === "taxonomy");
check("no category -> null", () => C.chooseCategory({}) === null);

// Required aspects
check("aspects complete", () => eq(C.checkRequiredAspects({ Brand: ["Unbranded"], Color: ["Black"], Size: ["One Size"] }, [{ name: "Color", required: true }, { name: "size", required: true }, { name: "Style", required: false }]), { ok: true, missing: [] }));
check("aspects missing reported", () => eq(C.checkRequiredAspects({ Brand: ["Unbranded"], Type: [""] }, ["Type", { name: "Style" }]), { ok: false, missing: ["Type", "Style"] }));
check("no requirements ok", () => C.checkRequiredAspects({}, []).ok === true);

// Shape
check("no variants with stock -> single", () => eq(C.planListingShape([], 3), { shape: "single", variantId: null, qty: 3 }));
check("no variants no stock -> no_stock", () => C.planListingShape(null, 0).reason === "no_stock");
check("one stocked variant -> single", () => eq(C.planListingShape([{ id: "a", option_name: "Color", option_value: "Black", qty: 2 }, { id: "b", option_name: "Color", option_value: "Red", qty: 0 }]), { shape: "single", variantId: "a", qty: 2 }));
check("two stocked -> group", () => eq(C.planListingShape([{ id: "a", option_name: "Color", option_value: "Black", qty: 2 }, { id: "b", option_name: "Color", option_value: "Red", qty: 1 }, { id: "c", option_value: "Blue", qty: 5, is_active: false }]), { shape: "group", variantIds: ["a", "b"], qty: 3 }));
check("mixed option names -> variation_manual", () => eq(C.planListingShape([{ id: "a", option_name: "Color", option_value: "Black", qty: 1 }, { id: "b", option_name: "Size", option_value: "L", qty: 1 }]), { shape: "hold", reason: "variation_manual", detail: "mixed_option_names" }));
check("sku collision -> variation_manual", () => C.planListingShape([{ id: "a", option_value: "Black Gold", qty: 1 }, { id: "b", option_value: "Black-Gold", qty: 1 }]).detail === "sku_collision");
check("all variants empty -> no_stock", () => C.planListingShape([{ id: "a", option_value: "Black", qty: 0 }]).reason === "no_stock");
check("suffix mirrors plan 28", () => C.variantSkuSuffix("rose gold!") === "ROSEGO");

// Real photos
check("real photo kept", () => C.isRealPhotoUrl("https://x.supabase.co/storage/v1/object/public/products/kk-0067/1.jpg"));
check("supabase render transform kept", () => C.isRealPhotoUrl("https://x.supabase.co/storage/v1/render/image/public/products/a.jpg?width=800"));
for (const u of ["https://cdn/x/staged/a.jpg", "https://cdn/generated/a.png", "https://cdn/ai-gen/a.png", "https://cdn/mockup_a.png", "https://cdn/placeholder.png", "https://cdn/dalle-1.png", "http://insecure/a.jpg", "", null])
  check("not real photo " + JSON.stringify(u), () => C.isRealPhotoUrl(u) === false);
check("filter keeps order and dedupes", () => eq(C.filterRealPhotos(["https://a/1.jpg", "https://a/staged/2.jpg", "https://a/1.jpg", "https://a/3.jpg"]), ["https://a/1.jpg", "https://a/3.jpg"]));

// Gate
const okShape = { shape: "single", variantId: null, qty: 2 };
const base = { name: "Elephant Lucky Coin", weight_g: 20, landedCost: 1.2, photoUrls: ["https://a/1.jpg"], ebay_do_not_list: false, is_backorder: false,
  category: { categoryId: "3003", source: "product" }, aspectsCheck: { ok: true, missing: [] }, floorOk: true, shape: okShape };
const reason = (o) => { const r = C.evaluateGate({ ...base, ...o }); return r.ok ? "ok" : r.reason + "/" + r.detail; };
check("gate passes", () => eq(C.evaluateGate(base), { ok: true, photos: ["https://a/1.jpg"] }));
check("gate missing name", () => reason({ name: " " }) === "product_not_ready/missing_name");
check("gate missing weight", () => reason({ weight_g: 0 }) === "product_not_ready/missing_weight");
check("gate only staged photo", () => reason({ photoUrls: ["https://a/staged/1.jpg"] }) === "product_not_ready/no_real_photo");
check("gate missing landed cost", () => reason({ landedCost: null }) === "missing_landed_cost/landed_cost_unknown");
check("gate do-not-list", () => reason({ ebay_do_not_list: true }) === "do_not_list/ebay_do_not_list");
check("gate backorder", () => reason({ is_backorder: true }) === "backorder/site_only_backorder");
check("gate ip risk", () => reason({ name: "Labubu Bag Charm" }) === "ip_risk/labubu");
check("gate no category", () => reason({ category: null }) === "no_category/no_category");
check("gate missing specifics", () => reason({ aspectsCheck: { ok: false, missing: ["Type", "Style"] } }) === "missing_specifics/Type,Style");
check("gate floor refused", () => reason({ floorOk: false }) === "floor_refused/price_floor");
check("gate no stock", () => reason({ shape: { shape: "hold", reason: "no_stock", detail: "product_qty_0" } }) === "no_stock/product_qty_0");
check("gate variation manual", () => reason({ shape: { shape: "hold", reason: "variation_manual", detail: "sku_collision" } }) === "variation_manual/sku_collision");
check("gate refuses DNL before a missing cost (brain/63 p3: refuse before guessing)", () => reason({ landedCost: null, ebay_do_not_list: true }) === "do_not_list/ebay_do_not_list");
check("gate DNL before IP", () => reason({ ebay_do_not_list: true, name: "Labubu" }) === "do_not_list/ebay_do_not_list");
check("gate group ok", () => C.evaluateGate({ ...base, shape: { shape: "group", variantIds: ["a", "b"], qty: 3 } }).ok === true);

// Retry and dead
const NOW = Date.UTC(2026, 11, 13, 23, 0, 0);
check("retry 1 -> 30s", () => eq(C.nextRetry(1, NOW), { status: "pending", delaySeconds: 30, availableAtMs: NOW + 30000 }));
check("retry 2 -> 60s", () => C.nextRetry(2, NOW).delaySeconds === 60);
check("retry 3 -> 120s", () => C.nextRetry(3, NOW).delaySeconds === 120);
check("retry 4 -> 300s", () => C.nextRetry(4, NOW).delaySeconds === 300);
check("attempt 5 -> dead", () => eq(C.nextRetry(5, NOW), { status: "dead" }));
check("attempt 9 -> dead", () => C.nextRetry(9, NOW).status === "dead");
check("attempt 0 treated as 1", () => C.nextRetry(0, NOW).delaySeconds === 30);
check("backoff constants", () => eq(C.RETRY_BACKOFF_SECONDS, [30, 60, 120, 300, 600]) && C.MAX_ATTEMPTS === 5);

// Held retry and stale
const H = 3600e3;
check("held < 24h no retry", () => C.shouldRetryHeld(NOW - 23 * H, NOW - H, NOW) === false);
check("held > 24h unchanged product no retry", () => C.shouldRetryHeld(NOW - 25 * H, NOW - 30 * H, NOW) === false);
check("held > 24h changed product retries", () => C.shouldRetryHeld(NOW - 25 * H, NOW - H, NOW) === true);
check("stale processing at 30 min", () => C.isStaleProcessing(NOW - 30 * 60e3, NOW) && !C.isStaleProcessing(NOW - 29 * 60e3, NOW) && !C.isStaleProcessing(null, NOW));

// Dedupe keys (Eastern day)
check("eastern date rolls at ET midnight", () => C.easternDate(Date.UTC(2026, 11, 14, 4, 30)) === "2026-12-13" && C.easternDate(Date.UTC(2026, 11, 14, 5, 30)) === "2026-12-14");
check("hold bell key per product per ET day", () => C.holdBellDedupeKey("p1", NOW) === "listing-create-hold:p1:2026-12-13");
check("same day same key", () => C.holdBellDedupeKey("p1", NOW) === C.holdBellDedupeKey("p1", NOW + 3 * 60e3));
check("health key", () => C.healthDedupeKey(NOW) === "listing-create-after-receive-fail:2026-12-13");
check("act dedupe deterministic", () => C.actDedupeKey("p1", "confirm") === "listing_create_auto:p1:confirm");

// ---------------------------------------------------------------------------
// Phase 4: go-live and package weight (pure core)
// ---------------------------------------------------------------------------
const GL = "2026-12-14T00:00:00.000Z";
check("go-live: received after go-live eligible", () => C.isGoLiveEligible("2026-12-14T01:00:00Z", GL) === true);
check("go-live: received exactly at go-live eligible", () => C.isGoLiveEligible(GL, GL) === true);
check("go-live: received before go-live not eligible", () => C.isGoLiveEligible("2026-12-13T23:59:59Z", GL) === false);
check("go-live: null go-live never eligible", () => C.isGoLiveEligible("2026-12-14T01:00:00Z", null) === false);
check("go-live: null received never eligible", () => C.isGoLiveEligible(null, GL) === false);
check("go-live: garbage never eligible", () => C.isGoLiveEligible("nope", GL) === false && C.isGoLiveEligible(GL, "nope") === false);
check("go-live skip reason", () => C.BEFORE_GO_LIVE === "before_go_live");
check("latest received picks max, ignores nulls", () => C.latestReceivedAt([null, "2026-12-10T00:00:00Z", "2026-12-14T05:00:00Z", "x"]) === "2026-12-14T05:00:00.000Z" && C.latestReceivedAt([]) === null && C.latestReceivedAt(null) === null);
check("package weight from grams (oz, 1 decimal)", () => eq(C.packageWeightFromGrams(100), { weight: { value: "3.5", unit: "OUNCE" } }));
check("package weight never guessed", () => C.packageWeightFromGrams(0) === null && C.packageWeightFromGrams(null) === null && C.packageWeightFromGrams("") === null && C.packageWeightFromGrams(-5) === null);
check("package weight tiny item >= 0.1 oz", () => C.packageWeightFromGrams(1).weight.value === "0.1");

// ---------------------------------------------------------------------------
// Phase 4: brain-safe-act listing_create_auto (source checks; no network, no eBay)
// ---------------------------------------------------------------------------
const SA_PATH = join(ROOT, "supabase", "functions", "brain-safe-act", "index.ts");
const SA_RAW = readFileSync(SA_PATH, "utf8").replace(/\r\n/g, "\n");
const SA = SA_RAW.replace(/^\s*\/\/.*$/gm, "");
const GC_RAW = readFileSync(join(ROOT, "supabase", "functions", "_shared", "brainGovernorCore.ts"), "utf8").replace(/\r\n/g, "\n");
function sliceFnSA(name) {
  const start = SA.indexOf("async function " + name + "(");
  if (start < 0) return "";
  const ends = ["\nasync function ", "\nfunction ", "\nconst ", "\ntype "].map((k) => SA.indexOf(k, start + 10)).filter((i) => i > 0);
  return SA.slice(start, ends.length ? Math.min(...ends) : undefined);
}
const AUTO = sliceFnSA("handleListingCreateAuto");
const AUTO_GATE = sliceFnSA("loadListingCreateAutoGate");
const AUTO_CALLER = (() => { const i = SA.indexOf("function isListingCreateAutoCaller("); return i < 0 ? "" : SA.slice(i, SA.indexOf("\n}\n", i) + 3); })();
const QUEUE_W = sliceFnSA("writeListingCreateQueueResult");
const HOLD_W = sliceFnSA("writeListingCreateHoldBell");
const CONFIRM = sliceFnSA("handleListingCreateConfirm");
const PUB = sliceFnSA("handleListingCreatePublish");
const HANDLE = SA.slice(SA.indexOf("async function handle(req: Request)"));
const AUTO_SECTION = (() => { const i = SA.indexOf("const LISTING_CREATE_AUTO_MODE"); const j = SA.indexOf('const LISTING_FN = "ebay-manage-listing";', i); return i < 0 || j < 0 ? "" : SA.slice(i, j); })();
check("auto section sliced", () => AUTO_SECTION.length > 10000 && AUTO_SECTION.length < 60000);

check("auto handler exists", () => AUTO.length > 4000);
check("Mode type has listing_create_auto", () => /type Mode =[^;]*"listing_create_auto"/.test(SA));
check("mode parsed from body", () => /body\?\.mode === "listing_create_auto"\s*\?\s*"listing_create_auto"/.test(SA));
check("invalid_mode message names listing_create_auto", () => /invalid_mode[^\n]*listing_create_auto/.test(SA_RAW));
check("imports the pure core", () => /from "\.\.\/_shared\/listingCreateAfterReceiveCore\.ts";/.test(SA_RAW));
check("no node: imports in brain-safe-act or core", () => [SA_RAW, SRC].every((t) => !/from\s+["']node:|import\s*\(\s*["']node:|require\(["']node:/.test(t)));

// Auth: cron secret or exact service key only; admin JWT gets 401
check("auto caller = cron secret header/bearer or exact service key, constant time", () => /CRON_SECRET/.test(AUTO_CALLER) && /x-cron-secret/.test(AUTO_CALLER) && /constantTimeEqual\(bearer, serviceKey\)/.test(AUTO_CALLER) && !/decodeJwtRole/.test(AUTO_CALLER));
check("auto branch runs before admin auth", () => { const a = HANDLE.indexOf("isListingCreateAutoCaller(req, supabaseServiceKey)"); const r = HANDLE.indexOf("requireAdminJson("); return a > 0 && r > a; });
check("auto callers may run only listing_create_auto", () => /autoBody\?\.mode !== "listing_create_auto"/.test(HANDLE) && /auto_caller_mode_refused/.test(HANDLE));
check("admin JWT asking for listing_create_auto gets 401", () => /if \(mode === "listing_create_auto"\) \{[\s\S]{0,200}refuse\("unauthorized",[^)]*\{ mode \}, 401\)/.test(HANDLE));
check("auto ctx forwards the service key (never the cron secret) to plan 28 handlers", () => /authHeader: `Bearer \$\{supabaseServiceKey\}`/.test(HANDLE));

// Away mode (AWAY_PRICE_ACTS) before the handler
check("auto route runs the away gate (as confirm and publish) before the handler", () => {
  const a = HANDLE.indexOf("listingCreateAutoAwayRefusal(autoService)");
  const h = HANDLE.indexOf("handleListingCreateAuto(autoService");
  const AWAY = sliceFnSA("listingCreateAutoAwayRefusal");
  return a > 0 && h > a && /if \(awayAuto\) return awayAuto;/.test(HANDLE) &&
    /for \(const gatedAs of \[LISTING_CREATE_CONFIRM_MODE, LISTING_CREATE_PUBLISH_MODE\]\)/.test(AWAY) && /checkAwayGate\(state, gatedAs, null\)/.test(AWAY);
});
check("AWAY_PRICE_ACTS still has listing_create_confirm and listing_create_publish (governor core untouched)", () => /export const AWAY_PRICE_ACTS[^\n]*"listing_create_confirm"[^\n]*"listing_create_publish"/.test(GC_RAW) && (GC_RAW.match(/listing_create/g) || []).length === 2);

// Seatbelts
check("auto gate: checkActGate on listing_create_auto (kill switch, flag, cap)", () => /checkActGate\(state, LISTING_CREATE_AUTO_ACT, counts\)/.test(AUTO_GATE) && /loadGovernorState\(service/.test(AUTO_GATE));
check("auto cap counts listing_create writes (confirm + publish each count)", () => /countActWritesToday\(service, LISTING_CREATE_ACT_TYPE,/.test(AUTO_GATE) && /gate\.remaining < need/.test(AUTO_GATE));
check("auto runs the gate first and needs 2 before confirm + publish", () => { const g = AUTO.indexOf("loadListingCreateAutoGate(service, 1)"); const p = AUTO.indexOf('from("products")'); return g > 0 && p > g && /loadListingCreateAutoGate\(service, 2\)/.test(AUTO); });
check("LISTING_CREATE_AUTO_ACT is listing_create_auto", () => C.LISTING_CREATE_AUTO_ACT === "listing_create_auto");
check("plan 28 confirm/publish gate on listing_create_auto only when auto opts are set", () => [CONFIRM, PUB].every((t) => /const gate = auto \? await loadListingCreateAutoGate\(service, 1\) : await loadActGate\(service, LISTING_CREATE_ACT_TYPE\);/.test(t)));
check("manual confirm/publish routes pass no auto opts (manual Confirm unchanged)", () => /handleListingCreateConfirm\(createClient\(supabaseUrl, supabaseServiceKey\), body, admin\.userId, \{\s*supabaseUrl,\s*supabaseAnonKey,\s*authHeader,\s*\}\);/.test(HANDLE) && /handleListingCreatePublish\(createClient\(supabaseUrl, supabaseServiceKey\), body, admin\.userId, \{\s*supabaseUrl,\s*supabaseAnonKey,\s*authHeader,\s*\}\);/.test(HANDLE));
check("package weight only on the auto path", () => /function autoPackageWeight\(auto\?: ListingCreateAutoOpts\)/.test(SA) && (CONFIRM.match(/\.\.\.autoPackageWeight\(auto\)/g) || []).length === 2 && /packageWeightFromGrams\((product\.weight_g|weightG)\)/.test(AUTO) /* brain/63 p3: weightG = product grams, else logged guess */);

// Order: ladder -> go-live -> gate -> taxonomy -> preview -> confirm -> publish
const at = (re) => { const m = re.exec(AUTO); return m ? m.index : -1; };
check("ladder uses existingListingAction with the resumable act", () => /existingListingAction\(product\.ebay_status, \{ hasResumableConfirmAct: !!resumeActId \}\)/.test(AUTO));
check("active / ended skipped, draft without act held", () => /if \(ladder\.action === "skip"\) return await skip\(ladder\.reason/.test(AUTO) && /if \(ladder\.action === "hold"\) return await hold\(ladder\.reason/.test(AUTO));
check("resumable act = applied plan 28 listing_create, not undone, create route with offer", () => { const f = sliceFnSA("findResumableListingCreateAct"); return /\.eq\("act_type", LISTING_CREATE_ACT_TYPE\)/.test(f) && /\.eq\("status", "applied"\)/.test(f) && /\.is\("undo_of", null\)/.test(f) && /after\?\.route === "create" \|\| after\?\.route === "create_group"/.test(f) && /offer_id/.test(f); });
check("go-live refusal: skip before_go_live", () => /!isGoLiveEligible\(received\.at, goLive\.at\)/.test(AUTO) && /skip\(BEFORE_GO_LIVE,/.test(AUTO));
check("go-live read from brain_listing_create_config.go_live_at", () => /const LISTING_CREATE_CONFIG_TABLE = "brain_listing_create_config";/.test(SA) && /select\("go_live_at"\)/.test(sliceFnSA("loadListingCreateGoLive")));
check("proof_resume only bypasses go-live for a draft resume", () => /const proofBypass = proofResume && ladder\.action === "resume_publish";/.test(AUTO));
check("pure core gate in README order (evaluateGate) before taxonomy", () => { const g = at(/evaluateGate\(\{/); const t = at(/callListingCreateTaxonomy\(/); return g > 0 && t > g; });
check("order: ladder < go-live < gate < category < aspects < preview < confirm < publish", () => {
  const xs = [at(/existingListingAction\(/), at(/isGoLiveEligible\(/), at(/evaluateGate\(/), at(/chooseCategory\(/), at(/action: "get_aspects"/), at(/handleListingCreatePreview\(service, previewBody(, autofill)?\)/), at(/handleListingCreateConfirm\(service, \{ notification_id: notificationId, category_id: category\.categoryId \}/), at(/handleListingCreatePublish\(service, \{ act_log_id: actLogId \}/)];
  return xs.every((x, i) => x > 0 && (i === 0 || x > xs[i - 1]));
});
check("category order: product, peers, taxonomy suggest_category", () => /chooseCategory\(\{ productCategoryId: ownCategory \|\| null, peers, suggestions \}\)/.test(AUTO) && /action: "suggest_category"/.test(AUTO) && /\.eq\("ebay_status", "active"\)/.test(AUTO));
check("required aspects via get_aspects + checkRequiredAspects", () => /checkRequiredAspects\(aspects,/.test(AUTO) && /buildListingAspects\(product, sectionRows, colorValue\)/.test(AUTO));
check("group when the core says so", () => /planListingShape\(withQty, null\)/.test(AUTO) && /group: shape\.shape === "group"/.test(AUTO));
check("draft resume calls plan 28 publish with the act id", () => /handleListingCreatePublish\(service, \{ act_log_id: resumeActId \}, LISTING_CREATE_AUTO_ACTOR_ID, ctx, autoOpts\)/.test(AUTO));
check("plan 28 handlers reused (no forked create_item / publish calls in the auto section)", () => !/callListingCreateEbay|callManageListing|action: "(create_item|create_offer|publish|publish_group|create_item_group|create_group_offer)"/.test(AUTO_SECTION));
check("never withdraw / end / delete in the auto section", () => !/action:\s*"(withdraw|withdraw_group|delete_item|delete_offer|end_item|discard_draft)"/.test(AUTO_SECTION) && !/handleListingCreateUndo\(/.test(AUTO_SECTION));
check("auto actor id is a uuid (brain_act_log.created_by)", () => /const LISTING_CREATE_AUTO_ACTOR_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";/.test(SA));
check("dry_run writes nothing", () => /if \(dryRun\) \{\s*return json\(/.test(AUTO) && /dry_run_would_create/.test(AUTO) && /dry_run_would_resume_publish/.test(AUTO));

// Queue + hold bell
check("queue result written to brain_listing_create_queue", () => /const LISTING_CREATE_QUEUE_TABLE = "brain_listing_create_queue";/.test(SA) && /\.update\(patch\)/.test(QUEUE_W) && /patch\.status = outcome\.status/.test(QUEUE_W) && /hold_reason/.test(QUEUE_W));
check("error keeps the row status (worker applies backoff)", () => /const terminal = outcome\.status !== "error";/.test(QUEUE_W) && /patch\.last_error = String/.test(QUEUE_W));
check("hold bell: one per product per Eastern day, theme listing_create, decision id set", () => /holdBellDedupeKey\(productId, now\.getTime\(\)\)/.test(HOLD_W) && /theme: LISTING_CREATE_THEME/.test(HOLD_W) && /decision_id: decisionId/.test(HOLD_W) && /onConflict: "dedupe_key", ignoreDuplicates: true/.test(HOLD_W) && /can_confirm: false/.test(HOLD_W));
check("hold bell write failure never changes the result", () => /catch \(e\) \{\s*console\.error\(LOG_PREFIX, "listing_create_hold_bell_failed"/.test(HOLD_W));
check("only held outcomes write a bell", () => /if \(outcome\.status === "held"\) bell = await writeListingCreateHoldBell\(/.test(AUTO));
check("no settings write in the auto section", () => !/from\("brain_settings"\)|settings_update/.test(AUTO_SECTION));
check("no new Edge function call besides ebay-taxonomy", () => /const LISTING_CREATE_TAXONOMY_FN = "ebay-taxonomy";/.test(SA) && (AUTO_SECTION.match(/functions\/v1\//g) || []).length === 1);

// ---------------------------------------------------------------------------
// Phase 5: brain-ebay-pulse worker mode, cron files, catalog, runbook, go-live SQL.
// ---------------------------------------------------------------------------
const P5_READ = (rel) => readFileSync(join(ROOT, ...rel.split("/")), "utf8").replace(/\r\n/g, "\n");
const P5_PULSE = P5_READ("supabase/functions/brain-ebay-pulse/index.ts");
const P5_B = P5_PULSE.indexOf("// BEGIN brain/52-listing-create-after-receive phase 5");
const P5_E = P5_PULSE.indexOf("// END brain/52-listing-create-after-receive phase 5");
const P5_WORKER = P5_B > 0 && P5_E > P5_B ? P5_PULSE.slice(P5_B, P5_E) : "";
const P5_RUN = (() => { const i = P5_WORKER.indexOf("async function runListingCreateAfterReceive("); return i >= 0 ? P5_WORKER.slice(i) : ""; })();
const P5_CRON_SQL = P5_READ("supabase/SETUP_LISTING_CREATE_AFTER_RECEIVE_CRON.sql");
const P5_CRON_MJS = P5_READ("scripts/supabase/schedule-listing-create-after-receive-cron.mjs");
const P5_CREW = P5_READ("js/admin/brain/crewAutomations.js");
const P5_RUNBOOK = P5_READ("docs/ops/listing-create-after-receive.md");
const P5_MIG = P5_READ("supabase/migrations/20270237_listing_create_after_receive.sql");
const P5_SQL_ST = P5_READ("scripts/supabase/brain-listing-create-after-receive-selftest.sql");
const P5_SQL_RB = P5_READ("scripts/supabase/brain-listing-create-after-receive-rollback.sql");

check("p5: worker section marked in brain-ebay-pulse", () => P5_WORKER.length > 0 && P5_RUN.length > 0);
check("p5: mode in the Mode union and parsed", () => /\| "listing_create_after_receive" \|/.test(P5_PULSE) && /body\?\.mode === "listing_create_after_receive"\s*\n\s*\? "listing_create_after_receive"/.test(P5_PULSE));
check("p5: dispatch before runAllSensors", () => { const d = P5_PULSE.indexOf('if (mode === "listing_create_after_receive")'); const s = P5_PULSE.indexOf("await runAllSensors("); return d > 0 && s > d; });
check("p5: imports the pure core (backoff, health key, claim limit)", () => /import \{[^}]*\bnextRetry\b[^}]*\bWORKER_CLAIM_LIMIT\b[^}]*\} from "\.\.\/_shared\/listingCreateAfterReceiveCore\.ts";/.test(P5_PULSE) && /healthDedupeKey/.test(P5_WORKER));
check("p5: dry_run returns before any scan, claim or queue write", () => { const d = P5_RUN.indexOf("if (opts.dryRun)"); const ret = P5_RUN.indexOf("return { http: 200, body: { ok: true, ...base, due: items.length"); const r = P5_RUN.indexOf(".rpc("); return d > 0 && ret > d && r > ret && /dry_run: true/.test(P5_RUN); });
check("p5: scan then claim (WORKER_CLAIM_LIMIT, worker pulse)", () => { const s = P5_RUN.indexOf('.rpc("enqueue_listing_create_ready"'); const c = P5_RUN.indexOf('.rpc("claim_listing_create_queue", { p_limit: WORKER_CLAIM_LIMIT'); return s > 0 && c > s && /LISTING_CREATE_WORKER_ID = "pulse"/.test(P5_WORKER); });
check("p5: calls brain-safe-act listing_create_auto only", () => /\/functions\/v1\/brain-safe-act"/.test(P5_WORKER) && /mode: LISTING_CREATE_AUTO_ACT/.test(P5_WORKER) && (P5_WORKER.match(/functions\/v1\//g) || []).length === 1);
check("p5: backoff via nextRetry, dead at max attempts", () => /nextRetry\(attempts, Date\.now\(\)\)/.test(P5_RUN) && /status: "dead"/.test(P5_RUN));
check("p5: only rows still processing are patched", () => /\.eq\("id", id\)\.eq\("status", "processing"\)/.test(P5_WORKER));
check("p5: seatbelt refusal releases without spending an attempt", () => /attempt_count: Math\.max\(0, Number\(row\.attempt_count \?\? 0\) - 1\)/.test(P5_WORKER) && /releaseListingCreateRow\(service, row, String\(r\.body\.error\), nowMs\)/.test(P5_RUN));
check("p5: run budget releases leftover claimed rows", () => /nowMs - started > LISTING_CREATE_RUN_BUDGET_MS/.test(P5_RUN));
check("p5: health note once per ET day (decision + bell, theme health)", () => /healthDedupeKey\(nowMs\)/.test(P5_WORKER) && /insertDecision\(service,/.test(P5_WORKER) && /theme: "health"/.test(P5_WORKER) && /ignoreDuplicates: true/.test(P5_WORKER));
check("p5: health note only on dead rows or failed steps", () => /if \(dead\.length \|\| failures\.length\)/.test(P5_RUN));
check("p5: never calls eBay, withdraws or edits listings", () => !/EBAY_API|getAccessToken|withdraw|end_item|delete_item|ebay-manage-listing/.test(P5_WORKER.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")));
check("p5: claim limit is 5", () => C.WORKER_CLAIM_LIMIT === 5);
check("p5: cron SQL job, schedule, timeout, placeholder secrets", () => /'listing-create-after-receive-every-10m'/.test(P5_CRON_SQL) && /'\*\/10 \* \* \* \*'/.test(P5_CRON_SQL) && /timeout_milliseconds := 120000/.test(P5_CRON_SQL) && /<CRON_SECRET>/.test(P5_CRON_SQL) && /<SUPABASE_SERVICE_ROLE_KEY>/.test(P5_CRON_SQL) && /"mode": "listing_create_after_receive"/.test(P5_CRON_SQL) && /functions\/v1\/brain-ebay-pulse/.test(P5_CRON_SQL) && !/eyJ[A-Za-z0-9_-]{10,}/.test(P5_CRON_SQL));
check("p5: schedule script same job, schedule, timeout; secrets from env only", () => /"listing-create-after-receive-every-10m"/.test(P5_CRON_MJS) && /"\*\/10 \* \* \* \*"/.test(P5_CRON_MJS) && /timeout_milliseconds := 120000/.test(P5_CRON_MJS) && /env\.CRON_SECRET \|\| process\.env\.CRON_SECRET/.test(P5_CRON_MJS) && !/eyJ[A-Za-z0-9_-]{10,}/.test(P5_CRON_MJS));
check("p5: crew catalog lists automatic listing creation (plan 52)", () => /name: "Listing creation",[\s\S]{0,800}plan: "52"/.test(P5_CREW) && /qty sync/.test(P5_CREW));
check("p5: runbook covers flow, holds, IP list, caps, rollback", () => ["## Flow", "## Holds", "## IP list", "## Caps", "## Rollback", "listing-create-after-receive-every-10m", "go_live_at"].every((w) => P5_RUNBOOK.includes(w)));
check("p5: migration still NOT APPLIED and has the go-live config", () => /NOT APPLIED/.test(P5_MIG) && /CREATE TABLE IF NOT EXISTS public\.brain_listing_create_config/.test(P5_MIG) && /CHECK \(id = 1\)/.test(P5_MIG));
check("p5: trigger and scan filter on go_live_at (no backfill)", () => /v_go_live IS NULL OR NEW\.inventory_received_at < v_go_live/.test(P5_MIG) && /pi\.inventory_received_at >= v_go_live/.test(P5_MIG) && /'go_live_unset'/.test(P5_MIG));
check("p5: go-live stamped once, guard refuses moving earlier", () => /SET go_live_at = now\(\)\s+WHERE id = 1 AND go_live_at IS NULL/.test(P5_MIG) && /go_live_at can not move earlier/.test(P5_MIG));
check("p5: SQL selftest covers no-backfill, null go-live and the guard", () => /receive before go_live queued/.test(P5_SQL_ST) && /go_live_unset/.test(P5_SQL_ST) && /guard let go_live_at move earlier/.test(P5_SQL_ST));
check("p5: rollback drops the config table", () => /DROP TABLE IF EXISTS public\.brain_listing_create_config;/.test(P5_SQL_RB));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
