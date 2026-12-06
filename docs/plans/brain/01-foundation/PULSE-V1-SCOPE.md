# eBay Pulse v1 — scope (handoff)

**Follow-on plan folder:** [`../02-ebay-pulse/`](../02-ebay-pulse/) (stub; full PHASES in its own planning pass).  
**Mode:** **Read / propose** first. Safe acts only early; **price/end propose-only** until trusted.  
**Channel:** Email (`mcneal.justin99@gmail.com`) until Brain page / PWA.  
**Cadence:** Fire **whenever actionable** — not empty digests; not morning-only (Eastern language OK).

## In scope (30-day themes)

| Theme | Pulse should… |
|---|---|
| Stock / qty sync | Flag eBay vs admin traps; propose sync |
| Multi-buy / bundles | Report 2-pack rate; propose bundle paths when math clears |
| CTR / title / images | Gap list with one-lever proposals |
| Ads vs stock | Waste or 0% opportunities; never negative-profit sales |
| Soft profit / floors | Low-profit sale flags with bundle context |
| Revive / propose-end | Checklist progress; end **candidates** only |
| Velocity spikes | Early email even if restock formula isn’t “order now” |
| Gate progress | Toward $100 / $150 / $200 when useful |
| Support drafts | Every buyer message → draft + notify to approve |

## Out of scope (v1)

| Item | Why |
|---|---|
| Competitor scrape-to-reprice | Ban/#1 fear + eBay ToS / API risk |
| Returns / cases digests | eBay already notifies |
| Shippo failure hunting | Rare; don’t prioritize |
| Amazon / Social acts | Stubs until gates |
| Extra KK-site daily digest | Pulse = eBay / Brain only for now |
| Auto-end listings | Revive checklist first |
| Higgsfield / SP-API spend | Fiscal gates |
| Expenses / mileage / Plaid | Separate plan |
| Building Admin Brain UI | Later |

## Success (owner, ~30d)

Any of: **profit up**, **solid profit plans**, or clear **growth**.

## Implementation notes (for next plan)

- Prefer rules in code for do-not-list, floors, 8.5 kg; model for judgment
- Usage: light vs heavy; batch when possible
- Learning windows + one lever at a time (AUTONOMY / FUTURE)
- Bridge: dispatch via `01b-dispatch-bridge` / Smojo when Automations exist

## Do not (this foundation plan)

- Create the Cursor Automation here
- Live marketplace `--apply` from Brain
