# Web 01 — Storefront SEO & Google Search Console

**Goal:** Make karrykraze.com show up in Google for product searches (e.g. "cat ear beanie", "bag charm", "good luck coin") via crawlable pre-rendered product and collection pages.

**Done when:** Every PHASES row is Done; live checks show pre-rendered product/collection pages, a complete sitemap, working legacy URLs, and unchanged cart/checkout.

**Status:** Draft (plan only — not promoted, not implemented)
**Auto-chain:** off
**Gated phases:** 5

**Links:** [PHASES.md](PHASES.md) · [domain index](../README.md) · [top index](../README.md) · [roadmap](../roadmap.md)

## Problem

Justin reports Google Search Console: **82 impressions in 3 months**; the top query is "karrie craft" (a brand misspelling), not product searches. (owner-reported.)

## Audited root causes (checked 2026-12-25)

Stack: static HTML/JS on GitHub Pages, Cloudflare in front, Supabase data. DB: 96 products, **85 active**, 10 categories (8 active).

1. **Product pages are JS-only.** Raw HTML of `/pages/product.html?slug=cat-ear-beanie` (curl) has `<title>KARRY KRAZE — Product</title>`, a generic description, an **empty h1**, canonical `https://karrykraze.com/pages/product.html`, and placeholder Product JSON-LD. Only after JS runs (Playwright) does it become "Cat Ear Beanie — KARRY KRAZE" with canonical `?slug=…`. Every product shares one URL path and differs only by query string.
2. **Sitemap hides products.** `sitemap.xml` lists 7 URLs (home, catalog, bare `product.html`, contact, FAQ, shipping, privacy), `lastmod` 2026-01-15, no products or categories. `robots.txt` is fine (allows all, points to sitemap). No `.github/workflows/` exists, so nothing regenerates it.
3. **No indexable category/collection pages.** `/pages/catalog.html?category=headwear` canonicals to `/pages/catalog.html`; catalog has no h1. Footer category links use `?category=`.
4. **Thin, hidden product copy.** Descriptions live in `product_section_items` (section `description`): avg ~249 chars per active product, 64 of 85 under 300, 6 with none; rendered inside collapsed `<details>` accordions.
5. **Weak internal linking / duplicates.** Home and catalog product links are injected by JS (none in raw HTML). Catalog/home cards link `?slug=`; home review carousel links `?sku=<code>` (a second URL form). Share links `/s/<slug>` (Cloudflare worker → `share-product`) return 200 with meta-refresh to `?slug=`; an unknown `/s/` slug returns the homepage with 200 (soft 404). `http://karrykraze.com/` returns 200 (no HTTPS redirect).
6. **Minor:** homepage has no static h1 (rendered h1s are promo slides like "NOW ON AMAZON"); gallery `alt` is "Image N"/"thumb N"; Store JSON-LD `sameAs` is empty; footer links `/pages/terms.html`, which returns 404; no Merchant Center feed in the repo.

## Target architecture ($0: GitHub Pages + GitHub Actions + existing Cloudflare)

- **Pre-rendered product pages** `/products/<slug>/index.html` for every active product: unique title, meta description, self canonical, OG/Twitter, one h1, visible description/specs, descriptive `alt`, JSON-LD `Product` + `Offer` + `BreadcrumbList`. Cart/variant UI hydrates with the existing `js/product/*` modules.
- **Pre-rendered collections** `/collections/<slug>/index.html`: DB categories plus keyword collections (beanies, cat ear beanies, keychains, bag charms, good luck coins, plushies, bracelets…) with intro copy and crawlable product links.
- **Backwards compatible:** `/pages/product.html?slug=`, `?sku=`, and `/s/<slug>` keep working; their canonical points to `/products/<slug>/`. Optional Cloudflare 301s later.
- **Build script** `scripts/seo/build-seo-pages.mjs` (Node, Supabase anon read) run by a GitHub Action on push + daily; commits regenerated pages, `sitemap.xml`, `robots.txt`, `feeds/google-merchant.xml`.

## Locked decisions

| Topic | Decision |
|---|---|
| Cost | $0 only — no paid SEO tools/SaaS |
| URLs | New `/products/<slug>/` and `/collections/<slug>/`; legacy URLs stay functional |
| Content | Copy uses only real product data (name, category, sections, variants); no invented materials/claims |
| Risk | No changes to cart, checkout, Stripe, pricing, stock, or admin |
| Live | Pushing generated pages to `main` publishes the site → Phase 5 gated on Justin's go |
| Owner steps | GSC sitemap submit / URL inspection and Merchant Center signup need Justin's Google login |

## Success metrics (GSC, 28 days before vs 8–12 weeks after launch)

- Indexed product URLs: ~0 product URLs in sitemap today → ≥ 80% of active products indexed.
- Non-brand impressions/clicks (excluding "karry kraze" spellings) up materially from the 82-per-3-months baseline.
- Queries with product terms (beanie, keychain, charm, coin) appear in GSC Performance.

## Not this plan

- Paid ads, social, backlinks, eBay/Amazon listing SEO.
- Site redesign, Tailwind build migration (note only), blog/content program.
- Changing prices, product names, or slugs.
