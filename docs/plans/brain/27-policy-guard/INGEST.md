# Policy guard — ingest decision

**Plan:** [27-policy-guard](README.md) · **Phase:** 9 · **Written:** 2026-12-10 (Smojo)

## Token line (copied from phase 1)

TOKEN_HELPER: supabase/functions/_shared/ebayUtils.ts

This is the only branch. There is no third option.

## Official reads

Mode `policy_ingest` on `brain-ebay-pulse` (phase 10) may call only the seller standards GET (the compliance GET was decommissioned; see below) (from `docs/ebayAPI/ebayAPI_001.md` §6):

- `GET /sell/compliance/v1/listing_violation_summary`
- `GET /sell/analytics/v1/seller_standards_profile`

**Compliance (owner 2026-12-10):** eBay decommissioned the Sell Compliance API on 2026-03-30, so `policy_ingest` no longer calls `listing_violation_summary`; it records it as skipped (`decommissioned_2026_03_30`). Compliance is checked by hand in Seller Hub > Performance.


No write endpoint. Not on a cron. The live call runs only in gated phase 13, after Justin's go.

## Rules

- `ebay-compliance-check` will not be created. No new edge function.
- The token comes from the helper above (`getAccessToken`, reading `marketplace_tokens`). Workers never print tokens.
- The refresh scopes do not list `sell.analytics.readonly`. A scope error on `seller_standards_profile` is a recorded result, not a reason to add scopes.
- A result writes one decision (lever `policy`, status `proposed`) and one `policy_warning` bell. It never sets `acts_enabled` false.
