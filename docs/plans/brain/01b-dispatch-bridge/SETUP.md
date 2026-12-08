# Dispatch bridge — setup (operator)

## 1. Create Smojo in Grok Bot

1. Open **Grok Bot** desktop (or phone).
2. **New Bot** → name **`Smojo`** → Create.
3. Paste the full contents of [`SMOJO-STANDING.md`](SMOJO-STANDING.md) and ask him to remember it as standing rules.
4. Confirm the bot’s computer/workspace can open the KK repo (`justinlmcneal.github.io`).

### Optional — temp Plan Polish bot (authoring only)

For batch-improving remaining brain plans (Improve → Sweep ×2 → Apply), create a **separate** temp bot (not Smojo):

1. **New Bot** → name **`Plan Polish`** (or delete when the queue is empty).
2. Paste the full contents of [`PLAN-POLISH-STANDING.md`](PLAN-POLISH-STANDING.md) as standing rules.
3. Kickoff examples: `polish remaining` · `polish plans 14-20` · `polish plan 14` · `pause polish` · `status polish`.
4. No webhook / `bots.json` registration needed unless you want Auto to dispatch polish jobs later.

## 2. Create webhook routine

In Smojo’s chat (or bot details → Routines):

1. Ask Smojo to create a routine named **`from-agents dispatch`** with **webhook-only** trigger (no schedule).
2. Routine behavior: on webhook body, read `task` (+ optional `context` / `sender`); run per SMOJO-STANDING; respond in chat.
3. Open the routine → copy **Webhook URL** and **Sender key**.

**Never paste the sender key into Cursor chat or commit it.**

## 3. Register locally (this PC)

From repo root (PowerShell):

```powershell
cd scripts/kk-crew-dispatch
.\setup.ps1 -Name smojo -Url 'https://PASTE_WEBHOOK_URL' -Default
# prompts securely for sender key (or set env GROKBOT_KEY for one shot)
```

Config lands in `%USERPROFILE%\.config\kk-crew-dispatch\bots.json` (user-only).

## 4. Smoke test

```powershell
.\send.ps1 -Task ping
```

Check Smojo’s chat for the awake reply. HTTP 200 = accepted, not finished.

## 5. Real work example

```powershell
.\send.ps1 -Task 'Do KK brain/foundation phase 1. SOLO. Follow docs/plans/brain/01-foundation/PROMPTS.md phase 1.'
```

Or in Cursor: ask Auto “have Smojo run foundation phase 1” — Auto runs `send.ps1` when config exists.
