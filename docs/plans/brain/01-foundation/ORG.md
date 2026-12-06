# Smojo org (draft)

**Company / crew name:** **KK Crew** (locked) — bot org under Karry Kraze; **Smojo** is CEO.

```text
                 KK Crew
                    │
                Smojo (CEO)
                         │
     ┌───────────┬───────┼───────┬───────────┬────────────┐
     ▼           ▼       ▼       ▼           ▼            ▼
  Pulse/      Listings  Merch/  Inventory/  Marketing   Support
  Analytics            Pricing   Parcel                 (drafts)
     │           │       │       │           │            │
     └───────────┴───────┴───────┴───────────┴────────────┘
                         │
                    Advisor (suggestions)
```

## Shared depts vs per-platform clones

**Recommendation (locked direction):** **one** Listings / Merch / Inventory / Marketing / Support / Pulse — **not** separate eBay-Listings + Amazon-Listings departments.

| Why shared | How platforms differ |
|---|---|
| Same catalog, CPI, brand, learning log | **Policy packs** + channel rules (`CHANNELS.md`, do-not-list, Amazon vs eBay fees) |
| One learning system, less usage | Writes go through the **right channel API** with that pack applied |
| Smojo routes “eBay title fix” → Listings + eBay pack | Amazon experiments can still be **SKU-unique** without a second org chart |

**Channel pods** (from VISION) = rules + actuators, not duplicate people.

## Advisor

Cross-cutting: process improvements, “adopt tool X”, fiscal gate raises, UX ideas.  
Runs on a **low cadence** (e.g. weekly digest) so it doesn’t burn quota. Suggestions only — Justin / Smojo approve.

## Naming

- **Smojo** = CEO Grok bot (locked)
- Other bot names = later when roles are real

## Premade vs scratch

When creating KK Crew bots, **check premade Grok Bot / Agent SDK templates first** (schedulers, reporters, domain assistants). Use a template if it fits Pulse/Advisor/Support; otherwise scratch with our locks (ORG, USAGE, CHANNELS, DO-NOT-LIST). Don’t invent parallel orgs.
