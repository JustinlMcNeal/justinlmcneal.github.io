-- ================================================================
-- KK Brain eBay label cost view (brain/60-ebay-label-cost-cut phase 2)
-- v_brain_label_cost: one row per SKU sold on eBay.
--   ebay_orders / units / labels_paid / label_spend_cents / avg_label_cents
--   net_profit_cents (settled eBay net, plan 47 v_ebay_order_profit)
--   product_weight_g (products.weight_g), service_mix (service -> labels)
--   light_tier (weight_g <= 85), blocked + blocked_reason
--   envelope_candidate / cheapest_eligible_service / saving vs cheapest tier
-- Label cost per order = v_ebay_order_profit.shippo_label_cost_cents; an order
-- with several SKUs counts its whole label against each SKU (attribution, not split).
-- Cheapest eligible service comes from phase 1 LABEL-FINDINGS.md only:
--   eBay Standard Envelope ($1.07 paid) for <= 85 g, item price <= $20, flat
--   (<= 1/4 in). Thickness is not stored, so only the likely-flat list
--   (KK-0018, KK-0019, KK-0032, KK-0015) is a candidate; labelServicePick.ts
--   still refuses until thickness is confirmed. Everything else: USPS Ground
--   Advantage (already the cheapest parcel service), saving 0.
-- Blocked: ebay_do_not_list, site_only_backorder, frozen adult coins KK-0025,
--   KK-0034, KK-0034B, KK-0054. Blocked SKUs never get a candidate or saving.
-- Read-only. No label purchase, no listing write.
-- security_invoker: callers see only what each source's RLS allows.
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE VIEW (column list fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_label_cost
WITH (security_invoker = true)
AS
WITH ord AS (
  SELECT
    v.stripe_checkout_session_id                 AS sid,
    coalesce(v.shippo_label_cost_cents, 0)       AS label_cents,
    v.ebay_net_profit_cents                      AS net_cents
  FROM public.v_ebay_order_profit v
),
svc AS (
  SELECT
    f.stripe_checkout_session_id                 AS sid,
    string_agg(DISTINCT coalesce(nullif(trim(f.service), ''), 'unknown'), ' + ') AS service
  FROM public.fulfillment_shipments f
  WHERE f.stripe_checkout_session_id IS NOT NULL
  GROUP BY f.stripe_checkout_session_id
),
sku_orders AS (
  SELECT
    l.stripe_checkout_session_id                 AS sid,
    l.product_id                                 AS code,
    sum(coalesce(l.quantity, 1))                 AS qty
  FROM public.line_items_raw l
  JOIN ord o ON o.sid = l.stripe_checkout_session_id
  WHERE l.product_id IS NOT NULL
  GROUP BY l.stripe_checkout_session_id, l.product_id
),
joined AS (
  SELECT so.code, so.sid, so.qty, o.label_cents, o.net_cents, s.service
  FROM sku_orders so
  JOIN ord o ON o.sid = so.sid
  LEFT JOIN svc s ON s.sid = so.sid
),
mix AS (
  SELECT x.code, jsonb_object_agg(x.service, x.n) AS service_mix
  FROM (
    SELECT code, coalesce(service, 'none') AS service, count(*) AS n
    FROM joined
    WHERE label_cents > 0
    GROUP BY code, coalesce(service, 'none')
  ) x
  GROUP BY x.code
),
agg AS (
  SELECT
    code,
    count(DISTINCT sid)                                        AS ebay_orders,
    sum(qty)                                                   AS units,
    count(DISTINCT sid) FILTER (WHERE label_cents > 0)         AS labels_paid,
    coalesce(sum(label_cents) FILTER (WHERE label_cents > 0), 0) AS label_spend_cents,
    sum(net_cents)                                             AS net_profit_cents
  FROM joined
  GROUP BY code
),
base AS (
  SELECT
    a.code                                                     AS sku,
    p.name                                                     AS product_name,
    a.ebay_orders,
    a.units,
    a.labels_paid,
    a.label_spend_cents,
    CASE WHEN a.labels_paid > 0
         THEN round(a.label_spend_cents::numeric / a.labels_paid)::int END AS avg_label_cents,
    a.net_profit_cents,
    p.weight_g                                                 AS product_weight_g,
    coalesce(m.service_mix, '{}'::jsonb)                       AS service_mix,
    (p.weight_g IS NOT NULL AND p.weight_g > 0 AND p.weight_g <= 85) AS light_tier,
    coalesce(p.ebay_price_cents, round(p.price * 100)::int)    AS item_price_cents,
    CASE
      WHEN p.id IS NULL                                        THEN 'unknown_sku'
      WHEN coalesce(p.ebay_do_not_list, false)                 THEN 'do_not_list'
      WHEN coalesce(p.site_only_backorder, false)              THEN 'backorder'
      WHEN upper(replace(a.code, '_', '-')) IN ('KK-0025', 'KK-0034', 'KK-0034B', 'KK-0054') THEN 'frozen_coin'
    END                                                        AS blocked_reason
  FROM agg a
  LEFT JOIN public.products p ON p.code = a.code
  LEFT JOIN mix m ON m.code = a.code
),
pick AS (
  SELECT
    b.*,
    (b.blocked_reason IS NOT NULL)                             AS blocked,
    (b.blocked_reason IS NULL
      AND b.light_tier
      AND b.item_price_cents IS NOT NULL AND b.item_price_cents <= 2000
      AND upper(replace(b.sku, '_', '-')) IN ('KK-0018', 'KK-0019', 'KK-0032', 'KK-0015')) AS envelope_candidate
  FROM base b
)
SELECT
  sku, product_name, ebay_orders, units, labels_paid, label_spend_cents,
  avg_label_cents, net_profit_cents, product_weight_g, service_mix,
  light_tier, blocked, blocked_reason, item_price_cents, envelope_candidate,
  CASE WHEN blocked THEN NULL
       WHEN envelope_candidate THEN 'eBay Standard Envelope'
       WHEN product_weight_g IS NULL THEN NULL
       ELSE 'USPS Ground Advantage' END                        AS cheapest_eligible_service,
  CASE WHEN envelope_candidate THEN 107 END                    AS cheapest_service_cents,
  CASE WHEN envelope_candidate AND avg_label_cents IS NOT NULL
       THEN greatest(avg_label_cents - 107, 0) ELSE 0 END      AS saving_per_order_cents,
  CASE WHEN envelope_candidate AND avg_label_cents IS NOT NULL
       THEN greatest(avg_label_cents - 107, 0) * labels_paid ELSE 0 END AS saving_total_cents
FROM pick;

COMMENT ON VIEW public.v_brain_label_cost IS
  'KK Brain plan 60: per-SKU eBay label spend vs settled net profit, light-tier flag and saving vs the cheapest service confirmed in phase 1 (eBay Standard Envelope, flat <= 85 g <= $20). Read-only; no label purchase.';

REVOKE ALL ON TABLE public.v_brain_label_cost FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_label_cost TO authenticated;
GRANT SELECT ON TABLE public.v_brain_label_cost TO service_role;
