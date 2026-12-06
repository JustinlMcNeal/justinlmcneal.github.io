# Dispatch bridge — prompts

Chat slug: `Do KK brain/dispatch-bridge phase N`.

## Phase 1 — Promote + standing docs (solo)

```text
Do KK brain/dispatch-bridge phase 1. SOLO.
Read: docs/plans/brain/01b-dispatch-bridge/README.md + PHASES phase 1 + docs/plans/README.md + brain/README.md + roadmap.md.
Do: Ensure SMOJO-STANDING.md + SETUP.md exist. Mark plan + domain + top indexes Active. Roadmap note for bridge. No site feature code.
Exit when: indexes Active; standing docs present; phase 1 Done.
Stop.
```

## Phase 2 — Local dispatch scripts

```text
Do KK brain/dispatch-bridge phase 2.
Read: SETUP.md + PHASES phase 2.
Do: Implement scripts/kk-crew-dispatch (setup.ps1, send.ps1, README). Config under ~/.config/kk-crew-dispatch/. Never commit keys. Dry-run works.
Exit when: scripts present and documented; phase 2 Done.
Stop.
```

## Phase 3 — Create Smojo + paste standing

```text
Do KK brain/dispatch-bridge phase 3.
Read: SMOJO-STANDING.md + SETUP.md section 1.
Do: In Grok Bot app create bot Smojo; paste standing rules; confirm KK repo access on bot computer. Record evidence note in plan folder (no secrets).
Exit when: Smojo exists with standing rules; phase 3 Done.
Stop.
```

## Phase 4 — Webhook + local register (solo)

```text
Do KK brain/dispatch-bridge phase 4. SOLO.
Read: SETUP.md sections 2–3.
Do: Create from-agents dispatch webhook routine on Smojo. Register URL+key with setup.ps1 on this PC only. Never paste key into chat/git.
Exit when: local bots.json configured; phase 4 Done.
Stop.
```

## Phase 5 — Smoke ping

```text
Do KK brain/dispatch-bridge phase 5.
Read: SETUP.md section 4.
Do: send.ps1 -Task ping. Confirm Smojo chat shows awake. Note result in SMOKE.md.
Exit when: ping acknowledged; phase 5 Done.
Stop.
```

## Phase 6 — HOWTO + close (solo)

```text
Do KK brain/dispatch-bridge phase 6. SOLO.
Read: PHASES all + indexes.
Do: Confirm SETUP HOWTO complete. Mark plan + indexes Done (date). Roadmap sync.
Exit when: Status Done everywhere applicable.
Stop.
```
