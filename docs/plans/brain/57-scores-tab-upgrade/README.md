# KK Brain — Performance tab (Scores upgrade)

**Goal:** Turn the Brain **Scores** tab into **Performance** (`#performance`): a dense SKU desk with thumbnails, worst-first sorting, expand for open experiments **and** pending proposals (Approve/Deny on-row), a multi-metric chart (score + profit/units when data exists) with shaped change markers, Activity deep-links, and a score refresh when an experiment ends — without overcrowding.

**Done when:** Tab label is **Performance** (`#scores` redirects); collapsed rows are dense (thumb + SKU/name + primary score + delta + optional “testing…”); default sort is **worst scores first**; excluded/unscored SKUs are **hidden** until **Show excluded** is on; platform focus covers Overall / eBay / Site / Amazon (Walmart / TikTok disabled until scored); expand shows open experiments (window + ends-at) **and** pending proposals with **Approve / Deny** (same confirm paths as Activity/bell); chart chips **30 / 90 / All** with multi-line series (score primary; profit and/or units when a cheap series exists); change markers use distinct shapes by lever type, multi-change days use one combined shape, hover shows before/after, click opens Activity on that item; experiment close triggers the **existing** nightly score job path (not a second scorer); while Performance is open, soft-refetch every **30s** (pause when browser tab hidden; no full-page reload; **no AI**); `EVIDENCE.md` desktop + 390px; indexes Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 6 (runbook, scoped push UI + close)

**Auto-run-gated:** on

**Owner approval:** Justin approved full run 2026-12-14 (t201u): Auto-chain on, Auto-run-gated on; covers migrations, deploys, scoped pushes and capped live eBay writes for this plan's purpose. Customer email/SMS and spending still need his go.

- **Depends:** plans 06, 10, 43, 56 Done (56 Done 2026-12-14). Batch t201u: runs in parallel with plan 32 (no shared primary files). Plan 44 Depends on this plan (shared brain.html, index.js). UI only.

**Trim:** Trimmed 2026-12-14 from 15 to 6 phases. UI only on top of plan 56; dropped the experiment-end score hook (backend) and the optional thin view (SQL).

Phase 9 may deploy a small pulse/score hook (reuse `mode:"score"`). Phase 15 is scoped UI (+ hook) push. Prefer **no** new edge function name — extend existing pulse/score entry only if needed. Standing go does not cover deploy or push.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · scores [`../06-sku-score/`](../06-sku-score/) · accuracy [`../43-sku-score-accuracy/`](../43-sku-score-accuracy/) · learning [`../07-learning-loop/`](../07-learning-loop/) · experiment review [`../45-experiment-review/`](../45-experiment-review/) · Activity [`../56-brain-activity-log/`](../56-brain-activity-log/) · Walmart [`../55-walmart-pod/`](../55-walmart-pod/) · TikTok [`../23-tiktok-shop/`](../23-tiktok-shop/) · Amazon [`../21-amazon-pod/`](../21-amazon-pod/) · desk [`../10-brain-page/`](../10-brain-page/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

> Note 2026-12-14 (t201u): this plan is trimmed to 6 phases (see PHASES.md). Older phase numbers below refer to the 15-phase draft. The experiment-end score hook and optional thin view are dropped (UI only). Phase 6 is the gated push and close, covered by the t201u approval.

## Why (owner 2026-12-14)

Scores lists every SKU but rows are tall and don’t show **what we’re trying** or **whether changes helped**. Justin wants a performance desk: problems first, one expand at a time, experiments + proposals with choices, a clear chart of score/profit over time with tiny markers for what changed (and who), and a fresh score when a test ends — without waiting only for the nightly run.

## Phase 1 findings (2026-12-14)

- **Depends:** 06 Done (2026-12-07), 10 Done (2026-12-08), 43 Done (2026-12-14), 56 Done (2026-12-14). Indexes (brain README, plans README, roadmap) and this README already **Active**, Auto-chain on.
- **Modules today:** `js/admin/brain/scores.js` (207 lines, reads `v_brain_sku_scores_heat`, fields score/state/confidence/delta_7d/top_drag/excluded_reason per channel + overall). `tabs.js` `TAB_IDS` has `scores`; `index.js` lazy-loads `./scores.js`; `brain.html` has `#tab-scores` button (label "Scores") + `section#scores` panel. Phase 2 renames label/hash; keep panel id or migrate in tabs/index together.
- **Soft-refresh:** reuse `js/admin/brain/brainSoftRefresh.js` (`SOFT_REFRESH_MS = 30000`, `panelActive`, `startSoftRefresh`) from plan 56.
- **Thumbnails:** `products.primary_image_url` / `catalog_image_url` (same fallback as site `api.js`), joined client-side by `products.code` = SKU (activity.js already does a `products ... .in("code", skus)` lookup). Placeholder when both null.
- **History:** `brain_sku_score_history` (sku, platform overall/ebay/site/amazon/tiktok, score_date Eastern, state, score, confidence, why). One row per sku+platform+day: score line for the chart with 30/90/All windows via `score_date` filter.
- **Experiments:** `v_brain_experiments_active` (security_invoker; days_in, days_left, proposal_age_days). Filter by SKU client-side for the expand.
- **Proposals / acts by SKU:** `v_brain_activity` (plan 56 VIEW) + `brain_notifications`; Approve/Deny reuse plan 56 confirm/dismiss/`invokeSafeAct` paths. Markers can come from the same activity rows (acts with lever type + before/after).
- **Profit / units series:** no daily per-SKU series view exists. `v_brain_sku_profit_unit` is a per-SKU aggregate; `v_brain_order_profit_parts` is per-session and multi-line orders are not prorated. Phase 7: draw **score** always; add **units** by day only if a cheap client aggregate of order lines by SKU/date works; **omit profit line** unless single-SKU sessions make it honest. Never fake zeros.
- **Score hook:** pulse `mode:"score"` calls `runSkuScore(sb, { dryRun, now })`; `RunSkuScoreOptions` has **no sku filter**. Phase 9 (if run) triggers the full nightly score job, idempotent per experiment id; no new scorer.
- **Decision:** client joins only. **No SQL / no thin view** needed. Amazon focus only when amazon rows exist; Walmart has no platform value in history (disabled); TikTok disabled until scored.

## Owner interview locks (2026-12-14)

| # | Topic | Lock |
|---|---|---|
| 1 | Surface | Upgrade the existing tab; **rename to Performance** (`#performance`). `#scores` → `#performance`. Not a second tab. Not part of plan 56. |
| 2 | Density | Collapsed = thumb + SKU/name + one primary score + delta + optional testing cue. Detail/chart only in expand. |
| 3 | Thumbnail | Small product image; placeholder if missing. |
| 4 | Default sort | **Worst scores first** (ascending score). Also allow SKU alpha and reverse score. |
| 5 | Expand | **One row open at a time.** Opening another closes the previous. |
| 6 | Excluded | Hide excluded/unscored by default; toggle **Show excluded** reveals them. |
| 7 | Experiments + proposals | Expand shows **open experiments** and **pending proposals** for that SKU. |
| 8 | Inline choice | **Approve / Deny** on those proposals on the same expand (reuse Activity/bell / `invokeSafeAct` paths — no second approval system). Hold/`propose_only` rows stay info (same rules as plan 56). |
| 9 | Rescore timing | Keep **nightly** `mode:"score"`. When an experiment **ends**, also trigger that **same** score path (prefer sku-scoped if cheap; else full nightly job). **Do not** build a separate score engine. |
| 10 | Chart series | Multi-line: **score** always when history exists; add **profit** and/or **units** when phase 1 finds a cheap daily/series source. Planner pick: lightweight SVG multi-line (dual axis if scales differ). No heavy BI SaaS. |
| 11 | Chart window | Chips: **30 days**, **90 days**, **All** (available history). |
| 12 | Markers | Tiny shapes on the chart by change type (e.g. price★, title▲, promo■ — exact legend in UI). Same-day multi-change → one **combined** shape; hover lists all. Hover single = before/after plain English. |
| 13 | Activity jump | Click marker or change row → Activity tab focused on that decision/act/SKU line (depends on plan 56 Done). |
| 14 | Amazon | Keep Amazon in platform focus when amazon score rows exist. Until SP-API is hooked (plan 21), data may be empty/excluded — never invent scores. |
| 15 | Walmart / TikTok | Filter slots present, **disabled** until those pods produce scores. |
| 16 | Sequence | After **56** soft-refresh close (or owner go), Justin tells Smojo to run **57**. |
| 17 | Soft-refresh | Same as plan 56: **30s** soft-refetch while `#performance` is selected; pause when hidden; no AI tokens. |

## Defaults locked in planning (no further ask)

| Topic | Default |
|---|---|
| Primary score on collapse | Focused platform; default **Overall**. |
| Marker legend | Price / ads / Best Offer → star; listing title/text → triangle; photo → diamond; promo/bundle → square; qty/restock → circle; mixed day → hexagon (or equivalent distinct set — document in RUNBOOK). |
| Profit series | Phase 1 names source (orders aggregate by day, score history extras, or skip line until data exists). Missing series → omit that line, don’t fake zeros. |
| Experiment-end hook | On experiment settle/close path already in learning loop / pulse: invoke existing score mode; idempotent per experiment id. |
| Minimal collapsed | No multi-channel card grid open by default. |

## Amend 2026-12-14 (interview revise)

- Renamed tab goal to **Performance**; worst-first; one expand; show-excluded toggle.
- Proposals + Approve/Deny on expand (was read-only).
- Chart: multi-metric + 30/90/All + shaped markers + Activity deep-link.
- Experiment end → reuse nightly score job path.
- Amazon kept as a live focus when data exists; API gap acknowledged.

## Not this plan

- A second Brain tab alongside Scores.
- New score formulas (06 / 43).
- A brand-new score edge function (reuse `mode:"score"` only).
- Building Walmart/TikTok/Amazon API pods (21 / 23 / 55).
- Rebuilding Activity UI (56) beyond deep-link contracts.
- Heavy chart libraries / third-party analytics.

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends hard | **06**, **10**, **43** Done. **56** Done before promote (Activity deep-link + shared Approve paths). Soft: **07**, **45**, **38**. |
| Data | Heat `v_brain_sku_scores_heat`; history `brain_sku_score_history`; experiments `v_brain_experiments_active`; proposals/acts by SKU; products images; profit/units series per phase 1. |
| Writes | Approve/Deny only via **existing** confirm/dismiss/safe-act. Score refresh only via **existing** score mode. |
| SQL | Prefer no migration; thin `security_invoker` view only if phase 1 requires. |
| Solo | `scores.js` / Performance modules + `brain.html` tab label/hash when renaming. Solo vs other Brain chrome editors. |

## Shared files

`js/admin/brain/scores.js` (and optional `scoresChart.js`, `scoresExpand.js`), `pages/admin/brain.html` + `js/admin/brain/index.js` for **Performance** label / `#performance` / `#scores` redirect. Optional pulse/score hook for experiment-end. Optional migration. Does **not** rewrite score math in `brainScoreCore`.

## Parallel chats

```text
OK:   Chart helper (F) beside experiment/proposal expand (G) after dense row + rename
NOT:  two editors of scores.js or brain.html; fourth chat
```

## How to execute

1. Backlog until **56** Done; Justin: tell Smojo to complete plan 57.
2. Slug: `Do KK brain/scores-tab-upgrade phase N`.
3. Close: Done on README + brain index + top index + roadmap.

## Inspiration

Dense list + one expand story. Chart reads at a glance; markers are small, not a second dashboard.
