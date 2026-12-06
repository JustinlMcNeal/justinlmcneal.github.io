# eBay bundles — prompts

Filled by planning. **Every** PHASES row has a block. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md). SOP: [`../../../planning-sop.md`](../../../planning-sop.md).

One block → one **fresh** implementation chat. Up to three if Parallel allows.

---

## Phase 1 — Promote + freeze locks (solo)

```text
Do KK ebay/bundles phase 1. SOLO chat.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 1) + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/ebay/README.md.

Do: Mark plan README Status Active. Mark top docs/plans/README.md and docs/plans/ebay/README.md Status Active for 01-bundles. Mark roadmap row Active. Confirm Locked decisions match owner intent; do not change them. No feature code; no live marketplace --apply.

Exit when: plan + top index + domain index + roadmap show Active; phase 1 Done.
Do not: implement listings/ads; chain phase 2 in this chat.
Stop.
```

---

## Phase 2 — Stock matrix for 2-pack candidates

```text
Do KK ebay/bundles phase 2.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 2) + docs/pages/admin/inventory/ops/kk0059b-yogurt-2pack-channel-matrix.md.

Do: Query variant stock for KK-0017, KK-0016, KK-0059 and virtual avail for KK-0059B. Write a short stock/pairing matrix under docs/plans/ebay/01-bundles/ (e.g. STOCK.md) naming which colors can form 2-packs and limiting components.

Exit when: matrix file exists with dated stock snapshot; outs clear.
Do not: create eBay listings; change prices; chain next phase.
Stop.
```

---

## Phase 3 — Baseline multi-item rate

```text
Do KK ebay/bundles phase 3.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 3).

Do: Query eBay orders since 2026-11-01 for total_items >= 2 or product codes matching *B. Record baseline order count, multi-item count, and % in docs/plans/ebay/01-bundles/ (e.g. BASELINE.md) with the query date.

Exit when: baseline numbers dated and saved under the plan folder.
Do not: change promotions or ads; chain next phase.
Stop.
```

---

## Phase 4 — Finalize 2-pack prices

```text
Do KK ebay/bundles phase 4.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 4) + STOCK.md if present + docs/ops/ebay-growth-plan.md (profit assumptions).

Do: Run profit math (FVF ~13.25% + $0.40, planned ad %, one Ground Advantage label, landed CPI) for Cat Ear 2-pack $24.99, Yogurt $19.99, and Fuzzy TBD. Lock Fuzzy price in README Locked decisions if still open. Save MATH.md under the plan folder. Confirm each clears ~$4+ at a normal (~$5.50–$6.50) label.

Exit when: README prices locked; MATH.md saved; ~$4+ bar met or owner-approved exception noted.
Do not: list on eBay yet; chain next phase.
Stop.
```

---

## Phase 5 — Cat Ear 2-pack

```text
Do KK ebay/bundles phase 5.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 5) + MATH.md + STOCK.md + existing inventory bundle scripts/docs as needed.

Do: Create KK-0017B (or agreed code) as 2-pack using inventory patterns already in the repo. Push eBay listing at locked Cat Ear 2-pack price with free shipping. Qty must follow component availability. Record ebay_listing_id on the product.

Exit when: live eBay listing exists; price and qty correct; listing id stored.
Do not: touch Fuzzy/Yogurt 2-pack work; deepen single-item ads; chain next phase.
Stop.
```

---

## Phase 6 — Fuzzy 2-pack

```text
Do KK ebay/bundles phase 6.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 6) + MATH.md + STOCK.md.

Do: Create KK-0016B (or agreed code) Fuzzy 2-pack; push eBay at locked Fuzzy price with free shipping; qty from components; store listing id.

Exit when: live listing; price/qty correct; id stored.
Do not: touch Cat Ear/Yogurt 2-packs; chain next phase.
Stop.
```

---

## Phase 7 — Yogurt KK-0059B → eBay

```text
Do KK ebay/bundles phase 7.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 7) + docs/pages/admin/inventory/ops/kk0059b-yogurt-2pack-channel-matrix.md + MATH.md.

Do: Push existing KK-0059B virtual bundle variant(s) to eBay at $19.99 free shipping. Channel qty = virtual_bundle_available. Prefer Pink+Yellow and/or Light Blue+White per stock matrix. Do not list KK-0034B.

Exit when: at least one KK-0059B variant live on eBay with correct qty and price.
Do not: Amazon push; coin bundle; chain next phase.
Stop.
```

---

## Phase 8 — Audit Beanies + Charms + Mix & match

```text
Do KK ebay/bundles phase 8.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 8).

Do: Pull RUNNING eBay ORDER_DISCOUNT promotions (Beanies, Charms, Mix & match). Document membership vs active catalog and gaps (e.g. KK_0064) in DISCOUNTS-AUDIT.md under the plan folder. Do not expand Mix & match.

Exit when: audit file lists three promos, listing codes, and gaps.
Do not: apply membership changes yet (that is phase 9); chain next phase.
Stop.
```

---

## Phase 9 — Align discounts with 2-packs (solo)

```text
Do KK ebay/bundles phase 9. SOLO chat.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 9) + DISCOUNTS-AUDIT.md + locked decisions.

Do: With 2-packs live, decide and apply only what is needed so Beanies/Charms buy-2 stay useful, Mix & match is not expanded, and 2-pack SKUs are not double-stacked confusingly. Update volume tiers on singles only if they conflict. Verify with get_promotion / listing checks. Record decision in DISCOUNTS-AUDIT.md.

Exit when: decision recorded; any apply verified; Mix & match not expanded.
Do not: new storewide markdown; chain next phase.
Stop.
```

---

## Phase 10 — Beanie singles CTA + photo

```text
Do KK ebay/bundles phase 10.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 10).

Do: On KK-0001 / KK-0016 / KK-0017 (and the new 2-pack pages): add a short description CTA for buy-2 / 2-pack. Add or promote a two-item photo where stock allows; if skipped, note why in the plan folder.

Exit when: live beanie listings show CTA; photo done or skip reason written.
Do not: rewrite unrelated titles; touch charm listings (phase 11); chain next phase.
Stop.
```

---

## Phase 11 — Charm singles CTA

```text
Do KK ebay/bundles phase 11.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 11) + DISCOUNTS-AUDIT.md.

Do: On Charms-group singles, add a short buy-2 CTA; point yogurt buyers at KK-0059B 2-pack where live.

Exit when: live charm listings in the Charms promo show CTA.
Do not: expand Mix & match; chain next phase.
Stop.
```

---

## Phase 12 — Promote 2-pack SKUs

```text
Do KK ebay/bundles phase 12.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 12) + MATH.md.

Do: Set Promoted Listings on live 2-pack SKUs (~8–10% only if math still clears). Record rates. Do not raise thin single charm ad rates.

Exit when: 2-packs promoted at recorded rates; singles not deepened.
Do not: storewide ad hike; chain next phase.
Stop.
```

---

## Phase 13 — Smoke live 2-packs + discounts

```text
Do KK ebay/bundles phase 13.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 13).

Do: API or browser-check each 2-pack listing (price, qty, photos). Confirm Beanies/Charms/Mix order discounts still RUNNING. Write SMOKE.md with listing IDs and pass/fail.

Exit when: SMOKE.md complete with no unexplained fails (or Blocked noted).
Do not: new features; chain next phase.
Stop.
```

---

## Phase 14 — Schedule / record follow-up metric

```text
Do KK ebay/bundles phase 14.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 14) + BASELINE.md + docs/ops/ebay-growth-plan.md.

Do: Document how to re-query multi-item % in ~2–3 weeks (query + where to write results). Ensure docs/ops/ebay-growth-plan.md points at docs/plans/ebay/01-bundles/ for active bundle execution.

Exit when: follow-up steps written under the plan folder; growth-plan pointer present.
Do not: claim success without post-go-live data; chain next phase.
Stop.
```

---

## Phase 15 — Locked decisions freeze (solo)

```text
Do KK ebay/bundles phase 15. SOLO chat.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 15) + SMOKE.md.

Do: Confirm Locked decisions still match what shipped. If the owner approved a change, date it in the README table. No feature code.

Exit when: README locks accurate vs live work.
Do not: casually reopen locks; chain next phase.
Stop.
```

---

## Phase 16 — Indexes + plan close (solo)

```text
Do KK ebay/bundles phase 16. SOLO chat.

Read: docs/plans/ebay/01-bundles/README.md + PHASES.md (phase 16) + docs/plans/README.md + docs/plans/ebay/README.md + docs/plans/roadmap.md.

Do: Confirm every earlier PHASES row is Done. Mark plan README Status Done (YYYY-MM-DD). Mark top docs/plans/README.md and docs/plans/ebay/README.md Status Done (YYYY-MM-DD) for 01-bundles. Mark roadmap row Done. No feature code.

Exit when: plan + top index + domain index + roadmap Status are Done (date).
Do not: leave indexes Active; start another plan’s code in this chat.
Stop.
```

---

## Suggested first parallel sets

```text
After phase 1:
  Chat 1: Do KK ebay/bundles phase 2
  Chat 2: Do KK ebay/bundles phase 3

After phase 4:
  Chat 1: Do KK ebay/bundles phase 5
  Chat 2: Do KK ebay/bundles phase 6
  Chat 3: Do KK ebay/bundles phase 7

After 2-packs + audit:
  Chat 1: Do KK ebay/bundles phase 10
  Chat 2: Do KK ebay/bundles phase 11
  Chat 3: Do KK ebay/bundles phase 12
```
