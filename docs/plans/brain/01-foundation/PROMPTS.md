# KK Brain foundation — prompts

Planning-authored. **Every** PHASES row has a block. **Docs only.** Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

Chat slug: `Do KK brain/foundation phase N`.

---

## Phase 1 — Promote + freeze locks (solo)

```text
Do KK brain/foundation phase 1. SOLO chat.

Read: docs/plans/brain/01-foundation/README.md + PHASES.md (phase 1) + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/brain/README.md.

Do: Mark roadmap row for brain/01-foundation Active. Mark top plans README, domain brain README, and plan README Status Active if still Not started. Confirm Locked decisions match owner intent. No feature code; no Cursor Automation deploy; no marketplace --apply.

Exit when: indexes + plan Status Active; phase 1 Done.
Do not: implement bots/UI; chain phase 2 in this chat.
Stop.
```

## Phase 2 — Interview capture pass

```text
Do KK brain/foundation phase 2.

Read: README + PHASES phase 2 + VISION.md + MARKETING-CONTEXT.md.

Do: Align VISION.md and README Open questions with the owner interview (hub/spoke, profit metric, fiscal gates, email v1, revive-before-kill, SKU score, packing insert, Eastern digests). Do not invent resolutions for open Qs.

Exit when: VISION + Open questions accurate; phase 2 Done.
Do not: architecture deep-dive (phase 3); deploy anything; chain next phase.
Stop.
```

## Phase 3 — Hub + spoke architecture note

```text
Do KK brain/foundation phase 3.

Read: README locks + VISION.md + PHASES phase 3.

Do: Create docs/plans/brain/01-foundation/ARCHITECTURE.md — Core vs eBay/Amazon/KK/Social pods; eBay-first; stubs for others; where Automations vs Agent SDK vs admin scripts fit later; event name stubs. Docs only.

Exit when: ARCHITECTURE.md exists and matches locks; phase 3 Done.
Do not: deploy agents; edit ebay listing code; chain next.
Stop.
```

## Phase 4 — Autonomy ladder + safety

```text
Do KK brain/foundation phase 4.

Read: README locks + VISION.md + PHASES phase 4.

Do: Create AUTONOMY.md — sense→judge→propose→act→learn; high-autonomy owner preference; default Pulse = propose/email; dynamic floors / min profit posture; park hard caps if undecided. Docs only.

Exit when: AUTONOMY.md exists; phase 4 Done.
Do not: enable live unbounded writes; chain next.
Stop.
```

## Phase 5 — Fiscal gates detail

```text
Do KK brain/foundation phase 5.

Read: README fiscal locks + VISION.md + PHASES phase 5 + docs/ops/amazon-sp-api-pause.md (skim).

Do: Create FISCAL.md — $100 / $150 / $200 combined-channel gates; what each unlocks; note open Q on revenue vs profit for gates; how future Pulse should report progress. Docs only.

Exit when: FISCAL.md exists; phase 5 Done.
Do not: buy Amazon API or Higgsfield; chain next.
Stop.
```

## Phase 6 — Revive checklist draft

```text
Do KK brain/foundation phase 6.

Read: README SKU death lock + PHASES phase 6 + ebay/01-bundles README (skim for bundle lever).

Do: Create REVIVE-CHECKLIST.md — ordered experiments before propose-end; result logging shape; “propose end” not auto-end. Docs only.

Exit when: checklist file usable; phase 6 Done.
Do not: end live listings; chain next.
Stop.
```

## Phase 7 — Product score sketch

```text
Do KK brain/foundation phase 7.

Read: README SKU score lock + PHASES phase 7.

Do: Create SKU-SCORE.md — overall + per-platform score inputs; cross-learn Amazon↔eBay idea; no schema migration. Docs only.

Exit when: sketch clear for a later implementation plan; phase 7 Done.
Do not: create DB tables; chain next.
Stop.
```

## Phase 8 — Packing insert / label advert

```text
Do KK brain/foundation phase 8.

Read: MARKETING-CONTEXT.md + PHASES phase 8. Search repo for label CTA / insert / coupon QR / Shippo print paths as needed.

Do: Fill MARKETING-CONTEXT checkboxes (paths, CTA, consumer gain) or mark unknown + one owner question. Link related docs. Docs only.

Exit when: checkboxes resolved or explicitly unknown; phase 8 Done.
Do not: redesign insert art; chain next.
Stop.
```

## Phase 9 — Social + creative pause note

```text
Do KK brain/foundation phase 9.

Read: MARKETING-CONTEXT.md + PHASES phase 9 + fiscal locks.

Do: Add SOCIAL-PAUSE.md (or expand MARKETING-CONTEXT) — pool dry, do not restart until gate + tool choice; mention existing admin/cron as legacy. Docs only.

Exit when: pause policy written; phase 9 Done.
Do not: restart generators; chain next.
Stop.
```

## Phase 10 — Brain dashboard / log brainstorm

```text
Do KK brain/foundation phase 10.

Read: ARCHITECTURE.md + AUTONOMY.md + PHASES phase 10.

Do: Create DASHBOARD-BRAINSTORM.md — decision log fields; email v1; future Admin Brain page wishlist; no UI code.

Exit when: brainstorm doc exists; phase 10 Done.
Do not: build pages/admin brain UI; chain next.
Stop.
```

## Phase 11 — eBay Pulse v1 scope

```text
Do KK brain/foundation phase 11.

Read: ARCHITECTURE + AUTONOMY + FISCAL + REVIVE-CHECKLIST + SKU-SCORE + PHASES phase 11 + ebay growth/bundles context as needed.

Do: Create PULSE-V1-SCOPE.md — morning ET email: stock sync, multi-buy, CTR/title gaps, ads vs stock, low-profit flags, revive/propose-end candidates; read/propose only; eBay ToS: no scrape-to-reprice. Docs only.

Exit when: scope file ready for a follow-on implementation plan; phase 11 Done.
Do not: create the Automation in Cursor; chain next.
Stop.
```

## Phase 12 — Name follow-on plan (solo)

```text
Do KK brain/foundation phase 12. SOLO chat.

Read: PULSE-V1-SCOPE.md + docs/plans/roadmap.md + README open Q6 + PHASES phase 12.

Do: With owner preference if stated, name follow-on (ebay/02-pulse vs brain/02-ebay-pulse). Update roadmap Later/Active notes + write HANDOFF.md pointing at Pulse scope. Do not fully author the next plan’s PHASES unless owner asks in this chat.

Exit when: follow-on named in roadmap + HANDOFF.md; phase 12 Done.
Do not: implement Pulse; chain close unless Exit true and owner asked.
Stop.
```

## Phase 13 — Open questions freeze (solo)

```text
Do KK brain/foundation phase 13. SOLO chat.

Read: README Open questions + all foundation docs produced + PHASES phase 13.

Do: Mark each Q Resolved (with answer + date) or Parked (with why Pulse can proceed). Owner answers required for blockers; do not invent.

Exit when: Open questions table fully Resolved or Parked; phase 13 Done.
Do not: invent fiscal/profit numbers; chain casually into close without Exit.
Stop.
```

## Phase 14 — Indexes + plan close (solo)

```text
Do KK brain/foundation phase 14. SOLO chat.

Read: README + PHASES (all rows) + docs/plans/README.md + docs/plans/brain/README.md + docs/plans/roadmap.md.

Do: Confirm every earlier PHASES row Done. Mark plan README Status Done (YYYY-MM-DD). Mark top index + domain index Done (date). Mark roadmap row Done. No feature code.

Exit when: plan + top + domain Status Done (date); roadmap synced.
Do not: leave indexes Active; start Pulse implementation in this chat.
Stop.
```
