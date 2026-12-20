# KK Brain listing photo coverage — phases

**Interview locked 2026-12-20.** One phase per job. Auto-chain on. Gated phases **12, 15, 17**. No new Edge function, no new cron, no generator or vision API spend. SQL through `brain-exec-sql`; no `supabase db push`. Never write do-not-list, frozen, or backorder listings.

Locked (see README): coverage add is a fix, not an experiment; waits for any open experiment; generated uploads allowed except main and condition shots on used items; base shot list plus product-type additions with per-listing not-applicable overrides; coverage from the live eBay set; labels by agent backfill plus owner upload; at most 5 open Needs image items; prompts from a pure template module; generic `img-prompt-*` rules removed at the end.

| Parallel | Meaning |
|---|---|
| `P` | Prep / locks (docs) |
| `A` | Pure rules, schema, scripts (new files only) |
| `C` | Brain page (different files) |
| `D` | Docs |
| `solo` | Shared pulse / safe-act / photo optimizer files / gated / live data |

---

## Wave P — Prep

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + findings | Done (2026-12-20 — 48 active listings audited, 269 live photos, 38 DB mismatches, 12 cats -> 6 draft types, 20270254 free) | Owner promote | solo | Hard-stop unless Justin promoted this plan. Flip this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `roadmap.md` to Active. Read-only: (a) live eBay picture set for every active listing (singles via `get_item`, variation groups via `get_item_group`) next to the DB count; list mismatches; (b) how live eBay URLs relate to stored URLs (rehosted or not) and whether a perceptual hash is needed to match them; (c) eBay's max pictures per listing for each live category (expected 24); (d) live categories with listing counts, and a draft of 4–6 product types; (e) eBay condition per listing (New vs not New); (f) how a `brain_decisions` needs-me item is written and bucketed (fields, `issue_key`, `dedupe_key`, plan 63 snoozes); (g) every reference to the six `.cursor/rules/img-prompt-*.mdc` files; (h) plan 67 phase 8 status; (i) migration prefix `20270254` free and not claimed by plan 66. Record `Phase 1 findings` in README. | Findings in README; indexes Active | Apply SQL; deploy; any eBay write; edit code |
| 2 | Shot sheet | Done (2026-12-20 — SHOTS.md confirmed by Justin: 13 shot keys, 6 product types + general, 3 worked examples) | 1 | P | Write `SHOTS.md`: shot-type vocabulary (the 12 types from `docs/tempPlan.md` plus any phase 1 needs), base list, product types with category ids and required / optional shots, which shots must be real on used items, reference photos per shot, shot-list order (placement), one prompt template per shot that folds in the six `img-prompt-*` rule texts, and three worked examples on real listings (missing shots, prompt, reference photos). Justin confirms product types and required shots in chat. | `SHOTS.md` covers every shot and product type; Justin's confirmation recorded in README | Change a lock; edit code |

---

## Wave A — Build (new files)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 3 | Schema | Done (2026-12-20 — 20270254_brain_photo_coverage.sql NOT APPLIED + selftest/check/rollback) | 2 | A | `NOT APPLIED` migration `20270254_brain_photo_coverage.sql`: `brain_photo_labels` (product_id, live_url, source_url, phash, shot_type, origin `real`/`generated`, label_source `agent`/`owner`/`upload`, confidence, confirmed_at), `brain_photo_shot_overrides` (product_id, shot_type, not_applicable, set_at), `brain_photo_coverage` (product_id, checked_on, product_type, live_count, slot_max, required, present, missing text[], unlabeled int, score, queued int). CHECKs on vocab. RLS: admin SELECT (+ admin INSERT/UPDATE on labels and overrides), service ALL, anon revoked. Seed `act_type_enabled.photo_coverage_ebay = false` and `daily_caps.photo_coverage = 10` without overwriting existing keys. SQL selftest, read-only check, rollback. | Files exist; header `NOT APPLIED`; check has no writes | Apply SQL |
| 4 | Pure coverage core | Done (2026-12-20 — photoCoverageCore.ts + 8/8 selftest pass) | 2 | A | New `supabase/functions/_shared/photoCoverageCore.ts` + `scripts/brain/68-photo-coverage-selftest.mjs`: shot lists and category → product type from `SHOTS.md`; coverage from labels + overrides; used-item real-only rule; insert position; Needs image ranking (impressions, then gap) and 5-open cap; slot math; item close rule. No Deno, `node:`, or network imports. | Selftest exits 0 and covers: full coverage, gap, not-applicable override, unlabeled photo, used item refusing a generated main, placement after the main, ranking + cap, close when filled | Edit photo optimizer files; call DB |
| 5 | Pure prompt builder | Done (2026-12-20 — photoCoveragePromptCore.ts + 5/5 selftest pass) | 2 | A | New `supabase/functions/_shared/photoCoveragePromptCore.ts` + `scripts/brain/68-photo-prompt-selftest.mjs`: shot templates from `SHOTS.md`; fill product facts (title, category, specifics, included items, dimensions when present); pick reference photos by label per shot; return prompt text + reference URLs + a short "what to upload" line. | Selftest exits 0; the three `SHOTS.md` examples reproduce; missing dimensions drop the scale line cleanly | Call any model; edit Edge entry points |
| 6 | Label backfill scripts | Done (2026-12-20 — export/import scripts + 3/3 selftest pass) | 3 | A | `scripts/brain/68-photo-labels-export.mjs` (read-only: lists every live photo per active listing, downloads thumbnails to a temp folder, writes a manifest JSON) and `scripts/brain/68-photo-labels-import.mjs` (dry run by default; `--apply` upserts labels from a JSON of `{live_url, shot_type, origin, confidence}`; under 0.8 → unconfirmed). Validation selftest on fixture JSON. | Selftest exits 0; dry run prints counts and writes nothing | Apply SQL; write labels |

---

## Wave B — Wire (shared files, solo)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 7 | Nightly coverage check | Done (2026-12-20 — photoCoverageLoad.ts + pulse photo_coverage_check + 2/2 selftest) | 4, 5, plan 67 phase 8 | solo | New loader `supabase/functions/_shared/photoCoverageLoad.ts` (live sets, labels, overrides, conditions, 30d impressions). `brain-ebay-pulse` mode `photo_coverage_check` (also called first inside the 4:30 AM `listing_photo_optimize` run): write one `brain_photo_coverage` row per active listing; upsert or close Needs image items with the prompt and reference URLs in the item payload; `dry_run` writes nothing. | Selftests exit 0; fixture dry run lists coverage and items; no eBay write | Deploy; touch experiment code |
| 8 | Upload, add, undo | Done (2026-12-20 — photoCoverageAct.ts + safe-act image_auto coverage actions + 5/5 selftest) | 7 | solo | `brain-safe-act` `image_auto` actions: `coverage_upload` (admin JWT; size check, JPEG re-encode, used-item real-only rule, label with `label_source = upload`, `brain_image_originals` source `coverage_upload`); `coverage_add` (flag, kill switch, cap, no open experiment, not DNL / frozen / backorder; insert at shot position via the existing append helper on `update_item` / `update_item_group`; read back; `brain_act_log` before / after; site gallery row + plan 51 site copy); `coverage_undo` (restore before set only if live still equals after; remove gallery row). Upload with no open experiment calls add immediately; otherwise marks queued. Provenance check accepts `coverage_upload` only through these actions. | Selftests cover add, queued, used-item refusal, undo, flag off, kill switch, cap | Deploy; live write |
| 9 | Queued adds at night | Done (2026-12-20 — runPhotoCoverageQueuedAdds wired in 4:30 AM run + 2/2 selftest) | 8 | solo | In the 4:30 AM run, after the coverage check: apply queued uploads for listings with no open experiment, under flag, cap, and kill switch. Health decision on failure, dedupe `photo-coverage-fail:<eastern_date>`. | Selftest: queued photo applies after its experiment closes and not before; cap respected | Deploy |

---

## Wave C — Brain page (different files)

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 10 | Needs image detail | Done (2026-12-20 — js/admin/brain/photoCoverage.js wired in activity.js + 4/4 selftest) | 8 | C | New `js/admin/brain/photoCoverage.js`, hooked into the Activity detail for Needs image items: each missing shot with its prompt (copy button), reference photo thumbnails (open / download), an upload control with a real / generated choice, a "not applicable" button (writes an override), and queued / added status with undo. Bump `?v=` on touched scripts. | Copy selftest covers each state; page loads without console errors | Change plan 63 Approve / Deny rules |
| 11 | Labels panel + coverage on Performance | Done (2026-12-20 — js/admin/brain/photoLabels.js + Performance coverage pill + 3/3 selftest) | 7 | C | New `js/admin/brain/photoLabels.js`: list unconfirmed and unlabeled photos with thumbnail and a shot-type dropdown (writes `label_source = owner`, `confirmed_at`). Performance rows show "Shots 6 of 8 · 9 of 24 slots". Bump `?v=`. | Page loads without console errors; a fixture label save round-trips | Edit Activity files from phase 10 |

---

## Wave G — Gated live

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 12 | Apply + deploy (GATED) | Done (2026-12-20 — 20270254 applied + SQL selftest/RLS pass; pulse v74 & safe-act v63 ACTIVE; 401 holds; flag false) | 6, 9, 10, 11 | solo | Justin's go. Apply the migration; SQL selftest; RLS audit. Deploy touched functions only. Unauth `coverage_upload` / `coverage_add` return 401. Function count unchanged. Flag stays false. Record `EVIDENCE.md`. | Migration live; 401 holds; flag false | `supabase db push`; new cron; print secrets |
| 13 | Label backfill | Done (2026-12-20 — 269/269 live photos visually labeled & imported; 219 real, 50 generated, 8 unconfirmed) | 12 | solo | Run the export. View every thumbnail and write labels JSON with shot type, origin (`real` unless clearly generated), and confidence. Import dry run, then `--apply`. Record counts by shot type and the number left unconfirmed in `EVIDENCE.md`. | Every live photo has a label row; unconfirmed count recorded | eBay writes; guess without viewing the photo |
| 14 | First coverage run | Done (2026-12-20 — 48/48 active listings checked, 0 fetch errors, avg 37.0%, 4 open Needs image items, 0 eBay writes, flag false; pulse v79) | 13 | solo | Run `photo_coverage_check` dry, record coverage for every listing and the 5 items it would open with their prompts. Then run it live (writes coverage rows and items only). Justin reads the items on the Brain page. | Coverage rows for every active listing; 5 or fewer items open; evidence recorded | eBay writes |
| 15 | Live add smoke + arm (GATED) | Done (2026-12-20 — KK_0066 add 1->2 + undo 2->1 verified on eBay & site; photo_coverage_ebay armed true) | 14 | solo | Justin's go. Arm `photo_coverage_ebay`. Justin uploads one photo on one Needs image item for a listing with no open experiment. Confirm the eBay set, read back, `brain_act_log`, site copy. Run `coverage_undo` and confirm the before set on eBay and site. Re-add if Justin wants it kept. Record `EVIDENCE.md`. | Add and undo both proven on eBay and site; flag armed | Touch frozen or DNL listings |

---

## Wave D — Docs and close

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 16 | Runbook + amendments + template removal | Done (2026-12-20 — runbook + optimizer update + plan 51/66 amendments + 6 img-prompt rules backed up & deleted + refs cleaned) | 15 | solo | Write `docs/ops/listing-photo-coverage.md` (shots, labels, item flow, upload rules, undo, flags, rollback). Update `docs/ops/listing-photo-optimizer.md` (variation galleries supported, retired edits, pointer here). Add amendment rows to plan 51 README (generated owner uploads allowed through this path) and plan 66 README (coverage cause; coverage adds exempt from the missing-diagnosis hold). Back up the six `.cursor/rules/img-prompt-*.mdc` files, delete them, and update every reference phase 1 found. Mark the image section of `docs/tempPlan.md` as moved to this plan. | Runbook exists; amendments written; rule files gone and no dangling references | Push |
| 17 | Scoped push + close (GATED) | Done (2026-12-20 — scoped push to main; Status Done (2026-12-20) across all 4 indexes) | 16 | solo | Justin's go. Temp worktree off `origin/main`, no force. Push only this plan's files, the plan 51 / 66 / 67 amendment docs, removed rule files, the runbooks, the three indexes, and the roadmap. Set this README, both indexes, and the roadmap to `Done (YYYY-MM-DD)`. | Only named files pushed; Status Done everywhere | Force push; start another plan's work |

---

## Suggested three-chat sets

```text
After phase 2:
  Chat 1: phase 3
  Chat 2: phase 4
  Chat 3: phase 5
  (phase 6 after phase 3)

After phase 8:
  Chat 1: phase 10
  Chat 2: phase 11
  (phase 9 alone, before or after this pair)
```

**Solo:** 1, 7, 8, 9, 12, 13, 14, 15, 16, 17.

## Status values

`Not started` · `Active` · `Blocked (…)` · `Done (YYYY-MM-DD — one-line note)` · `Parked`

## Notes

- Plan 67's photo-core edits (phase 8) are solo; do not run phase 7 here beside them.
- If phase 1 finds live sets differ widely from DB counts, coverage still uses the live set; record the mismatch for plan 62's DB-count readers.
