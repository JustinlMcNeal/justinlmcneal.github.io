# Dispatch bridge — phases

**Docs + local scripts + live Smojo/webhook.** Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

| Parallel | Meaning |
|---|---|
| `P` | Prep / docs |
| `B` | Scripts |
| `S` | Smojo + webhook (needs operator UI) |
| `V` | Verify |
| `solo` | Indexes / secrets / close |

| # | Phase | Status | Depends | Parallel | Do | Exit | Do not |
|---|---|---|---|---|---|---|---|
| 1 | Promote + standing docs | Done (2026-12-05) | — | solo | Mark indexes Active; SMOJO-STANDING + SETUP present | Indexes Active; docs exist | Feature site code |
| 2 | Local dispatch scripts | Done (2026-12-05) | 1 | B | Add `scripts/kk-crew-dispatch` setup/send; gitignore secrets path note | Scripts run help/dry-run without key | Commit sender keys |
| 3 | Create Smojo + paste standing | Done (2026-12-05) | 1 | S | Create bot named Smojo; paste SMOJO-STANDING; confirm repo access | Smojo exists with rules | Deploy dept bots |
| 4 | Webhook routine + local register | Done (2026-12-05) | 2,3 | solo | Create `from-agents dispatch`; register URL+key via setup.ps1 on Justin’s PC | bots.json exists locally; key not in git | Paste key in chat |
| 5 | Smoke ping | Done (2026-12-05) | 4 | V | `send.ps1 -Task ping`; confirm Smojo chat reply | Ping acknowledged (HTTP 200; see SMOKE.md) | Foundation phase yet |
| 6 | HOWTO + close | Done (2026-12-05) | 5 | solo | Short HOWTO in SETUP; mark plan Done; roadmap note | Status Done | Leave Active |
