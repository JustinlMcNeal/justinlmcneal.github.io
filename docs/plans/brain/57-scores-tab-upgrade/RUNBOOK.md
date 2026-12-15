# Plan 57 Runbook — Brain Performance tab

**Owner:** Smojo (KK Crew) · **Plan:** [`README.md`](README.md) · **Evidence:** [`EVIDENCE.md`](EVIDENCE.md)

## What it is

The Brain **Scores** tab is now **Performance** (`#performance`). Old `#scores` links land on Performance (`tabs.js` redirect). One tab, not a second one.

Modules: `js/admin/brain/scores.js` (mount, soft refresh), `performanceRows.js` (focus, sort, filter), `performanceRender.js` (dense row + controls), `performanceExpand.js` (experiments, proposals, Approve/Deny), `performanceChart.js` + `performanceChartData.js` (SVG chart, markers), `brainJump.js` (Activity deep-link).

## Using it

| Control | Behavior |
|---|---|
| Default sort | **Worst score first** (ascending). Also: best first, SKU A-Z. |
| Search | SKU / name contains. |
| Show excluded | Off by default: excluded/unscored SKUs hidden (count shown in the summary line). On = every SKU. |
| Platform focus | Overall (default), eBay, Site, Amazon (only when amazon score rows exist). Walmart / TikTok shown **disabled** until those pods score. Never invented scores. |
| Row | Thumb (`products.primary_image_url` / `catalog_image_url` by code = SKU; "No img" placeholder), SKU/name, primary score + 7-day delta, "testing" cue when an experiment is open. |
| Expand | **One row open at a time.** Shows open experiments (window, ends-at, days left) and pending proposals, plus the chart. |

## Approve / Deny rules

- Same path as the Activity tab and bell: preview, then **Confirm change** via client `invokeSafeAct` (`brain-safe-act`). No new act path or edge function.
- **Deny** = bell dismiss (`brain_notifications.dismissed_at`).
- `propose_only` rows and holds (crewMobile `hasConfirmStep` false) are info only: **no Approve**.
- Row refreshes after success. Buttons are 44px tap targets.

## Chart

- Chips **30 / 90 / All** (All = earliest available history). Default 30.
- Lines: **score** (from `brain_sku_score_history`, focused platform) and **units/day** (order lines by SKU) when the SKU sold in the window. **No profit line** (no honest per-SKU daily profit series yet). Missing series are omitted, never zero-filled.

### Marker legend

| Shape | Change type |
|---|---|
| Star | Price / ads / Best Offer |
| Triangle | Title / listing text |
| Diamond | Photos |
| Square | Promo / bundle |
| Circle | Stock / restock |
| Hexagon | Several changes that day (hover lists all) |

Markers come from applied rows in `v_brain_activity` (failed/denied/proposed rows skipped), grouped per Eastern day, capped for density. Hover = before/after in plain English. **Click** a marker = jump to the Activity tab focused on that SKU + day (`brainJump.js`, `kk-brain-activity-focus` event).

## Refresh

- Soft-refetch every **30s** (plan 56 `brainSoftRefresh.js`) only while `#performance` is the open tab and the browser tab is visible. No reload, no AI.
- Keeps focus, sort, search, Show excluded, the open row and chart window. Skipped while an Approve/Deny is mid-flight.
- Scores themselves still come from the nightly pulse `mode:"score"`. The experiment-end rescore hook was dropped in the 2026-12-14 trim (UI only plan); nightly covers it.

## Checks

```text
node scripts/brain/57-scores-tab-upgrade-selftest.mjs
node scripts/brain/56-brain-activity-log-ui-selftest.mjs
```

## Rollback

UI only, no SQL, no edge deploy. Revert the plan 57 push commit on main (`git revert <sha>`, no force push). That restores the Scores tab, `#scores` hash and the old `scores.js`; the new `performance*.js` / `brainJump.js` files become unused.
