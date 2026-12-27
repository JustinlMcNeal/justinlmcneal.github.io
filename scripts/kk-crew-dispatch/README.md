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

Dispatches the next eligible phase(s) of every plan whose README has `**Auto-chain:** on`. A lone non-gated, non-parallel start may batch up to 5 consecutive non-gated phases; parallel waves still go out as separate single-phase jobs. Smojo does only the phase(s) that job listed, then stops.

**Worker-driven:** the job context `next.ps1` sends tells Smojo to mark its row `Done` via `mark-phase.ps1` (which locks `PHASES.md` with `Local\KKCrewPhasesFileLock` so parallel wave jobs cannot overwrite each other) and pass `-Chain` to run `next.ps1 -Send`, which starts the next phase(s) as NEW job(s). The inline brief is the PHASES row plus the `## Phase N` spec, or the legacy `PROMPTS.md` block when that file still exists. A second mutex (`Local\KKCrewDispatchNextLock`) inside `next.ps1` prevents double-dispatches when parallel wave jobs finish together. If a job fails or hits a blocker (`Blocked (...)`), the chain stops cleanly; fix it and run `.\next.ps1 -Send` to resume.

```powershell
.\next.ps1          # dry run: prints what it would dispatch
.\next.ps1 -Send    # posts the jobs and records them locally
.\next.ps1 -Plan 06-sku-score   # filter dry run or send to one plan
.\mark-phase.ps1 -Plan 06-sku-score -Phase 3 -Status Done -Chain
```

Rules it follows:

- Eligible = PHASES Status `Not started`, every Depends is Done, phase not under `**Gated phases:**` unless the plan README also has `**Auto-run-gated:** on`.
- Wave = lowest eligible phase plus any others sharing the same non-`solo` `Parallel` letter or `## Waves` group (max 3). `solo` and gated phases always run one at a time.
- Any `Blocked` row halts dispatching for that plan until cleared.
- A plan with a dispatched-but-not-Done phase waits. It warns if one has been out over 3 hours.
- When `**Auto-run-gated:**` is off/absent, gated phases print `WAITING ON OWNER`; dispatch those by hand. When `**Auto-run-gated:** on` is set (only for safe infra/DB/Edge/cron plans with zero marketplace writes, spend, customer email, or git push to main), `next.ps1 -Send` dispatches gated phases sequentially as authorized Smojo jobs.
- State is kept in `%USERPROFILE%\.config\kk-crew-dispatch\dispatched.json` (not in git). If a phase fails, fix it and delete its key there to re-dispatch.
- It reads local `PHASES.md`, so Smojo's edits count as soon as they are saved, even uncommitted.
- HTTP 200 means accepted, not done. Phase Done in `PHASES.md` is the only completion signal.
