# KK Brain activity log — prompts

Chat slug: `Do KK brain/activity-log phase N`.

Usage-lean: read `docs/plans/brain/DO-NOT-LIST.md`, this plan's README and PHASES, and only the block below and the files it edits. Hard rules: read-only admin UI and one read view; no marketplace writes; no customer email or push; no spend; no new edge function; no new eBay OAuth scopes or buyer identity; view is `security_invoker` with anon revoked and authenticated SELECT only; Tools phase is placement only (do not rewrite sourcing or policy paste behavior); never print or open `bots.json` or `.env`; no `supabase db push`; SQL through `node scripts/supabase/brain-exec-sql.mjs`; back up before editing; push only from a temp worktree off `origin/main`, no force; keep `products.html` and `listingDraft.js` off main. Gated phases 5 and 7 are owner-approved (t189u); run them. Mark Exit true only; on failure mark Blocked without `-Chain`. Evidence in `EVIDENCE.md`.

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

## Phase 7 — Push UI + close (GATED)

```text
Do KK brain/activity-log phase 7. SOLO.
Auto-run-gated: on (owner approval t189u).

Read: this plan's README and PHASES phase 7.

Do: exactly the PHASES phase 7 row.

Chain: powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan brain/56-brain-activity-log -Phase 7 -Status Done
No -Chain.
Then stop.
```
