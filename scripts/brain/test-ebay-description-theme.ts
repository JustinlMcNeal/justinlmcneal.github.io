#!/usr/bin/env node
// Karry Kraze eBay description theme self-test (2026-12-23). Pure, no network.
// Run: node scripts/brain/test-ebay-description-theme.ts
import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SH = join(ROOT, "supabase", "functions", "_shared");
const T = await import(pathToFileURL(join(SH, "ebayDescriptionTheme.ts")).href);
const C = await import(pathToFileURL(join(SH, "brainListingCreateDraft.ts")).href);
const D = await import(pathToFileURL(join(SH, "brainListingDraft.ts")).href);
const A = await import(pathToFileURL(join(SH, "brainListingAct.ts")).href);

let failed = 0, passed = 0;
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error("assertion false"); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + ": " + (e && e.message ? e.message : e)); }
}
const unsafe = (h) => /<\s*(script|iframe|style|object|embed)\b/i.test(h) || /\son\w+\s*=/i.test(h) ||
  [...h.matchAll(/(?:href|src)\s*=\s*"([^"]*)"/gi)].some((m) => !T.isAllowedEbayUrl(m[1])) ||
  [...h.matchAll(/https?:\/\/[^\s"'<>]+/gi)].some((m) => !T.isAllowedEbayUrl(m[0]));

const full = T.renderKarryKrazeEbayDescription({
  headline: 'Case <b>"x"</b> & more',
  intro: "Intro 'quoted'",
  highlights: [{ lead: "Leather", text: "waxed <cowhide>" }],
  specs: [{ label: "Material", value: "Genuine Waxed Cowhide Leather" }, { label: "Not Included", value: "AirTag tracker" }],
  colors: [{ name: "Wax Black", hex: "#2b2724" }, { name: "Wax Blue", hex: "#1f3a5f" }, "Plain"],
  volumeTiers: [{ minQty: 2, pctOff: 15 }, { minQty: 3, pctOff: 20 }, { minQty: 4, pctOff: 25 }],
  care: ["Wipe clean"],
  storeUrl: T.KK_EBAY_STORE_URL,
});

check("theme marker present", () => T.isKarryKrazeThemed(full));
check("HTML escaping of headline, intro, highlights", () => full.includes("Case &lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; more") && full.includes("Intro &#39;quoted&#39;") && full.includes("waxed &lt;cowhide&gt;") && !full.includes("<b>"));
check("palette + 4px black borders + 8px shadows", () => ["#fafafa", "#f58f86", "#fff7fb", "#f6d05f", "#9fd6c2"].every((c) => full.includes(c)) && full.includes("border:4px solid #000000") && full.includes("box-shadow:8px 8px 0"));
check("dark-mode safe: explicit light backgrounds and black text", () => /background:#fafafa;color:#000000/.test(full) && full.includes("background:#ffffff") && !/color:#fff(fff)?;[^"]*background:#fff/.test(""));
check("trust strip", () => full.includes("Ships from USA") && full.includes("Real Product Photos"));
check("specs grid", () => full.includes("Specs &amp; What&#39;s Included") && full.includes("<table") && full.includes("Genuine Waxed Cowhide Leather") && full.includes("Not Included"));
check("1:1 color swatches with 4px black border; fallback pill without hex", () => full.includes('data-kk-swatch="#2b2724"') && full.includes("background:#2b2724") && full.includes('data-kk-swatch="#1f3a5f"') && (full.match(/data-kk-swatch=/g) || []).length === 2 && full.includes(">Plain<"));
check("invalid hex falls back to no swatch", () => !T.renderKarryKrazeEbayDescription({ headline: "H", colors: [{ name: "Red", hex: "red;background:url(x)" }] }).includes("data-kk-swatch"));
check("volume savings callout exact tiers", () => full.includes("Buy 2: 15% off") && full.includes("Buy 3: 20% off") && full.includes("Buy 4+: 25% off"));
check("store link rendered for verified ebay store URL", () => full.includes('href="https://www.ebay.com/str/karrykrazee"') && full.includes("Browse More Karry Kraze on eBay"));
check("store link guard rejects non-eBay / lookalike URLs", () => {
  for (const u of ["https://karrykraze.com", "https://www.ebay.com.evil.com/str/x", "http://www.ebay.com/str/karrykrazee", "https://www.ebay.com/itm/123", "javascript:alert(1)"]) {
    const h = T.renderKarryKrazeEbayDescription({ headline: "H", storeUrl: u });
    if (h.includes("<a ") || h.includes(u)) return false;
  }
  return T.isAllowedEbayUrl("https://www.ebay.com/usr/karrykrazee");
});
check("no script/iframe/style/handlers/off-eBay links", () => !unsafe(full));
check("optional sections omitted when no data", () => {
  const h = T.renderKarryKrazeEbayDescription({ headline: "Only" });
  return !h.includes("Specs &amp;") && !h.includes("Choose your color") && !h.includes("Multi-Buy") && !h.includes("<a ") && h.includes("<h2>Only</h2>");
});
check("legacy wrapper: strips script/links, keeps text, idempotent", () => {
  const h = T.wrapLegacyDescriptionInTheme('<h2>Koi Coin</h2><p>Nice <b>coin</b></p><ul><li>Gold</li></ul><script>alert(1)</script><a href="https://evil.example">x</a> https://evil.example/y');
  return T.isKarryKrazeThemed(h) && h.includes("<h2>Koi Coin</h2>") && h.includes("Nice coin") && h.includes("Gold") && !h.includes("alert") && !h.includes("evil.example") && !unsafe(h) && T.wrapLegacyDescriptionInTheme(h) === h;
});

// Integration: listing creation
const created = C.buildListingDescription({ name: "Leather Case", code: "KK-1054" }, [{ section: "description", content: "Waxed leather" }], ["Wax Black", "Wax Blue"]);
check("buildListingDescription renders the Karry Kraze theme + store link", () => T.isKarryKrazeThemed(created) && created.includes("Waxed leather") && created.includes("Wax Black") && created.includes(T.KK_EBAY_STORE_URL) && !unsafe(created));

// Integration: ebay_description draft lever
const draft = D.buildListingDraft({ product: { name: "Koi Coin", code: "KK-0069" }, lever: "ebay_description", variants: [{ option_name: "Color", option_value: "Gold" }] });
check("brainListingDraft ebay_description draft is themed, keeps Options/SKU, no URLs", () => T.isKarryKrazeThemed(draft.after) && draft.after.includes("Options:") && draft.after.includes("SKU: KK-0069") && !/https?:|www\./.test(draft.after));
check("brainListingDraft title lever unchanged (plain)", () => !T.isKarryKrazeThemed(D.buildListingDraft({ product: { name: "Koi Coin" }, lever: "ebay_title" }).after));

// Integration: listing acts preview normalization
const n1 = A.normalizeAfterText("ebay_description", "Soft frog. See https://evil.example/x.jpg now");
check("listing act wraps plain description in theme, strips URLs", () => n1.ok && T.isKarryKrazeThemed(n1.text) && n1.text.includes("Soft frog.") && !n1.text.includes("evil.example"));
const n2 = A.normalizeAfterText("ebay_description", created);
check("listing act keeps themed HTML tags", () => n2.ok && T.isKarryKrazeThemed(n2.text) && n2.text.includes("<h2>") && n2.text.includes("border:4px solid #000000"));
const n3 = A.normalizeAfterText("ebay_description", '<div data-kk-theme="v1"><p onclick="x()">Hi</p><script>bad()</script></div>');
check("listing act strips handlers/scripts from themed HTML", () => n3.ok && !/onclick|<script|bad\(\)/.test(n3.text));

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
