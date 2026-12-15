// KK Brain plan 32 phase 6 -- season proposal payloads (pure: no network, no runtime globals, no URL or node imports).
// Builds bell/decision payloads only. It never applies a title, ad, bundle, promotion, or order,
// never calls an act function, and never inserts brain_experiments. Every payload's lever is "season".
// Season windows come from brain_seasons rows via brainSeason.ts; no experiment length lives here.

import { seasonState, clampShare, postSeasonEnd, type SeasonRow, type SeasonState } from "./brainSeason.ts";
import { evaluateRules } from "./brainPolicy.ts";
import { findDenyPhrase } from "./brainListingGuard.ts";

export const SEASON_LEVER = "season";
export const SEASON_THEMES = ["season_parcel", "season_tilt", "season_stop"] as const;
export type SeasonTheme = (typeof SEASON_THEMES)[number];
export type SeasonKind = "parcel_share" | "title_bundle" | "ad_posture" | "site_fire_sale" | "stop_restock";

/** Which downstream plan confirms each kind (proposals only; those plans apply). */
export const KIND_TARGET_PLANS: Record<SeasonKind, number[]> = {
  parcel_share: [13],
  title_bundle: [14, 15],
  ad_posture: [16],
  site_fire_sale: [17],
  stop_restock: [13],
};

/** Brand / trademark words a season proposal must not carry (plus the listing guard deny list). */
export const BRAND_TERMS = [
  "nike", "adidas", "disney", "marvel", "pokemon", "sanrio", "hello kitty", "stanley", "lululemon",
  "north face", "carhartt", "supreme", "gucci", "louis vuitton", "coca cola", "starbucks", "barbie",
  "lego", "harry potter", "star wars", "nfl", "nba", "mlb", "trader joe", "yeti", "crocs",
] as const;

/** Medical / health claims. */
export const MEDICAL_PATTERNS: RegExp[] = [
  /\bcures?\b/i, /\bheals?\b/i, /\bhealing\b/i, /\btreat(s|ment)?\b/i, /\btherap(y|eutic)\b/i,
  /\bmedical(\s+grade)?\b/i, /\bfda\b/i, /\bclinically\b/i, /\bprevents?\s+(illness|disease|colds?|flu)\b/i,
  /\bpain\s+relief\b/i, /\brelieves?\b/i, /\banxiety\b/i, /\barthritis\b/i, /\bimmune\b/i, /\bdiagnos/i,
];

/** Off-platform contact or payment. */
export const OFF_PLATFORM_PATTERNS: RegExp[] = [
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
  /\b(https?:\/\/|www\.)\S+/i,
  /\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/,
  /\b(dm|text|call|email|message)\s+me\b/i,
  /\b(venmo|cash\s?app|zelle|paypal\.me|whatsapp|telegram|instagram|facebook|snapchat)\b/i,
  /\b(off|outside)\s+(of\s+)?(ebay|amazon)\b/i,
  /\bbuy\s+direct\b/i,
];

export type RefusalCheck = { ok: true } | { ok: false; reason: string };

// deno-lint-ignore no-explicit-any
export type PolicyRuleLike = any;

/** Refuse brand, medical, or off-platform wording. Optional plan 27 rule rows are evaluated too (block refuses). */
export function checkSeasonText(text: unknown, opts: { policyRules?: PolicyRuleLike[] | null; channel?: string } = {}): RefusalCheck {
  const s = String(text ?? "");
  if (!s.trim()) return { ok: true };
  const deny = findDenyPhrase(s);
  if (deny) return { ok: false, reason: "brand:" + deny };
  const low = s.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  for (const b of BRAND_TERMS) {
    if ((" " + low + " ").includes(" " + b + " ")) return { ok: false, reason: "brand:" + b };
  }
  for (const re of MEDICAL_PATTERNS) {
    const m = s.match(re);
    if (m) return { ok: false, reason: "medical:" + m[0].toLowerCase() };
  }
  for (const re of OFF_PLATFORM_PATTERNS) {
    const m = s.match(re);
    if (m) return { ok: false, reason: "off_platform:" + m[0].toLowerCase() };
  }
  if (opts.policyRules && opts.policyRules.length) {
    const r = evaluateRules(opts.policyRules, opts.channel ?? "ebay", s);
    if (r.blocks.length) return { ok: false, reason: "policy:" + r.blocks[0].rule_id };
  }
  return { ok: true };
}

export type SeasonSku = { product_id?: string | null; code?: string | null; ebay_do_not_list?: boolean | null };

/** Fail closed: only SKUs with ebay_do_not_list === false may appear in an eBay-facing proposal. */
export function ebaySafeSkus(skus: SeasonSku[] | null | undefined): SeasonSku[] {
  return (skus ?? []).filter((x) => x && x.ebay_do_not_list === false && !findDenyPhrase(x.code ?? ""));
}

export type SeasonDecision = {
  lever: "season";
  status: "proposed";
  theme: SeasonTheme;
  kind: SeasonKind;
  season_slug: string;
  summary: string;
  payload: Record<string, unknown>;
};

export type SeasonProposal = {
  theme: SeasonTheme;
  kind: SeasonKind;
  lever: "season";
  season_slug: string;
  et_date: string;
  state: "in_lead" | "in_window" | "post_season";
  title: string;
  body: string;
  target_plans: number[];
  dedupe_key: string;
  decision: SeasonDecision;
  apply: false;
};

export type BuildResult = { ok: true; proposal: SeasonProposal } | { ok: false; reason: string };

export function seasonDedupeKey(theme: SeasonTheme, slug: string, etDate: string, kind: SeasonKind): string {
  return ["season", theme, slug, kind, String(etDate).slice(0, 10)].join(":");
}

function label(row: SeasonRow): string {
  return String(row.name || row.slug || "season").replace(/_/g, " ");
}

function stateName(st: SeasonState): "in_lead" | "in_window" | "post_season" | null {
  return st.in_window ? "in_window" : st.in_lead ? "in_lead" : st.post_season ? "post_season" : null;
}

function make(
  theme: SeasonTheme, kind: SeasonKind, row: SeasonRow, etDate: string, st: SeasonState,
  title: string, body: string, extra: Record<string, unknown>, opts: { policyRules?: PolicyRuleLike[] | null; channel?: string },
): BuildResult {
  const state = stateName(st);
  if (!state) return { ok: false, reason: "season_not_open" };
  const chk = checkSeasonText(title + "\n" + body, opts);
  if (!chk.ok) return chk;
  const payload = { season_slug: row.slug, state, kind, themed_share_pct: st.themed_share_pct, ...extra };
  const proposal: SeasonProposal = {
    theme, kind, lever: SEASON_LEVER, season_slug: row.slug, et_date: etDate, state, title, body,
    target_plans: KIND_TARGET_PLANS[kind].slice(),
    dedupe_key: seasonDedupeKey(theme, row.slug, etDate, kind),
    decision: { lever: SEASON_LEVER, status: "proposed", theme, kind, season_slug: row.slug, summary: title, payload },
    apply: false,
  };
  return { ok: true, proposal };
}

export type ProposalOpts = { policyRules?: PolicyRuleLike[] | null };

/** season_parcel: themed share for the next parcel while in_lead or in_window (plan 13 confirms). */
export function buildSeasonParcel(row: SeasonRow, today: string, opts: ProposalOpts & { tagCount?: number } = {}): BuildResult {
  const st = seasonState(row, today);
  if (!st.in_lead && !st.in_window) return { ok: false, reason: "not_in_lead_or_window" };
  const share = clampShare(row.themed_share_pct);
  const title = "Parcel: " + share + "% " + label(row) + " items";
  const body = "Next parcel: about " + share + "% themed " + label(row) + " SKUs (" + (st.in_window ? "in season" : "lead time") +
    "). Proposal only; confirm in the parcel plan.";
  return make("season_parcel", "parcel_share", row, today, st, title, body, { tag_count: opts.tagCount ?? null }, { ...opts, channel: "site" });
}

/** season_tilt title/bundle text for plans 14 and 15. eBay-facing: do-not-list SKUs are dropped. */
export function buildSeasonTilt(
  row: SeasonRow, today: string,
  input: { titleText?: string | null; bundleText?: string | null; skus?: SeasonSku[] | null } = {}, opts: ProposalOpts = {},
): BuildResult {
  const st = seasonState(row, today);
  if (!st.in_lead && !st.in_window) return { ok: false, reason: "not_in_lead_or_window" };
  const skus = ebaySafeSkus(input.skus);
  if (input.skus && input.skus.length && !skus.length) return { ok: false, reason: "no_ebay_safe_skus" };
  const titleText = String(input.titleText ?? "").trim() || (label(row) + " gift");
  const bundleText = String(input.bundleText ?? "").trim() || (label(row) + " gift bundle");
  const title = "Season tilt: " + label(row) + " titles and bundles";
  const body = "Title idea: " + titleText + ". Bundle idea: " + bundleText + ". Propose only; plans 14 and 15 confirm.";
  return make("season_tilt", "title_bundle", row, today, st, title, body,
    { title_text: titleText, bundle_text: bundleText, skus: skus.map((x) => x.code ?? x.product_id ?? null) }, { ...opts, channel: "ebay" });
}

/** Ad posture text for plan 16 (theme season_tilt). No ad change happens here. */
export function buildSeasonAdPosture(row: SeasonRow, today: string, input: { postureText?: string | null } = {}, opts: ProposalOpts = {}): BuildResult {
  const st = seasonState(row, today);
  if (!st.in_lead && !st.in_window) return { ok: false, reason: "not_in_lead_or_window" };
  const posture = String(input.postureText ?? "").trim() ||
    (st.in_window ? "Hold or raise ad rate on " + label(row) + " SKUs while in season" : "Start light ads on " + label(row) + " SKUs in lead time");
  const title = "Ad posture: " + label(row);
  const body = posture + ". Propose only; plan 16 confirms.";
  return make("season_tilt", "ad_posture", row, today, st, title, body, { posture_text: posture }, { ...opts, channel: "ebay" });
}

/** season_stop: post-season fire-sale note (plan 17, site) and stop-restock note (plan 13). */
export function buildSeasonStop(row: SeasonRow, today: string, opts: ProposalOpts = {}): BuildResult[] {
  const st = seasonState(row, today);
  if (!st.post_season) return [{ ok: false, reason: "not_post_season" }];
  const until = postSeasonEnd(row);
  const fire = make("season_stop", "site_fire_sale", row, today, st,
    "Post-season: " + label(row) + " site clearance",
    "Season ended. Consider a KK site clearance note for leftover " + label(row) + " stock until " + until + ". Propose only; plan 17 confirms.",
    { post_season_until: until }, { ...opts, channel: "site" });
  const stop = make("season_stop", "stop_restock", row, today, st,
    "Post-season: stop restocking " + label(row),
    "Do not reorder " + label(row) + " items until next season. Propose only; plan 13 confirms.",
    { post_season_until: until }, { ...opts, channel: "site" });
  return [fire, stop];
}

/** All proposals for the rows open on a date. Refused builds are returned separately. */
export function buildSeasonProposals(
  rows: SeasonRow[], today: string,
  input: { skusBySlug?: Record<string, SeasonSku[]>; textBySlug?: Record<string, { titleText?: string; bundleText?: string; postureText?: string }> } = {},
  opts: ProposalOpts = {},
): { proposals: SeasonProposal[]; refused: { slug: string; reason: string }[] } {
  const proposals: SeasonProposal[] = [];
  const refused: { slug: string; reason: string }[] = [];
  const push = (slug: string, r: BuildResult) => (r.ok ? proposals.push(r.proposal) : refused.push({ slug, reason: r.reason }));
  for (const row of rows ?? []) {
    const st = seasonState(row, today);
    const txt = input.textBySlug?.[row.slug] ?? {};
    if (st.in_lead || st.in_window) {
      push(row.slug, buildSeasonParcel(row, today, { ...opts, tagCount: input.skusBySlug?.[row.slug]?.length ?? undefined }));
      push(row.slug, buildSeasonTilt(row, today, { titleText: txt.titleText, bundleText: txt.bundleText, skus: input.skusBySlug?.[row.slug] }, opts));
      push(row.slug, buildSeasonAdPosture(row, today, { postureText: txt.postureText }, opts));
    } else if (st.post_season) {
      for (const r of buildSeasonStop(row, today, opts)) push(row.slug, r);
    }
  }
  return { proposals, refused };
}
