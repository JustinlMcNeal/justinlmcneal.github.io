# KK Brain — universal activity log

**Goal:** One Brain-page **Activity** tab that shows what the Brain / KK Crew did — proposals, approvals, marketplace writes, offers, messages, read-only noise — with filters, action-type color, status marks, department (and specialist when present), and plain-English lines so Justin is not stuck decoding raw decision jargon.

**Done when:** `#activity` is the default Brain tab; Today / Decisions / Experiments / Revive / Acts are removed from the tab bar (old hashes redirect to `#activity`); a live feed shows proposal → Justin approve/deny → acted write as linked rows where that path exists; filters cover type, department, status, SKU, date, and noise; seller offers link to the listing/offer surface without requiring new eBay OAuth scopes for buyer identity; **Find supplier alts** and **Policy notice** are no longer always-visible sections under the Brain card — they live on a **Tools** tab (`#tools`) as two sections in one panel; Scores / Gate / Usage / Chat / Support / Site / Crew / Market / Tools stay; `EVIDENCE.md` records a phone + desktop pass; indexes Done.

**Status:** Done (2026-12-14)

**Auto-chain:** off

**Gated phases:** 5, 7

**Auto-run-gated:** on

**Owner approval:** Justin, 2026-12-14 (t189u via parent): do plan 56 the same lean way as the batches, with the same blanket approval. It does not lift DO-NOT-LIST, the frozen coin listings, no customer email or push, or no spend. Same blanket covers phase 6 (Tools tab relocate) and phase 7 (push + close).

Phase 5 applies the activity view. Phase 6 relocates sourcing + policy into Tools. Phase 7 pushes Brain page files to main. Standing go does not cover push.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · desk [`../10-brain-page/`](../10-brain-page/) · decisions [`../05-decision-log/`](../05-decision-log/) · acts [`../04-safe-acts/`](../04-safe-acts/) · experiments [`../07-learning-loop/`](../07-learning-loop/) · revive [`../08-revive-workflow/`](../08-revive-workflow/) · crew [`../38-crew-bots-and-mobile/`](../38-crew-bots-and-mobile/) · offers [`../42-seller-initiated-offers/`](../42-seller-initiated-offers/) · authoring [`../../../plan-authoring.md`](../../../plan-authoring.md)

## Audit 2026-12-14 (lean trim)

- Trimmed from 10 phases to 6: copy map merged with the view (old 2+3+6), UI merged with tab retirement and offer attribution (old 4+5+6), runbook (old 7), apply view (old 8, gated), push UI + close (old 9+10, gated).
- Conflict check: plans 05, 10, 38 Done (soft 04, 07, 08, 42 Done). Active plans 20 (waiting on time-gated owner sign-off) and 28 (runbook/close docs) do not edit `brain.html` or `js/admin/brain/index.js`.
- Migration prefix `20270242` free on 2026-12-14.
- Core purpose is an admin Activity tab; no spend, no customer email or push.

## Amend 2026-12-14 (Tools tab — owner while Active)

- Owner: Find supplier alts + Policy notice do not belong as always-on chrome under the Brain card; put them somewhere that makes sense (own tab).
- Lock: one **Tools** tab (`#tools`) with both sections inside (sourcing then policy). Not two extra tabs. Not parked under Market or Support.
- Inserted phase **6** (Tools relocate, not gated). Old push+close becomes phase **7** (gated). Gated list: **5, 7**.

## Why (owner 2026-12-14)

The Brain desk grew **many tabs for event classes** (Today, Decisions, Experiments, Revive, Acts). Decisions is full of `proposed` rows whose purpose is unclear (e.g. “relist / start revive checklist…”). Justin wants one place: **what happened, who owned it, what changed**. Proposals should fade as automation grows, but until then a proposal is a log line with status; an approval by Justin and a later write are separate lines. Offers and other acts belong here too — not buried only in SQL.

## Owner interview locks (2026-12-14)

| # | Topic | Lock |
|---|---|---|
| 1 | Done | An **acted** write is “done.” A **proposal** is a log row with status (proposed / denied / accepted). Accept → a **second** row for the real change. Ideal end-state: trusted crew auto-acts; Confirm path stays for gated types. |
| 2 | Noise | Include read-only / sensor noise; default filter can hide it; filter **Noise** / **Read-only** available. |
| 3 | Retire | Fold **Today, Decisions, Experiments, Revive, Acts** into Activity. Keep **Scores, Gate, Usage, Chat, Support, Site, Crew**. |
| 3b | Tools home | **Find supplier alts** (`#sourcing` / `brainSourcing.js`, plan 19) and **Policy notice** (`#policy` / `policyPaste.js`, plan 27) leave the always-visible below-card slots. One new tab **Tools** (`#tools`) holds both as stacked sections. Behavior of each tool stays; only chrome/placement changes. Crew/Market special hide of floating `#sourcing`/`#policy` goes away — normal tab show/hide owns visibility. |
| 4 | Surface | New tab `#activity` (label **Activity**). Default tab = Activity (replaces Today as home). |
| 5 | Who | Show **department** always; column/field for **specialist** when a bot name exists later. |
| 6 | Justin | Proposal by crew → **Approved/Denied by Justin** → write by crew/auto. |
| 7 | Offer PII | Prefer **link** to eBay listing / offer management. Buyer identity only if current scopes already allow; **do not** expand eBay OAuth for names. |
| 8 | Row shape | One line + expand (before/after, rationale, links). |
| 9 | Filters | Type, department, status, SKU, date range, noise. Add **source** (auto / confirm / cron / justin) if cheap. |
| 10 | Color | **By action type**; plus small status chip (ok / failed / reverted / denied). |
| 11 | When | Plan now; promote later (owner pick). |

## Defaults locked in planning (no further ask)

| Topic | Default |
|---|---|
| Revive board | Revive **events** appear in Activity. A **Needs attention** filter (or section) surfaces open revive / propose-end items so the operational queue is not lost when the Revive tab retires. |
| Old hashes | `#today` `#decisions` `#experiments` `#revive` `#acts` → `#activity`. |
| Backend | Prefer a **read view** `v_brain_activity` (or equivalent) that unions decisions, acts, seller-offer log, experiment status changes, and selected notification/pulse rows — **no new writer** that duplicates plan 05. Writers stay as they are. |
| Plain English | Each row has `title` / `summary` suitable for a human (phase 1 maps levers → copy). Raw lever/theme still in expand. |
| Function cap | **No new edge function.** Admin client reads the view. |
| Test rows | Hide `is_test` by default. |

## Not this plan

- Building specialist bots (plan 41). Only reserve the specialist display field.
- Expanding eBay OAuth for buyer PII.
- Changing marketplace write rules or auto-trust (when Confirm vs auto stays owned by each act plan).
- Removing Scores / Gate / Usage / Chat / Support / Site / Crew / Market / Tools.
- Rewriting sourcing or policy paste behavior (plans 19 / 27) — placement only.
- Rewriting `brainLog` insert contracts beyond optional `department` / `specialist` columns if phase 1 proves gaps (prefer map-from-lever first).

## Decisions / locked

| Topic | Decision |
|---|---|
| Depends | Plans **05**, **10**, **38** Done (decision log, Brain page, crew scoreboard). Soft: **04**, **07**, **08**, **42** for richer row types. Phase 1 stops if Brain page or `brain_decisions` missing. |
| Tab bar after | Activity (default), Crew, Scores, Gate, Usage, Chat, Support, Site, Market, **Tools** (order may match current bar + Tools at end). |
| Tools tab | `#tools` panel contains the existing Find supplier alts mount and Policy notice mount (same scripts). No new edge function. `#sourcing` / `#policy` hashes may redirect to `#tools` or scroll within Tools. |
| Department map | Reuse plan 38 ROUTING / scoreboard lever→department map. Unknown → `other` / Pulse. |
| Actor display | `Justin` when `created_by` / approver is the admin user; else department (+ specialist if set); cron shows as department + source `cron`. |
| Offers | Rows from `brain_seller_offer_log` (+ decision if linked). Link = eBay listing or Seller Hub offer URL pattern phase 1 documents. No buyer name required. |
| Performance | Paginate (e.g. 50). Indexes on view sources already exist where possible; phase 1 names any missing index as follow-up, not a blocker for UI. |

## Open owner questions

| Question | Default if shrug |
|---|---|
| Promote when? | After current Active work finishes; Justin says go. |
| Tab label? | **Activity** |
| Default filter on open? | Last **7 days**, hide noise, show all statuses. |

## Shared files

Touches `pages/admin/brain.html`, `js/admin/brain/index.js`, new `js/admin/brain/activity.js`, CSS in brain.html as needed. Phase 6 also touches Crew/Market chrome that toggles `#sourcing`/`#policy` (inline crew script in `brain.html`, `js/admin/brain/marketIntel.js`) and keeps `brainSourcing.js` / `policyPaste.js` mounts working inside `#tools`. May add `supabase/migrations/YYYYMMDD_v_brain_activity.sql`. Does **not** edit pulse sensors or marketplace clients. Solo vs other Brain-page editors.

## Parallel chats

```text
OK:   SQL view (D) beside pure copy-map module (F) after phase 1
NOT:  solo beside another editor of brain.html / index.js
```

## How to execute

1. Leave Backlog until Justin promotes.
2. Smojo: `"complete plan 56-brain-activity-log"`.
3. Slug: `Do KK brain/activity-log phase N`.
4. Close: Done on README + brain index + top index + roadmap.

## Phase 1 findings

Run 2026-12-14 (phase 1, read-only): plans 05, 10, 38 Done (soft 04, 07, 08, 42 Done). Brain tab buttons on main: today, crew, decisions, experiments, scores, revive, acts, gate, usage, chat, support, site, market (`index.js` TAB_IDS lacks crew/market, which `brain.html` adds). Retire today, decisions, experiments, revive, acts; keep scores, gate, usage, chat, support, site, crew, market.
Sources (row counts): `brain_decisions` 276, `brain_decision_events` 462 (approve/deny history), `brain_act_log` 63, `brain_seller_offer_log` 1, `brain_experiments` 50 (`v_brain_experiments_history`), `v_brain_revive_board`, `brain_notifications` 180. `brain_decisions` has lever, status, actor, decided_by, sku, platform, proposal, rationale, is_test; `brain_act_log` has act_type, lever, status, before/after qty/price/ad/text, created_by, decision_id, undo_of.
Department map: reuse `v_brain_dept_scoreboard` lever CASE (qty/restock_parcel/supplier → Inventory/Parcel; listing/title/relist/propose_end → Listings; price/ebay_price/ads/ebay_ads/best_offer/bundle → Merch/Pricing; promo → Marketing; support → Support; advisor/gates → Advisor; health/score/learning → Pulse/Analytics; else Pulse). No department or specialist columns exist; map from lever.
Migration prefix `20270242` free. No other Active plan edits `brain.html` or `js/admin/brain/index.js`. README and three indexes Active, Auto-chain on, Auto-run-gated on.

## Inspiration

Soft only: one timeline, filters, department chips — not a dashboard of cards. Steal from Crew tab density on phone.
