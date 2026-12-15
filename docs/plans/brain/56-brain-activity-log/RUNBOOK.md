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

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Error card "relation v_brain_activity does not exist" | Migration not applied (phase 5) | Apply via `node scripts/supabase/brain-exec-sql.mjs` (never `supabase db push`) |
| Error card permission denied | Not signed in as admin, or grant missing | Sign in; re-run the GRANT block from the migration |
| Empty feed | Filters too narrow | Reset filters (last 7 days, noise off) |
| Plain-English line looks off | Lever missing from copy map | Add mapping in `activityCopy.js`; run `node scripts/brain/56-brain-activity-log-selftest.mjs` |

## Rollback

UI only (view can stay; it is read-only):

1. In `js/admin/brain/tabs.js`, put `today, decisions, experiments, revive, acts` back in `TAB_IDS` and empty the retired-hash list.
2. In `pages/admin/brain.html`, restore the five tab buttons/panels from `git show origin/main~N:pages/admin/brain.html` (the commit before plan 56 phase 7 push) and set Today back as default. If Tools was added, remove the Tools tab and restore floating `#sourcing` / `#policy` sections under the Brain card.
3. In `js/admin/brain/index.js`, restore the five panel loaders and the default tab; drop or keep the `activity` loader.
4. `node --check` the three JS files, load `brain.html` desktop + 390px, then scoped push (no force).

Drop the view only if needed: `DROP VIEW IF EXISTS public.v_brain_activity;` via `brain-exec-sql.mjs`. Nothing else depends on it.

## Do not

- Add writers to the view or expand eBay OAuth for buyer names.
- Use `supabase db push` or force push.
