/**
 * Brain policy paste form (brain/27-policy-guard phase 8).
 * Phone-first: one column, 16px text, one submit. Posts brain-safe-act { mode: "policy_paste" }
 * through the shared admin client (admin JWT). The server writes one proposed decision (lever policy)
 * and one policy_warning bell. No marketplace call from here; never touches the kill switch.
 * No hover-only controls. Every server string is escaped before it touches innerHTML.
 */

import { escHtml, invokeSafeAct } from "./client.js";

const MODE = "policy_paste";
const MAX_TEXT = 4000; // mirrors POLICY_PASTE_MAX_CHARS in _shared/brainPolicy.ts
const CHANNELS = ["ebay", "amazon", "site", "tiktok", "any"];
const MOUNT_SELECTOR = "[data-policy-mount]";

const INPUT_CLASS = "w-full rounded-xl border border-gray-300 p-3 text-base";
const LABEL_CLASS = "block text-base font-bold mb-1";

const PASTE_ERRORS = {
  paste_text_required: "Paste the policy notice text first.",
  paste_too_long: "That paste is over " + MAX_TEXT + " characters. Trim it and try again.",
  invalid_channel: "Pick a channel from the list.",
};

/** Build the body for brain-safe-act. Returns { ok, body } or { ok:false, message }. */
export function buildPasteBody(fields) {
  const text = String(fields?.text ?? "").trim();
  if (!text) return { ok: false, message: PASTE_ERRORS.paste_text_required };
  if (text.length > MAX_TEXT) return { ok: false, message: PASTE_ERRORS.paste_too_long };
  const channel = String(fields?.channel ?? "ebay").trim().toLowerCase();
  if (!CHANNELS.includes(channel)) return { ok: false, message: PASTE_ERRORS.invalid_channel };
  const body = { mode: MODE, text, channel };
  if (fields?.is_test === true) body.is_test = true;
  const sku = String(fields?.sku ?? "").trim();
  if (sku) body.sku = sku.slice(0, 64);
  const url = String(fields?.source_url ?? "").trim();
  if (/^https?:\/\//i.test(url)) body.source_url = url.slice(0, 500);
  return { ok: true, body };
}

function formHtml() {
  const opts = CHANNELS.map((c) => '<option value="' + c + '">' + c + "</option>").join("");
  return (
    '<form data-policy-form class="flex flex-col gap-4 text-base" novalidate>' +
      '<div><label for="policyText" class="' + LABEL_CLASS + '">Policy notice</label>' +
      '<textarea id="policyText" name="text" rows="6" maxlength="' + MAX_TEXT + '" required class="' + INPUT_CLASS + '" placeholder="Paste the notice text here"></textarea></div>' +
      '<div><label for="policyChannel" class="' + LABEL_CLASS + '">Channel</label>' +
      '<select id="policyChannel" name="channel" class="' + INPUT_CLASS + '">' + opts + "</select></div>" +
      '<div><label for="policySku" class="' + LABEL_CLASS + '">SKU (optional)</label>' +
      '<input id="policySku" name="sku" type="text" maxlength="64" autocomplete="off" class="' + INPUT_CLASS + '"></div>' +
      '<div><label for="policyUrl" class="' + LABEL_CLASS + '">Source link (optional)</label>' +
      '<input id="policyUrl" name="source_url" type="url" maxlength="500" inputmode="url" class="' + INPUT_CLASS + '"></div>' +
      '<label for="policyIsTest" class="flex items-center gap-3 text-base font-bold"><input id="policyIsTest" name="is_test" type="checkbox" checked class="h-6 w-6 rounded border-gray-300">This is a test</label>' +
      '<button type="submit" data-policy-submit class="w-full rounded-xl bg-black text-white font-bold text-base py-3">Save policy notice</button>' +
      '<p data-policy-status role="status" aria-live="polite" class="text-base text-gray-700"></p>' +
    "</form>"
  );
}

function setStatus(form, msg, isError) {
  const el = form.querySelector("[data-policy-status]");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("text-red-700", Boolean(isError));
  el.classList.toggle("text-gray-700", !isError);
}

async function onSubmit(ev) {
  ev.preventDefault();
  const form = ev.currentTarget;
  const btn = form.querySelector("[data-policy-submit]");
  const fd = new FormData(form);
  const built = buildPasteBody({
    text: fd.get("text"), channel: fd.get("channel"), sku: fd.get("sku"), source_url: fd.get("source_url"),
    is_test: Boolean(form.querySelector("#policyIsTest")?.checked),
  });
  if (!built.ok) return setStatus(form, built.message, true);
  if (btn) btn.disabled = true;
  setStatus(form, "Saving...", false);
  const res = await invokeSafeAct(built.body);
  if (btn) btn.disabled = false;
  if (res.ok) {
    const fresh = res.data && res.data.bell_created === false ? " (already on the bell)" : "";
    setStatus(form, "Saved. A policy warning is on the bell" + fresh + ". Nothing was frozen.", false);
    form.reset();
    return;
  }
  const code = res.data && res.data.error;
  setStatus(form, PASTE_ERRORS[code] || res.message, true);
}

/** Render the form into the mount. Safe to call more than once. */
export function mount(root = document.querySelector(MOUNT_SELECTOR)) {
  if (!root || root.dataset.policyMounted === "1") return;
  root.dataset.policyMounted = "1";
  root.innerHTML = formHtml();
  const form = root.querySelector("[data-policy-form]");
  if (form) form.addEventListener("submit", onSubmit);
}

/** Exported for the status line only; keeps server text escaped if shown as HTML. */
export function safeText(s) {
  return escHtml(s);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => mount());
  else mount();
}
