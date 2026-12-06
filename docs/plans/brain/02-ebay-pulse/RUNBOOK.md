# eBay Pulse v1 — runbook

## Current status (2026-12-05): PARKED for email, waiting on web-app notifications

Owner decision 2026-12-05: no Resend setup and no email sends. Pulse delivery moves to the web-app notification system when it exists. The function stays deployed; **do not send email** until Justin reopens this.

`brain-ebay-pulse` is deployed to project `yxdzvzscufkvewecvagq` (`verify_jwt=false`). The project was at its 100-function cap, so Justin approved retiring `sync-pinterest-boards` (deleted via CLI) to free a slot. Unauthenticated POST returns `401 unauthorized`, which confirms the auth gate.

Admin preview ran: `actionable: true`, 31 items (see `EVIDENCE.md`). `email_configured` is `false`: `RESEND_API_KEY` is not set on the project. Set it before any send. No domain needed for now: the default sender is `onboarding@resend.dev`, which only delivers to the email the Resend account was created with (use `mcneal.justin99@gmail.com`). No send until Justin approves.

Until deployed, only the SQL smoke in [`EVIDENCE.md`](EVIDENCE.md) has run.

## What it does

Runs sensors (stock, multi-buy, listing health, ads, soft profit, revive, velocity), builds one propose-first package, emails Justin **only if actionable**.

## How to run

1. Deploy edge function `brain-ebay-pulse` (and shared `_shared/brainPulse*.ts`).
2. Ensure `RESEND_API_KEY` is set in the function env.
3. Preview:

```bash
# from admin session / curl with admin JWT
curl -X POST "$SUPABASE_URL/functions/v1/brain-ebay-pulse" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"preview"}'
```

4. Send (only when preview shows `actionable: true`):

```bash
curl -X POST "$SUPABASE_URL/functions/v1/brain-ebay-pulse" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"send","confirm":true}'
```

## Reading the email

- Time shown in **US Eastern**
- Each item: theme, detail, **Propose** line
- Price/end stay propose-only; honor do-not-list

## Approving support drafts

See [`SUPPORT-DRAFT-HOOK.md`](SUPPORT-DRAFT-HOOK.md). Justin approves; never auto-send to buyers.

## Usage (Super pool)

Treat full sensor runs as **light–medium**. At ~70% weekly usage, keep short actionable Pulse; defer heavy research (USAGE.md).

## Operator browser

Prefer **Microsoft Edge** for Grok/Integrations.
