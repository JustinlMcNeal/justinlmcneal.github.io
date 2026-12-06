# Parallel-chat rules

How many implementation chats may run at once, and when. Plans index: [`plans/README.md`](plans/README.md). Cursor rule: [`.cursor/rules/plans.mdc`](../.cursor/rules/plans.mdc). Phase DoD: [`phase-dod.md`](phase-dod.md).

## Hard caps

| Rule | Detail |
|---|---|
| **Max 3** | At most **three** implementation chats at once. A fourth is forbidden. |
| **One phase per chat** | Each implementation chat owns exactly one PHASES row. Do not chain the next unless the owner says so. |
| **Planning is separate** | A planning chat (PHASES/PROMPTS only) does not count toward the three-chat cap, and must not implement. |

```text
OK:   Chat B = phase X     Chat C = phase Y     Chat D = phase Z
      (all Allowed under Parallel + files) — prefer this wave when PHASES allows
NOT:  Four implementation chats while three are still active
NOT:  One chat / one webhook job doing two+ phases “because they’re small”
NOT:  Serializing a parallel-safe wave into one job just to “keep it simple”
```

**Owner preference:** When `PHASES.md` marks phases parallel-safe (same letter, Depends met, different primary files), **dispatch them together as separate chats/jobs** (up to 3). One phase per chat still holds — parallelism is across chats, not inside one.

## Parallel column (source of truth)

Each plan’s `PHASES.md` should have a **Parallel** column. That column owns pairing:

| Value | Meaning |
|---|---|
| Same letter (e.g. all `B`) | OK together **if** Depends are Done and primary files do not overlap |
| Different letters | Do **not** mix unless both/all rows explicitly allow it **and** files still do not overlap |
| `solo` | That phase alone — never beside another implementation chat |

Depends always win: if any phase’s Depends are unmet, do not start it — even if the Parallel letter matches.

## No shared-file edits

Active chats must not edit the same path.

| Allowed overlap | Forbidden overlap |
|---|---|
| Each chat updates **only its own** PHASES Status cell for its work unit | Two chats rewriting the same doc, rule, script, Edge function, or schema |
| Reading shared docs | Both chats editing `.cursor/rules/*`, `docs/plans/README.md`, domain README, `roadmap.md`, or the same product/listing script |

Prefer **`solo`** for wire-ups that touch shared process files (plans index, Cursor rules, roadmap) or shared eBay campaign / order-discount promotions that list many SKUs.

If file ownership is unclear before starting another chat: do not start it — run the phases sequentially.

## Before opening a second or third chat

1. If a parallel-safe set is ready (same letter / Suggested parallel set in PHASES), **open those chats together** (or dispatch separate jobs) — don’t wait for one to finish unless usage or files force serial.
2. Pick Not-started phases whose **Depends** are met.
3. Confirm **Parallel** letters allow the set (same group, or explicitly cross-group-safe).
4. Confirm **primary files** do not overlap.
5. Cap remains **3** total implementation chats.

## After a phase Done

Stop that chat. Do not chain the next phase **inside the same chat/job**. Owner / Auto may immediately dispatch the next wave’s prompts as **new** chats (still max 3, Parallel rules apply).

Plans with `**Auto-chain:** on` in their README are dispatched by `scripts/kk-crew-dispatch/next.ps1`: it sends each eligible phase as a **new** job, one phase per job, same Parallel/Depends rules, and skips `**Gated phases:**` for the owner.
