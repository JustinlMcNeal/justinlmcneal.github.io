# Operator notes (bridge live)

Bridge is **Done**. Prefer **Microsoft Edge** (not Chrome) for Grok Bot / Integrations / OAuth on this PC.

## Standing prompt

If Smojo’s standing rules look stale, re-paste [`SMOJO-STANDING.md`](SMOJO-STANDING.md) into Smojo's system instructions (or tell Smojo: *"Read `docs/plans/brain/01b-dispatch-bridge/SMOJO-STANDING.md` and adopt it as your standing rules."*).

**Plan polish (temp bot, not Smojo):** paste [`PLAN-POLISH-STANDING.md`](PLAN-POLISH-STANDING.md) into a new Grok Bot, then kick off with `polish remaining` or `polish plans 14-20`. Deletes cleanly when the queue is empty.

## One-command plan execution

To run a ready plan end-to-end across multi-chat waves without manual phase prompting (when its gated phases are safe internal DB/Edge/cron steps with `Auto-run-gated: on`), tell Smojo:
`hey, complete plan 06-skuscore`

## Hold

Plans `01`, `01b`, `03`, `04`, `05` are **Done** (`02-ebay-pulse` stays Parked). Next up: `06-sku-score`.

## Dispatch smoke

```powershell
cd d:\SMOJO\Online\Buisness\kk6\justinlmcneal.github.io\scripts\kk-crew-dispatch
.\send.ps1 -Task ping
```
