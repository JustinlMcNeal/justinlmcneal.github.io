# Brain trial sourcing runbook

Plan: [`docs/plans/brain/19-new-item-sourcing`](../plans/brain/19-new-item-sourcing/README.md) · ban-risk policy: [`brain-research-ban-risk.md`](brain-research-ban-risk.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md) · parcel math: [`parcelPlanMath.js`](../../js/admin/parcelImports/utils/parcelPlanMath.js)

## Summary

How to vet a new trial SKU with the Brain. Justin pastes a supplier quote into the **Find supplier alts** section of the Brain admin page. The Brain does the landed math, the hard-no checks, and the channel fit. It never fetches a supplier or marketplace page. Shortlisted trials fit a `$50 / up to 4 SKU slot inside a parcel proposal. Nothing here orders or pays for goods.

## Current Status

- [x] [DONE] Trial modes live on `brain-ebay-pulse` (plan 19 phases 6 and 10).
- [x] [DONE] Button on `pages/admin/brain.html` (phase 7).
- [x] [DONE] Dry smoke: one `is_test` candidate saved, then rejected (phase 11, see [EVIDENCE](../plans/brain/19-new-item-sourcing/EVIDENCE.md)).
- [ ] [DEFERRED] Baestao MCP stays off (see [MCP still off](#mcp-still-off)).

## Scope

- The admin button and its three modes.
- Landed math, hard nos, eBay fail-closed rule, trial slot, and decision lever.

## Out of Scope

- Placing a supplier order or paying anyone. Spend is a human act.
- Scraping eBay, 1688, Alibaba, AliExpress, or running any Apify actor (see the [ban-risk policy](brain-research-ban-risk.md)).
- `import-from-1688`. This flow never calls it.
- Ending or creating a marketplace listing.

## The button

Where: Brain admin page (`pages/admin/brain.html`), section **Find supplier alts** (`#sourcing`), driven by `js/admin/brainSourcing.js`.

1. Sign in as admin. The trial modes are admin-only. Cron and the service key are refused by design (`403 trial_requires_admin`).
2. Fill the form from a quote you copied by hand: name, source (Baestao is the default), unit CNY, weights, fees, channel (`site` or `ebay`), demand note, optional quote paste. Tick **Test row (is_test)** for practice runs.
3. **Preview** calls `trial_preview`. It returns the math and flags and writes zero rows.
4. **Save** calls `trial_save`. It inserts one `brain_trial_candidates` row plus one `brain_decisions` row with status `proposed`.
5. **Reject** calls `trial_reject`. It sets the candidate to `rejected` (the row is kept) and moves the decision `proposed` → `dismissed`. Nothing is deleted.

All three modes branch before `runAllSensors` and make no outbound HTTP.

## Landed math

Source of truth: `parcelPlanMath.js` (plan 13). Reimplemented in the pure module `supabase/functions/_shared/brainTrialMath.ts`.

- Landed = unit CNY + seller freight + inbound share + US label + fees + ads.
- `chargedKg = (rawGrams * volumeFactor) / 1000`.
- `shipCny = fixedCny + perKgCny * max(chargedKg, 0.5)`. The minimum charged weight is **0.5 kg**.
- Fallbacks when no parcel model is known: `fixedCny` **300**, `perKgCny` **55**, `volumeFactor` **1.25**, `fxRate` **7.21** CNY per USD.
- The result is compared with the `$2 profit bar, or a bundle path when the single unit misses it.

## Hard nos

Module: `supabase/functions/_shared/brainTrialPolicy.ts`.

- Branded or IP items are refused unless the paste says the marketplace clearly allows them.
- Liquids and electronics are flagged, not auto-killed. They stay `proposed` until Justin shortlists them by hand.

## eBay fail-closed rule

- eBay is allowed only when a direct `products` read returned `ebay_do_not_list === false`.
- Null, a missing row, a lookup error, or a do-not-list name or code match means **site-only**, never an eBay shortlist.
- The `products.ebay_do_not_list` column wins over the doc list.
- Never call `loadEbayDoNotListProductIds`, `isEbayDoNotListProduct`, or `isEbayDoNotListProductCode`. They fail open (empty or `false` on error).
- Backorder / hack-order SKUs stay KK-site only.

## Trial slot

Module: `supabase/functions/_shared/brainTrialSlot.ts`.

- At most **4** trial SKUs totaling at most about **$50** per parcel proposal.
- Cap is `min(capUsd, 50)`. Options can lower the cap, never raise it.
- More than 4 eligible rows, or a total over the cap, refuses the **whole** set.
- The slot only fills the proposal. It never places a paid order.

## Decision lever

- Lever token is `supplier` (`canonicalLever("supplier")` → `supplier`). There is no `trial_sku` alias.
- `windowFor("supplier")` is null, so there is **no experiment window** and no `brain_experiments` row. No 14- or 21-day timer is hardcoded.
- Decisions are inserted as `proposed` with `usage_class` light.

## Kill switch

- `trial_save` refuses unless `brain_settings` was read and `acts_enabled === true`. Unreadable settings fail closed.
- A refused save and an empty preview write zero rows.

## MCP still off

- Baestao MCP is **parked**. Do not enable it. No Baestao login, order, or pay tools.
- Baestao exports are read offline by `js/admin/parcelImports/parser/baestaoParser.js`.
- Revisit only after a written owner risk accept, scoped read-only, as its own plan.

## Verification Steps

- [x] Phase 11 smoke: candidate `bbd286e6-90aa-4d6c-82bb-4910568ce10b` ended `rejected`; decision `6411f08b-5d03-4bbe-8412-4fe057da2bcc` (lever `supplier`) ended `dismissed`.
- [x] Pure-module self-tests: `scripts/brain/19-new-item-sourcing-p3-selftest.mjs`, `-p5-`, `-p6-`, `-p8-`.

## Risks / Concerns

- [ ] [RISK] The local `.env` service key is the legacy JWT, so CLI invokes of trial modes get 401. Run trials from the admin UI (see the plan 19 README, phase 11 note).

## Update Log

### 2026-12-09

- [x] Created by plan 19 phase 12 (sourcing runbook).
