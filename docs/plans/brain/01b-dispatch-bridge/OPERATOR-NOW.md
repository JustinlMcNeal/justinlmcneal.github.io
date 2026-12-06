# Do this now (2–5 min) — finish the bridge

Docs + `scripts/kk-crew-dispatch` are ready. **Smojo standing prompt is on your clipboard.**

## A. Create Smojo

1. Focus **Grok Bot** (already open on primary).
2. `Ctrl+N` → name **`Smojo`** → **Create**.
3. In the new chat, paste (`Ctrl+V`) — that’s [`SMOJO-STANDING.md`](SMOJO-STANDING.md).
4. Send: *Remember these as your standing rules for KK Crew.*

## B. Webhook routine

Ask Smojo:

> Create a routine named **from-agents dispatch** with a **webhook-only** trigger. When a POST arrives, read JSON fields `task`, optional `context` and `sender`, then do the task per your standing rules. If task is empty or `ping`, just confirm you’re awake. Don’t treat webhook alone as permission to email/post/pay/delete accounts.

Then open that routine → copy **Webhook URL** + **Sender key**.

## C. Register on this PC (key stays local — don’t paste key in Cursor chat)

```powershell
cd d:\SMOJO\Online\Buisness\kk6\justinlmcneal.github.io\scripts\kk-crew-dispatch
# 1) Copy sender key from Grok Bot to clipboard (Ctrl+C)
# 2) Run setup with webhook URL only:
.\setup.ps1 -Name smojo -Url 'PASTE_WEBHOOK_URL_HERE' -Default
# 3) When it says press Enter — do that (it reads the clipboard; don't paste into the terminal)
.\send.ps1 -Task ping
```

You should see `Clipboard/key length OK (N chars)` with N ≫ 1, then `key_len=N` on save.

Confirm Smojo’s chat shows the ping. Then tell Auto: **bridge ping worked** — we’ll dispatch foundation phase 1 next.
