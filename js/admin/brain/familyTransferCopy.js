/**
 * KK Brain Activity — family transfer copy (plan brain/64-family-listing-learning phase 9).
 * Pure module: no DOM, no network. Turns a family-learning transfer (a proven pattern applied
 * to a sibling under a harm watch, or a weak observational prior that shaped a listing's own
 * experiment) into a plain "happened" line: teaching listing, family, lever, prior strength,
 * and the adapted before → after. Transfers stay on the auto path: no Approve, no Confirm.
 * Plan 63 bucket rules are unchanged (experiment / write rows are already "happened").
 */

const lc = (v) => String(v ?? "").trim().toLowerCase();
const obj = (v) => {
  if (v && typeof v === "object") return v;
  if (typeof v !== "string" || !/^\s*[[{]/.test(v)) return {};
  try { const o = JSON.parse(v); return o && typeof o === "object" ? o : {}; } catch { return {}; }
};
const str = (v) => (v === null || v === undefined || v === "" ? null : String(v));
const clip = (s, max = 90) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > max ? t.slice(0, max - 1) + "…" : t; };

const LEVER_WORDS = { title: "title", description: "description", photo: "photo", image: "photo", category: "category", specifics: "item specifics", aspects: "item specifics" };
const leverText = (l) => LEVER_WORDS[lc(l)] || lc(l) || "listing";
const familyText = (f) => String(f ?? "").replace(/[_:]+/g, " ").trim();

function pick(sources, keys) {
  for (const s of sources) for (const k of keys) { const v = str(s?.[k]); if (v) return v; }
  return null;
}

/**
 * Transfer info for an Activity row, or null when the row is not a family transfer.
 * Reads (first hit wins): row.family_transfer (brain_family_transfers shape), row.policy_flags,
 * row.experiment_data.policy_flags, before_data / after_data.
 */
export function familyTransferInfo(row) {
  if (!row) return null;
  const t = obj(row.family_transfer);
  const pf = obj(row.policy_flags);
  const xpf = obj(obj(row.experiment_data).policy_flags);
  const b = obj(row.before_data), a = obj(row.after_data);
  const src = [t, pf, xpf, a, b];
  const watch = [t, pf, xpf, a, b].some((s) => s.family_watch === true) || lc(t.prior_strength) === "target_keep";
  const weak = !watch && [pf, xpf, a, b].some((s) => lc(s.family_prior) === "weak") || lc(t.prior_strength) === "observational";
  if (!watch && !weak) return null;
  const family = pick(src, ["family_key", "family"]);
  if (!family) return null;
  const teacher = pick(src, ["teacher_sku", "family_teacher_sku", "source_sku"]);
  const lever = pick([t, row, pf, xpf], ["lever"]) || "title";
  const before = pick([t, b, a], ["before_text", "title", "old_title", "description", "text"]);
  const after = pick([t, a], ["after_text", "title", "new_title", "description", "text"]);
  return {
    strength: watch ? "keep" : "weak",
    teacher_sku: teacher, receiver_sku: str(row.sku) || pick([t], ["receiver_sku"]),
    family, lever: lc(lever), before, after,
  };
}

/** Happened-event title for a transfer row, else null. */
export function familyTransferTitle(row) {
  const x = familyTransferInfo(row);
  if (!x) return null;
  const on = x.receiver_sku ? " on " + x.receiver_sku : "";
  const from = x.teacher_sku ? " from " + x.teacher_sku : "";
  return x.strength === "keep"
    ? "Applied a proven " + leverText(x.lever) + " pattern" + from + on
    : "Started a " + leverText(x.lever) + " experiment" + on + " shaped by a family hint" + from;
}

/** Plain summary: family, lever, prior strength, adapted before → after. Never asks for a choice. */
export function familyTransferSummary(row) {
  const x = familyTransferInfo(row);
  if (!x) return null;
  const parts = [];
  parts.push("Family: " + familyText(x.family) + " · " + leverText(x.lever) + " · prior: " +
    (x.strength === "keep" ? "keep (proven on " + (x.teacher_sku || "a sibling") + ")" : "weak observational" + (x.teacher_sku ? " (from " + x.teacher_sku + ")" : "")) + ".");
  if (x.before || x.after) parts.push("Adapted: " + (x.before ? clip(x.before) : "—") + " → " + (x.after ? clip(x.after) : "—") + ".");
  parts.push(x.strength === "keep"
    ? "Harm watch is on: it rolls back on harm and demotes the pattern; nothing needed from you."
    : "It runs as this listing's own experiment and is kept or rolled back on results; nothing needed from you.");
  return parts.join(" ");
}
