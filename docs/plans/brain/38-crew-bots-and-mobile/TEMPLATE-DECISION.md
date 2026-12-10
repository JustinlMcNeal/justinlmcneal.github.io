# KK Brain crew bots — template decision

## Summary

Phase 2 of [`README.md`](README.md). One row per KK Crew department from [`../01-foundation/ORG.md`](../01-foundation/ORG.md). ORG.md says to check premade Grok Bot / Agent SDK templates before building from scratch. The repo has no Grok template catalog, so every row records **not in repo**. The decision for each row is **scratch-with-locks, no new bot**. Smojo stays the only bot and routes work to each department.

## Current Status

- [x] [DONE] Seven department rows written (2026-12-09, Smojo, phase 2)
- [x] [DONE] No template name invented. The README names no template (owner default: "Smojo routes until you name a template")

## Decision table

| Department | Premade template | Decision | Runs as | Locks |
|---|---|---|---|---|
| Pulse/Analytics | not in repo | scratch-with-locks, no new bot | Smojo | ORG, USAGE, CHANNELS, DO-NOT-LIST |
| Listings | not in repo | scratch-with-locks, no new bot | Smojo | ORG, USAGE, CHANNELS, DO-NOT-LIST |
| Merch/Pricing | not in repo | scratch-with-locks, no new bot | Smojo | ORG, USAGE, CHANNELS, DO-NOT-LIST |
| Inventory/Parcel | not in repo | scratch-with-locks, no new bot | Smojo | ORG, USAGE, CHANNELS, DO-NOT-LIST |
| Marketing | not in repo | scratch-with-locks, no new bot | Smojo | ORG, USAGE, CHANNELS, DO-NOT-LIST |
| Support | not in repo | scratch-with-locks, no new bot | Smojo | ORG, USAGE, CHANNELS, DO-NOT-LIST |
| Advisor | not in repo | scratch-with-locks, no new bot | Smojo | ORG, USAGE, CHANNELS, DO-NOT-LIST |

## Scope

- One shared department set (ORG.md). These are not split into per-channel departments such as eBay-Listings and Amazon-Listings.
- "Scratch-with-locks" means the department's behavior comes from repo docs (STANDING-ORDERS.md in phase 4, ROUTING.md in phase 3) plus the foundation locks. It does not come from a bot template.

## Out of Scope

- Creating any Grok bot, or calling grok.com or the Grok bot API.
- Editing standing rules in the bot UI.
- Naming or guessing a premade template.

## Revisit rule

- [ ] [DEFERRED] When Justin names a template for a department, record that exact name in the README decisions and in that department's row. Change only that row.

## Verification Steps

- [x] Seven rows: Pulse/Analytics, Listings, Merch/Pricing, Inventory/Parcel, Marketing, Support, Advisor
- [x] Every template cell reads "not in repo"
- [x] No bot created and no external call made

## Final Status

- [x] Phase 2 Exit met: seven rows, no invented template
