# eBay bundles — phases

**One-and-done.** Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md). Do not reopen [Locked decisions](README.md) without the owner.

**Parallel:** up to **3** chats. Same letter = OK if Depends met and primary files differ. `solo` = alone.

| Parallel | Meaning |
|---|---|
| `P` | Prep / locks / baseline |
| `M` | Profit math |
| `B` | Build / list 2-pack SKUs (split by SKU) |
| `D` | Order-discount / volume audit |
| `L` | Listing CTA / photos on singles |
| `A` | Ads on 2-packs |
| `V` | Verify / evidence |
| `X` | Close |
| `solo` | Shared indexes, shared promotions, final gates |

---

## Wave P — Prep

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + freeze locks | Done | — | solo | Mark plan + top index + domain index + roadmap Active; confirm README Locked decisions match owner intent | Indexes Active; locks unchanged unless owner edits | Feature code; live `--apply` |
| 2 | Stock matrix for 2-pack candidates | Done (2026-12-05 — STOCK.md snapshot) | 1 | P | Query variant stock for KK-0017, KK-0016, KK-0059 (+ KK-0059B virtual avail); write a short matrix in this folder or link evidence note (which colors can pair) | Matrix lists sellable pairs / limiting colors; outs clear | Create listings yet; change prices |
| 3 | Baseline multi-item rate | Done (2026-12-05 — 0/7 = 0% multi or *B; see BASELINE.md) | 1 | P | Query eBay orders since 2026-11-01: count with `total_items >= 2` or `*B` codes; record baseline % in plan note | Baseline numbers dated and written under plan folder | Change promos or ads |

---

## Wave M — Math

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 4 | Finalize 2-pack prices | Done (2026-12-05 — MATH.md; Fuzzy $24.99 locked) | 2 | M | Profit calc (FVF + planned ad % + one label + landed CPI) for Cat Ear $24.99, Yogurt $19.99, Fuzzy TBD; lock Fuzzy price in README if still open; confirm each clears ~$4+ at normal label | README prices locked; math note saved | List on eBay yet |

---

## Wave B — Build 2-pack listings

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 5 | Cat Ear 2-pack (KK-0017B or agreed code) | Done (2026-12-05 — listing 377707625653 @ $24.99 qty 1 Grey) | 4 | B | Create product/variants or virtual-bundle rule as needed; push eBay listing at locked price; free shipping; stock = min of pair components | Live eBay listing ID stored on product; qty matches components | Touch Fuzzy/Yogurt listings; deepen single ads |
| 6 | Fuzzy 2-pack (KK-0016B or agreed code) | Done (2026-12-05 — KK-0016B listing 377707627098 @ $24.99 ×3 colors qty 1) | 4 | B | Same as phase 5 for Fuzzy at locked price | Live listing + qty correct | Touch Cat Ear/Yogurt |
| 7 | Yogurt 2-pack KK-0059B → eBay | Done (2026-12-05 — listing 377707624776; PNKYEL qty 10 + LTBWHI qty 3 @ $19.99 free ship) | 4 | B | Use existing inventory bundle rules; push eBay for Pink+Yellow and/or Light Blue+White at $19.99; channel qty = virtual_bundle_available | At least one KK-0059B variant live on eBay with correct qty | List KK-0034B; Amazon push |

---

## Wave D — Discounts

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 8 | Audit Beanies + Charms + Mix & match | Done | 1 | D | Pull RUNNING ORDER_DISCOUNT promos; document listing membership vs active catalog; note gaps (e.g. KK_0064) | Written audit of three promos + gaps | Expand Mix & match membership |
| 9 | Align discounts with 2-packs | Done (2026-12-06 — Charms +KK_0064; 2-packs excluded; Mix unchanged) | 5,6,7,8 | solo | Decide (and apply if needed): keep Beanies/Charms buy-2; leave Mix & match as-is; avoid double-stack confusion with new 2-pack SKUs; update volume tiers on singles only if they conflict | Decision recorded; any apply verified with get_promotion; Mix & match not expanded | New storewide markdown |

---

## Wave L — Listing CTAs

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 10 | Beanie singles CTA + photo | Done (2026-12-05 — BEANIES-CTA.md; live desc CTAs + pair photos) | 5,6 | L | On KK-0001 / KK-0016 / KK-0017 (and 2-pack pages): description line for buy-2 / link to 2-pack; add or promote a two-item photo where stock allows | Live listings show CTA; photo present or explicitly skipped with reason | Rewrite unrelated titles |
| 11 | Charm singles CTA | Done (2026-12-06 — CHARMS-CTA.md; 5 Charms promo listings) | 7,8 | L | On Charms-group singles: short buy-2 / 2-pack pointer (yogurt → KK-0059B) | Live charm listings show CTA | Expand Mix & match |

---

## Wave A — Ads

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 12 | Promote 2-pack SKUs | Done (2026-12-05 — ADS.md: 0017B 8%, 0016B/0059B 10%) | 5,6,7 | A | Set Promoted Listings on live 2-packs (start ~8–10%; only if math still clears); do not raise thin single charm rates | 2-packs promoted at recorded rates; singles not deepened | Storewide ad hike |

---

## Wave V — Verify

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 13 | Smoke live 2-packs + discounts | Done (2026-12-05 — SMOKE.md ALL PASS; 3×2-packs + 3 ORDER_DISCOUNT RUNNING) | 9,10,11,12 | V | Open/API-check each 2-pack listing (price, qty, photos); confirm order discounts still RUNNING | Smoke note with listing IDs + pass/fail | New features |
| 14 | Schedule / record follow-up metric | Done (2026-12-05 — FOLLOWUP.md; growth-plan → 01-bundles) | 3,13 | V | Document how to re-query multi-item % in ~2–3 weeks; link from ops growth plan | Follow-up steps written; growth-plan pointer present | Claim success without data |

---

## Wave X — Close

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 15 | Locked decisions freeze | Done (2026-12-05 — locks match SMOKE/ADS/DISCOUNTS; no owner changes) | 13 | solo | Confirm locks still match shipped work; note any owner-approved changes with date | README locks accurate | Reopen locks casually |
| 16 | Indexes + plan close | Done (2026-12-05 — plan + top + ebay indexes + roadmap Done) | 14,15 | solo | Mark plan README + top `docs/plans/README.md` + `docs/plans/ebay/README.md` + roadmap Done (date) | All Status Done (date) | Start next plan’s code |

---

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 5 Cat Ear 2-pack | Phase 6 Fuzzy 2-pack | Phase 7 Yogurt KK-0059B |
| Phase 10 Beanie CTAs | Phase 11 Charm CTAs | Phase 12 Ads on 2-packs |
| Phase 2 Stock matrix | Phase 3 Baseline rate | — (after phase 1) |

**Solo:** 1, 9, 15, 16

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`

## Notes

- Primary-file ownership for parallel B chats: separate product codes / scripts per 2-pack; do not share one order-discount mutation across chats (phase 9 is solo).
- Reuse existing scripts under `scripts/supabase/` and inventory bundle docs where they already exist.
