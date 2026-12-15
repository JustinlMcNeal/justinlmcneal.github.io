# CTA A/B rotation — RUNBOOK

**Plan:** brain/34-cta-ab-rotation. **Written:** 2026-12-15 (phase 6).

The Brain proposes one CTA test at a time and shows counts. It never prints, never edits `labelPrint.js` or `imgs/packing-label.png`, and never creates or changes a `promotions` row. Justin does every customer-facing step by hand.

## Where to look

- Admin → Brain → **Tools** tab → **Insert CTA tests** section (`js/admin/brain/cta.js`).
- Shows weekly prints, scans and coupon orders (`v_brain_cta_weekly`, `v_brain_cta_purchases`) and the one open test.
- Rules for what counts: [`ATTRIBUTION.md`](ATTRIBUTION.md). Scans by label type and week are leading counts; purchases are `orders.coupon_code_used`. Control is `direct15` (15%).

## Run a test (Justin)

1. **Propose.** Tap **Propose** in the CTA section (or the Brain proposes one). This writes one `brain_cta_tests` row (status `proposed`, one lever: offer, insert_copy or qr_placement, 28 days default) and one decision row. Nothing customers see changes.
2. **Prepare the challenger yourself.** If the test needs a new coupon code, create it yourself in the site promotions admin. Print the new insert or change the QR placement yourself. The Brain does not do this.
3. **Mark it active yourself** on the day the new insert ships. Run via brain-exec-sql (or the Supabase SQL editor):
   `update brain_cta_tests set status = 'active', started_at = now(), updated_at = now() where test_key = '<test_key>' and status = 'proposed';`
4. **Read the cohort.** For the window (default 28 days), compare scans by label type and week against coupon orders for the control code vs the challenger code in the CTA section.
5. **Close it.** Call `cta_close` (admin JWT) with outcome `keep`, `revert` or `inconclusive`. A proposed test closes as `cancelled` (no outcome). Then swap the insert back by hand if the outcome is revert.

Only one test may be open (proposed or active) at a time. `cta_propose` refuses a second one, and refuses any payload that names `labelPrint.js`, `promotions`, print files or a new live coupon.

## Needs you (Justin's OK required)

- Any **new live coupon code** (promotions row) or change to `direct15` (code, type, value).
- Any **printed insert** change or QR target/placement change (`labelPrint.js`, `imgs/packing-label.png`).
- Any **site banner** or customer email/SMS/push about the offer.
- Marking a test **active**.

## Current state (2026-12-15)

- One proposed test: `cta-offer-2026-12-15-eb3cf7d0-test` (is_test, offer lever, direct15 vs free-shipping, 28 days). Not active. Cancel it with `cta_close` or mark it active when you swap the insert.
- 30-day baseline: 0 prints, 0 scans, 0 coupon orders in the views (see [`EVIDENCE.md`](EVIDENCE.md)).
