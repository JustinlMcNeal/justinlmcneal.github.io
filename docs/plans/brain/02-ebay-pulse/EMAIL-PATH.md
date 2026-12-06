# Pulse email path (phases 4–5)

## Provider

Same as other admin digests: **Resend** via `RESEND_API_KEY`.

| Env | Purpose |
|---|---|
| `RESEND_API_KEY` | Required to send |
| `BRAIN_PULSE_EMAIL_TO` | Optional; default `mcneal.justin99@gmail.com` |
| `BRAIN_PULSE_EMAIL_FROM` | Optional; falls back to returns/amazon from, then `Karry Kraze Admin <noreply@karrykraze.com>` |

## Code

- `supabase/functions/_shared/brainPulseUtils.ts` — format (US Eastern), `shouldSendPulse`, `sendPulseEmail`
- `supabase/functions/brain-ebay-pulse/index.ts` — `POST` `{ mode: "preview" \| "send", confirm?: true }`

## Actionable gate

`shouldSendPulse` → **no email** when `items.length === 0`. Preview still returns `actionable: false`.

## Dry-run

```http
POST /functions/v1/brain-ebay-pulse
Authorization: Bearer <admin JWT>
{ "mode": "preview" }
```

Cron may use `CRON_SECRET` like other digests. Send requires `mode: "send"` **and** `confirm: true`.
