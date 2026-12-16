# KK Brain activity log — runbook

**Plan:** [README](README.md) · [PHASES](PHASES.md) · [PROMPTS](PROMPTS.md)
**Surface:** `pages/admin/brain.html#activity` (default Brain tab)
**Code:** `js/admin/brain/activity.js` (feed + filters), `js/admin/brain/activityCopy.js` (plain-English copy map), `js/admin/brain/tabs.js` (tab ids + retired hashes), `js/admin/brain/index.js` (wiring)
**Data:** read view `v_brain_activity` (migration `supabase/migrations/20270242_v_brain_activity.sql`, `security_invoker`, authenticated SELECT only). No writer, no edge function.

## How to read Activity

- One line per event, newest first, 50 per page (**More** loads the next page).
- Line = plain-English title, then time (ET) · actor · SKU · platform · source.
- **Color** = action type (proposal, approval/denial, marketplace write, offer, experiment, revive, notice).
- **Status chip** = ok / failed / reverted / denied / proposed / accepted.
- **Actor** = `Justin` for his approvals/denials; otherwise the department (Inventory/Parcel, Listings, Merch/Pricing, Marketing, Support, Advisor, Pulse/Analytics), plus specialist name once plan 41 bots exist.
- Tap a line to expand: before/after (qty, price, ad, text), rationale, raw lever/status/actor, and links (eBay listing / offer page — no buyer identity).
- A typical path is three linked lines: crew **proposal** → **Approved/Denied by Justin** → crew/auto **write**.

## Filters

| Filter | What it does | Default |
|---|---|---|
| Type | Action kind (decision, approval event, act, offer, experiment, revive, notice) | All |
| Department | Lever→department map (same as Crew scoreboard) | All |
| Status | ok / failed / reverted / denied / proposed / accepted | All |
| Source | auto / confirm / cron / justin | All |
| SKU | Exact SKU | Blank |
| Date | From / to (ET days) | Last 7 days |
| Noise | Show read-only / sensor rows | Off |
| Test | Show `is_test` rows | Off |
| Needs attention | Only open revive / propose-end items (old Revive queue) | Off |

- [ ] Daily check: open Activity, tick **Needs attention**, clear anything open.
- [ ] After an odd marketplace change: filter **SKU** + widen **Date**, expand the write row for before/after.
- [ ] If a row looks wrong: expand and compare raw lever/status with the source table below.

## Retired tabs (folded into Activity)

| Old tab | Old hash | Where it lives now |
|---|---|---|
| Today | `#today` | Activity default view (last 7 days) |
| Decisions | `#decisions` | Proposal + approve/deny rows (`brain_decisions`, `brain_decision_events`) |
| Experiments | `#experiments` | Experiment status rows (`v_brain_experiments_history`) |
| Revive | `#revive` | Revive rows + **Needs attention** filter (`v_brain_revive_board`) |
| Acts | `#acts` | Write rows (`brain_act_log`) |

Old hashes redirect to `#activity`. Kept tabs: Scores, Gate, Usage, Chat, Support, Site, Crew, Market.

## Tools tab

`#tools` holds **Find supplier alts** (`brainSourcing.js`) then **Policy notice** (`policyPaste.js`) as two stacked sections. `#sourcing` / `#policy` open Tools and scroll to that section. Placement only (phase 6); behavior unchanged, and no tab hides them as chrome anymore.

## Approve / Deny on Activity (phase 9)

- Open **proposals** (and unlinked notices) whose bell item has a confirm step (stock sync, listing text draft, price/ads/best-offer draft, buy-2 discount or new 2-pack) show **Approve** and **Deny** on the row itself.
- **Approve** runs the same brain-safe-act preview the bell runs (nothing changes yet), then the button becomes **Confirm change**; the second tap applies. A new 2-pack still asks "no automatic undo" first. Buy-2 discount has no server preview, so the first tap only arms Confirm.
- **Deny** dismisses the bell item (same as bell Dismiss). The feed reloads after either choice.
- No buttons on holds / propose_only rows (e.g. bundle_listing_hold), on items already acted or dismissed, or when the bell row is missing. Those still work from the bell.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Error card "relation v_brain_activity does not exist" | Migration not applied (phase 5) | Apply via `node scripts/supabase/brain-exec-sql.mjs` (never `supabase db push`) |
| Error card permission denied | Not signed in as admin, or grant missing | Sign in; re-run the GRANT block from the migration |
| Empty feed | Filters too narrow | Reset filters (last 7 days, noise off) |
| Plain-English line looks off | Lever missing from copy map | Add mapping in `activityCopy.js`; run `node scripts/brain/56-brain-activity-log-selftest.mjs` |
| Expand Before/After shows odd labels or "N fields" | New act/lever shape not in `beforeAfterLines` (phase 7) | Add a formatter in `activityCopy.js` `sideFields` (best_offer / price / ads / qty / listing text are covered); add a selftest case; run the selftest |

- **SKU link (phase 8):** the SKU in a row's meta line opens that channel's listing (eBay item, KK product page, Amazon, TikTok when known) in a new tab; plain text when no id/URL can be resolved.

## Rollback

UI only (view can stay; it is read-only):

1. In `js/admin/brain/tabs.js`, put `today, decisions, experiments, revive, acts` back in `TAB_IDS` and empty the retired-hash list.
2. In `pages/admin/brain.html`, restore the five tab buttons/panels from `git show origin/main~N:pages/admin/brain.html` (the commit before plan 56 phase 12 push) and set Today back as default. If Tools was added, remove the Tools tab and restore floating `#sourcing` / `#policy` sections under the Brain card.
3. In `js/admin/brain/index.js`, restore the five panel loaders and the default tab; drop or keep the `activity` loader.
4. `node --check` the three JS files, load `brain.html` desktop + 390px, then scoped push (no force).

Drop the view only if needed: `DROP VIEW IF EXISTS public.v_brain_activity;` via `brain-exec-sql.mjs`. Nothing else depends on it.

## Do not

- Add writers to the view or expand eBay OAuth for buyer names.
- Use `supabase db push` or force push.

## Holds are not choices (phase 10)

Rows titled **Pack listing on hold**, **Health note** or **On hold: ... (info only)** never show Approve. A pack hold (plan 53 `bundle_listing_hold`) means the auto pack listing stopped on a missing input; fix the named piece (photos, stock, category, weight or price) and the 5:30 AM ET run retries. Dismiss it in the bell if you don't want it.

## Soft refresh (phase 13)

Activity (page 1) and Crew (needs-me + scoreboard) re-read Supabase every **30s** while that tab is open and the browser tab is visible (brainSoftRefresh.js); paused when hidden, after Load more, mid Approve, or while typing a filter. No AI / Grok, no page reload.

## Choices, buckets and snooze (plan 63)

Needs me / Happened / Blocked / Notes filters, auto vs Approve, hold autofill, Deny snooze, batch, and rollback live in [plan 63 RUNBOOK](../63-activity-choices/RUNBOOK.md).
