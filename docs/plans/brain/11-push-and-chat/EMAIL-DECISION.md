# Pulse email decision (plan 11, phase 9)

_Recorded 2026-12-08 by Smojo (phase 9, docs only — no flag flipped, no code changed, no keys)._

## Decision

**Retire Pulse email as the primary delivery after the phase 11 admin push smoke succeeds.** Admin Web Push becomes the delivery path; email stays available as a fallback switch.

| Item | Decision |
|---|---|
| Default (owner shrug) | Matches README "Open owner questions": retire email after phase 11 push smoke succeeds (`email_fallback = false`). |
| Flag | `public.brain_settings.email_fallback` (boolean, default `true`, added by `20261223_brain_push_prefs.sql`). |
| Until smoke | `email_fallback` **stays `true`**. Pulse `mode:"send"` (+ `confirm:true`) keeps emailing through Resend exactly as [`../02-ebay-pulse/EMAIL-PATH.md`](../02-ebay-pulse/EMAIL-PATH.md) describes. |
| Flip condition | Phase 11 only: set `email_fallback = false` via Plan 09 `settings_update` (`brain-safe-act`, decision logged before write) **only when** the admin smoke push returns `sent >= 1`. |
| Smoke fails | `sent = 0` (no active admin `push_subscriptions` row) or any push error → leave `email_fallback = true`, record the blocker in `EVIDENCE.md`, and treat proof as incomplete. |
| Helper | `sendPulseEmail` in `supabase/functions/_shared/brainPulseUtils.ts` **stays in the repo**. Not deleted, not renamed. |
| Scope of the gate | `email_fallback` gates **`mode:"send"` only**. The store path's action digest push is independent of it. |
| Rollback | To restore email, set `email_fallback = true` via `settings_update` (or the Usage-tab toggle from phase 7). No deploy needed. |

## Why

- Push reaches Justin's phone directly (phone-first ops); email was the stopgap while plan 02 sat Parked for email.
- Keeping the helper + flag means email can come back in one settings change if push breaks.
- Requiring `sent >= 1` prevents retiring email on a push that reached no device.

## Not in this phase

- No flag flip (phase 11 owns it), no code edits, no deploy, no push, no secrets (Resend/VAPID/cron/service-role keys are never written here).
