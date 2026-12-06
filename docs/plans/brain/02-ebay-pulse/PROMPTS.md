# eBay Pulse v1 — prompts

**Every** PHASES row has a block. Chat slug: `Do KK brain/ebay-pulse phase N`.  
One phase per job. Prefer parallel waves as **separate** jobs. Authoring: [`../../../plan-authoring.md`](../../../plan-authoring.md).

---

## Phase 1 — Promote Active (solo)

```text
Do KK brain/ebay-pulse phase 1. SOLO.

Read: README + PHASES phase 1 + docs/plans/roadmap.md + docs/plans/README.md + docs/plans/brain/README.md + ../01-foundation/PULSE-V1-SCOPE.md.

Do: Mark roadmap row + top/domain/plan Status Active. Confirm Not-this-plan outs. No sensor code yet.

Exit when: indexes Active; phase 1 Done.
Do not: implement Pulse; chain next.
Stop.
```

## Phase 2 — Data-source map

```text
Do KK brain/ebay-pulse phase 2.

Read: PULSE-V1-SCOPE + PHASES phase 2. Search repo for admin/eBay qty, ads, CTR, finance/profit fields as needed.

Do: Create DATA-SOURCES.md mapping each in-scope theme → tables/APIs/scripts; mark gaps. No scrape.

Exit when: map covers themes; phase 2 Done.
Do not: competitor scrape; chain next.
Stop.
```

## Phase 3 — Do-not-list + floor wiring note

```text
Do KK brain/ebay-pulse phase 3.

Read: ../01-foundation/DO-NOT-LIST.md + soft profit locks + PHASES phase 3.

Do: Document paths Pulse will read for ebay_do_not_list, soft ~$2 bar, bundle context (note file/section). Docs or thin helper only.

Exit when: note exists; phase 3 Done.
Do not: live price writes; chain next.
Stop.
```

## Phase 4 — Email send path

```text
Do KK brain/ebay-pulse phase 4.

Read: PHASES phase 4 + existing Gmail/notify code in repo.

Do: Wire or document Pulse → mcneal.justin99@gmail.com; dry-run template OK. US Eastern framing in copy.

Exit when: path works or is fully documented with a test; phase 4 Done.
Do not: send empty digests; chain next.
Stop.
```

## Phase 5 — Actionable gate

```text
Do KK brain/ebay-pulse phase 5.

Read: PHASES phase 5 + email path from phase 4.

Do: Skip send when no actionable items. Prove empty run = no email.

Exit when: gate works; phase 5 Done.
Do not: always-on morning spam; chain next.
Stop.
```

## Phase 6 — Stock / qty sync sensor

```text
Do KK brain/ebay-pulse phase 6.

Read: DATA-SOURCES + PHASES phase 6.

Do: Detect admin vs eBay qty traps; emit propose-sync items. Prefer propose before overwrite.

Exit when: sensor + propose shape; phase 6 Done.
Do not: silent overwrite without path; chain next.
Stop.
```

## Phase 7 — Multi-buy / bundle sensor

```text
Do KK brain/ebay-pulse phase 7.

Read: DATA-SOURCES + ebay/01-bundles context + PHASES phase 7.

Do: Multi-buy / 2-pack rate report; propose when math clears; honor do-not-list.

Exit when: metrics + propose shape; phase 7 Done.
Do not: force illegal bundles; chain next.
Stop.
```

## Phase 8 — CTR / title / image gaps

```text
Do KK brain/ebay-pulse phase 8.

Read: DATA-SOURCES + AUTONOMY learning windows + PHASES phase 8.

Do: Gap list with one-lever proposals (no stacked relaunch unless explicit).

Exit when: list + propose shape; phase 8 Done.
Do not: stack levers; chain next.
Stop.
```

## Phase 9 — Ads vs stock

```text
Do KK brain/ebay-pulse phase 9.

Read: DATA-SOURCES + soft profit locks + PHASES phase 9.

Do: Flag waste / 0% opportunities; never propose rates that make sales negative-profit.

Exit when: flags + propose; phase 9 Done.
Do not: auto-apply ad rates in v1; chain next.
Stop.
```

## Phase 10 — Soft profit / floors

```text
Do KK brain/ebay-pulse phase 10.

Read: foundation soft-bar locks + PHASES phase 10.

Do: Low-profit sale flags with bundle/compete context.

Exit when: flags match locks; phase 10 Done.
Do not: hard-kill on $2 alone; chain next.
Stop.
```

## Phase 11 — Revive / propose-end

```text
Do KK brain/ebay-pulse phase 11.

Read: ../01-foundation/REVIVE-CHECKLIST.md + PHASES phase 11.

Do: Surface revive progress + propose-end candidates only — never auto-end.

Exit when: candidates path exists; phase 11 Done.
Do not: end live listings; chain next.
Stop.
```

## Phase 12 — Velocity spike

```text
Do KK brain/ebay-pulse phase 12.

Read: DATA-SOURCES + restock formula locks + PHASES phase 12.

Do: Emit early actionable item on sell-through spikes.

Exit when: spike → Pulse item; phase 12 Done.
Do not: replace restock formula; chain next.
Stop.
```

## Phase 13 — Pulse assembler

```text
Do KK brain/ebay-pulse phase 13.

Read: sensors 6–12 outputs + PHASES phase 13 + email path.

Do: Merge into one coherent email when any sensor fires; Eastern framing; actionable gate respected.

Exit when: assembler works; phase 13 Done.
Do not: unbounded marketplace acts; chain next.
Stop.
```

## Phase 14 — Support draft hook

```text
Do KK brain/ebay-pulse phase 14.

Read: PHASES phase 14 + notify path. Full order PII OK per foundation lock.

Do: Buyer message → draft reply + notify Justin to approve (do not auto-send).

Exit when: draft path wired or documented with next hook; phase 14 Done.
Do not: auto-reply to buyers; chain next.
Stop.
```

## Phase 15 — Safe acts unlock (solo)

```text
Do KK brain/ebay-pulse phase 15. SOLO.

Read: AUTONOMY.md + PHASES phase 15 + owner trust.

Do: Only if Justin unlocks: qty sync and/or draft titles with audit. Else mark Parked with date.

Exit when: unlock note or Parked; phase 15 Done/Parked.
Do not: price/end apply; chain casually.
Stop.
```

## Phase 16 — Ops runbook

```text
Do KK brain/ebay-pulse phase 16.

Read: PHASES phase 16 + assembler.

Do: Write RUNBOOK.md — run, read email, approve drafts, usage light/heavy.

Exit when: runbook usable; phase 16 Done.
Do not: build Brain UI; chain next.
Stop.
```

## Phase 17 — Evidence / smoke

```text
Do KK brain/ebay-pulse phase 17.

Read: PHASES phase 17.

Do: Record one dry-run or live propose sample in EVIDENCE.md (or runbook appendix).

Exit when: evidence exists; phase 17 Done.
Do not: invent metrics; chain next.
Stop.
```

## Phase 18 — Freeze + index close (solo)

```text
Do KK brain/ebay-pulse phase 18. SOLO.

Read: PHASES (all) + indexes + roadmap.

Do: Confirm prior rows Done/Parked. Mark plan + top + domain + roadmap Done (date).

Exit when: Status Done everywhere.
Do not: leave Active; start Amazon/Social in this chat.
Stop.
```
