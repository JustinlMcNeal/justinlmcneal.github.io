# eBay bundles — 2-pack profit math

**Date:** 2026-12-05 (UTC `2026-12-05T23:59:10Z`)  
**Source costs:** `products` + `order_line_cpi_usd` via pooler (see components below).  
**Do not** treat this file as a listing create — build phases use locked prices only.

## Assumptions

| Input | Value | Notes |
|---|---|---|
| FVF | **13.25% + $0.40** | Same as `ebay-holiday-sale.mjs` / growth-plan rough checks |
| Planned ad % | **8–10%** on 2-pack SKUs (phase 12 start band) | Primary tables use **10%**; Cat Ear also shown at **8%** because 10% is tight at the high label |
| Outbound label | USPS Ground Advantage tiers from `profitPreview.js` / `ebay-holiday-sale.mjs` | 4 oz $4.85 · 8 oz $5.30 · 12 oz $5.75 · 15.99 oz $6.20 · 1 lb $6.50 |
| Normal label band | **~$5.50–$6.50** | Stress columns below |
| Landed CPI | 2× component CPI (or product CPI for KK-0059B) | Grey Cat Ear uses default product CPI; Yogurt Pink+Yellow uses override sum as a stress case |
| Ship weight | 2× component `weight_g` (KK-0059B uses product `20 g`) | |
| Profit bar | **~$4+** after fees, ads, one label, landed CPI | |

### Component snapshot

| Code | Unit cost | Weight g | Landed CPI / unit | Current single ad % | Single eBay price |
|---|---:|---:|---:|---:|---:|
| KK-0017 Cat Ear | $1.30 | 210 | $4.30 | 10% | $13.99 |
| KK-0016 Fuzzy | $0.72 | 55 | $2.09 | 12% | $14.99 |
| KK-0059 Yogurt | $1.32 | 10 | $1.91 | 10% | $12.99 |
| KK-0059B shell | $2.64 | 20 | $3.41 | — | (site $17.99) |

Variant CPI notes: KK-0017 Grey = product default ($4.30). KK-0059 Pink override $1.56 + Yellow $3.29 = **$4.85** pair COGS (worst yogurt pair).

---

## Cat Ear 2-pack — lock **$24.99**

Vs two singles $27.98. Pack weight 420 g → table label **$6.20**.

Landed CPI 2×$4.30 = **$8.60**.

| Ad % | Fees (FVF+ad+$0.40) | Label $5.50 | Table $6.20 | Label $6.50 | Clears ~$4+? |
|---:|---:|---:|---:|---:|---|
| 8% | $5.71 | **$5.18** | **$4.48** | **$4.18** | Yes across band |
| 10% | $6.21 | **$4.68** | **$3.98** | $3.68 | Yes at mid; ~$4 at table; thin at $6.50 |

**Verdict:** Keep **$24.99**. Prefer **≤8–9%** Promoted Listings on this SKU so the high-normal label still clears ~$4. At 10% the table-label result is **~$3.98** (treat as meeting the ~$4 bar); $6.50 would need the lower ad or a later owner price bump.

---

## Fuzzy 2-pack — lock **$24.99**

Vs two singles $29.98. Pack weight 110 g → table label **$4.85**.

Landed CPI 2×$2.09 = **$4.18**.

| Price trial | Ad 10% · table $4.85 | At $5.50 | At $6.50 | Clears ~$4+? |
|---:|---:|---:|---:|---|
| **$24.99** (pick) | **$9.75** | $9.10 | $8.10 | Yes |
| $26.99 | $11.28 | $10.63 | $9.63 | Yes |
| $27.99 | $12.05 | $11.40 | $10.40 | Yes |

At current single ad 12% and $24.99 / table label: still **~$9.25**.

**Verdict:** Lock **$24.99** (same sticker as Cat Ear 2-pack; still under two Fuzzy singles; clears ~$4+ with room). Higher trials left on the table if a later chat wants more margin.

---

## Yogurt 2-pack (KK-0059B) — lock **$19.99**

Vs two singles $25.98. Pack weight 20 g → table label **$4.85**.

| Pair COGS basis | Landed CPI | Ad 10% · table | At $5.50 | At $6.50 | Clears ~$4+? |
|---|---:|---:|---:|---:|---|
| KK-0059B product CPI | $3.41 | **$6.68** | $6.03 | $5.03 | Yes |
| 2× KK-0059 default | $3.83 | **$6.26** | $5.61 | $4.61 | Yes |
| Pink + Yellow overrides | $4.85 | **$5.24** | $4.59 | $3.59 | Yes at mid/table; thin only if label hits $6.50 (unlikely at 20 g) |

**Verdict:** Keep **$19.99**. Prefer listing **PNKYEL** first per STOCK.md; even with higher Yellow override COGS, table-label profit stays above $4 at 10% ads.

---

## Locked prices (phase 4)

| 2-pack | Price | Planned ad | ~Profit at table label (10% ad unless noted) |
|---|---:|---|---|
| Cat Ear (KK-0017B) | **$24.99** | **8–10%** (prefer ≤8–9%) | ~$4.48 @ 8% / ~$3.98 @ 10% |
| Fuzzy (KK-0016B) | **$24.99** | 8–10% | ~$9.75 @ 10% |
| Yogurt (KK-0059B) | **$19.99** | 8–10% | ~$6.26–$6.68 @ 10% (pair-dependent) |

All three meet the ~$4+ bar at a normal mid-band label when ads stay in the planned 8–10% band (Cat Ear: use the low end of that band). No owner exception required for go-forward pricing.
