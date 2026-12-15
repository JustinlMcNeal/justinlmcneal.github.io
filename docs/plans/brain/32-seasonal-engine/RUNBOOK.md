# KK Brain seasonal engine — ops runbook

## Summary

How to run the season calendar day to day (plan 32, phase 15). Seasons are data, not code. The Brain only **proposes** seasonal moves; acts stay with plans 13-17 and Justin's approval.

Evidence: [`EVIDENCE.md`](EVIDENCE.md) · Score contract: [`SEASON-SCORE.md`](SEASON-SCORE.md) · Defaults: [`SEASONS.md`](SEASONS.md) · Plan: [`README.md`](README.md)

## Edit a season on the phone

1. Open **/pages/admin/seasons.html** (also mounted under **Tools** on the Brain page, and linked from season bells).
2. Pick the season. Edit `event_on`, `window_start`, `window_end`, or themed share.
3. Tap **Save**. Save posts mode `season_upsert` to brain-ebay-pulse (admin only). It updates one `brain_seasons` row and writes a `brain_decisions` row with lever `season`.
4. If the decision write fails, the save fails. Retry; do not edit the table by hand.

Proof it works: the 2026-12-14 christmas 25 -> 30 -> 25 save test in [`EVIDENCE.md`](EVIDENCE.md) (decisions `92cd8ad7…` and `5d361a7c…`).

## Themed share (25 to 50%)

- `themed_share_pct` is the share of a parcel proposal (plan 13, `parcelProposal.ts`) aimed at SKUs tagged for a season that is `in_window` or `in_lead`.
- The database check allows 25 through 50 only; the math module clamps anything outside (10 -> 25, 80 -> 50).
- Default is 25. Raise toward 50 only in the run-up to a strong season.
- If the season view errors, parcel proposals fall back to the old 25% beanie rule.

## Season states

| State | Meaning | What it drives |
|---|---|---|
| `in_lead` | The `lead_days` (default 35) before `window_start` | Themed parcel share; season_parcel / season_tilt bells |
| `in_window` | `window_start` to `window_end` | Themed share; season_tilt bells; in-season SKUs keep 90-day velocity |
| `post_season` | The 14 days after `window_end` (a column in the view, not a plan 07 window) | season_stop bells only: stop-restock (plan 13) and fire-sale note (plan 17) |

Overlapping seasons (for example winter_beanie and christmas in December) each get their own row and bell.

## Proposals versus acts

- `season_scan` (pulse) writes at most **one bell per open season per day** (`decision_id` + `dedupe_key` like `season:christmas:2026-12-14`). See the bell table in [`EVIDENCE.md`](EVIDENCE.md).
- Bells are **proposals**: title / bundle text (plans 14, 15), ad posture (plan 16), fire-sale or stop-restock notes (plans 17, 13). Nothing here revises a listing, changes an ad, creates a promotion, or orders a parcel.
- To act, approve it through the owning plan's normal flow. Do-not-list SKUs (`ebay_do_not_list`) are never proposed for eBay.
- Season never ends a listing. A quiet 30 days does not make an in-season SKU dead (see [`SEASON-SCORE.md`](SEASON-SCORE.md)).

## Lever and windows

- Every seasonal decision uses lever `season` (`canonicalLever("season")` is `season`).
- `windowFor("season")` is **null**: there is no plan 07 experiment window for seasons. Lead and post-season lengths are row columns, not experiment days. Do not hardcode a day count.

## Moving holidays

- `easter`, `mothers_day`, and `back_to_school` stay **inactive** with null dates until Justin sets `event_on` and the window on the phone, then switches them active.
- Never guess their dates. Set them each year a few weeks before `lead_days` would start.

## Yearly upkeep

- After a fixed season ends, roll its dates forward one year on the phone (for example christmas 2027-11-15 to 2027-12-24, event 2027-12-25).
- Tag new seasonal SKUs on the phone; only winter_beanie ships with seed tags.

## Out of Scope

- Deploys, migrations, and listing / ad / promo writes. Those live in phase 13 and the act plans.
