-- ================================================================
-- KK Brain universal activity log view (brain/56-brain-activity-log phase 2)
-- v_brain_activity: one read-only timeline that unions
--   proposal   = brain_decisions (current status)
--   approval   = brain_decision_events (Justin approve/deny + by-user moves)
--   write      = brain_act_log (applied / failed / undone / previewed)
--   offer      = brain_seller_offer_log (link to eBay listing, no buyer identity)
--   experiment = brain_experiments (latest status change)
--   revive     = v_brain_revive_board (open revive items -> needs_attention)
--   notice     = brain_notifications not already tied to a decision
-- Department uses the v_brain_dept_scoreboard / plan 38 ROUTING lever map;
-- Smojo levers (settings, kill_switch, chat) -> 'Smojo', unknown -> Pulse.
-- specialist is reserved (NULL) until plan 41 names bots.
-- No new writer; writers stay as they are (plan 05 etc.).
-- security_invoker: callers see only what each source's RLS allows.
-- NOT APPLIED: phase 5 applies via
--   node scripts/supabase/brain-exec-sql.mjs --file <this file>
-- Re-apply safe: CREATE OR REPLACE VIEW (column list fixed).
-- ================================================================

CREATE OR REPLACE VIEW public.v_brain_activity
WITH (security_invoker = true)
AS
-- BODY-START
WITH src AS (
  -- proposals (decision rows, current status)
  SELECT
    'decision:' || d.id::text                       AS activity_id,
    d.ts                                            AS ts,
    'proposal'::text                                AS kind,
    lower(coalesce(d.lever, 'other'))               AS action_type,
    lower(d.lever)                                  AS lever,
    d.status                                        AS status,
    d.sku, d.platform,
    CASE
      WHEN d.actor = 'admin' THEN 'justin'
      WHEN d.actor IN ('pulse','sku-score','qty_raise_scan','governor','backfill') THEN 'cron'
      ELSE 'auto'
    END                                             AS source,
    d.actor                                         AS actor_raw,
    d.proposal                                      AS title_raw,
    coalesce(d.status_note, d.proposal)             AS detail_raw,
    d.rationale,
    d.metrics_before                                AS before_data,
    d.metrics_after                                 AS after_data,
    d.id                                            AS decision_id,
    d.id                                            AS ref_id,
    NULL::text                                      AS link_url,
    (lower(d.lever) IN ('health','score','learning'))          AS is_noise,
    (d.status = 'proposed' AND lower(d.lever) IN ('relist','propose_end')) AS needs_attention,
    coalesce(d.is_test, false)                      AS is_test
  FROM public.brain_decisions d

  UNION ALL
  -- approvals / denials and other by-user status moves
  SELECT
    'decision_event:' || e.id::text, e.ts, 'approval',
    'status_' || coalesce(e.to_status, 'change'),
    lower(d.lever), e.to_status, d.sku, d.platform,
    CASE WHEN e.by_user IS NOT NULL THEN 'justin' ELSE 'auto' END,
    CASE WHEN e.by_user IS NOT NULL THEN 'justin' ELSE d.actor END,
    d.proposal, e.note, NULL::text,
    jsonb_build_object('status', e.from_status),
    jsonb_build_object('status', e.to_status),
    e.decision_id, e.id, NULL::text,
    false, false, coalesce(d.is_test, false)
  FROM public.brain_decision_events e
  JOIN public.brain_decisions d ON d.id = e.decision_id
  WHERE e.by_user IS NOT NULL OR e.to_status IN ('approved','dismissed','cancelled')

  UNION ALL
  -- marketplace / site writes
  SELECT
    'act:' || a.id::text, a.created_at, 'write', a.act_type,
    CASE
      WHEN a.act_type LIKE '%qty%'        THEN 'qty'
      WHEN a.act_type LIKE '%best_offer%' THEN 'best_offer'
      WHEN a.act_type LIKE '%ads%'        THEN 'ebay_ads'
      WHEN a.act_type LIKE '%bundle%'     THEN 'bundle'
      WHEN a.act_type LIKE '%price%'      THEN 'price'
      WHEN a.act_type LIKE '%text%'       THEN 'title'
      WHEN a.act_type LIKE '%image%'      THEN 'listing'
      WHEN a.act_type LIKE '%listing%'    THEN 'listing'
      ELSE lower(coalesce(a.lever, 'other')) END,
    a.status, a.sku, NULL::text,
    CASE WHEN a.created_by IS NOT NULL THEN 'confirm' ELSE 'auto' END,
    CASE WHEN a.created_by IS NOT NULL THEN 'justin' ELSE 'safe-act' END,
    a.act_type, coalesce(a.error, a.after_text), NULL::text,
    jsonb_strip_nulls(jsonb_build_object('qty', a.before_qty, 'price_cents', a.before_price_cents,
      'ad_pct', a.before_ad_pct, 'text', a.before_text)),
    jsonb_strip_nulls(jsonb_build_object('qty', a.after_qty, 'price_cents', a.after_price_cents,
      'ad_pct', a.after_ad_pct, 'text', a.after_text, 'undo_of', a.undo_of)),
    a.decision_id, a.id, NULL::text,
    (a.status = 'previewed'), false, false
  FROM public.brain_act_log a

  UNION ALL
  -- seller-initiated offers (no buyer identity; link to listing)
  SELECT
    'offer:' || o.id::text, coalesce(o.sent_at, o.created_at), 'offer', 'seller_offer_' || coalesce(o.mode, 'auto'),
    'best_offer', o.status, o.sku, 'ebay',
    CASE WHEN o.mode = 'auto' THEN 'cron' ELSE 'confirm' END,
    'price-offer-optimizer',
    'Seller offer to watchers', coalesce(o.error, o.outcome), NULL::text,
    jsonb_strip_nulls(jsonb_build_object('list_price_cents', o.list_price_cents)),
    jsonb_strip_nulls(jsonb_build_object('offer_price_cents', o.offer_price_cents, 'discount_pct', o.discount_pct,
      'floor_cents', o.floor_cents, 'outcome', o.outcome, 'expires_at', o.expires_at)),
    o.decision_id, o.id,
    CASE WHEN o.listing_id IS NOT NULL THEN 'https://www.ebay.com/itm/' || o.listing_id END,
    false, false, coalesce(o.is_test, false)
  FROM public.brain_seller_offer_log o

  UNION ALL
  -- experiments (latest status change)
  SELECT
    'experiment:' || x.id::text, coalesce(x.closed_at, x.updated_at, x.started_at, x.created_at),
    'experiment', 'experiment_' || coalesce(x.status, 'update'),
    lower(x.lever), x.status, x.sku, x.platform, 'auto', 'learning-loop',
    x.hypothesis, coalesce(x.outcome, x.status_note, x.change_text), x.closed_reason,
    x.before_patch, x.after_patch,
    x.decision_id, x.id, NULL::text,
    false, false, coalesce(x.is_test, false)
  FROM public.brain_experiments x

  UNION ALL
  -- revive board items (operational queue)
  SELECT
    'revive:' || r.sku || ':' || coalesce(r.revive_cycle_key, ''), coalesce(r.updated_at, r.started_at),
    'revive', coalesce(r.current_step, 'revive'),
    lower(coalesce(r.current_lever, 'relist')), r.current_status, r.sku, r.platform, 'auto', 'revive',
    r.product_name, r.next_action, NULL::text,
    NULL::jsonb,
    jsonb_strip_nulls(jsonb_build_object('ebay_status', r.ebay_status, 'ebay_do_not_list', r.ebay_do_not_list,
      'tried', r.tried_count, 'skipped', r.skipped_count, 'window_ends_at', r.window_ends_at)),
    r.decision_id, NULL::uuid, NULL::text,
    false,
    (r.next_action IS NOT NULL AND coalesce(r.current_status, '') NOT IN ('reverted','cancelled','inconclusive')),
    false
  FROM public.v_brain_revive_board r

  UNION ALL
  -- notifications not already represented by a decision row
  SELECT
    'notice:' || n.id::text, n.created_at, 'notice', coalesce(n.theme, 'other'),
    CASE n.theme
      WHEN 'revive' THEN 'relist'
      WHEN 'stock_sync' THEN 'qty' WHEN 'qty_raise' THEN 'qty' WHEN 'restock' THEN 'qty'
      WHEN 'parcel_not_received' THEN 'restock_parcel'
      WHEN 'site_profit' THEN 'price' WHEN 'soft_profit' THEN 'price' WHEN 'price_draft' THEN 'price'
      WHEN 'multi_buy' THEN 'bundle' WHEN 'bundle_draft' THEN 'bundle'
      WHEN 'site_coupon' THEN 'promo'
      WHEN 'listing_create' THEN 'listing' WHEN 'listing_draft' THEN 'listing'
      WHEN 'velocity' THEN 'score' WHEN 'health' THEN 'health'
      WHEN 'policy_warning' THEN 'advisor' WHEN 'advisor' THEN 'advisor'
      ELSE 'other' END,
    CASE WHEN n.acted_at IS NOT NULL THEN 'acted' WHEN n.dismissed_at IS NOT NULL THEN 'dismissed' ELSE n.severity END,
    n.sku, NULL::text, 'cron', 'pulse',
    n.title, coalesce(n.detail, n.propose), NULL::text,
    NULL::jsonb, NULL::jsonb,
    n.decision_id, n.id, NULL::text,
    (n.severity = 'info'), false, false
  FROM public.brain_notifications n
  WHERE n.decision_id IS NULL
)
SELECT
  s.activity_id, s.ts, s.kind, s.action_type, s.lever, s.status, s.sku, s.platform,
  CASE s.lever
    WHEN 'qty' THEN 'Inventory/Parcel' WHEN 'restock_parcel' THEN 'Inventory/Parcel' WHEN 'supplier' THEN 'Inventory/Parcel'
    WHEN 'listing' THEN 'Listings' WHEN 'title' THEN 'Listings' WHEN 'relist' THEN 'Listings' WHEN 'propose_end' THEN 'Listings'
    WHEN 'price' THEN 'Merch/Pricing' WHEN 'ebay_price' THEN 'Merch/Pricing' WHEN 'ads' THEN 'Merch/Pricing'
    WHEN 'ebay_ads' THEN 'Merch/Pricing' WHEN 'best_offer' THEN 'Merch/Pricing' WHEN 'bundle' THEN 'Merch/Pricing'
    WHEN 'promo' THEN 'Marketing'
    WHEN 'support' THEN 'Support'
    WHEN 'advisor' THEN 'Advisor' WHEN 'gates' THEN 'Advisor'
    WHEN 'health' THEN 'Pulse/Analytics' WHEN 'score' THEN 'Pulse/Analytics' WHEN 'learning' THEN 'Pulse/Analytics'
    WHEN 'settings' THEN 'Smojo' WHEN 'kill_switch' THEN 'Smojo' WHEN 'chat' THEN 'Smojo'
    ELSE 'Pulse/Analytics'
  END                       AS department,
  NULL::text                AS specialist,
  s.source, s.actor_raw, s.title_raw, s.detail_raw, s.rationale,
  s.before_data, s.after_data, s.decision_id, s.ref_id, s.link_url,
  s.is_noise, s.needs_attention, s.is_test
FROM src s
-- BODY-END
;

COMMENT ON VIEW public.v_brain_activity IS
  'KK Brain universal activity log (plan 56 phase 2). Read-only union of decisions, decision events, acts, seller offers, experiments, revive board and unlinked notifications. Department from plan 38 lever map; specialist reserved. No buyer identity. security_invoker; admin read via source RLS.';

REVOKE ALL ON TABLE public.v_brain_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_brain_activity TO authenticated;
GRANT SELECT ON TABLE public.v_brain_activity TO service_role;
