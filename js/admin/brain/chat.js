/**
 * Brain chat tab (brain/11-push-and-chat phase 8).
 * Short transcript + one input. POSTs { mode:"chat", message } to brain-ebay-pulse as the signed-in
 * admin (supabase-js functions.invoke attaches the session JWT) and renders the reply as plain text.
 * Read-only from the page: no act, marketplace, or send buttons. Proposals are filed server-side only
 * when the admin types propose:{...}; they land as "proposed" decisions for review.
 */

import { getSb, escHtml } from "./client.js";

const PULSE_FN = "brain-ebay-pulse";
const MAX_TURNS = 20;
const MAX_LEN = 2000;

/** Quick-reply chips (brain/38-crew-bots-and-mobile phase 10): one tap sends the text as a chat message. */
const QUICK_REPLIES = [
  { label: "Afford?", text: "afford" },
  { label: "What needs me", text: "what needs me" },
  { label: "Away", text: "away" },
];

const CHAT_ERRORS = {
  usage_heavy_paused: "Chat is paused to save usage (weekly usage unknown or at/over 70%). Update usage in the Usage tab to resume.",
  chat_requires_admin_jwt: "Sign in as an admin to use chat.",
  propose_title_required: "A proposal needs a title, like propose:{\"title\":\"...\"}.",
  chat_decision_failed: "Could not file that proposal. Nothing was changed.",
  chat_bell_failed: "Proposal filed, but the bell note failed.",
  unknown_mode: "Chat is not deployed yet.",
};

/** Plain words for a chat response. */
export function chatReplyText(res, status) {
  if (res && typeof res.reply === "string" && res.reply.trim()) {
    if (res.error === "usage_heavy_paused") return CHAT_ERRORS.usage_heavy_paused;
    return res.reply;
  }
  if (res && res.error && CHAT_ERRORS[res.error]) return CHAT_ERRORS[res.error];
  if (status === 401) return "Sign in as an admin first.";
  if (status === 403) return "Admins only.";
  if (status === 404) return "Chat is not deployed yet.";
  return "Chat is unavailable right now.";
}

/** POST one chat message. Returns { ok, text }. Never retries. */
export async function sendChat(message) {
  try {
    const sb = getSb();
    if (!sb?.functions) return { ok: false, text: "Chat is unavailable right now." };
    const { data, error } = await sb.functions.invoke(PULSE_FN, { body: { mode: "chat", message } });
    if (!error) {
      const res = data && typeof data === "object" ? data : null;
      return { ok: Boolean(res && res.ok !== false && !res.error), text: chatReplyText(res, 200) };
    }
    const ctx = error.context;
    let res = null;
    if (ctx && typeof ctx.json === "function") res = await ctx.json().catch(() => null);
    return { ok: false, text: chatReplyText(res, ctx?.status) };
  } catch (err) {
    console.debug("[brain] chat unavailable:", err);
    return { ok: false, text: "Chat is unavailable right now." };
  }
}

function bubble(turn) {
  const mine = turn.who === "me";
  return '<div class="flex ' + (mine ? "justify-end" : "justify-start") + '">' +
    '<div class="max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ' +
    (mine ? "bg-black text-white" : turn.ok === false ? "bg-amber-50 text-amber-900 border border-amber-200" : "bg-gray-100 text-gray-900") +
    '">' + escHtml(turn.text) + "</div></div>";
}

export async function mount(panel) {
  if (!panel) return;
  const turns = [];
  panel.innerHTML =
    '<div class="space-y-3">' +
    '<p class="text-xs text-gray-600">Ask about today\'s bell, decisions, acts, usage, push themes, scores, experiments, or revive. Read-only; nothing changes on any marketplace.</p>' +
    '<div data-chat-log class="max-h-[60vh] space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-3" aria-live="polite"></div>' +
    '<form data-chat-form class="flex gap-2">' +
    '<input data-chat-input type="text" maxlength="' + MAX_LEN + '" autocomplete="off" placeholder="Ask the Brain…" ' +
    'class="min-h-[44px] flex-1 rounded-lg border border-gray-300 px-3 text-sm" aria-label="Chat message">' +
    '<button data-chat-send type="submit" class="min-h-[44px] rounded-lg bg-black px-4 text-sm font-semibold text-white disabled:opacity-50">Send</button>' +
    "</form>" +
    '<div data-chat-chips class="flex flex-wrap gap-2" aria-label="Quick replies">' +
    QUICK_REPLIES.map((q) => '<button type="button" data-chat-chip="' + escHtml(q.text) + '" class="min-h-[44px] touch-manipulation rounded-full border border-gray-300 px-4 text-sm font-semibold text-gray-900 active:bg-gray-100">' + escHtml(q.label) + "</button>").join("") +
    "</div></div>";

  const log = panel.querySelector("[data-chat-log]");
  const form = panel.querySelector("[data-chat-form]");
  const input = panel.querySelector("[data-chat-input]");
  const btn = panel.querySelector("[data-chat-send]");

  const render = () => {
    log.innerHTML = turns.length
      ? turns.map(bubble).join("")
      : '<p class="text-xs text-gray-500">No messages yet. Try "today" or "usage".</p>';
    log.scrollTop = log.scrollHeight;
  };
  const push = (t) => { turns.push(t); while (turns.length > MAX_TURNS) turns.shift(); render(); };
  render();

  let busy = false;
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const message = String(input.value || "").trim().slice(0, MAX_LEN);
    if (!message || busy) return;
    busy = true; btn.disabled = true; input.value = "";
    push({ who: "me", text: message });
    push({ who: "brain", text: "Thinking…" });
    const res = await sendChat(message);
    turns.pop();
    push({ who: "brain", text: res.text, ok: res.ok });
    busy = false; btn.disabled = false; input.focus();
  });

  panel.querySelector("[data-chat-chips]")?.addEventListener("click", (ev) => {
    const chip = ev.target.closest("[data-chat-chip]");
    if (!chip || busy) return;
    input.value = chip.getAttribute("data-chat-chip") || "";
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.dispatchEvent(new Event("submit", { cancelable: true }));
  });
}
