# KK Brain listing photo coverage — prompts

One block → one **fresh** implementation chat. Up to three only when PHASES Parallel allows. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Every chat: read `docs/plans/brain/68-listing-photo-coverage/README.md` locks first. Do not reopen Locked decisions. Mark the phase Done in PHASES only when Exit is true, then stop.

---

## Phase 1 — Promote + findings (solo)

```text
Do KK brain/listing-photo-coverage phase 1. SOLO chat.

Read: README + PHASES (phase 1) + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/brain/README.md + docs/ops/listing-photo-optimizer.md + supabase/functions/_shared/listingPhotoOptimize.ts (get_item / get_item_group reads).

Do: Hard-stop unless Justin promoted this plan in this chat or earlier. Flip this README, the top index, the brain index, and the roadmap row to Active.
Read-only findings (SELECT via node scripts/supabase/brain-exec-sql.mjs, eBay reads only, file greps):
  a) Live eBay picture set for every active listing (get_item for singles, get_item_group for variation groups) next to the DB count; list mismatches.
  b) Whether live eBay URLs are rehosted (i.ebayimg.com) or match stored URLs; whether a perceptual hash is needed to carry labels across.
  c) eBay max pictures per listing for each live category (expected 24).
  d) Live eBay category ids with listing counts; draft 4–6 product types.
  e) eBay condition per listing (New vs not New).
  f) How a needs-me item is written and bucketed: brain_decisions fields, issue_key, dedupe_key, js/admin/brain/activityBucket.js, plan 63 brain_choice_snoozes.
  g) Every reference to .cursor/rules/img-prompt-*.mdc across the repo (excluding backups/).
  h) Plan 67 phase 8 status.
  i) Migration prefix 20270254 free and not claimed by plan 66.
Record "Phase 1 findings" in README.

Exit when: findings in README and indexes Active.
Do not: apply SQL; deploy; any eBay write; edit code; chain phase 2.
Stop.
```

## Phase 2 — Shot sheet (P)

```text
Do KK brain/listing-photo-coverage phase 2.

Read: README (locks + Phase 1 findings) + PHASES phase 2 + docs/tempPlan.md (Image pipeline) + the six .cursor/rules/img-prompt-*.mdc files.

Do: Write docs/plans/brain/68-listing-photo-coverage/SHOTS.md:
  - shot-type vocabulary (the 12 types in tempPlan plus any phase 1 needs), each with a one-line definition
  - base list for every listing
  - product types with their eBay category ids and required / optional shots
  - shots that must be real on used items (main, condition)
  - reference photos per shot (by label)
  - shot-list order used for placement
  - one prompt template per shot, folding in the img-prompt rule texts
  - three worked examples on real listings: missing shots, filled prompt, reference photos
Ask Justin to confirm the product types and required shots; record his answer in README.

Exit when: SHOTS.md covers every shot and product type, and Justin's confirmation is recorded.
Do not: change a lock; edit code; chain phase 3.
Stop.
```

## Phase 3 — Schema (A)

```text
Do KK brain/listing-photo-coverage phase 3.

Read: README + SHOTS.md + PHASES phase 3 + supabase/migrations/20270216b_brain_image_staging.sql + supabase/migrations/20270236_listing_photo_optimizer.sql.

Do: Write NOT APPLIED supabase/migrations/20270254_brain_photo_coverage.sql with brain_photo_labels, brain_photo_shot_overrides, brain_photo_coverage as named in PHASES, CHECKs on shot / origin / label_source vocabulary from SHOTS.md. RLS: admin SELECT, admin INSERT/UPDATE on labels and overrides, service ALL, anon and PUBLIC revoked. Seed act_type_enabled.photo_coverage_ebay = false and daily_caps.photo_coverage = 10 without overwriting existing keys. Add SQL selftest, read-only check, and rollback scripts beside the existing brain SQL scripts.

Exit when: files exist; migration header says NOT APPLIED; the check script has no writes.
Do not: apply SQL; edit Edge code; chain the next phase.
Stop.
```

## Phase 4 — Pure coverage core (A)

```text
Do KK brain/listing-photo-coverage phase 4.

Read: README + SHOTS.md + PHASES phase 4.

Do: New supabase/functions/_shared/photoCoverageCore.ts (pure) + scripts/brain/68-photo-coverage-selftest.mjs:
  shot lists and category → product type from SHOTS.md; coverage score from labels + overrides; used-item real-only rule; insert position after the main by shot order; Needs image ranking (30d impressions, then gap) and 5-open cap; slot math; item close rule (complete or all missing marked not applicable).
No Deno, node:, or network imports.

Exit when: selftest exits 0 and covers full coverage, gap, not-applicable override, unlabeled photo, used item refusing a generated main, placement after the main, ranking + cap, close when filled.
Do not: edit photo optimizer files; call DB; chain the next phase.
Stop.
```

## Phase 5 — Pure prompt builder (A)

```text
Do KK brain/listing-photo-coverage phase 5.

Read: README + SHOTS.md + PHASES phase 5.

Do: New supabase/functions/_shared/photoCoveragePromptCore.ts (pure) + scripts/brain/68-photo-prompt-selftest.mjs: shot templates from SHOTS.md; fill product facts (title, category, item specifics, included items, dimensions when present); pick reference photos by label per shot; return prompt text, reference URLs, and a one-line "what to upload".

Exit when: selftest exits 0; the three SHOTS.md examples reproduce exactly; a product with no dimensions drops the scale line cleanly.
Do not: call any model; edit Edge entry points; chain the next phase.
Stop.
```

## Phase 6 — Label backfill scripts (A)

```text
Do KK brain/listing-photo-coverage phase 6.

Read: README (Labels, Label key locks) + Phase 1 findings + PHASES phase 6 + the phase 3 migration.

Do: scripts/brain/68-photo-labels-export.mjs — read-only; list every live photo per active listing (live URL, product_id, sku, position), download thumbnails to a temp folder, write a manifest JSON.
scripts/brain/68-photo-labels-import.mjs — dry run by default; --apply upserts brain_photo_labels from JSON {live_url, shot_type, origin, confidence}; label_source agent; confidence under 0.8 leaves confirmed_at null; computes phash if phase 1 said it is needed.
Validation selftest on fixture JSON (bad shot type, missing URL, duplicate).

Exit when: selftest exits 0; dry run prints counts and writes nothing.
Do not: apply SQL; write labels; chain the next phase.
Stop.
```

## Phase 7 — Nightly coverage check (solo)

```text
Do KK brain/listing-photo-coverage phase 7. SOLO chat.

Read: README + PHASES phase 7 + photoCoverageCore.ts + photoCoveragePromptCore.ts + supabase/functions/brain-ebay-pulse/index.ts (listing_photo_optimize mode) + supabase/functions/_shared/listingPhotoOptimize.ts.

Do: Hard-stop unless plan 67 phase 8 is Done.
New supabase/functions/_shared/photoCoverageLoad.ts: live sets, labels, overrides, eBay condition, 30d impressions.
brain-ebay-pulse mode photo_coverage_check, also called first inside the 4:30 AM listing_photo_optimize run: write one brain_photo_coverage row per active listing (singles and variation groups); upsert or close one Needs image brain_decisions item per listing (dedupe photo-coverage:<product_id>) holding missing shots, prompts, and reference URLs; cap 5 open; dry_run writes nothing.
Skip DNL, frozen, and backorder listings.

Exit when: selftests (51, 62, 68) exit 0; fixture dry run lists coverage and items; no eBay write anywhere in the path.
Do not: deploy; touch experiment code; chain the next phase.
Stop.
```

## Phase 8 — Upload, add, undo (solo)

```text
Do KK brain/listing-photo-coverage phase 8. SOLO chat.

Read: README (Fix, Open experiments, Used items, Upload checks, Site copy, Flags locks) + PHASES phase 8 + supabase/functions/brain-safe-act/index.ts (image_auto) + listingPhotoOptimize.ts + listingPhotoOptimizeCore.ts (append helper, provenance, JPEG encode, site copy).

Do: brain-safe-act image_auto actions:
  coverage_upload — admin JWT; shortest side ≥ 500 px; re-encode JPEG, longest side ≤ 1600; store products/brain-photo-coverage/<product_id>/<id>.jpg; refuse generated main or condition on non-New listings; label row label_source upload; brain_image_originals source coverage_upload. If the listing has no open experiment, call coverage_add; otherwise mark queued.
  coverage_add — flag photo_coverage_ebay, kill switch, daily cap, no open experiment, not DNL / frozen / backorder; insert at shot position with the existing append helper (update_item or update_item_group); read back; brain_act_log before / after; site gallery row when the product is active on the site, then plan 51 site copy.
  coverage_undo — kill switch only; restore the before set only if live still equals the after set; remove the gallery row.
Provenance accepts coverage_upload only through these actions. Selftest covers add, queued, used-item refusal, undo, undo refused when live changed, flag off, kill switch, cap.

Exit when: selftests exit 0.
Do not: deploy; any live write; chain the next phase.
Stop.
```

## Phase 9 — Queued adds at night (solo)

```text
Do KK brain/listing-photo-coverage phase 9. SOLO chat.

Read: README + PHASES phase 9 + the phase 7 and 8 code.

Do: In the 4:30 AM listing_photo_optimize run, after photo_coverage_check: apply queued uploads for listings with no open experiment, under flag, cap, and kill switch. A failed run writes one health decision, dedupe photo-coverage-fail:<eastern_date>.

Exit when: selftest shows a queued photo applies on the first run after its experiment closes and not before, and the cap stops extra adds.
Do not: deploy; chain the next phase.
Stop.
```

## Phase 10 — Needs image detail (C)

```text
Do KK brain/listing-photo-coverage phase 10.

Read: README + PHASES phase 10 + js/admin/brain/activity.js + activityChoices.js + activityBucket.js + .cursor/rules/website-theme.mdc.

Do: New js/admin/brain/photoCoverage.js, hooked into the Activity detail for Needs image items: per missing shot show the prompt with a copy button, reference thumbnails (open / download), an upload control with a real / generated choice (calls coverage_upload), a "not applicable" button (writes brain_photo_shot_overrides), and queued / added status with an undo button (calls coverage_undo). Bump ?v= on touched scripts. Copy selftest for each state.

Exit when: selftest exits 0; Brain page loads without console errors.
Do not: change plan 63 Approve / Deny rules; edit phase 11 files; chain the next phase.
Stop.
```

## Phase 11 — Labels panel + coverage on Performance (C)

```text
Do KK brain/listing-photo-coverage phase 11.

Read: README + PHASES phase 11 + js/admin/brain/performanceRows.js + performanceRender.js + .cursor/rules/website-theme.mdc.

Do: New js/admin/brain/photoLabels.js: list unconfirmed and unlabeled photos with thumbnail and a shot-type dropdown; save writes label_source owner and confirmed_at. Performance rows show "Shots 6 of 8 · 9 of 24 slots" from the latest brain_photo_coverage row. Bump ?v=.

Exit when: Brain page loads without console errors; a fixture label save round-trips.
Do not: edit Activity files from phase 10; chain the next phase.
Stop.
```

## Phase 12 — Apply + deploy (GATED, solo)

```text
Do KK brain/listing-photo-coverage phase 12. SOLO chat. GATED: wait for Justin's go.

Read: README + PHASES phase 12 + the 20270254 migration and scripts.

Do: Back up. Apply 20270254 with node scripts/supabase/brain-exec-sql.mjs; run the SQL selftest and RLS audit. Deploy only the touched functions (brain-ebay-pulse, brain-safe-act), keep each JWT setting, --use-api on 502. Unauthenticated coverage_upload and coverage_add return 401. Function count unchanged. photo_coverage_ebay stays false. Record EVIDENCE.md.

Exit when: migration live; 401 holds; flag false; evidence recorded.
Do not: supabase db push; new cron; print secrets; chain the next phase.
Stop.
```

## Phase 13 — Label backfill (solo)

```text
Do KK brain/listing-photo-coverage phase 13. SOLO chat.

Read: README (Labels lock) + SHOTS.md + PHASES phase 13.

Do: Run scripts/brain/68-photo-labels-export.mjs. Open and view every thumbnail; write a labels JSON with shot_type, origin (real unless clearly generated), and an honest confidence. Run the import dry, check counts, then --apply. Record counts by shot type and the number left unconfirmed in EVIDENCE.md.

Exit when: every live photo on an active listing has a label row; unconfirmed count recorded.
Do not: eBay writes; label a photo without viewing it; chain the next phase.
Stop.
```

## Phase 14 — First coverage run (solo)

```text
Do KK brain/listing-photo-coverage phase 14. SOLO chat.

Read: README + PHASES phase 14 + EVIDENCE.md.

Do: Run brain-ebay-pulse {"mode":"photo_coverage_check","dry_run":true}; record coverage for every listing and the items it would open with their prompts. Then run it live (coverage rows and Needs image items only). Ask Justin to read the items on the Brain page and note any wrong shot, prompt, or reference.

Exit when: a coverage row exists for every active listing; 5 or fewer items open; evidence recorded.
Do not: eBay writes; arm the flag; chain the next phase.
Stop.
```

## Phase 15 — Live add smoke + arm (GATED, solo)

```text
Do KK brain/listing-photo-coverage phase 15. SOLO chat. GATED: wait for Justin's go.

Read: README + PHASES phase 15 + EVIDENCE.md + docs/ops/listing-photo-optimizer.md.

Do: Arm act_type_enabled.photo_coverage_ebay. Justin uploads one photo on one Needs image item for a listing with no open experiment and not DNL / frozen / backorder. Confirm the live eBay set and read back, the brain_act_log before / after, and the site copy. Run coverage_undo; confirm the before set on eBay and the site. Re-add only if Justin wants it kept. Record EVIDENCE.md.

Exit when: add and undo both proven on eBay and site; flag armed; evidence recorded.
Do not: touch frozen or DNL listings; manual listing edits outside the path; chain the next phase.
Stop.
```

## Phase 16 — Runbook + amendments + template removal (solo)

```text
Do KK brain/listing-photo-coverage phase 16. SOLO chat.

Read: README + PHASES phase 16 + Phase 1 findings (img-prompt references) + docs/ops/listing-photo-optimizer.md + plan 51 and plan 66 READMEs.

Do: Write docs/ops/listing-photo-coverage.md: shots, labels, Needs image flow, upload rules, used-item rule, queued adds, undo, flags and caps, rollback.
Update docs/ops/listing-photo-optimizer.md: variation galleries supported, brighten / secondary reorder / append retired by plan 67, pointer to the coverage runbook.
Add a dated amendment row to plan 51 README (owner-uploaded generated photos allowed through this plan's path; the optimizer still never generates) and plan 66 README (photo_coverage cause from brain_photo_coverage; coverage adds exempt from the missing-diagnosis hold).
Back up the six .cursor/rules/img-prompt-*.mdc files to backups/, delete them, and update every reference phase 1 found.
Mark the Image pipeline section of docs/tempPlan.md as moved to this plan.

Exit when: runbook exists; both amendments written; rule files gone; no reference to them left outside backups/.
Do not: push; chain the next phase.
Stop.
```

## Phase 17 — Scoped push + close (GATED, solo)

```text
Do KK brain/listing-photo-coverage phase 17. SOLO chat. GATED: wait for Justin's go.

Read: README + PHASES (every row) + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm every earlier PHASES row is Done. Temp worktree off origin/main, no force. Push only this plan's files, the plan 51 / 66 / 67 amendment docs, the removed rule files, the runbooks, the three indexes, and the roadmap. Set this README, the top index, the brain index, and the roadmap row to Done (YYYY-MM-DD).

Exit when: only named files pushed; Status Done in all four places.
Do not: force push; start another plan's work.
Stop.
```

---

## Suggested parallel sets

```text
After phase 2:
  Chat 1: Do KK brain/listing-photo-coverage phase 3
  Chat 2: Do KK brain/listing-photo-coverage phase 4
  Chat 3: Do KK brain/listing-photo-coverage phase 5

After phase 8:
  Chat 1: Do KK brain/listing-photo-coverage phase 10
  Chat 2: Do KK brain/listing-photo-coverage phase 11
```
