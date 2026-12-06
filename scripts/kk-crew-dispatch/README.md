# KK Crew dispatch (local)

Wake **Smojo** from this PC via Grok Bot webhook. Secrets stay in `%USERPROFILE%\.config\kk-crew-dispatch\bots.json` — **not** in git.

See [`docs/plans/brain/01b-dispatch-bridge/SETUP.md`](../../docs/plans/brain/01b-dispatch-bridge/SETUP.md).

```powershell
.\setup.ps1 -Name smojo -Url 'https://…' -Default   # prompts for key
.\send.ps1 -Task ping
.\send.ps1 -Task 'Do KK brain/foundation phase 1. …'
.\send.ps1 -Task '…' -DryRun
```

## Auto-chain (`next.ps1`)

Dispatches the next eligible phase(s) of every plan whose README has `**Auto-chain:** on`. Each phase is its own job; Smojo still does one phase and stops.

**Worker-driven:** the last step of each phase's PROMPTS block (and the job context `next.ps1` sends) tells Smojo to mark the row Done, then run `next.ps1 -Send`, which starts the next phase as a NEW job. No scheduled task or background process. If a job fails before that step, the chain stops; run `.\next.ps1 -Send` by hand to resume. Smojo skips the step if weekly usage is over ~70%.

```powershell
.\next.ps1          # dry run: prints what it would dispatch
.\next.ps1 -Send    # posts the jobs and records them locally
```

Rules it follows:

- Eligible = PHASES Status `Not started`, every Depends is Done, phase not under `**Gated phases:**`.
- Wave = lowest eligible phase plus any others with the same Parallel letter (max 3). `solo` goes alone.
- A plan with a dispatched-but-not-Done phase waits. It warns if one has been out over 3 hours.
- Gated phases print `WAITING ON OWNER`; dispatch those by hand.
- State is kept in `%USERPROFILE%\.config\kk-crew-dispatch\dispatched.json` (not in git). If a phase fails, fix it and delete its key there to re-dispatch.
- It reads local `PHASES.md`, so Smojo's edits count as soon as they are saved, even uncommitted.
- HTTP 200 means accepted, not done. Phase Done in `PHASES.md` is the only completion signal.
