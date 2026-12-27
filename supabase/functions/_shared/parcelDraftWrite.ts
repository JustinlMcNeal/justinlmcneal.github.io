/**
 * Plan 73 draft writer. Builds the restock proposal, diffs it against
 * parcel_plan_items, and writes only when auto_draft_enabled AND acts_enabled
 * are true and the call is not dry. Never updates source = 'manual'.
 * No node: imports.
 */

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildRestockParcelProposal, type RestockLoaderResult } from "./parcelProposal.ts";
import {
  planDraftDiff,
  type DraftDiff,
  type PlanRow,
  type ProposalLine,
} from "./parcelDraftCore.ts";

export const PARCEL_DRAFT_MODE = "parcel_draft";

export type ParcelDraftResult = {
  ok: boolean;
  mode: "parcel_draft";
  dry_run: boolean;
  auto_draft_enabled: boolean;
  acts_enabled: boolean;
  written: number;
  would_write: number;
  diff: DraftDiff;
  proposal: RestockLoaderResult;
  notes: string[];
  error?: string;
};

const PLAN_COLS =
  "id, product_id, variant_label, source, status, owner_edited, dismissed_until, qty, unit_price_cny, unit_weight_g, seller_freight_cny, line_kind";

function looksMissing(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return /does not exist|schema cache|could not find/i.test(msg);
}

async function readFlag(sb: SupabaseClient): Promise<{ auto: boolean; acts: boolean; notes: string[] }> {
  const notes: string[] = [];
  let auto = false;
  let acts = false;
  try {
    const { data, error } = await sb.from("brain_parcel_draft_config").select("auto_draft_enabled").eq("id", 1).maybeSingle();
    if (error) throw error;
    auto = data?.auto_draft_enabled === true;
  } catch (e) {
    notes.push(looksMissing(e) ? "brain_parcel_draft_config missing; auto_draft_enabled treated as false" : "config unreadable; no write");
    auto = false;
  }
  try {
    const { data, error } = await sb.from("brain_settings").select("acts_enabled").eq("id", 1).maybeSingle();
    if (error) throw error;
    acts = data?.acts_enabled === true;
  } catch {
    notes.push("acts_enabled unreadable; no write");
    acts = false;
  }
  return { auto, acts, notes };
}

function proposalLines(built: RestockLoaderResult): ProposalLine[] {
  const lines: ProposalLine[] = [];
  const payload = built.item?.payload;
  for (const l of payload?.lines ?? []) {
    lines.push({
      product_id: l.product_id,
      code: l.code,
      name: l.name,
      title: l.name ?? l.code ?? "Crew restock",
      qty: l.qty,
      unit_price_cny: l.unit_price_cny,
      unit_weight_g: l.unit_weight_g,
      sell_price_usd: l.sell_price_usd,
      last_unit_price_cny: l.unit_price_cny,
      last_unit_weight_g: l.unit_weight_g,
      price_source: "parcel_history",
      weight_source: "parcel_history",
      line_kind: "restock",
    });
  }
  for (const n of built.meta.needs_data ?? []) {
    lines.push({
      product_id: n.product_id,
      code: n.code,
      name: n.name,
      qty: n.suggested_qty,
      needs_data: true,
      missing: n.missing,
      units_30d: n.units_30d,
      units_90d: n.units_90d,
      sellable: n.sellable,
      supplier_url: n.supplier_url,
    });
  }
  return lines;
}

export function bellCopy(diff: DraftDiff): { title: string; detail: string } {
  const added = diff.inserts.length;
  const need = diff.needsData.length;
  if (added > 0) {
    return {
      title: "Crew added " + added + " line" + (added === 1 ? "" : "s") + " to the next parcel",
      detail: (need ? need + " product" + (need === 1 ? "" : "s") + " need a ¥ price. " : "") + (diff.notes[0] ?? "Review Plan Next Parcel."),
    };
  }
  if (need > 0) {
    return {
      title: need + " product" + (need === 1 ? "" : "s") + " need a ¥ price",
      detail: "Open Plan Next Parcel and type a ¥ quote. Brain does not fetch 1688.",
    };
  }
  return { title: "Crew draft checked", detail: diff.notes[0] ?? "No plan-row changes." };
}

async function applyDiff(sb: SupabaseClient, diff: DraftDiff): Promise<number> {
  let written = 0;
  if (diff.inserts.length) {
    const { error } = await sb.from("parcel_plan_items").insert(diff.inserts);
    if (error) throw error;
    written += diff.inserts.length;
  }
  for (const u of diff.updates) {
    const { error } = await sb
      .from("parcel_plan_items")
      .update({
        qty: u.qty,
        unit_price_cny: u.unit_price_cny,
        unit_weight_g: u.unit_weight_g,
        price_source: u.price_source,
        weight_source: u.weight_source,
        brain_reason: u.brain_reason,
      })
      .eq("id", u.id)
      .eq("source", "brain")
      .eq("status", "planned")
      .eq("owner_edited", false);
    if (error) throw error;
    written += 1;
  }
  for (const r of diff.removes) {
    const { error } = await sb
      .from("parcel_plan_items")
      .update({ status: "removed" })
      .eq("id", r.id)
      .eq("source", "brain")
      .eq("status", "planned")
      .eq("owner_edited", false);
    if (error) throw error;
    written += 1;
  }
  return written;
}

export async function runParcelDraft(
  sb: SupabaseClient,
  opts: { dryRun: boolean; now?: Date },
): Promise<ParcelDraftResult> {
  const dryRun = opts.dryRun !== false;
  const proposal = await buildRestockParcelProposal(sb, { now: opts.now });
  const flags = await readFlag(sb);
  const notes = [...flags.notes, ...(proposal.meta.notes ?? [])];
  let planRows: PlanRow[] = [];
  try {
    const { data, error } = await sb.from("parcel_plan_items").select(PLAN_COLS).in("status", ["planned", "removed"]);
    if (error) throw error;
    planRows = (data ?? []) as PlanRow[];
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      mode: "parcel_draft",
      dry_run: dryRun,
      auto_draft_enabled: flags.auto,
      acts_enabled: flags.acts,
      written: 0,
      would_write: 0,
      diff: { inserts: [], updates: [], removes: [], needsData: [], notes },
      proposal,
      notes,
      error: "parcel_plan_items: " + msg,
    };
  }

  const diff = planDraftDiff(proposalLines(proposal), planRows, {}, opts.now ?? new Date());
  const would = diff.inserts.length + diff.updates.length + diff.removes.length;
  const canWrite = dryRun === false && flags.auto === true && flags.acts === true;
  let written = 0;
  if (canWrite && would > 0) {
    written = await applyDiff(sb, diff);
  } else if (!canWrite) {
    notes.push(dryRun ? "dry_run: zero writes" : "flag off or kill switch: zero writes");
  }

  if (proposal.item) {
    const copy = bellCopy(diff);
    proposal.item.title = copy.title;
    proposal.item.detail = copy.detail;
    if (proposal.item.payload) {
      (proposal.item.payload as { needs_data?: unknown }).needs_data = diff.needsData;
    }
  }

  return {
    ok: proposal.meta.status !== "error",
    mode: "parcel_draft",
    dry_run: dryRun,
    auto_draft_enabled: flags.auto,
    acts_enabled: flags.acts,
    written,
    would_write: would,
    diff,
    proposal,
    notes,
  };
}
