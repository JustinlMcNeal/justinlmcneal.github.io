# Family listing learning (plan 64)

## Summary

When a listing change wins, Brain applies the same kind of change to that listing's same-product-type siblings on each sibling's own optimizer turn, then watches the sibling for harm. A loss teaches the family to refuse that change. Writes go only through the existing plan 49 (text), plan 51 / 62 (photos) and plan 61 (category / specifics) paths. No new Edge function. Never ends, merges or withdraws a listing. Plan: [`docs/plans/brain/64-family-listing-learning/README.md`](../plans/brain/64-family-listing-learning/README.md) (read the "Amendment 2026-12-20" there first).

## Current Status

- [x] [DONE] Code in repo (phases 2–9): shared rules, close-path pattern writer, text prior, photo prior, cause-first gate, create-time prior, Activity copy.
- [x] [DONE] Phases 11–13 (2026-12-20): migration `supabase/migrations/20270252_brain_family_listing_learning.sql` applied, functions deployed, live smoke, scoped push and close. Tables are live (plan 72 phase 1 read them on 2026-12-22).

Readers still treat a missing table as "no family data" (`isMissingTableError` / `isMissingFamilyTable`).

## Family key

- One family = one tight product type. Packs are their own family (`is_pack` and the key ends in `_pack`, e.g. beanie vs beanie pack).
- Key format: lower snake_case (`^[a-z][a-z0-9_]*$`), stored as `family_key`.
- Source of truth: `DEFAULT_FAMILY_MAP` in `supabase/functions/_shared/familyListingLearningCore.ts`, seeded into `brain_family_members` by the migration. The confirmed map is "Phase 1 findings" in the plan README.
- A variation group is one listing (one member), not one per variant.
- Lookups: `familyOf(sku)`, `siblingsOf(sku)`, `sameFamily(a, b)`. New listings: `familyForNew` in `familyListingLearningCreate.ts`.

## What transfers

| Lever | Transfers? | Path |
|---|---|---|
| Title, description | Yes | Plan 49 `listingTextOptimize.ts` → `brain-safe-act` `listing_auto` |
| Photos | Main-image swap and unused-real append only (brighten-only and secondary reorder are retired) | Plan 51 / 62 photo path; only that SKU's own real photos |
| Category, item specifics | Yes, family values may fill missing required specifics / plan 61 category causes | Plan 61 `visibility` + `ebay-manage-listing` |
| Price, ads, Best Offer | Never (plan 54 / 65 own these) | — |

**Teaches (writes a pattern):** a closed real experiment with a plan 67 `target_keep`.
**Teaches a refusal:** a closed `revert`.
**Never teaches:** `inconclusive`, `neutral_keep`, `neutral_revert`, `not_enough_traffic`, `cancelled`, `is_test`, and any frozen coin as a `keep`.
**Weak observational prior:** needs 200 impressions on at least 2 family listings (`OBS_MIN_IMPRESSIONS`, `OBS_MIN_LISTINGS`); it only shapes the draft of a listing's own normal experiment, never an applied transfer.

**On the sibling:** a proven pattern is applied (adapted, not copied) and opens a `rules_version = 2` family-watch experiment row on the same lever. It closes as `revert` only on plan 45 early harm or plan 67 harm, or `keep` at the plan 67 target or cap. A harm revert demotes the pattern at once (`demoted_reason` `family_watch_harm` or `sibling_revert`).

**Text adaptation:** reads the sibling's live eBay title from `get_item` plus its own product facts; keeps distinguishing tokens; refuses a clone (title similarity ≥ `CLONE_JACCARD` 0.9 to a sibling title); max 80 characters; seasonal keywords drop after their end date. All plan 49 draft checks still apply.

## Freeze, gates and caps

- **Probe freeze:** while one family member has an open experiment on a lever, every eligible sibling is frozen on that lever (`probeFrozen`, `familyFreezeHolds`). Revive waits while the freeze holds.
- **Cause-first:** an open plan 61 category, aspects, stock, duplicate or low-image cause blocks a family title / photo experiment until cleared, held or marked no-lever (`causeFirstGate` in `familyListingLearningGate.ts`). Qty mismatch is plan 48, not a title cause. The plan 67 start gate replaces the old < 50-impression starved hold for experiments; transfers may land on a quiet listing once cause-first is clear.
- **In-season families** rank first among listings that passed the gates.
- **Caps:** transfers share the existing optimizer nightly cap (`daily_caps.ebay_listing_text_auto`, default 3, never above 5) and its flags / kill switch (`acts_enabled`, `act_type_enabled.ebay_listing_text_auto`, `usage_week_pct` < 70). No separate family cap; `planTransfers` decrements the same remaining cap.

## Protected SKUs (never receive a write)

- Do-not-list (`ebay_do_not_list`, `FAMILY_DNL_SKUS`), site-only backorder / hack-order SKUs, IP-risk, and 0-stock listings (`protectedReason` / `canReceiveWrite`).
- Frozen coins KK-0067, KK-0069, KK-0067-0069B (`FAMILY_FROZEN_SKUS`): may teach weak observational priors only, never receive writes, never teach a `keep`.
- Near-duplicates KK-1012 vs KK-0017 and KK-0028 vs KK-0099 (`NEAR_DUPLICATE_PAIRS`): the weaker listing holds title and photo experiments until the owner marks the canonical one. Never auto-end.

## Live writers

| Writer | Files | Family role |
|---|---|---|
| Plan 49 text | `supabase/functions/_shared/listingTextOptimize.ts` (imports `familyListingLearningText.ts`), `brain-safe-act` mode `listing_auto`, pulse mode `listing_text_optimize` | Applies adapted title / description transfers and opens the family-watch row |
| Plan 51 / 62 photos | `listingPhotoOptimize.ts`, `image_auto`, pulse `listing_photo_optimize` | Photo prior rules in `familyListingLearningPhoto.ts` |
| Plan 61 category / specifics | pulse `visibility` + `ebay-manage-listing` | Family category / specifics values |
| Close-path writer | `brain-ebay-pulse/index.ts` (`writeFamilyCloses` from `familyListingLearningClose.ts`) | Writes patterns / refusals / demotions when the review closes an experiment; idempotent on experiment id |
| Create-time prior | `brain-safe-act/index.ts` (`applyFamilyCreateTitle` from `familyListingLearningCreate.ts`) | Plan 52 / 28 drafts start from the family pattern; no publish from this module |

## Tables (after phase 11)

- `brain_family_members`: the seeded family map.
- `brain_family_patterns`: unique on (`family_key`, `lever`, `pattern_key`); `status` active | demoted; `strength` keep or weak.
- `brain_family_refusals`: lost patterns per family and lever.
- `brain_family_transfers`: one row per applied transfer; `status` active | kept | reverted | cancelled.

RLS on; admin SELECT, service_role ALL, anon revoked.

## How to read a transfer row

In Brain → Activity, a transfer shows as a **happened** experiment (no Approve, no Confirm). Copy comes from `js/admin/brain/familyTransferCopy.js` via `activityCopy.js`:

- **Teacher:** the listing whose experiment won.
- **Family and lever:** e.g. beanie · title.
- **Prior strength:** `keep` (proven, applied under a harm watch) or weak observational (draft shaping only).
- **Before / after:** the sibling's old live text and the adapted new text.

Status follows the family-watch experiment: open = watching for harm; `keep` = stays; `revert` = old text restored and the family pattern demoted.

## Manual checks

```powershell
node scripts/brain/64-family-listing-learning-selftest.mjs
node scripts/brain/64-family-close-writer-selftest.mjs
node scripts/brain/64-family-text-prior-selftest.mjs
node scripts/brain/64-family-photo-prior-selftest.mjs
node scripts/brain/64-family-cause-gate-selftest.mjs
node scripts/brain/64-family-create-prior-selftest.mjs
node scripts/brain/64-family-activity-copy-selftest.mjs
# after phase 11 only (read-only):
node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-family-listing-learning-check.sql
```

SQL goes through `brain-exec-sql`, never `supabase db push`.

## Rollback

1. Stop new transfers: turn off `act_type_enabled.ebay_listing_text_auto` (or the kill switch `acts_enabled`). Restores still need only the kill switch.
2. Demote a bad pattern: set its `brain_family_patterns.status` to `demoted` with `demoted_at` / `demoted_reason`; siblings stop receiving it.
3. Undo a sibling's text: the family-watch row restores old text on revert; by hand, use the plan 49 restore path (only when live text still equals ours).
4. Full removal (owner request only): `node scripts/supabase/brain-exec-sql.mjs --file scripts/supabase/brain-family-listing-learning-rollback.sql` drops the four plan 64 tables. Patterns, refusals and transfer history are lost; no listing, experiment or product row is touched. Readers fall back to "no family data".

## Risks / Concerns

- [ ] [RISK] Traffic history is thin (phase 1 found 2 stored days). Patterns stay rare until plan 67 targets are reached; do not invent traffic.
- [ ] [RISK] A pattern that fits one sibling can hurt another; the harm watch and immediate demotion limit the damage.
- [ ] [RISK] Frequent revisions can hurt eBay ranking; transfers share the 3-a-night cap and the 14-day revision rest.

Related: [listing-text-optimizer.md](listing-text-optimizer.md) · [listing-photo-optimizer.md](listing-photo-optimizer.md) · [brain-learning-loop.md](brain-learning-loop.md) · [experiment-data-stops.md](experiment-data-stops.md)

## Cross-category proposals and anti-patterns (plan 72, 2026-12-22)

- Plan 72 ranks weaker siblings of a winning search-card change (hero photo or title) as `clone` proposals in `brain_growth_proposals`. This plan stays the writer and was not changed; it takes no ranked list.
- Same-category, different-family receivers are **proposal-only** and never applied without a KK Listings / Justin confirm.
- Patterns that revert twice in a family or category within 90 days are stored in `brain_growth_antipatterns` and filtered from clone proposals. `brain_family_refusals` is unchanged.
- See [winner-cloning-impression-growth.md](winner-cloning-impression-growth.md).
