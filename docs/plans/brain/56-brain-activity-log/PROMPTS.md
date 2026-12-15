# KK Brain activity log — prompts

Chat slug: `Do KK brain/activity-log phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: one read view; marketplace writes only via existing confirm/dismiss/safe-act from Activity Approve/Deny (phase 9); no customer email or push; no spend; no new edge function; no new eBay OAuth scopes or buyer identity; view is `security_invoker` with anon revoked and authenticated SELECT only; Tools phase is placement only (do not rewrite sourcing or policy paste behavior); never print or open `bots.json` or `.env`; no `supabase db push`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5, 12, and 14 are owner-approved (t189u); run them. Inline Approve/Deny must reuse existing confirm/dismiss/safe-act paths only — never Approve on propose_only holds. Soft-refresh uses Supabase/admin reads only — never Grok/AI/dispatch. Mark Exit true only; on failure mark Blocked without `-Chain`. Evidence in `EVIDENCE.md`.

## Phase 1 — Promote + findings

```text
Do KK brain/activity-log phase 1.

Read: this plan's README Locked decisions and PHASES phase 1, plus only the files that phase edits.

Do: exactly the PHASES phase 1 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 1 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 2 — Copy map + v_brain_activity view

```text
Do KK brain/activity-log phase 2.

Read: this plan's README and PHASES phase 2, plus only the files that phase edits.

Do: exactly the PHASES phase 2 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 2 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 3 — Activity tab UI + retire tabs

```text
Do KK brain/activity-log phase 3. SOLO.

Read: this plan's README and PHASES phase 3, plus only the files that phase edits.

Do: exactly the PHASES phase 3 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 3 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 4 — Runbook

```text
Do KK brain/activity-log phase 4.

Read: this plan's README and PHASES phase 4.

Do: exactly the PHASES phase 4 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 4 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 5 — Apply view (GATED)

```text
Do KK brain/activity-log phase 5. SOLO.
Auto-run-gated: on (owner approval t189u).

Read: this plan's README and PHASES phase 5, plus the migration.

Do: exactly the PHASES phase 5 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 5 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 6 — Tools tab relocate sourcing + policy

```text
Do KK brain/activity-log phase 6. SOLO.

Read: this plan's README Amend + lock 3b and PHASES phase 6, plus only the files that phase edits (brain.html, index.js, marketIntel.js chrome, RUNBOOK).

Do: exactly the PHASES phase 6 row. Placement only — keep brainSourcing.js and policyPaste.js behavior; move Find supplier alts and Policy notice into #tools.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 6 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 7 — Plain-English before / after

```text
Do KK brain/activity-log phase 7. SOLO.

Read: this plan's README locks 8b and PHASES phase 7, plus activity.js / activityCopy.js / acts.js formatters / selftest.

Do: exactly the PHASES phase 7 row. Expand Before/After = plain English diffs, not JSON dumps (Best Offer example).

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 7 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 8 — SKU → listing hyperlink

```text
Do KK brain/activity-log phase 8. SOLO.

Read: this plan's README lock 8c and PHASES phase 8, plus activity.js and any existing admin listing URL helpers.

Do: exactly the PHASES phase 8 row. Minimal: SKU text is the link when resolvable; no extra title button.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 8 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 9 — Inline Approve / Deny on actionable proposals

```text
Do KK brain/activity-log phase 9. SOLO.

Read: this plan's README locks 8d and PHASES phase 9, plus activity.js, crewMobile hasConfirmStep, adminNav bell confirm/dismiss, client invokeSafeAct.

Do: exactly the PHASES phase 9 row. Approve/Deny on the same Activity line for confirmable proposals only; reuse existing paths.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 9 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 10 — Hold vs choice copy (bundle hold clarity)

```text
Do KK brain/activity-log phase 10. SOLO.

Read: this plan's README lock 8e + Amend “Activity choices + holds” and PHASES phase 10, plus activityCopy.js and plan 53 hold bell copy.

Do: exactly the PHASES phase 10 row. Bundle listing holds are on-hold / fix-inputs, not Approve-to-publish.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 10 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 11 — Photo thumbnails in image expand

```text
Do KK brain/activity-log phase 11. SOLO.

Read: this plan's README lock 8f and PHASES phase 11, plus activity.js image before/after URL fields.

Do: exactly the PHASES phase 11 row. Show visual before/after thumbs when https image URLs exist.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 11 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 12 — Push UI + close (GATED)

```text
Do KK brain/activity-log phase 12. SOLO.
Auto-run-gated: on (owner approval t189u).

Read: this plan's README and PHASES phase 12.

Do: exactly the PHASES phase 12 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 12 -Status Done
No -Chain.
Then stop.
```

## Phase 13 — Soft-refresh Activity + Crew (30s)

```text
Do KK brain/activity-log phase 13. SOLO.

Read: this plan's README Amend soft-refresh and PHASES phase 13, plus activity.js and crewMobile.js.

Do: exactly the PHASES phase 13 row. Soft-refetch every 30s while that Brain tab is open; pause when hidden; no AI; no full-page reload.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 13 -Status Done -Chain
On hard failure mark Blocked without -Chain.
Then stop.
```

## Phase 14 — Soft-refresh push + close (GATED)

```text
Do KK brain/activity-log phase 14. SOLO.
Auto-run-gated: on (owner approval t189u).

Read: this plan's README and PHASES phase 14.

Do: exactly the PHASES phase 14 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 14 -Status Done
No -Chain.
Then stop.
```
