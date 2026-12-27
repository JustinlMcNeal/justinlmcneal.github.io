// KK Brain plan 73 — pure crew-draft merge rules.
// No I/O, no node:, no https:// imports. Node 24 runs this file directly.

export const DEFAULT_DRAFT_CFG = {
  dismiss_snooze_days: 14,
  quote_max_age_days: 180,
  cover_days: 45,
  hard_cap_grams: 8500,
  volume_factor: 1.25,
  fx_rate: 7.21,
  soft_cap_usd: 500,
} as const;

export type DraftCfg = {
  dismiss_snooze_days?: number;
  quote_max_age_days?: number;
  cover_days?: number;
  hard_cap_grams?: number;
  volume_factor?: number;
  fx_rate?: number;
  soft_cap_usd?: number | null;
};

export type PriceCandidate = {
  last_unit_price_cny?: number | null;
  owner_quote_cny?: number | null;
  owner_quote_at?: string | Date | null;
  unit_cost?: number | null;
};

export type WeightCandidate = {
  last_unit_weight_g?: number | null;
  import_unit_weight_g?: number | null;
  unit_weight_g?: number | null;
  weight_g?: number | null;
  product_weight_g?: number | null;
};

export type PriceResult =
  | { unit_price_cny: number; price_source: "parcel_history" | "owner_quote"; needs_data?: false }
  | { unit_price_cny: null; price_source: null; needs_data: true; reasons: string[] };

export type WeightResult =
  | { unit_weight_g: number; weight_source: "parcel_history" | "product"; needs_data?: false }
  | { unit_weight_g: null; weight_source: null; needs_data: true; reasons: string[] };

export type ProposalLine = {
  product_id: string;
  variant_label?: string | null;
  code?: string | null;
  name?: string | null;
  title?: string | null;
  qty: number;
  unit_price_cny?: number | null;
  unit_weight_g?: number | null;
  seller_freight_cny?: number | null;
  sell_price_usd?: number | null;
  supplier_url?: string | null;
  line_kind?: "restock" | "trial" | "manual" | null;
  price_source?: "parcel_history" | "owner_quote" | null;
  weight_source?: "parcel_history" | "product" | null;
  days_of_cover?: number | null;
  units_30d?: number | null;
  units_90d?: number | null;
  sellable?: number | null;
  inbound_units?: number | null;
  last_unit_price_cny?: number | null;
  owner_quote_cny?: number | null;
  owner_quote_at?: string | Date | null;
  last_unit_weight_g?: number | null;
  weight_g?: number | null;
  unit_cost?: number | null;
  needs_data?: boolean;
  missing?: string[];
};

export type PlanRow = {
  id: string;
  product_id?: string | null;
  variant_label?: string | null;
  source?: string | null;
  status?: string | null;
  owner_edited?: boolean | null;
  dismissed_until?: string | Date | null;
  qty?: number | null;
  unit_price_cny?: number | null;
  unit_weight_g?: number | null;
  seller_freight_cny?: number | null;
  line_kind?: string | null;
};

export type DraftInsert = {
  product_id: string;
  variant_label: string | null;
  title: string;
  qty: number;
  unit_price_cny: number;
  unit_weight_g: number;
  seller_freight_cny: number;
  target_price_usd: number | null;
  supplier_url: string | null;
  source: "brain";
  owner_edited: false;
  status: "planned";
  line_kind: "restock" | "trial";
  price_source: "parcel_history" | "owner_quote";
  weight_source: "parcel_history" | "product";
  brain_reason: Record<string, unknown>;
};

export type DraftUpdate = {
  id: string;
  qty: number;
  unit_price_cny: number;
  unit_weight_g: number;
  price_source: "parcel_history" | "owner_quote";
  weight_source: "parcel_history" | "product";
  brain_reason: Record<string, unknown>;
};

export type DraftRemove = { id: string };

export type NeedsDataRow = {
  product_id: string;
  variant_label: string | null;
  code: string | null;
  name: string | null;
  units_30d: number;
  units_90d: number;
  sellable: number;
  suggested_qty: number;
  missing: string[];
  supplier_url: string | null;
};

export type DraftDiff = {
  inserts: DraftInsert[];
  updates: DraftUpdate[];
  removes: DraftRemove[];
  needsData: NeedsDataRow[];
  notes: string[];
};

const DAY_MS = 86400000;

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const pos = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const toMs = (v: string | Date | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const ms = v instanceof Date ? v.getTime() : Date.parse(String(v));
  return Number.isFinite(ms) ? ms : null;
};
const keyOf = (productId: string | null | undefined, variant: string | null | undefined): string =>
  String(productId ?? "") + "::" + String(variant ?? "");

function cfgOf(cfg?: DraftCfg | null) {
  return {
    dismiss_snooze_days: pos(cfg?.dismiss_snooze_days) ?? DEFAULT_DRAFT_CFG.dismiss_snooze_days,
    quote_max_age_days: pos(cfg?.quote_max_age_days) ?? DEFAULT_DRAFT_CFG.quote_max_age_days,
    cover_days: pos(cfg?.cover_days) ?? DEFAULT_DRAFT_CFG.cover_days,
    hard_cap_grams: pos(cfg?.hard_cap_grams) ?? DEFAULT_DRAFT_CFG.hard_cap_grams,
    volume_factor: pos(cfg?.volume_factor) ?? DEFAULT_DRAFT_CFG.volume_factor,
    fx_rate: pos(cfg?.fx_rate) ?? DEFAULT_DRAFT_CFG.fx_rate,
    soft_cap_usd: cfg?.soft_cap_usd == null ? DEFAULT_DRAFT_CFG.soft_cap_usd : Math.max(0, num(cfg.soft_cap_usd)),
  };
}

/** README ¥ ladder. Never reads products.unit_cost. */
export function resolveUnitPrice(candidate: PriceCandidate | null | undefined, cfg: DraftCfg | null | undefined, now: Date | string | number): PriceResult {
  const c = cfgOf(cfg);
  const hist = pos(candidate?.last_unit_price_cny);
  if (hist !== null) return { unit_price_cny: hist, price_source: "parcel_history" };
  const quote = pos(candidate?.owner_quote_cny);
  const at = toMs(candidate?.owner_quote_at ?? null);
  const nowMs = now instanceof Date ? now.getTime() : typeof now === "number" ? now : Date.parse(String(now));
  if (quote !== null && at !== null && Number.isFinite(nowMs) && nowMs - at <= c.quote_max_age_days * DAY_MS && nowMs >= at) {
    return { unit_price_cny: quote, price_source: "owner_quote" };
  }
  return { unit_price_cny: null, price_source: null, needs_data: true, reasons: ["¥ price"] };
}

/** Last import line, else products.weight_g, else Needs data. */
export function resolveWeight(candidate: WeightCandidate | null | undefined): WeightResult {
  const last = pos(candidate?.last_unit_weight_g) ?? pos(candidate?.import_unit_weight_g);
  if (last !== null) return { unit_weight_g: last, weight_source: "parcel_history" };
  const product = pos(candidate?.weight_g) ?? pos(candidate?.product_weight_g) ?? pos(candidate?.unit_weight_g);
  if (product !== null) return { unit_weight_g: product, weight_source: "product" };
  return { unit_weight_g: null, weight_source: null, needs_data: true, reasons: ["weight"] };
}

function isManual(row: PlanRow): boolean {
  return String(row.source ?? "manual") !== "brain";
}
function isOwnerEditedCrew(row: PlanRow): boolean {
  return String(row.source) === "brain" && row.owner_edited === true;
}
function isUntouchedCrew(row: PlanRow): boolean {
  return String(row.source) === "brain" && String(row.status ?? "planned") === "planned" && row.owner_edited !== true;
}
function isJustinLocked(row: PlanRow): boolean {
  return String(row.status ?? "planned") === "planned" && (isManual(row) || isOwnerEditedCrew(row));
}

function gramsOf(rows: { qty?: number | null; unit_weight_g?: number | null }[]): number {
  return rows.reduce((s, r) => s + num(r.qty) * num(r.unit_weight_g), 0);
}
function cashUsdOf(rows: { qty?: number | null; unit_price_cny?: number | null; seller_freight_cny?: number | null }[], fx: number): number {
  const cny = rows.reduce((s, r) => s + num(r.unit_price_cny) * num(r.qty) + num(r.seller_freight_cny), 0);
  return fx > 0 ? cny / fx : 0;
}

function dismissedBlocks(row: PlanRow | undefined, line: ProposalLine, cfg: ReturnType<typeof cfgOf>, nowMs: number): boolean {
  if (!row) return false;
  const until = toMs(row.dismissed_until ?? null);
  if (until === null || until <= nowMs) return false;
  const cover = num(line.days_of_cover);
  const half = cfg.cover_days / 2;
  if (cover > 0 && cover < half) return false;
  return true;
}

/**
 * Diff the crew proposal against current plan rows.
 * Only source=brain, status=planned, owner_edited=false rows change.
 */
export function planDraftDiff(
  proposalLines: ProposalLine[] | null | undefined,
  planRows: PlanRow[] | null | undefined,
  cfg: DraftCfg | null | undefined,
  now: Date | string | number,
): DraftDiff {
  const c = cfgOf(cfg);
  const nowMs = now instanceof Date ? now.getTime() : typeof now === "number" ? now : Date.parse(String(now));
  const rows = Array.isArray(planRows) ? planRows : [];
  const lines = Array.isArray(proposalLines) ? proposalLines : [];
  const notes: string[] = [];
  const needsData: NeedsDataRow[] = [];
  const inserts: DraftInsert[] = [];
  const updates: DraftUpdate[] = [];
  const removes: DraftRemove[] = [];

  const planned = rows.filter((r) => String(r.status ?? "planned") === "planned");
  const justin = planned.filter(isJustinLocked);
  const justinGrams = gramsOf(justin);
  const justinCharged = justinGrams * c.volume_factor;
  const justinCash = cashUsdOf(justin, c.fx_rate);
  const justinFillsCap = justinGrams >= c.hard_cap_grams || justinCharged >= c.hard_cap_grams || justinCash >= c.soft_cap_usd;
  if (justinFillsCap) notes.push("Justin's planned rows already fill the parcel cap; crew adds nothing.");

  const byKey = new Map<string, PlanRow[]>();
  for (const r of rows) {
    if (!r.product_id) continue;
    const k = keyOf(r.product_id, r.variant_label);
    const list = byKey.get(k) ?? [];
    list.push(r);
    byKey.set(k, list);
  }

  const proposedKeys = new Set<string>();
  let crewGrams = 0;
  let crewCash = 0;

  for (const line of lines) {
    if (!line?.product_id) continue;
    const price = line.unit_price_cny != null && pos(line.unit_price_cny) !== null && line.price_source
      ? { unit_price_cny: pos(line.unit_price_cny) as number, price_source: line.price_source }
      : resolveUnitPrice(line, c, nowMs);
    const weight = line.unit_weight_g != null && pos(line.unit_weight_g) !== null && line.weight_source
      ? { unit_weight_g: pos(line.unit_weight_g) as number, weight_source: line.weight_source }
      : resolveWeight(line);
    const missing: string[] = [];
    if ("needs_data" in price && price.needs_data) missing.push(...price.reasons);
    if ("needs_data" in weight && weight.needs_data) missing.push(...weight.reasons);
    if (missing.length || line.needs_data) {
      needsData.push({
        product_id: line.product_id,
        variant_label: line.variant_label ?? null,
        code: line.code ?? null,
        name: line.name ?? line.title ?? null,
        units_30d: num(line.units_30d),
        units_90d: num(line.units_90d),
        sellable: num(line.sellable),
        suggested_qty: Math.max(0, Math.round(num(line.qty))),
        missing: missing.length ? missing : (line.missing ?? ["data"]),
        supplier_url: line.supplier_url ?? null,
      });
      continue;
    }

    const k = keyOf(line.product_id, line.variant_label);
    proposedKeys.add(k);
    const group = byKey.get(k) ?? [];
    const dismissed = group.find((r) => String(r.source) === "brain" && String(r.status) === "removed" && r.dismissed_until);
    if (dismissedBlocks(dismissed, line, c, nowMs)) {
      notes.push("Dismissed " + (line.code ?? line.product_id) + " stays snoozed.");
      continue;
    }
    if (group.some((r) => String(r.status ?? "planned") === "planned" && isManual(r))) continue;
    const edited = group.find((r) => String(r.status ?? "planned") === "planned" && isOwnerEditedCrew(r));
    if (edited) continue;

    const qty = Math.max(1, Math.round(num(line.qty)));
    const unitPrice = (price as { unit_price_cny: number }).unit_price_cny;
    const unitWeight = (weight as { unit_weight_g: number }).unit_weight_g;
    const priceSource = (price as { price_source: "parcel_history" | "owner_quote" }).price_source;
    const weightSource = (weight as { weight_source: "parcel_history" | "product" }).weight_source;
    const reason = {
      days_of_cover: line.days_of_cover ?? null,
      units_30d: line.units_30d ?? null,
      units_90d: line.units_90d ?? null,
      sellable: line.sellable ?? null,
      inbound_units: line.inbound_units ?? null,
    };

    const existing = group.find(isUntouchedCrew);
    const nextGrams = justinGrams + crewGrams + qty * unitWeight;
    const nextCharged = nextGrams * c.volume_factor;
    const nextCash = justinCash + crewCash + (unitPrice * qty) / c.fx_rate;
    if (justinFillsCap || nextGrams > c.hard_cap_grams || nextCharged > c.hard_cap_grams || nextCash > c.soft_cap_usd) {
      notes.push("Skipped " + (line.code ?? line.product_id) + " — parcel cap.");
      continue;
    }

    if (existing) {
      const same = num(existing.qty) === qty
        && num(existing.unit_price_cny) === unitPrice
        && num(existing.unit_weight_g) === unitWeight;
      if (!same) {
        updates.push({
          id: existing.id,
          qty,
          unit_price_cny: unitPrice,
          unit_weight_g: unitWeight,
          price_source: priceSource,
          weight_source: weightSource,
          brain_reason: reason,
        });
      }
      crewGrams += qty * unitWeight;
      crewCash += (unitPrice * qty) / c.fx_rate;
      continue;
    }

    inserts.push({
      product_id: line.product_id,
      variant_label: line.variant_label ?? null,
      title: String(line.title ?? line.name ?? line.code ?? "Crew restock"),
      qty,
      unit_price_cny: unitPrice,
      unit_weight_g: unitWeight,
      seller_freight_cny: num(line.seller_freight_cny),
      target_price_usd: pos(line.sell_price_usd),
      supplier_url: line.supplier_url ?? null,
      source: "brain",
      owner_edited: false,
      status: "planned",
      line_kind: line.line_kind === "trial" ? "trial" : "restock",
      price_source: priceSource,
      weight_source: weightSource,
      brain_reason: reason,
    });
    crewGrams += qty * unitWeight;
    crewCash += (unitPrice * qty) / c.fx_rate;
  }

  for (const row of planned.filter(isUntouchedCrew)) {
    const k = keyOf(row.product_id, row.variant_label);
    if (!proposedKeys.has(k)) removes.push({ id: row.id });
  }

  return { inserts, updates, removes, needsData, notes };
}
