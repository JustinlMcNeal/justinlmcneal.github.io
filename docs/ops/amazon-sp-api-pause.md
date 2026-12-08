# Amazon SP-API pause (Professional subscription off)

Temporary, reversible pause while Amazon Professional is disabled (~$40/mo) and SP-API access is unreliable or gone. Goal: keep **KK Universal Storage** and **eBay** healthy; stop noisy Amazon API calls until sales justify turning Professional back on.

## What “auto storage” means here

There is no feature named “auto storage.” That maps to **KK Universal Storage** (parcel receive auto-add, sale reserve/deduct, channel qty push). Core stock ledger does **not** need SP-API. Only the Amazon FBM push branch does.

## Impact matrix

| Area | Without SP-API / while paused | Breaks KK or eBay? |
|------|-------------------------------|--------------------|
| KK stock adjust / parcel receive / reservations | Works | No |
| eBay order sync + eBay qty sync | Works | No |
| Sale-triggered channel sync (queue worker) | eBay still pushed; Amazon dry-run/skipped when live patch off | No |
| Inventory channel sync after adjust | eBay independent; Amazon skipped when gate off | No |
| Product Storage (`pStorage`) | Works (local cost UI) | No |
| Analytics Amazon profit columns | Stale (DB cache only) | No crash |
| Amazon order/finance/listing crons | Fail or noop if scheduled | Noise only if left on |
| Amazon admin (drafts, patch, submit, sync) | Unusable until re-auth | Amazon page only |
| New Amazon sale holds | Stop (no order ingest) | No |
| Shippo label + Amazon tracking confirm | Label OK; Amazon confirm may fail open | Label still works |

## Pause checklist (run once)

1. **Turn off live Amazon write secrets** (Supabase Dashboard → Project → Edge Functions → Secrets), if you have access:

   - `AMAZON_ENABLE_LIVE_PATCH=false`
   - `AMAZON_ENABLE_LIVE_SUBMIT=false`
   - `AMAZON_ENABLE_LIVE_DELETE=false` (if used)
   - Leave `SALE_CHANNEL_SYNC_ENABLED` and eBay live gates **on**.

   CLI (requires project secret write privilege):

   ```bash
   npx supabase secrets set AMAZON_ENABLE_LIVE_PATCH=false AMAZON_ENABLE_LIVE_SUBMIT=false AMAZON_ENABLE_LIVE_DELETE=false --project-ref yxdzvzscufkvewecvagq
   ```

   **Note:** Soft-disconnect (step 3) is the primary runtime guard. Deployed edges skip Amazon when no active seller connection exists, even if `AMAZON_ENABLE_LIVE_PATCH` remains `true`.

2. **Unschedule Amazon crons only** (do not touch eBay / sale-channel / analytics):

   ```bash
   node scripts/supabase/pause-amazon-crons.mjs
   ```

3. **Soft-disconnect SP-API auth** (preserves listing history):

   ```bash
   node scripts/supabase/pause-amazon-disconnect.mjs
   ```

4. Confirm:
   - `cron.job` has no `jobname LIKE '%amazon%'`
   - Amazon seller account `token_status=revoked`, `is_active=false`
   - Inventory adjust / channel sync shows Amazon **skipped**, eBay still updates
   - `sync-amazon-inventory-quantity` returns `amazon_auth_paused` (403) when not preview

## Re-enable checklist (when Professional is back)

1. Renew Amazon Professional in Seller Central.
2. Re-auth from Amazon admin (`amazon-auth-start` flow) until status is connected/active.
3. Turn live gates back on:

   ```bash
   npx supabase secrets set AMAZON_ENABLE_LIVE_PATCH=true AMAZON_ENABLE_LIVE_SUBMIT=true --project-ref yxdzvzscufkvewecvagq
   ```

4. Restore crons:

   ```bash
   node scripts/supabase/resume-amazon-crons.mjs
   ```

5. Manual once: sync listings + recent orders from Amazon admin (or edges) to refresh caches.

## Helper scripts

| Script | Purpose |
|--------|---------|
| [`scripts/supabase/pause-amazon-crons.mjs`](../../scripts/supabase/pause-amazon-crons.mjs) | List + unschedule all `cron.job` names matching `%amazon%` |
| [`scripts/supabase/resume-amazon-crons.mjs`](../../scripts/supabase/resume-amazon-crons.mjs) | Reinstall order + finance crons (same as install) |
| [`scripts/supabase/pause-amazon-disconnect.mjs`](../../scripts/supabase/pause-amazon-disconnect.mjs) | Call `amazon-auth-disconnect` as admin |
| [`scripts/supabase/verify-amazon-pause.mjs`](../../scripts/supabase/verify-amazon-pause.mjs) | Verify crons gone, auth revoked, live gate behavior |

## Privilege note (this project)

Pause was applied with CLI after `supabase login`:

- Secrets: `AMAZON_ENABLE_LIVE_PATCH=false`, `AMAZON_ENABLE_LIVE_SUBMIT=false`, `AMAZON_ENABLE_LIVE_DELETE=false`
- Deployed: `sync-amazon-inventory-quantity`, `process-sale-channel-sync-queue` (auth-paused skip + live gate)

Verify with:

```bash
node scripts/supabase/verify-amazon-pause.mjs
```

Expected: no Amazon crons, seller `token_status=revoked`, and live qty sync returns `403` with `amazon_auth_paused` or `live_patch_disabled`.

## Out of scope

- Deleting Amazon listings, mappings, or historical orders
- Changing eBay or KK storefront behavior
- Permanent removal of Amazon code paths
