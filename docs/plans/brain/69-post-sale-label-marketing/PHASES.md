# Post-sale labels and marketing page — phases

**One-and-done.** Authoring bar: [`../../../plan-authoring.md`](../../../plan-authoring.md). Locks: [`README.md`](README.md).

**Parallel:** up to **3** chats. Same **Parallel** letter = OK if Depends met and primary files differ. `solo` = alone.

| Parallel | Meaning |
|---|---|
| `P` | Research / audit / locks (docs, read-only queries) |
| `B` | Build tracking (SQL, coupon page, redirect) |
| `M` | Marketing admin page |
| `E` | Experiments (owner prints; gated) |
| `D` | Docs / runbook |
| `solo` | Shared files, gates, close |

---

## Wave P — Audit and decide (read-only)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + depends check | Not started | — | solo | Confirm plans 34 and 44 Done. Confirm migration prefix `20270255` is free. Find the admin nav file and record it. Flip Status Active on plan README + top index + brain index + roadmap. Fill Phase 1 findings. | Indexes Active; prefix and nav file recorded | Feature code; live writes |
| 2 | Funnel audit | Not started | 1 | solo | Read-only counts (all time and last 90 days, by week and `label_type`): prints, links, scans, `coupon_upgrades` rows (count only), orders with `coupon_code_used` matching `direct15` / `VIP-%`. Compare prints to shipped orders in the same window. Trace one label in code: `labelPrint.js` → `create-cta-label-link` → QR URL → `cta-label-redirect` → `coupon.html?promo=direct15`. Ask Justin to scan one real printed label on his phone and report where it lands. List every place the funnel is visible today. Write `FUNNEL-AUDIT.md`. | `FUNNEL-AUDIT.md` has counts, print-vs-orders ratio, the code trace, Justin's scan result, and the visibility list | Fixing anything; printing; invoking `create-cta-label-link` or `track-cta-label-print` |
| 3 | Diagnosis | Not started | 2 | P | From `FUNNEL-AUDIT.md`, name the cause in order: technical (prints not logged, link broken, page error), volume (too few boxes to judge), offer, label copy/design, placement. Write `DIAGNOSIS.md` with the evidence for each and the first lever to test. | `DIAGNOSIS.md` names one primary cause and one first lever, each with evidence | Guessing without counts; editing code |
| 4 | Offer economics | Not started | 2 | P | For each offer in README locks, compute profit per coupon order using the average site basket and plan 65 cost rules (landed cost, Stripe fee, shipping). Show break-even basket for fixed-dollar offers. Write `OFFERS.md` with pass/fail against the $2 floor. | Every listed offer has a pass/fail row with the math | Creating promotions; changing `direct15` |
| 5 | Marketplace review import research | Not started | 1 | P | Check approved ways to read reviews: eBay feedback through the official API (which call, scopes, rate limits, display terms); Amazon (whether SP-API exposes reviews at all; scraping is out). Check whether displaying them on karrykraze.com is allowed and how they must be labeled. Sketch a daily job and table only if allowed. Write `REVIEWS-IMPORT.md` with go/no-go per marketplace. | `REVIEWS-IMPORT.md` has a go/no-go per marketplace with the source for each policy claim | Building the importer; scraping; calling a marketplace write |

---

## Wave B — Track every funnel step

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 6 | Page events table | Not started | 3 | solo | Write `20270255_coupon_page_events.sql`: table per README lock, check constraint on `event in ('view','claim')`, length limits on promo code and token, anon INSERT-only policy, admin SELECT, index on `(created_at)`. Self-test parses the file. | Migration file + self-test pass (not applied) | Applying SQL; storing IP / phone / email / user agent |
| 7 | Funnel view | Not started | 6 | solo | Write `20270255b_v_marketing_label_funnel.sql`: weekly rows by `label_type` and promo code with prints, scans, page views, claims, upgrades (count), purchases (cohort, case-insensitive, no `THANKS-`). `security_invoker = true`, revoke anon/public. Self-test checks columns and no PII column names. | View file + self-test pass | Selecting phone; joining a scan to an order |
| 8 | Coupon page logging | Not started | 6 | B | In `js/coupon/index.js`, insert one `view` on load and one `claim` when the code is revealed or copied, with promo code and the `t` token from the URL if present. Fail silently; never block the page. | Local page logs both events against a dev check (or self-test of the payload builder); page still works when the insert fails | Logging phone or anything typed in the upgrade form |
| 9 | Redirect carries token | Not started | 6 | B | In `cta-label-redirect`, append `t=<token>` to the destination URL when the destination is `coupon.html`. Keep current behavior for review links. Self-test reads the source. | Self-test passes; no other redirect change | Deploying; changing destinations |

---

## Wave M — Marketing admin page

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 10 | Labels section | Not started | 7 | M | Create `pages/admin/marketing.html` + `js/admin/marketing/labels.js`: funnel cards for the selected range (prints → scans → views → claims → opt-ins → purchases, with step rates), weekly table, filter by label type and offer, current test from `brain_cta_tests`. Phone-readable. Follow `.cursor/rules/website-theme.mdc`. | Page renders with zero data and with seeded test rows | SMS section; nav edit |
| 11 | SMS section (read-only) | Not started | 10 | M | Add `js/admin/marketing/sms.js`: counts of active consented contacts, opt-ins by source (including `coupon_upgrade`), last send date, link to `sms-analytics.html` and plan 59. No send button. | Section shows counts only | Any send; phone numbers |
| 12 | Admin nav link | Not started | 10 | solo | Add one Marketing link in the nav file from phase 1. Link the order workspace scan history to the Marketing page. | Link visible on admin pages | Other nav changes |
| 13 | Offline proof | Not started | 8, 9, 11, 12 | solo | Run all phase self-tests. Load the Marketing page locally against seeded `is_test` rows. Record results in `EVIDENCE.md`. | All self-tests pass; `EVIDENCE.md` has the run | Live apply |

---

## Wave G — Go live (gated)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 14 | Apply, deploy, push **(gated)** | Not started | 13 | solo | With Justin's go: apply both `20270255` files, run RLS audit, deploy `cta-label-redirect`, push only this plan's paths to `main`. Scan a label once and confirm a `view` and `claim` row with the token. | `RLS_AUDIT_PASSED`; deploy ok; one real scan shows all steps on the Marketing page | `supabase db push`; pushing unrelated files |
| 15 | Fix technical fault **(gated)** | Not started | 14 | solo | Only if `DIAGNOSIS.md` names a technical fault (for example prints not logged): fix it in the named file, prove with a self-test, deploy or push with Justin's go. If none, mark Done with "no technical fault". | Fault fixed and proven, or Done with the no-fault note | Changing offer or label art |

---

## Wave E — One test at a time (owner prints)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 16 | Label variants | Not started | 3, 4 | E | Write `LABEL-VARIANTS.md`: for the first lever in `DIAGNOSIS.md`, a control and one challenger (copy, layout, or placement on the box), each with exact text and a mockup or description Justin can print. If the lever is offer, pick the challenger from passing rows in `OFFERS.md`. | One control + one challenger ready to print | Editing `labelPrint.js` or `imgs/packing-label.png` |
| 17 | Start the test **(gated)** | Not started | 14, 15, 16 | solo | With Justin's go: he creates any needed coupon code himself and swaps the label; record the test through `cta_propose` (one lever, 28 days, minimum 30 prints) and mark it `active` on the date he switched. | One active `brain_cta_tests` row with lever, control, challenger, start date | A second open test; Brain creating a promotion |
| 18 | Close the test **(gated)** | Not started | 17 + window ended | solo | After the window (and at least 30 prints), read the funnel by step, call `cta_close` with keep / revert / inconclusive, and tell Justin which label to print next. Record in `EVIDENCE.md`. | Test closed with outcome and step counts | Closing early; auto-reverting a print |

---

## Wave D / X — Docs and close

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 19 | Runbook | Not started | 14 | D | Write `docs/ops/marketing-labels.md`: how to read the Marketing page, what each step means, how to start and close a test, how to swap a label, where review-import status stands. Link from plan 34 `RUNBOOK.md`. | Runbook linked from this README and plan 34 | New features |
| 20 | Indexes + plan close | Not started | 1–19 | solo | Confirm every row Done. Set Status Done (YYYY-MM-DD) on this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. Check off the matching items in `docs/tempPlan.md`. | All four Done (date) | Starting another plan's work; `-Chain` |

---

## Suggested three-chat sets

| Chat 1 | Chat 2 | Chat 3 |
|---|---|---|
| Phase 3 | Phase 4 | Phase 5 |
| Phase 8 | Phase 9 | Phase 16 (after 3, 4) |
| Phase 19 (after 14) | — | — |

**Solo:** 1, 2, 6, 7, 12, 13, 14, 15, 17, 18, 20.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`

## Notes

- Phase 18 waits on a 28-day window, so the plan stays Active for about a month after phase 17.
- If phase 3 finds volume is the main cause (too few boxes), phases 16–18 may still run but expect `inconclusive`; say so in `DIAGNOSIS.md`.
- A go in `REVIEWS-IMPORT.md` becomes a new plan; it does not add phases here.
