# Brain Advisor: weekly digest runbook

Plan: [`docs/plans/brain/18-advisor`](../plans/brain/18-advisor/README.md) · usage: [`USAGE.md`](../plans/brain/01-foundation/USAGE.md) · org: [`ORG.md`](../plans/brain/01-foundation/ORG.md) · fiscal: [`FISCAL.md`](../plans/brain/01-foundation/FISCAL.md) · profit: [`PROFIT-SOT.md`](../plans/brain/01-foundation/PROFIT-SOT.md) · do-not-list: [`DO-NOT-LIST.md`](../plans/brain/01-foundation/DO-NOT-LIST.md) · dispatch: [`SETUP.md`](../plans/brain/01b-dispatch-bridge/SETUP.md)

## Summary

Once a week Smojo reads the advisor packet and writes **one** digest of suggestions that lands as **one** `advisor` bell for Justin. Advisor is **heavy** work (USAGE: "Advisor ideation digests", cadence **Weekly**). It suggests; the owner decides. It never changes a setting, a gate, a price, a listing, an ad, or stock, and it never writes to a marketplace.

## Weekly task string

Run from the repo root (Windows Task Scheduler, weekly, or by hand). This is the only trigger. No pg_cron, no new edge function.

```powershell
powershell -NoProfile -File scripts/kk-crew-dispatch/send.ps1 -Task "Do KK brain/advisor weekly digest. Follow docs/ops/brain-advisor.md exactly. Heavy, suggestions only. First read brain_settings.usage_week_pct: if null or >= 70, skip and write zero rows. Then load the advisor packet (brainAdvisorInputs.ts loadAdvisorInputs): if it throws, stop and report Blocked; if quiet_week is true, skip and write zero rows. Otherwise write one digest (process, tools, gate raises as sentences, usage and cost, what worked and what failed) plus one advisor bell with its decision_id. No setting or gate changes, no marketplace writes, no spend, no email or push, no deploy, no cron."
```

- The string carries no secrets and no webhook URL. `send.ps1` reads the target from the local dispatch config; never paste, print, or commit that config.
- HTTP 200 means the task was accepted, not done.
- Arm the weekly task only after plan 18 phase 6 applied `brain_advisor_digests` (until then the publish step has no table).
### Scheduled (2026-12-09)

- Windows Scheduled Task **"KK Advisor Weekly"** (current user, Justin's PC) runs the `send.ps1 -Task` string above every **Sunday 1:30 AM ET**, after the weekly usage reset (about 12:56 AM ET Sunday).
- Action: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<repo>\scripts\kk-crew-dispatch\send.ps1" -Task "<task string above>"`, working dir = repo root. No `-ContextFile` (it hangs), no secrets in the command.
- Settings: `StartWhenAvailable` (a missed run happens when the PC wakes), do not start a new instance if already running, 30-minute execution limit.
- Disable: `Disable-ScheduledTask -TaskName "KK Advisor Weekly"` (re-enable: `Enable-ScheduledTask -TaskName "KK Advisor Weekly"`).

## Skip rules (zero rows)

- [ ] **Usage skip:** `brain_settings.usage_week_pct` is **null** or **>= 70** (`HEAVY_USAGE_LIMIT_PCT`). `parseAdvisorUsage` sets `heavy_allowed = false` and `skip_reason` = `usage_week_pct_null` or `usage_week_pct_gte_70`. Write **zero** rows.
- [ ] **Quiet week:** the packet's `quiet_week` is true (no decisions, no score moves, no closed or open experiments, no counted orders in the window). Write **zero** rows. **No empty digests.**
- [ ] **Unreadable input:** `loadAdvisorInputs` throws `AdvisorInputError` (a required table or the `brain_settings` row cannot be read). Fail closed: write zero rows and report Blocked with the table name. Never treat a missing table as a quiet week.

A skip is reported in one line (reason + zero rows). It is not a digest.

## Steps (when not skipped)

1. Load the packet: `supabase/functions/_shared/brainAdvisorInputs.ts` `loadAdvisorInputs(reader)` (7-day lookback for decisions and experiments, top 10 score movers, 30-day Orders-page profit). Skip `is_test` rows.
2. Write suggestions only, in these sections:
   - **Process:** what to change in how the crew runs.
   - **Tools:** tools or connectors worth adding or dropping (Higgsfield, Apify, Twilio, Plaid stay on their own budgets; mention only, never start a spend).
   - **Gate raises:** sentences only, against FISCAL gates $100 (Grok / Brain), $150 (Amazon API), $200 (Creative) from `packet.profit.gates`. Gate numbers are **not** written back to settings.
   - **Usage and cost:** `usage_week_pct` and where the Super pool went.
   - **What worked / what failed:** kept vs reverted experiments, failed decisions, score movers.
3. Insert one `brain_decisions` row via `insertDecision`: status `proposed`, lever `advisor`, usage_class `heavy`.
4. Insert one published `brain_advisor_digests` row for that `week_start` (unique, so a rerun the same week does not double-post).
5. Insert one `brain_notifications` row: theme `advisor`, `decision_id` set, idempotent `dedupe_key` (per week). Store the bell id on the digest `notification_id`.

SQL goes through `node scripts/supabase/brain-exec-sql.mjs`, never `supabase db push`.

## Out of Scope

- [ ] No setting or gate changes (including `brain_settings`).
- [ ] No marketplace writes (eBay, Amazon, TikTok); never relist or optimize `ebay_do_not_list` SKUs.
- [ ] No spend, no customer email, no push (plan 11 owns delivery; this writes a bell row only).
- [ ] No deploy, no new function, no pg_cron.
- [ ] No `brain_experiments` row (`canonicalLever("advisor")` is null); no hardcoded 14 or 21 day windows.
- [ ] No DELETE on `brain_decisions`.

## Verification Steps

- [ ] After a run: either exactly one new digest + one `advisor` bell with `decision_id` set for the week, or a one-line skip reason and zero new rows.
- [ ] `supabase functions list` count unchanged; no new cron job.
