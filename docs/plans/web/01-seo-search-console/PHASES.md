# Web 01 — Storefront SEO & Google Search Console — phases

Authoring bar: [../../plan-authoring.md](../../plan-authoring.md). Plan: [README.md](README.md).

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | SEO generator + pre-rendered product pages | Not started | — | solo | Build script writing `/products/<slug>/index.html` per active product with full head, copy, alt, JSON-LD; hydrate existing product UI | One valid page per active product; checks below pass | Push to main; change cart/checkout |
| 2 | Collection pages + sitewide crawl fixes | Not started | 1 | solo | `/collections/<slug>/` pages, crawlable links, home/catalog h1 + titles, legacy canonical handling, small fixes | Collections built with product links; legacy URLs resolve; fixes verified | Rename slugs; alter category data |
| 3 | Sitemap, robots, Merchant feed, GitHub Action | Not started | 2 | solo | Generated sitemap + robots + Merchant XML; Action regenerates on push/daily | Sitemap lists all generated URLs; feed parses; Action dry run passes | Enable scheduled commits before Phase 5 go |
| 4 | Tests + local verification | Not started | 3 | solo | Node tests + Playwright checks for generated pages, legacy URLs, cart flow | All tests pass; results recorded | Skip failing checks |
| 5 | Gated live launch + GSC/Merchant checklist | Not started | 4 | solo | After Justin's go: push, verify live, hand Justin GSC/Merchant steps; close indexes | Live curl/Playwright checks pass; indexes Done | Launch without owner go |

---

## Phase 1 — SEO generator + pre-rendered product pages

**Goal:** Each active product gets a static HTML page whose raw source (no JS) contains its own SEO content.

**Files:** new `scripts/seo/build-seo-pages.mjs`, `scripts/seo/lib/*`, `scripts/seo/templates/product.html`; output `products/<slug>/index.html`; reuse `js/product/*`, `page_inserts/navbar.html`, `page_inserts/footer.html`, `css/theme/*`. Read-only data: `products`, `product_variants`, `product_section_items`, `categories`, `reviews`.

**Do:**
- Read active products from Supabase (anon key, as the storefront does). Output is generated; never hand-edit.
- Head: `<title>` "<Name> | Karry Kraze" (≤ ~60 chars where possible), meta description from real description text + price, canonical `https://karrykraze.com/products/<slug>/`, OG/Twitter with product image, `index,follow`.
- Body: one h1 with product name, visible (not only collapsed) description, sizing/care, price, availability, breadcrumb Home › Collection › Product, related-product links to other `/products/<slug>/`.
- Images: `alt` = "<Name> – <color/view>"; width/height set; first image eager + `fetchpriority="high"`, others lazy.
- JSON-LD: `Product` (name, image[], description, sku = code, brand Karry Kraze, category) + `Offer` (price, USD, availability from variant stock, url); `AggregateRating`/`Review` only from real reviews; `BreadcrumbList`.
- Hydration: load existing product modules so variants, add-to-cart, promos, reviews work as on `product.html`; read slug from the path.
- Inactive products: no page; generator removes stale folders for products no longer active.

**Do not:** push to `main`; touch cart storage keys or checkout; invent product facts; change `products.slug`.

**Exit:**
- Build completes; count of `products/*/index.html` = active product count from SQL (record both).
- For `cat-ear-beanie`, `elephant-four-leaf-clover-good-luck-coin`, and one multi-variant product: raw file contains unique title, meta description, canonical `/products/<slug>/`, non-empty h1, and JSON-LD that parses with `Product` + `offers.price`.
- Playwright on a local server: add-to-cart on a generated page puts the same item in the cart as `product.html?slug=`.

## Phase 2 — Collection pages + sitewide crawl fixes

**Goal:** Keyword landing pages and crawlable paths to every product; legacy URLs point at the new canonical.

**Files:** generator + `scripts/seo/templates/collection.html`; `index.html`, `pages/catalog.html`, `pages/product.html`, `404.html`; `js/shared/components/productCardHome.js`, `js/home/reviewsCarousel.js`, `js/home/categoryStrip.js`, `js/catalog/*`, `page_inserts/footer.html`; `supabase/functions/share-product/index.ts`; output `collections/<slug>/index.html`.

**Do:**
- Collections: active DB categories (headwear, accessories, bags, jewelry, plushies, tops, belts, pins) plus keyword collections matched from product names: beanies, cat ear beanies, keychains, bag charms, good luck / challenge coins, bracelets, necklaces. Each gets unique title/description, h1, 60–150 words of factual intro copy, static `<a href="/products/<slug>/">` links, `BreadcrumbList` + `ItemList` JSON-LD. Skip keyword collections with < 2 active products.
- Homepage: one descriptive h1 (e.g. "Cute Beanies, Keychains, Bag Charms & Good Luck Coins"); promo slides become non-h1 headings. Footer gets static links to collections.
- Catalog: add h1 "Shop All"; footer/category links point to `/collections/<slug>/`.
- Product cards and review carousel links → `/products/<slug>/` (carousel maps review code → slug).
- Legacy: `pages/product.html` JS sets canonical to `/products/<slug>/` after load; `?sku=<code>` keeps working. `share-product`: canonical + redirect target → `/products/<slug>/`; unknown slug returns 404 instead of homepage 200.
- Small fixes: footer link to `/pages/terms.html` (404) — remove or add page; Store JSON-LD `sameAs` = Instagram, TikTok, Pinterest URLs from footer; note Cloudflare "Always Use HTTPS" as an owner dashboard setting.

**Do not:** delete `pages/product.html`; break `?category=` / `?cat=` filters; deploy Edge function or worker before Phase 5 go.

**Exit:**
- Every collection file has unique title, h1, ≥ 1 static product link; every active product is linked from ≥ 1 collection (script prints counts).
- Local Playwright: `/pages/product.html?slug=cat-ear-beanie` and `?sku=KK-0017` still render the product; canonical becomes `/products/cat-ear-beanie/`.
- Raw local homepage HTML shows the new h1 and collection links.

## Phase 3 — Sitemap, robots, Merchant feed, GitHub Action

**Goal:** Google can discover every page, and pages stay fresh as products change.

**Files:** `sitemap.xml`, `robots.txt`, new `feeds/google-merchant.xml`, generator, new `.github/workflows/seo-build.yml`.

**Do:**
- `sitemap.xml`: home, catalog, collections, all active `/products/<slug>/`, FAQ, contact, shipping, returns, reviews; `lastmod` from `products.updated_at` / build date. Exclude admin, checkout, account, `/r/`, `/s/`, `/c/`.
- `robots.txt`: keep current rules; add `Disallow: /pages/checkout.html`, `/pages/my-orders.html`; keep sitemap line.
- Merchant feed (RSS 2.0 + `g:` namespace): id = code, title, description, link `/products/<slug>/`, image_link, availability, price, brand, condition `new`, `identifier_exists` `no` (no GTIN column in DB).
- Action: checkout, `npm ci`, run generator + tests, commit changed generated files with a loop guard; triggers push to main on storefront/generator paths + daily schedule + manual dispatch. Keep schedule disabled until Phase 5 go.

**Do not:** commit secrets (never service-role key); submit feeds anywhere.

**Exit:**
- Sitemap URL count = generated pages + static pages (script prints both); XML parses.
- Feed item count = active products; XML parses; required fields present on every item.
- Workflow steps run locally as a dry run (output shown); YAML syntax check passes.

## Phase 4 — Tests + local verification

**Goal:** Prove SEO output and prove shoppers see no breakage.

**Files:** new `tests/seo/*.test.mjs` (node:test), new `tests/seo-pages.spec.js` (Playwright), `package.json` scripts.

**Do:**
- Unit tests: title/description builders, HTML escaping, JSON-LD validity, collection membership, sitemap/feed counts, stale-page removal.
- Playwright (local server): generated product + collection pages render and hydrate; add-to-cart and checkout page load unchanged; legacy URLs work; unknown paths still 404.
- Duplicate titles/descriptions across generated pages = 0.
- Record results in the phase row note.

**Do not:** run tests that write to live services; weaken existing tests.

**Exit:** all new tests pass (summary counts shown); Playwright cart/checkout checks pass; duplicate check = 0.

## Phase 5 — Gated live launch + GSC/Merchant checklist

**Goal:** Publish with Justin's go, verify live, hand him the Google-side steps.

**Files:** generated outputs, workflow schedule, `share-product` deploy (if changed), index files.

**Do (only after Justin says go):**
- Push generated pages + workflow to `main`; deploy `share-product` if changed (`supabase functions deploy share-product --project-ref yxdzvzscufkvewecvagq --no-verify-jwt`).
- Live checks: `curl` raw HTML of 3 `/products/<slug>/` and 2 `/collections/<slug>/` shows unique title/canonical/h1/JSON-LD; `sitemap.xml` lists them; legacy `?slug=`, `?sku=`, `/s/<slug>` still work; cart/checkout smoke.
- Owner checklist (Justin's Google login): confirm GSC property, submit `sitemap.xml`, URL-inspect 3 product pages, request indexing; optional Merchant Center free listings + feed URL; optional Cloudflare HTTPS redirect.
- Record baseline GSC numbers Justin provides.
- Close: Status Done (date) in this README, `docs/plans/web/README.md`, `docs/plans/README.md`, roadmap row.

**Do not:** launch without go; change prices, stock, or marketplace listings.

**Exit:** live checks pass with recorded output; owner checklist delivered; indexes marked Done.
