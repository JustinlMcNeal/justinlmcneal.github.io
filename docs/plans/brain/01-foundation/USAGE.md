# Grok / Brain usage budget (working rules)

**Plan:** Owner on **~$100/mo Super** (The X Subscription).  
**Pool:** **Weekly** usage for first-party models (Grok 4.7/4.6/4.5, Composer 2.5), **shared** across Grok Build, Grok Bot, Grok apps (Chat/Imagine/etc.). Super ≈ **15× Plus**.  
**Refresh:** weekly — unused does **not** roll over. Check remaining at [grok.com/dashboard](https://grok.com/dashboard) Usage.  
**Not in pool:** third-party models (prepaid credit); separate services (Higgsfield, Apify, Twilio) have their **own** caps.  
**When pool empty:** **wait for weekly reset** (no Brain auto top-up for now).

So the risk is **burn the week early**, then wait for reset (or optional top-up credit later).

## Snapshot (owner dashboard ~2026-12-05)

- Weekly included: **~6%** (Cursor ~5%, Grok Bot ~1%); reset **Dec 6**
- Additional / credit: **$0**; auto top-up not used for Brain yet
- Recent days quiet (project pause) — **lots of headroom** before 70% heavy-throttle

## Principles

1. **Cheap when quiet** — no empty digests  
2. **Rules in code, judgment in model** — do-not-list, floors, 8.5 kg don’t need a deep agent every time  
3. **Batch** Pulse / Advisor  
4. **Classify work: light vs heavy** (below)  
5. At **~70% of weekly pool** → throttle **heavy** only; **light** keeps the shop alive  

## Light vs heavy (at 70% weekly)

| Keep running (light) | Pause / defer (heavy) |
|---|---|
| Stock/OOS / sync traps | Advisor ideation digests |
| Do-not-list / policy hard blocks | Deep research / scrape / long comps |
| Support draft replies (needed) | New listing experiments / photo gen on plan |
| Short “something to do” Pulse | Multi-agent deep dives / parallel workers |
| Parcel **formula** math (deterministic) | Open-ended “optimize everything” runs |

Smojo’s job: watch burn → shed heavy first → tell Justin if even light is at risk.

## Cadence (draft)

| Work | Cadence |
|---|---|
| Pulse | Actionable only; coalesce |
| Advisor | **Weekly** |
| Experiments | 1 active per SKU; limited new/week |
| Image gen on Super pool | Counts as heavy; Higgsfield = separate |
| Support | Every buyer message (owner choice) |

## Separate services

Higgsfield / Apify / Twilio / Plaid — **own budgets**; don’t mix into Super weekly pool rules except “can we afford this month?” fiscal gates.
