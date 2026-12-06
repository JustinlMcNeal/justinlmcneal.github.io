# KK Crew dispatch (local)

Wake **Smojo** from this PC via Grok Bot webhook. Secrets stay in `%USERPROFILE%\.config\kk-crew-dispatch\bots.json` — **not** in git.

See [`docs/plans/brain/01b-dispatch-bridge/SETUP.md`](../../docs/plans/brain/01b-dispatch-bridge/SETUP.md).

```powershell
.\setup.ps1 -Name smojo -Url 'https://…' -Default   # prompts for key
.\send.ps1 -Task ping
.\send.ps1 -Task 'Do KK brain/foundation phase 1. …'
.\send.ps1 -Task '…' -DryRun
```
