# Post-sale labels and marketing page — prompts

One block → one **fresh** implementation chat. Up to three if PHASES Parallel allows. Locks: [`README.md`](README.md). Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Every block assumes: read `docs/plans/brain/69-post-sale-label-marketing/README.md` and the named PHASES row first. Never print phone numbers, `.env`, or `bots.json`. Never `supabase db push`.

---

## Phase 1 — Promote + depends check (solo)

```text
Do KK brain/post-sale-label-marketing phase 1. SOLO chat.

Read: README.md + PHASES.md (phase 1) + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm plans 34 and 44 Status start with Done. Confirm no supabase/migrations/20270255* file exists and no other plan README reserves 20270255. Find the file that renders the admin nav links (search pages/admin/*.html and js/shared/ for the link to reviews.html or sms-analytics.html) and record its path. Set Status Active on this README and on the three indexes. Write "Phase 1 findings" in README with the depends result, prefix check, and nav file path. Mark phase 1 Done.

Exit when: Status Active in all four places; findings written.
Do not: write feature code; apply SQL; chain phase 2.
Stop.
```

## Phase 2 — Funnel audit (solo)

```text
Do KK brain/post-sale-label-marketing phase 2. SOLO chat.

Read: README.md (What exists today) + PHASES.md (phase 2) + ../34-cta-ab-rotation/ATTRIBUTION.md + ../34-cta-ab-rotation/EVIDENCE.md + docs/coupons/qrImplementation.md.

Do: Read-only SQL (counts only) for all time and last 90 days, by ISO week and label_type: cta_label_prints, cta_label_links, cta_label_scans, coupon_upgrades (count, never phone), orders where lower(coupon_code_used) = 'direct15' or like 'vip-%'. Count shipped orders per channel in the same weeks and compute prints ÷ shipped orders. Trace one label through code: labelPrint.js / ctaPrintFlow.js → create-cta-label-link → QR URL → cta-label-redirect → coupon.html?promo=direct15, noting any place a print could skip logging. Ask Justin to scan one real printed label on his phone and report the landing URL and whether the code shows; record his answer. List every admin place the funnel is visible (order workspace scan history in js/admin/lineItemsOrders/api.js, Brain Tools CTA section js/admin/brain/cta.js, others found). Write FUNNEL-AUDIT.md in this folder.

Exit when: FUNNEL-AUDIT.md has the counts table, print-vs-orders ratio, code trace, Justin's scan result, and visibility list.
Do not: fix code; invoke create-cta-label-link, track-cta-label-print, or cta-label-redirect from a script; select phone columns; chain phase 3.
Stop.
```

## Phase 3 — Diagnosis (P)

```text
Do KK brain/post-sale-label-marketing phase 3.

Read: README.md + PHASES.md (phase 3) + FUNNEL-AUDIT.md.

Do: Write DIAGNOSIS.md. Go through causes in this order and give evidence for or against each: (1) technical — prints not logged, link or redirect broken, coupon page error; (2) volume — too few boxes per month to judge; (3) offer — 15% not compelling or wrong format; (4) label copy and design; (5) placement on the package. Name one primary cause and the first lever to test (offer, insert_copy, or qr_placement). If technical, name the exact file and line for phase 15.

Exit when: DIAGNOSIS.md names one primary cause and one first lever, each backed by a count or code reference.
Do not: edit code; propose more than one first lever; chain another phase.
Stop.
```

## Phase 4 — Offer economics (P)

```text
Do KK brain/post-sale-label-marketing phase 4.

Read: README.md (Offer gate, Offers considered) + PHASES.md (phase 4) + FUNNEL-AUDIT.md + ../65-true-profit-floor/README.md.

Do: Compute the average site order basket (last 180 days, site orders only). For each offer — 15% (direct15), 20% phone upgrade, fixed $3 off, $3 off with $5 phone upgrade, free shipping — compute profit per coupon order using plan 65's conservative landed cost, Stripe fee, and shipping cost. For fixed-dollar offers show the break-even basket. Mark pass or fail against the $2 floor. Note which offers need a minimum order amount to pass. Write OFFERS.md.

Exit when: OFFERS.md has one row per offer with inputs, profit, and pass/fail.
Do not: create or edit promotions; change direct15; chain another phase.
Stop.
```

## Phase 5 — Marketplace review import research (P)

```text
Do KK brain/post-sale-label-marketing phase 5.

Read: README.md + PHASES.md (phase 5) + ../27-policy-guard/README.md + ../35-reviews-and-ugc/README.md.

Do: Research with official docs only. eBay: which official API returns seller feedback or product reviews for our account, required scopes, rate limits, and any display or attribution terms. Amazon: whether SP-API exposes customer reviews or seller feedback at all. For each, check whether showing the content on karrykraze.com is allowed and how it must be labeled. If allowed, sketch a daily job (schedule, table columns, dedupe key, how it links to products.code). Write REVIEWS-IMPORT.md with go / no-go per marketplace and a link for every policy claim.

Exit when: REVIEWS-IMPORT.md has go/no-go per marketplace with sources.
Do not: scrape; build the importer; call any marketplace write; chain another phase.
Stop.
```

## Phase 6 — Page events table (solo)

```text
Do KK brain/post-sale-label-marketing phase 6. SOLO chat.

Read: README.md (Page events, PII, Migration prefix, Execution locks) + PHASES.md (phase 6) + DIAGNOSIS.md.

Do: Write supabase/migrations/20270255_coupon_page_events.sql: table coupon_page_events (id uuid pk, event text check in ('view','claim'), promo_code text check length <= 40, scan_token text null check length <= 64, created_at timestamptz default now()). Enable RLS. Anon and authenticated INSERT policy with the same checks; no anon SELECT; admin SELECT using the repo's existing admin check; service_role all. Index on created_at. Write scripts/brain/69-post-sale-label-marketing-p6-selftest.mjs that parses the file and fails on any ip / phone / email / user_agent column.

Exit when: migration file exists; self-test passes. Not applied.
Do not: apply SQL; add PII columns; chain phase 7.
Stop.
```

## Phase 7 — Funnel view (solo)

```text
Do KK brain/post-sale-label-marketing phase 7. SOLO chat.

Read: README.md (Attribution, PII) + PHASES.md (phase 7) + ../34-cta-ab-rotation/ATTRIBUTION.md + supabase/migrations/20270221_v_brain_cta_weekly.sql + 20270221b_v_brain_cta_purchases.sql.

Do: Write supabase/migrations/20270255b_v_marketing_label_funnel.sql: one row per ISO week × label_type × promo_code with prints, scans, page_views, claims, upgrades (count), purchases (cohort: coupon_code_used case-insensitive, excluding THANKS-). Reuse the plan 34 views where they fit. security_invoker = true; revoke anon and public; grant authenticated SELECT. Write the p7 self-test: checks column list and rejects any phone / email column.

Exit when: view file exists; self-test passes. Not applied.
Do not: join scans to orders; select phone; chain another phase.
Stop.
```

## Phase 8 — Coupon page logging (B)

```text
Do KK brain/post-sale-label-marketing phase 8.

Read: README.md (Page events, Scan → claim link) + PHASES.md (phase 8) + js/coupon/index.js + pages/coupon.html.

Do: In js/coupon/index.js add a small logEvent(event) that inserts into coupon_page_events with promo_code from the URL and scan_token from the t param if present. Call it once with 'view' after the promo loads and once with 'claim' when the code is revealed or copied (once per page load). Wrap in try/catch; never await it on the render path. Write the p8 self-test for the payload builder (no phone, no form values).

Exit when: self-test passes; page still renders when the insert throws.
Do not: log anything typed into the phone upgrade form; push; chain another phase.
Stop.
```

## Phase 9 — Redirect carries token (B)

```text
Do KK brain/post-sale-label-marketing phase 9.

Read: README.md (Scan → claim link) + PHASES.md (phase 9) + supabase/functions/cta-label-redirect/index.ts.

Do: When the destination URL is coupon.html, append t=<token> (URL-encoded, preserving existing query params). Leave review_cta destinations unchanged. Write the p9 self-test that reads the source, checks the new branch, and rejects node: imports.

Exit when: self-test passes. Not deployed.
Do not: deploy; change destinations or scan logging; chain another phase.
Stop.
```

## Phase 10 — Labels section (M)

```text
Do KK brain/post-sale-label-marketing phase 10.

Read: README.md (Marketing page, PII) + PHASES.md (phase 10) + .cursor/rules/website-theme.mdc + pages/admin/reviews.html (as a layout reference) + js/admin/brain/cta.js.

Do: Create pages/admin/marketing.html and js/admin/marketing/labels.js. Show for a date range (default last 90 days): funnel cards prints → scans → page views → claims → phone opt-ins → purchases with step-to-step rates; a weekly table from v_marketing_label_funnel; filters for label type and promo code; the current brain_cta_tests row (lever, control, challenger, start date, days left). Empty state explains "no data yet". Large tap targets for phone.

Exit when: page renders with zero rows and with seeded is_test rows.
Do not: add the SMS section; edit the admin nav; chain another phase.
Stop.
```

## Phase 11 — SMS section (M)

```text
Do KK brain/post-sale-label-marketing phase 11.

Read: README.md (PII) + PHASES.md (phase 11) + ../59-site-marketing-campaigns/README.md (SMS consent audit).

Do: Add js/admin/marketing/sms.js and a section on marketing.html: count of active contacts with sms_consent = true, opt-ins by source (including coupon_upgrade), last SMS send date, links to sms-analytics.html and plan 59. Counts only.

Exit when: section shows counts; no phone appears in network responses.
Do not: add any send button; select phone; chain another phase.
Stop.
```

## Phase 12 — Admin nav link (solo)

```text
Do KK brain/post-sale-label-marketing phase 12. SOLO chat.

Read: README.md (Phase 1 findings: nav file) + PHASES.md (phase 12).

Do: Add one Marketing link to the nav file recorded in phase 1. In the order workspace scan history UI, add a small "See all label performance" link to marketing.html.

Exit when: link visible on admin pages; order workspace link works.
Do not: reorder or rename other nav items; chain another phase.
Stop.
```

## Phase 13 — Offline proof (solo)

```text
Do KK brain/post-sale-label-marketing phase 13. SOLO chat.

Read: README.md + PHASES.md (phase 13).

Do: Run every scripts/brain/69-post-sale-label-marketing-p*-selftest.mjs. Load marketing.html locally against seeded is_test rows (or a mocked client) and confirm every funnel step and the SMS section render. Write EVIDENCE.md with commands and results.

Exit when: all self-tests pass; EVIDENCE.md records the run.
Do not: apply SQL; deploy; push; chain another phase.
Stop.
```

## Phase 14 — Apply, deploy, push (solo, gated)

```text
Do KK brain/post-sale-label-marketing phase 14. SOLO chat. GATED — wait for Justin's go in this chat.

Read: README.md (Execution locks) + PHASES.md (phase 14) + EVIDENCE.md.

Do (after go): node scripts/supabase/brain-exec-sql.mjs --file supabase/migrations/20270255_coupon_page_events.sql, then the 20270255b view. Run the RLS audit on coupon_page_events and the view; require RLS_AUDIT_PASSED. supabase functions deploy cta-label-redirect --project-ref yxdzvzscufkvewecvagq --no-verify-jwt. Push only this plan's paths to main (list them first). Ask Justin to scan one label; confirm a scan row, a view row and a claim row with the same token, and that the Marketing page shows them. Append to EVIDENCE.md.

Exit when: RLS_AUDIT_PASSED; deploy ok; one real scan visible at every step.
Do not: supabase db push; push unrelated files; chain another phase.
Stop.
```

## Phase 15 — Fix technical fault (solo, gated)

```text
Do KK brain/post-sale-label-marketing phase 15. SOLO chat. GATED if a fix touches a live print, redirect, or main.

Read: README.md + PHASES.md (phase 15) + DIAGNOSIS.md.

Do: If DIAGNOSIS.md names no technical fault, mark Done with "no technical fault" and stop. Otherwise fix only the named file, add a p15 self-test, and with Justin's go deploy or push it. Confirm with one printed label that the print and scan are logged. Append to EVIDENCE.md.

Exit when: fault fixed and proven with a real print, or Done with the no-fault note.
Do not: change the offer, label copy, or label art; chain another phase.
Stop.
```

## Phase 16 — Label variants (E)

```text
Do KK brain/post-sale-label-marketing phase 16.

Read: README.md (One lever, Offer gate) + PHASES.md (phase 16) + DIAGNOSIS.md + OFFERS.md + ../34-cta-ab-rotation/RUNBOOK.md.

Do: Write LABEL-VARIANTS.md for the first lever in DIAGNOSIS.md: the current label as control and one challenger. For copy: exact headline, offer line, and call to action. For placement: where on the box or inside the package, with a sketch description. For offer: pick from OFFERS.md rows that pass, and name the coupon code Justin would create. Keep everything else identical between control and challenger.

Exit when: one control and one challenger are fully specified and printable.
Do not: edit labelPrint.js or imgs/packing-label.png; create a coupon; chain another phase.
Stop.
```

## Phase 17 — Start the test (solo, gated)

```text
Do KK brain/post-sale-label-marketing phase 17. SOLO chat. GATED — wait for Justin's go in this chat.

Read: README.md (Test engine, Minimum volume, Who prints) + PHASES.md (phase 17) + LABEL-VARIANTS.md + ../34-cta-ab-rotation/RUNBOOK.md.

Do (after go): Confirm no open brain_cta_tests row. Justin creates any coupon code himself and starts printing the challenger; record the date he switched. Call cta_propose once (lever from LABEL-VARIANTS.md, control, challenger, window 28 days), then mark it active with his switch date per plan 34's runbook. Note the 30-print minimum on the row. Append to EVIDENCE.md.

Exit when: one active brain_cta_tests row with lever, control, challenger, and start date.
Do not: open a second test; create a promotion from code; chain another phase.
Stop.
```

## Phase 18 — Close the test (solo, gated)

```text
Do KK brain/post-sale-label-marketing phase 18. SOLO chat. GATED — wait for Justin's go.

Read: README.md (Minimum volume, Attribution) + PHASES.md (phase 18) + EVIDENCE.md.

Do: Confirm the window ended. If prints in the window are under 30, extend once or close inconclusive (Justin picks). Otherwise read v_marketing_label_funnel for the control and challenger windows step by step and call cta_close with keep, revert, or inconclusive. Tell Justin in one sentence which label to print next. Append the step counts and outcome to EVIDENCE.md.

Exit when: test closed with an outcome and step counts recorded.
Do not: close before the window; auto-revert anything; chain another phase.
Stop.
```

## Phase 19 — Runbook (D)

```text
Do KK brain/post-sale-label-marketing phase 19.

Read: README.md + PHASES.md (phase 19) + FUNNEL-AUDIT.md + REVIEWS-IMPORT.md + ../34-cta-ab-rotation/RUNBOOK.md.

Do: Write docs/ops/marketing-labels.md: what each funnel step means and where it is counted, how to read the Marketing page, how to start and close a test, how to swap a label, the offer gate, and the review-import decision. Link it from this README and from plan 34's RUNBOOK.md.

Exit when: runbook exists and is linked from both places.
Do not: add features; chain another phase.
Stop.
```

## Phase 20 — Indexes + plan close (solo)

```text
Do KK brain/post-sale-label-marketing phase 20. SOLO chat.

Read: README.md + PHASES.md (all rows) + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md + docs/tempPlan.md.

Do: Confirm phases 1–19 are Done. Set Status Done (YYYY-MM-DD) on this README, docs/plans/README.md, docs/plans/brain/README.md, and docs/plans/roadmap.md. In docs/tempPlan.md, check off the Post-sale labels and marketing items this plan completed and leave a one-line pointer to this plan. If REVIEWS-IMPORT.md says go, add a "Later" line in roadmap.md for the importer plan.

Exit when: all four Status cells read Done (date).
Do not: start another plan's work; use -Chain.
Stop.
```

---

## Suggested parallel sets

```text
After phase 2:
  Chat 1: Do KK brain/post-sale-label-marketing phase 3
  Chat 2: Do KK brain/post-sale-label-marketing phase 4
  Chat 3: Do KK brain/post-sale-label-marketing phase 5

After phase 7:
  Chat 1: Do KK brain/post-sale-label-marketing phase 8
  Chat 2: Do KK brain/post-sale-label-marketing phase 9
  Chat 3: Do KK brain/post-sale-label-marketing phase 16 (needs 3 and 4)
```
