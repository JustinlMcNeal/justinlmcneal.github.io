# KK Brain — 1.0 close

**Goal:** Accept Brain 1.0 (eBay + KK site, plans 05–19) only after a live proof per ENDGAME capability, a 30-day quiet window, kill-switch and restore drills, and a runbook.

**Done when:** Justin's sign-off sentence is in this README, the 30-day window shows zero unaudited marketplace writes, drills were restored to their prior settings, and the plan README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row say Done with Brain 1.0 accepted.

**Status:** Active

**Auto-chain:** on

**Gated phases:** 9, 10, 11, 12

**Auto-run-gated:** off

**Window start:** 2026-12-09

Phases 9–11 change live `brain_settings` and restore them in the same visit. Phase 12 is Justin's acceptance sentence after the 30-day window. Standing go does not cover those steps. **Auto-run-gated** stays off.

**Links:** [`PHASES.md`](PHASES.md) · [`PROMPTS.md`](PROMPTS.md) · contract [`../ENDGAME.md`](../ENDGAME.md) · vision [`../01-foundation/VISION.md`](../01-foundation/VISION.md) · autonomy [`../01-foundation/AUTONOMY.md`](../01-foundation/AUTONOMY.md) · usage [`../01-foundation/USAGE.md`](../01-foundation/USAGE.md)

## Why

ENDGAME defines Brain 1.0 as plans 05–20: senses, memory, safe acts, learning, operations, reaching Justin, and self-government, proven on live data. This folder is the audit and the signature. It does not add a channel, a table, a theme, or an edge function.

## What the 2026-12-08 audit fixed

| Gap | Fix |
|---|---|
| Promote could proceed on a partial read. Phase 7 treated `docs/ops/brain-advisor.md` as optional. | Hard-stop unless plans **05–19** are `Done`, or this README already names a written waiver for that plan. Silence does not waive. A missing Advisor digest or a missing plan 18 README is a gap. |
| Execution locks told workers to add themes on `brainPulseUtils.ts` and listed pulse, safe-act, sensors, `amazonAuthUtils.ts`, and `adminNav.js` as solo edits. Shared files said this plan edits none of those. | No new theme. Do not edit `PulseItem` or `brainLogCore` `THEME_LEVERS`. This plan edits status docs and four ops files, and calls plan 09's existing drill commands. |
| Gated prompts said "Run by Auto" and pasted Pulse, Cron, Deploy, and RLS CLI this close never uses. Close used `-Chain`. | Owner-go CLI for the settings check, the plan 09 kill-switch restore, the backup drill, the usage restore, and a SELECT-only window query. Close marks Done without `-Chain`. |
| Smojo slug was `complete plan brain/brain-1-0-close`. | `"complete plan 20-brain-1-0-close"`. |
| A failed evidence query, or `loadEbayDoNotListProductIds` returning an empty set on lookup error, could be read as clear. | Fail closed. An error is not zero unaudited writes. Empty-on-error is not a do-not-list clearance. |
| Boilerplate required a self-test module and a "confirm the prefix before writing SQL" line. | No module, no self-test, no migration. Do not claim `20270207` or `20270208`. Plan 18 owns `20270205`, plan 19 owns `20270206`, plan 22 owns `20270209`. |

## Not this plan

- Amazon, social creative, or TikTok (plans 21–23, behind fiscal gates).
- New marketplace behavior, new tables, new themes, or new edge functions.
- A second profit figure. Gates and evidence use Orders-page profit (PROFIT-SOT), settled `finance_status` `complete` and `estimated_no_ad_fee` only.
- Printing secret values. The orphan sweep lists secret names only.
- A reserved migration prefix. This plan writes no SQL file.

## Decisions / locked

| Topic | Decision |
|---|---|
| Dependency | Plans 05 through 19 are `Done` before this plan promotes. A written owner waiver already in this README can name a plan to skip. Silence does not. Phase 1 does not write the waiver. |
| 100% table | Senses, Remembers, Acts safely, Learns, Operates, Reaches Justin, Governs itself (ENDGAME). One live proof each, written into `docs/ops/brain-1-0-audit.md`. A query error is a gap. |
| Always human | End listing, supplier payment, spend, gate raises, do-not-list acts, backorder SKUs on marketplaces. |
| Window | 30 calendar days after the start date phase 4 writes. Every marketplace write in that window has a decision row and an act-log row. A failed query is not a zero. |
| Advisor schedule | Plan 18's README is the proof. When that README says weekly Smojo dispatch and no cron, that sentence plus one published digest counts. A missing pg_cron row is not a fail in that case. A missing digest, or a missing plan 18 README, is a gap. Do not invent a cron. |
| Plan 02 | Plan 11's README is the resolution. The audit sentence says 02 is Done, or still Parked, with the pointer plan 11 left. Do not reopen email delivery. |
| Drills | Kill switch, restore (plan 09 drill), usage governor. Each drill restores the previous value in the same visit. Settings changes go through existing `settings_update` (`is_test: true`), not a raw table write. |
| Sign-off | Close cannot run until the README contains the sentence `Brain 1.0 accepted` from Justin. |
| Usage | Evidence queries are light. Do not start Advisor, sourcing research, or image generation to produce the audit. |
| Levers | This plan adds no experiment. A proof that cites a lever uses plan 07 `canonicalLever` and `windowFor` only. Do not hardcode day counts. |
| Migration | No file. Leave `20270207` and `20270208` unclaimed. |

## Constraints

- Workers never call eBay, Amazon, TikTok, or social APIs. Read-only SQL is allowed in phases 3 and 5. Live setting changes are phases 9–11 (owner go in that chat).
- Phase 12 is gated so auto-chain does not dispatch it on day 1 and then block the plan. Its Exit carries the 30-day rule.
- Function-cap history: 100 deployed functions, with retirements recorded in plan 02 and plan 04 evidence. The sweep compares repo folders, `supabase/config.toml`, and a read-only functions list. It deletes nothing.
- Time-gated Exit (phase 12): the calendar date is at least 30 days after the ISO date stored under "Window start" in this README.
- Do-not-list evidence reads `products.ebay_do_not_list` directly. Proceed only when the value is exactly `false`. `loadEbayDoNotListProductIds` returns an empty set on lookup error (`ebayDoNotList.ts`). That empty set is not clearance.
- Profit evidence sums `v_order_summary_plus.profit_cents` for `finance_status` in (`complete`, `estimated_no_ad_fee`) only. Tools stay outside the number.

## Open owner questions

| Question | Default if you shrug |
|---|---|
| Does a documented weekly Smojo dispatch satisfy Advisor when plan 18 installed no cron? | Yes, when one digest row was published and the task text is in the runbook. |
| What sentence counts as acceptance? | `Brain 1.0 accepted`, copied into this README during phase 12. |

## Phase 1 findings (2026-12-09)

**Gate:** passed. Plans 05–19 all start `**Status:** Done` (05–09 on 2026-12-07, 10–14 on 2026-12-08, 15–19 on 2026-12-09). No waiver needed or written. `ENDGAME.md` and `supabase/functions/_shared/brainLog.ts` exist. Live `brain_settings` exists (1 row, read-only check via `brain-exec-sql.mjs`).

**Promote:** Status Active, **Auto-chain:** on, **Auto-run-gated:** off on this README; `docs/plans/README.md`, `docs/plans/brain/README.md`, and the roadmap row already read Active.

| Capability | Plan(s) that prove it |
|---|---|
| Senses | 02 Pulse sensors + 03 bell; Orders-page profit SOT (`v_order_summary_plus`); 17 site pod for the KK site |
| Remembers | 05 decision log; 06 SKU score |
| Acts safely | 04 safe acts; 09 trust and seatbelts (caps, kill switch); 14 listing acts; 15 bundles; 16 pricing/ads acts |
| Learns | 07 learning loop (`canonicalLever` / `windowFor`); 08 revive workflow |
| Operates | 13 restock + parcel; 19 new-item sourcing; 12 support drafts; 18 weekly Advisor |
| Reaches Justin | 10 Brain page; 11 push + chat; 03 bell |
| Governs itself | 09 seatbelts (kill switch); USAGE governor (`usage_week_pct`); restore drill script; this plan's drills 9–11 |

- **Plan 02 (from plan 11):** still **Parked**. Plan 11 phase 12 moved delivery to admin Web Push (smoke sent = 1), set `email_fallback` false; plan 02's email Done-when is not met as written.
- **Plan 18 trigger:** weekly `scripts/kk-crew-dispatch/send.ps1` task (text in `docs/ops/brain-advisor.md`). No pg_cron, no new function.
- **Migrations:** this plan writes no SQL migration file and claims no prefix (`20270205` plan 18, `20270206` plan 19, `20270209` plan 22; `20270207` and `20270208` left free).

## Shared files

Close edits this README, `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. Drills write `brain_settings` only through the existing plan 09 `settings_update` path, then restore the prior value. The restore drill runs `scripts/brain/brain-backup-restore-drill.mjs` (transaction rolled back). New docs: `docs/ops/brain-1-0-audit.md`, `docs/ops/brain-1-0-sweep.md`, `docs/ops/brain-1-0-runbook.md`, `docs/ops/brain-1-0-handoff.md`, and `docs/ops/brain-1-0-window.sql` (SELECT only).

Does not edit `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `amazonAuthUtils.ts`, `js/shared/adminNav.js`, or `pages/admin/brain.html`. No `PulseItem` theme. No `THEME_LEVERS` key. No `BELL_THEME_PAGES` key.

## Parallel chats

```text
OK:   after phase 1, phase 2 (audit skeleton) beside phase 5 (sweep file)
NOT:  phase 6 beside phase 3 (same audit file). Phase 6 waits on 3.
NOT:  drills 9-11 beside each other. They share brain_settings.
NOT:  solo or gated beside anything
```

## Execution locks

- Promote sets Status Active and **Auto-chain:** on. It leaves **Auto-run-gated** off. Close sets Status Done (YYYY-MM-DD) and **Auto-chain:** off.
- This plan adds no module and no `scripts/brain/20-brain-1-0-close-pN-selftest.mjs`. Do not require `deno check` or `deno test`. Do not add a `node:` import under `supabase/functions/`.
- No migration file and no `supabase db push`. Read-only checks use `node scripts/supabase/brain-exec-sql.mjs --file ...`. A query error is a gap, not a zero.
- No deploy and no `supabase functions download`.
- Do not `insertDecision` from this plan. Plan 09 `settings_update` already logs the drill. Do not DELETE `brain_decisions`.
- No new `brain_notifications` row. Do not edit `PulseItem["theme"]` or `THEME_LEVERS`.
- Drills pass `is_test: true` on `settings_update`. Score, profit, and cover queries skip `is_test` rows.
- Fail closed unless `ebay_do_not_list === false`. Never treat `loadEbayDoNotListProductIds` empty-on-error as clearance. Never auto-end a listing.
- Files this plan may edit: this README, the three indexes, the four `docs/ops/brain-1-0-*.md` files, and `docs/ops/brain-1-0-window.sql` (SELECT only). Do not edit `brain-ebay-pulse`, `brain-safe-act`, `brainPulseSensors.ts`, `brainPulseUtils.ts`, `brainLogCore.ts`, `amazonAuthUtils.ts`, or `js/shared/adminNav.js`.
- The kill-switch drill turns `acts_enabled` off, proves `preview` refuses `kill_switch_off` before any marketplace call, then restores the prior value. Do not leave it off.
- The usage drill restores the prior `usage_week_pct`, including null. The restore drill does not replace `orders` or `products`.
- Phase 12 Exit is true only when the window start plus 30 days has passed, the unaudited-write query succeeded and is in the README, and Justin's sentence is present. Do not sign for him.
- No reserved migration prefix. Do not take `20270205` (plan 18), `20270206` (plan 19), `20270207`, `20270208`, or `20270209` (plan 22).
- Settled profit evidence is `finance_status` `complete` or `estimated_no_ad_fee` only. Lever citations use `canonicalLever` and `windowFor` only.

## How to execute

1. Wait until plans **05–19** are `Done`, or this README already names a written waiver. Leave **Auto-chain:** off until promote.
2. **One-command start (`Smojo`):** tell Smojo `"complete plan 20-brain-1-0-close"`. Smojo verifies 05–19 are `Done` or waived in writing here, sets `**Status:** Active` and `**Auto-chain:** on` (leaves `**Auto-run-gated:** off`), updates indexes, and runs `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send`.
3. Chat slug: `Do KK brain/brain-1-0-close phase N` (one phase per chat).
4. **Auto-run-gated:** off. Smojo stops at gated phases 9–12 for Justin's go in that chat (standing go does not cover a live settings change or the acceptance sentence). After go, run the local CLI in the PROMPTS block. Do not invent `supabase db push`, a pulse invoke, or a cron.
5. Close sets Status Done (YYYY-MM-DD) and `**Auto-chain:** off` here, plus Done (date) on `docs/plans/README.md`, `docs/plans/brain/README.md`, and `docs/plans/roadmap.md`. It marks phase 13 Done without `-Chain`.

## Drill evidence (2026-12-09)

### Phase 9 — Kill-switch drill (owner go 9:45 PM ET; run by Justin in the admin UI)

Justin ran the drill himself in the admin UI, because `settings_update` is admin-only (signed-in admin user; cron and service-key callers are refused).

| Step | Time (ET) | Evidence |
|---|---|---|
| Before | — | `acts_enabled` = **true** |
| Off saved by Justin (Brain → Usage → Kill switch) | 9:51:13 PM | settings decision `f7643d41-9cad-4566-b099-1f43cfef8307` (admin, acted): `acts_enabled` true → **false** |
| Refusal while off (Find supplier alts, `is_test` item, Preview → Save; `trial_save` checks `acts_enabled`; bell Act skipped to avoid a live write) | ~9:50–9:57 PM | "Acts are switched off (kill switch), so nothing was saved. (brain_settings.acts_enabled is not true.)" |
| Restored by Justin | 10:03:21 PM | settings decision `80a76449-136b-4083-88e4-502f2702a2aa` (admin, acted): `acts_enabled` false → **true** |

- Read-only check ~10:05 PM ET: `brain_settings.acts_enabled` = **true**.
- Rows written by the refused save while off: **0** `brain_trial_candidates`, 0 `brain_act_log`.
- Note: after the restore, at 10:03:27 PM ET, Justin saved and rejected an `is_test` trial candidate "bgf" (`brain_trial_candidates` `edb66362-c565-4d0e-9c0f-6d38ad920ea1`, decision `64e5baaf-95e5-4f03-aa99-fba8d66d2441`, proposed → dismissed). This was after the switch was back on, so it is not part of the refusal proof. No marketplace, payment or outbound call.
- The settings decisions have `is_test` false (the admin UI does not pass `is_test: true`).

### Phase 10 - Restore drill (owner go 10:04 PM ET; run by Smojo 10:05 PM ET) - BLOCKED

- Ran `node scripts/brain/brain-backup-restore-drill.mjs --json` twice. Dumps went to `~/.kk-brain-backups/` (outside git). Nothing was committed or deployed. Orders and products were not touched.
- Both runs: `rolled_back: true`, `post_rollback_ok: true`, so live `brain_*` counts match the pre-drill read.
- 12 of 13 tables restored with matching row count and SHA-256. `brain_decisions` restored 118/118 rows, but its SHA-256 did NOT match, so `restore_verified: false` and the script exits 1. The mismatch repeats every run (deterministic, not a race).
- Result: not a pass. Phase 10 is marked Blocked. Next step: find which `brain_decisions` column differs after the jsonb_populate_recordset re-insert, fix the drill or the table, then re-run phase 10.

### Phase 10 - Restore drill fix + re-run (2026-12-09 ~10:10 PM ET) - PASS

- **Root cause:** the drill dumped each table with `jsonb_agg(to_jsonb(x))` and let node-postgres parse it into a JS object, then wrote `JSON.stringify(...)` to the dump file. JavaScript numbers cannot keep a trailing zero, so the jsonb number `26.20` in `brain_decisions.metrics_before` (decision `7f0f40d2-c416-48fa-b054-17d0eb91be01`, settings snapshot) became `26.2` in the dump. jsonb stores numeric scale, so the re-insert restored `26.2` and the Postgres `to_jsonb(t)::text` digest differed. It was a dump-serialization bug, not data loss and not a trigger: the three `brain_decisions` triggers were disabled during the restore, and a column-by-column compare of the parsed rows found no other difference.
- **Fix:** `scripts/brain/brain-backup-restore-drill.mjs` now dumps `... jsonb_agg(to_jsonb(x)) ...::text`, so the dump file holds the exact Postgres jsonb text. No column is excluded or normalized, and the comparison SQL is unchanged, so real data loss would still show as a mismatch.
- **Diagnosis method:** full-order restore inside one transaction that was rolled back, comparing a pre-restore snapshot of `to_jsonb(t)::text` per row. 1 of 118 `brain_decisions` rows differed, only in that `26.20` / `26.2` value.
- **Re-run:** `node scripts/brain/brain-backup-restore-drill.mjs --json` -> `ok: true`, `restore_verified: true`, **13 of 13 tables** match on row count and SHA-256 (`brain_decisions` 118/118), `rolled_back: true`, `post_rollback_ok: true`. Dump: `~/.kk-brain-backups/2026-12-10T03-09-51-332Z/` (outside git).
- **Live after:** `acts_enabled` = true, `usage_week_pct` = 26.20, `brain_decisions` 118 rows. Nothing committed to the DB, deployed, or deleted.
### Phase 11 — Usage governor drill (run by Justin in the admin UI)

| Step | Time (ET) | Evidence |
|---|---|---|
| Before | — | `usage_week_pct` = **26.20** |
| Set above 70 by Justin (Brain → Usage → Weekly usage %) | 10:03:51 PM | settings decision `c42cd3a8-429c-4dd1-8db4-830ef26caee7` (admin, acted): 26.2 → **75** |
| Restored by Justin | 10:04:12 PM | settings decision `da3ba8f1-5883-480a-8bc6-34408d932de7` (admin, acted): 75 → **26.2** |

- Read-only check ~10:05 PM ET: `usage_week_pct` = **26.20**, `acts_enabled` = true.
- Skip rule (plan 09 `isHeavyAllowed`): heavy work skips when `usage_week_pct` is null, unreadable, or >= 70; light checks still run. At 75 heavy work would skip. No Advisor or other heavy job was started.
- Not marked Done yet: phase 11 depends on phase 10 (restore drill), which is still open. Mark it after phase 10 is Done.
## Inspiration

Soft notes only — does not change locks, phases, or Done criteria. Steal list: [../INSPIRATION.md#20-brain-1-0-close](../INSPIRATION.md#20-brain-1-0-close). Sources: [../inspiration/](../inspiration/).
