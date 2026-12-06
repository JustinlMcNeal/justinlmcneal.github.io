# eBay Pulse v1 — runbook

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
