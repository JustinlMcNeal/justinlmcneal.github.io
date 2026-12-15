/**
 * Crew tab automation catalog.
 * Documents jobs that run on a timer, loops that wait for Confirm, and planned
 * automations. Grouped by who handles the work now and which bot takes it later.
 * Read-only: this module never calls a marketplace or brain-safe-act.
 */

import { escHtml } from "./client.js";

/** @typedef {"running"|"confirm"|"off"|"planned"|"paused"|"building"} AutoStatus */

/**
 * @typedef {object} AutoItem
 * @property {string} name
 * @property {string} when
 * @property {string} does
 * @property {AutoStatus} status
 * @property {string} now
 * @property {string} later
 * @property {string} [plan]
 */

/**
 * @typedef {object} AutoGroup
 * @property {string} id
 * @property {string} title
 * @property {string} blurb
 * @property {AutoItem[]} items
 */

export const STATUS_LABEL = {
  running: "Running",
  confirm: "Waits for Confirm",
  off: "Off",
  planned: "Planned",
  paused: "Paused",
  building: "In progress",
};

const STATUS_CLASS = {
  running: "bg-emerald-100 text-emerald-900",
  confirm: "bg-amber-100 text-amber-900",
  off: "bg-gray-200 text-gray-800",
  planned: "bg-sky-100 text-sky-900",
  paused: "bg-orange-100 text-orange-900",
  building: "bg-violet-100 text-violet-900",
};

const SHARED_LATER =
  "Shared by Smojo and, later, KK Support, KK Listings/Merch, and KK Content/Marketing.";

/** Catalog checked against live cron.job on 2026-12-10 and the brain plans. */
export const AUTOMATION_GROUPS = [
  {
    id: "general",
    title: "General",
    blurb: "Shared inputs and shop jobs every department reads. Not owned by one specialist.",
    items: [
      {
        name: "Morning Pulse bell",
        when: "7:00 AM ET daily",
        does: "Builds today's admin bell from Pulse, including profit-drift checks. Sensors propose; they do not change listings.",
        status: "running",
        now: "Pulse/Analytics job. Smojo and every department read the bell.",
        later: SHARED_LATER,
        plan: "03, 25",
      },
      {
        name: "Pulse heartbeat",
        when: "8:00 AM ET daily",
        does: "Raises a health alert if the 7 AM bell build missed.",
        status: "running",
        now: "Pulse/Analytics job. Smojo sees the health row.",
        later: SHARED_LATER,
        plan: "09",
      },
      {
        name: "Nightly SKU scores",
        when: "2:00 AM ET daily",
        does: "Writes overall and per-platform SKU scores used by revive, restock, and listing work.",
        status: "running",
        now: "Pulse/Analytics job. Other departments read the scores.",
        later: SHARED_LATER,
        plan: "06",
      },
      {
        name: "Daily experiment review",
        when: "3:00 AM ET daily",
        does: "Judges open one-lever experiments. Auto-revert stays off.",
        status: "running",
        now: "Pulse/Analytics job. Results feed every lever owner.",
        later: SHARED_LATER,
        plan: "07",
      },
      {
        name: "eBay order sync",
        when: "Poll every 5 minutes, full reconcile every 2 hours",
        does: "Poll pulls eBay orders created or modified in the last 6 hours so new sales reach the qty sync within minutes; the 2-hour run reconciles 3 days plus older open orders. Locked against overlap and logged in ebay_sync_runs.",
        status: "running",
        now: "Shared shop sync.",
        later: SHARED_LATER,
        plan: "47",
      },
      {
        name: "eBay finance sync",
        when: "After order syncs, plus daily 06:20 UTC catch-up",
        does: "Runs after each successful 2-hour or manual order sync (30 days) and after a poll that changed an order when finance is over 30 minutes old; the daily catch-up pulls 90 days. Settles fees, label costs and refunds for profit views. A finance failure never undoes orders.",
        status: "running",
        now: "Shared shop sync.",
        later: SHARED_LATER,
        plan: "47",
      },
      {
        name: "Sale channel qty sync",
        when: "Every 2 minutes, drift scan every 15 minutes",
        does: "Automatically pushes current sellable quantity after a sale, a cancel, or drift. Lowers go first and are never capped; raises stay within caps.",
        status: "running",
        now: "Shared inventory sync. Inventory/Parcel reads the result.",
        later: SHARED_LATER,
        plan: "48",
      },
      {
        name: "Inventory issue snapshots",
        when: "Every 30 minutes",
        does: "Refreshes inventory issue snapshots for the admin inventory views.",
        status: "running",
        now: "Shared inventory read.",
        later: SHARED_LATER,
      },
      {
        name: "Analytics aggregate",
        when: "Daily, 3:20 AM ET",
        does: "Refreshes the 30-day analytics aggregate.",
        status: "running",
        now: "Shared analytics read.",
        later: SHARED_LATER,
      },
      {
        name: "Cron log cleanup",
        when: "Daily, 10:15 PM ET",
        does: "Deletes cron run details and HTTP responses older than 14 days.",
        status: "running",
        now: "Shared maintenance.",
        later: SHARED_LATER,
      },
      {
        name: "Analytics views",
        when: "On the existing Pulse store, after the flag is on",
        does: "One SQL read layer for velocity, profit, stock, and ads. No new cron.",
        status: "planned",
        now: "Not built. Pulse/Analytics will own the switch.",
        later: SHARED_LATER,
        plan: "26",
      },
      {
        name: "Policy guard",
        when: "Before a marketplace write",
        does: "Checks the channel policy pack before an act. Not on a timer.",
        status: "running",
        now: "Shared seatbelt. Smojo and every confirm path use it.",
        later: SHARED_LATER,
        plan: "27",
      },
    ],
  },
  {
    id: "smojo",
    title: "Smojo",
    blurb: "CEO routing, settings, and work that stays with Smojo even after specialists exist. Justin talks only through Smojo.",
    items: [
      {
        name: "Department routing",
        when: "When a request arrives",
        does: "Smojo routes each request to one department and follows that department's standing orders.",
        status: "running",
        now: "Smojo runs all seven departments. No specialist bots exist yet.",
        later: "Smojo stays CEO. Specialists report through Smojo.",
        plan: "38, 41",
      },
      {
        name: "Away mode and kill switch",
        when: "When Justin changes them",
        does: "Away mode pauses heavy work and refuses price and ads. The kill switch stops acts.",
        status: "running",
        now: "Smojo settings. Away mode is off unless Justin turns it on.",
        later: "Stays with Smojo.",
        plan: "09, 38",
      },
      {
        name: "Weekly eval rollup",
        when: "Weekly Smojo task, after plan 39",
        does: "Light decision-quality rollup and a preflight before a new act type can turn on.",
        status: "planned",
        now: "Not built.",
        later: "Stays with Smojo. Advisor reads the row.",
        plan: "39",
      },
    ],
  },
  {
    id: "pulse",
    title: "Pulse/Analytics",
    blurb: "Read-side Brain work. Stays with Smojo. No specialist is planned for this department.",
    items: [
      {
        name: "Pulse sensors",
        when: "With the 7 AM bell",
        does: "Looks for stock, listing health, ads, velocity, revive, and site signals, then writes bell rows.",
        status: "running",
        now: "Smojo, Pulse/Analytics standing order.",
        later: "Stays with Smojo.",
        plan: "02, 03",
      },
      {
        name: "Profit source audit feed",
        when: "With the 7 AM bell",
        does: "Drift check against Orders-page profit. No marketplace write.",
        status: "running",
        now: "Smojo, Pulse/Analytics.",
        later: "Stays with Smojo.",
        plan: "25",
      },
      {
        name: "Amazon sensors",
        when: "On the existing Pulse scan, after the profit gate",
        does: "Reads cached Amazon stock, listings, finance, orders, and traffic. Qty lowers still wait for Confirm.",
        status: "planned",
        now: "Amazon crons are paused. Plan 21 is not started.",
        later: "Stays with Smojo, Pulse/Analytics. Same department, Amazon pack.",
        plan: "21",
      },
    ],
  },
  {
    id: "listings",
    title: "Listings",
    blurb: "Titles, photos, listing health, revive, and new listings.",
    items: [
      {
        name: "Title and listing text",
        when: "Nightly at 4:00 AM ET (cron brain-listing-text-optimize-daily); manual preview and Confirm still work",
        does: "Settles closed text tests (restores a losing text, keeps a winner as champion), then drafts one title or description per single-SKU eBay listing and writes at most 3 a night after IP/VeRO, stuffing, promo, contact and accuracy checks. One forward revision per listing per 14 days; never do-not-list, site-only backorder or variation groups. Judged on settled profit.",
        status: "running",
        now: "Smojo, Listings. Automatic optimizer (plan 49) live since 2026-12-13 (cron brain-listing-text-optimize-daily); plan 14 Confirm path unchanged.",
        later: "KK Listings/Merch watches the health bell and trial results.",
        plan: "14, 49",
      },
      {
        name: "Revive and relist proposals",
        when: "When a SKU looks dead",
        does: "Nightly revive pass on 90-day-quiet eBay SKUs: starts the next fix through the title optimizer (plan 49) or the price, ads and Best Offer optimizer (plan 54) when its auto flag is on, else proposes it. Proposes an end only after an applied try. Ending a listing stays human.",
        status: "running",
        now: "Smojo, Listings. Runs inside brain-ebay-pulse evaluate (cron 111), cap 5 actions a night; frozen coins, do-not-list and backorder SKUs skipped.",
        later: "KK Listings/Merch watches revive bells and the health bell. End-listing stays with Justin.",
        plan: "08, 50",
      },
      {
        name: "Improved listing photos",
        when: "Nightly at 4:30 AM ET (cron brain-listing-photo-optimize-daily, armed in plan 51 phase 5); plan 29 preview, Confirm and Undo still work",
        does: "Settles closed photo tests (keeps a winner as champion, restores a loser), then makes ONE reorder, crop or brighten of the listing's own real photo on at most 3 single-SKU eBay listings a night (JPEG, live quantity from get_item) and copies the set to the KK site product. Real photos only, never generated; never frozen coins, do-not-list, backorder or variation groups. Judged on settled profit.",
        status: "building",
        now: "Smojo, Listings. Plan 51 code ready (brain-safe-act image_auto, brain-ebay-pulse listing_photo_optimize); flag image_optimize_ebay off until the phase 5 smoke.",
        later: "KK Listings/Merch watches the health bell and photo trial results.",
        plan: "29, 51",
      },
      {
        name: "Listing creation",
        when: "Automatic after Receive Inventory (worker every 10 minutes); manual draft and Confirm still work",
        does: "Lists each received SKU that has no eBay listing, once, as a complete draft published automatically (single or Color group). Incomplete, licensed-IP, do-not-list and backorder SKUs are held with a reason. Existing listings stay on qty sync.",
        status: "building",
        now: "Smojo, Listings. Automatic create after receive (plan 52) goes live after apply and the live proof; plan 28 Confirm path unchanged.",
        later: "KK Listings/Merch watches holds. Text, photo and price changes stay with their own plans.",
        plan: "52",
      },
      {
        name: "TikTok Shop listing sync",
        when: "After Amazon is stable and Justin says go",
        does: "Official-API listing sync. Do-not-list and site-only backorder stay off TikTok.",
        status: "planned",
        now: "Not started.",
        later: "KK Listings/Merch, same listings job on the TikTok pack.",
        plan: "23",
      },
    ],
  },
  {
    id: "merch",
    title: "Merch/Pricing",
    blurb: "Price, ads, Best Offer settings, bundles, and later seller-initiated offers.",
    items: [
      {
        name: "Price, ads, and Best Offer settings",
        when: "When proposed, then on Confirm",
        does: "Previews a price, ad rate, or Best Offer setting inside the profit floor. Confirm writes it.",
        status: "confirm",
        now: "Smojo, Merch/Pricing standing order.",
        later: "KK Listings/Merch. Price and ads still refuse while away mode is on.",
        plan: "16",
      },
      {
        name: "Price, ad rate, and Best Offer optimizer",
        when: "Daily at 6:15 AM ET (cron brain-price-offer-optimize-daily), once armed in plan 54 phase 7",
        does: "Settles closed price, ad and Best Offer tests (restores a loser, keeps a winner as champion), then changes one lever on one listing at a time: eBay price, ad rate, Best Offer settings, or the KK site price. At most 3 writes a night, never below the hard profit floor, price moves at most 10%, ad rate at most 10%, one change per lever per listing per 14 days. Skips do-not-list, backorder, protected coin promos and ads, and listings in a text test. Away mode skips price, ad and site price changes.",
        status: "running",
        now: "Smojo, Merch/Pricing. Live since 2026-12-13 (cron 118, brain-ebay-pulse price_offer_optimize, brain-safe-act price_auto_apply); eBay price, ads, Best Offer and site price flags on, Amazon off. Plan 16 Confirm path unchanged.",
        later: "KK Listings/Merch watches the health bell and trial results.",
        plan: "54",
      },
      {
        name: "Bundle pack listing create",
        when: "Daily at 5:30 AM ET (cron brain-bundle-listing-create-daily), once armed in plan 53 phase 5",
        does: "Turns a team mark or a passing profit check into a pack listing after the single is live: creates the missing pack product, one variant and virtual bundle rules, takes pack quantity only from channel sync, and publishes on eBay and the KK site without Confirm. At most 2 packs a night; price must beat the summed hard profit floor of the members. Never bundles frozen coins, locked packs, do-not-list, backorder or licensed items; real photos only; never ends a listing. A missing piece holds the pack with one bell a day.",
        status: "off",
        now: "Built in plan 53 phase 4 (brain-ebay-pulse bundle_listing_create, brain-safe-act bundle_create_auto). Not deployed or scheduled yet; flag bundle_listing_auto seeded false.",
        later: "KK Listings/Merch watches bundle_draft hold bells and the health bell.",
        plan: "53",
      },
      {
        name: "Bounded price auto",
        when: "Only after the trust milestone and an auto flag",
        does: "Would reprice without Confirm. The mode exists and refuses every call.",
        status: "off",
        now: "Off. Returns auto_not_configured. No schedule.",
        later: "KK Listings/Merch, only if the flag is turned on later.",
        plan: "16",
      },
      {
        name: "Bundles and buy-2 discounts",
        when: "When proposed, then on Confirm",
        does: "Detects bundle chances and pushes only after Confirm.",
        status: "confirm",
        now: "Smojo, Merch/Pricing standing order.",
        later: "KK Listings/Merch.",
        plan: "15",
      },
      {
        name: "Seller-initiated offers",
        when: "Every 15 minutes, once built",
        does: "Finds listings with interested buyers and sends an offer that still clears the soft profit floor. Confirm stays available when auto is off.",
        status: "planned",
        now: "Not started. Plan 42.",
        later: "KK Listings/Merch calls it. The tick itself stays a scheduled job, not a bot wake.",
        plan: "42",
      },
      {
        name: "Inbound Best Offer counters",
        when: "When a buyer offer arrives, after plan 43",
        does: "Counter or decline buyer Best Offers. Noted as a follow-on. The plan is not written yet.",
        status: "planned",
        now: "Not started.",
        later: "KK Listings/Merch.",
        plan: "43",
      },
      {
        name: "Cash-flow answers",
        when: "When asked",
        does: "Read-only runway and affordability answers. No spend.",
        status: "planned",
        now: "Not started.",
        later: "Stays a Smojo answer unless Listings/Merch is asked through Smojo.",
        plan: "37",
      },
    ],
  },
  {
    id: "inventory",
    title: "Inventory/Parcel",
    blurb: "Quantity, stock sync, restock proposals, and parcel receiving. No specialist is planned; Smojo keeps this department.",
    items: [
      {
        name: "eBay quantity lower",
        when: "Owner-initiated, on Confirm",
        does: "Owner-initiated lower-only eBay quantity fix. Confirm writes it. Undo is available. Automatic lowers run in Sale channel qty sync (plan 48).",
        status: "confirm",
        now: "Smojo, Inventory/Parcel standing order.",
        later: "Stays with Smojo. Light Confirm still works from the phone while away.",
        plan: "04",
      },
      {
        name: "Restock parcel proposal",
        when: "With the morning Pulse store",
        does: "Builds one parcel order-list proposal. It never places the order.",
        status: "running",
        now: "Smojo, Inventory/Parcel. Proposal only.",
        later: "Stays with Smojo.",
        plan: "13",
      },
      {
        name: "Returns restock digest",
        when: "Daily, 9:00 AM ET",
        does: "Sends the daily returns and restock digest.",
        status: "running",
        now: "Smojo, Inventory/Parcel reads it.",
        later: "Stays with Smojo.",
      },
      {
        name: "Quantity raise after restock",
        when: "After stock rises, automatic within caps",
        does: "Raises eBay quantity to current sellable automatically within the daily raise cap and kill switch (plan 48). Never do-not-list or site-only backorder. Confirm raise with undo stays (plan 30).",
        status: "running",
        now: "Smojo, Inventory/Parcel. Automatic via plan 48; Confirm raise via plan 30.",
        later: "Stays with Smojo, Inventory/Parcel.",
        plan: "30",
      },
      {
        name: "Parcel late scan",
        when: "After tracking is typed in",
        does: "Estimates door time and flags late parcels. Receiving stays a checklist. No supplier order.",
        status: "planned",
        now: "Not started.",
        later: "Stays with Smojo, Inventory/Parcel.",
        plan: "31",
      },
    ],
  },
  {
    id: "marketing",
    title: "Marketing",
    blurb: "Site promos, social posts, SMS checkers, and later creative. Content/Marketing is deferred.",
    items: [
      {
        name: "Scheduled social posts",
        when: "Every 5 minutes",
        does: "Publishes social posts that are already queued and due.",
        status: "running",
        now: "Smojo, Marketing standing order. Existing queued posts publish on the timer.",
        later: "KK Content/Marketing, after Amazon is back and social work is real. Brain posts still need approval.",
        plan: "22",
      },
      {
        name: "Social autopilot fill",
        when: "Daily, 9:00 PM ET",
        does: "Fills the social queue ahead when autopilot settings say the queue is short.",
        status: "running",
        now: "Smojo, Marketing.",
        later: "KK Content/Marketing.",
      },
      {
        name: "Social token refresh",
        when: "Daily, 10:00 PM ET",
        does: "Refreshes stored social tokens so scheduled posts can publish.",
        status: "running",
        now: "Shared with Marketing.",
        later: "KK Content/Marketing.",
      },
      {
        name: "Abandoned-cart SMS check",
        when: "Every 10 minutes",
        does: "Looks for abandoned carts and runs the SMS reminder sequence.",
        status: "running",
        now: "Smojo, Marketing. SMS is deprioritized in the fiscal notes and the job is still scheduled.",
        later: "KK Content/Marketing, if SMS is turned back into active work.",
      },
      {
        name: "SMS coupon reminder",
        when: "Hourly, at :30",
        does: "Sends coupon reminder texts that are due.",
        status: "running",
        now: "Smojo, Marketing.",
        later: "KK Content/Marketing.",
      },
      {
        name: "SMS welcome series",
        when: "Hourly, at :45",
        does: "Sends the welcome SMS series when a step is due.",
        status: "running",
        now: "Smojo, Marketing.",
        later: "KK Content/Marketing.",
      },
      {
        name: "Site fire sale and backorder flag",
        when: "When proposed, then on Confirm",
        does: "Creates a site-only fire sale or sets the site-only backorder flag after Confirm.",
        status: "confirm",
        now: "Smojo, Marketing / site pod.",
        later: "KK Content/Marketing proposes. Live site promos still need Justin's go.",
        plan: "17",
      },
      {
        name: "Site CTA rotation",
        when: "Proposal on the Pulse scan",
        does: "Proposes CTA copy. It does not publish a promo by itself.",
        status: "confirm",
        now: "Smojo, Marketing. Propose only.",
        later: "KK Content/Marketing.",
        plan: "17",
      },
      {
        name: "Approved social and creative drafts",
        when: "After the ~$200 profit gate",
        does: "Drafts posts that send people to the KK site. Each Brain post waits for approval before the scheduler can publish it.",
        status: "planned",
        now: "Not started.",
        later: "KK Content/Marketing.",
        plan: "22",
      },
      {
        name: "Seasonal tilt proposals",
        when: "When a season window is open",
        does: "Proposes themed parcel share, gift titles, bundles, and ad posture. It does not apply them.",
        status: "planned",
        now: "Not started.",
        later: "KK Content/Marketing proposes. Listings/Merch still owns the later apply path.",
        plan: "32",
      },
      {
        name: "Packing-insert and QR experiments",
        when: "When a test is proposed",
        does: "Proposes one insert or QR offer change. Justin still prints the insert.",
        status: "planned",
        now: "Not started.",
        later: "KK Content/Marketing.",
        plan: "34",
      },
    ],
  },
  {
    id: "support",
    title: "Support",
    blurb: "Buyer messages and reviews.",
    items: [
      {
        name: "Buyer reply drafts",
        when: "When a message is pasted or ingested",
        does: "Writes a draft and a support bell. Nothing sends until approval, and send stays off until messaging is allowed.",
        status: "confirm",
        now: "Smojo, Support standing order. Auto-send is off.",
        later: "KK Support. Routine replies may auto-send only when support send is allowed and support auto is on.",
        plan: "12, 41",
      },
      {
        name: "Support auto-send",
        when: "On routine messages, after promote",
        does: "Would send tracking and shipping replies. Unhappy buyers, disputes, refunds, and chargebacks escalate through Smojo.",
        status: "planned",
        now: "Not enabled. Plan 12 does not auto-send.",
        later: "KK Support.",
        plan: "41",
      },
      {
        name: "Low-rating quality ping",
        when: "When a low site rating lands",
        does: "Raises a propose-only quality bell and does not end a listing or write stock.",
        status: "planned",
        now: "Not started.",
        later: "KK Support reads reviews. Quality pings stay propose-only.",
        plan: "35",
      },
    ],
  },
  {
    id: "advisor",
    title: "Advisor",
    blurb: "Suggestions only. Stays with Smojo.",
    items: [
      {
        name: "Weekly Advisor digest",
        when: "Sunday 1:30 AM ET",
        does: "Smojo writes one suggestions digest for the bell. Skips when weekly usage is missing or at least 70%, and skips a quiet week.",
        status: "running",
        now: "Smojo, Advisor standing order. Windows task on this PC.",
        later: "Stays with Smojo.",
        plan: "18",
      },
    ],
  },
  {
    id: "paused",
    title: "Paused",
    blurb: "Known jobs that are not scheduled right now.",
    items: [
      {
        name: "Amazon order and finance sync",
        when: "Paused with Amazon SP-API",
        does: "Would sync Amazon orders and finances. No Amazon cron is scheduled.",
        status: "paused",
        now: "Paused. Resume is part of plan 21, after the profit gate and an owner go.",
        later: "Shared Amazon sync, then Pulse/Analytics reads the cache.",
        plan: "21",
      },
      {
        name: "Books and tax prompts",
        when: "When a mileage prompt is due, after plan 36",
        does: "Read-only books report and a phone mileage prompt. Not the profit gate number.",
        status: "planned",
        now: "Not started.",
        later: "Stays with Smojo.",
        plan: "36",
      },
    ],
  },
];

const FILTERS = [
  { id: "all", label: "All" },
  { id: "running", label: "Running" },
  { id: "confirm", label: "Confirm" },
  { id: "planned", label: "Planned" },
];

function itemHtml(item) {
  const chip = STATUS_CLASS[item.status] || STATUS_CLASS.off;
  return (
    '<li class="crew-auto-item" data-auto-status="' + escHtml(item.status) + '" title="' +
      escHtml(item.name + ". " + item.does + " Now: " + item.now + " Later: " + item.later) + '">' +
      '<div class="crew-auto-head">' +
        '<p class="crew-auto-name">' + escHtml(item.name) + "</p>" +
        '<span class="crew-auto-status shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ' + chip + '">' +
          escHtml(STATUS_LABEL[item.status] || item.status) +
        "</span>" +
      "</div>" +
      '<p class="crew-auto-when">' + escHtml(item.when) + "</p>" +
      '<p class="crew-auto-does">' + escHtml(item.does) + "</p>" +
      '<p class="crew-auto-owner"><span class="font-bold text-gray-800">Now:</span> ' + escHtml(item.now) +
        ' <span class="font-bold text-gray-800">Later:</span> ' + escHtml(item.later) + "</p>" +
      (item.plan ? '<p class="crew-auto-plan">Plan ' + escHtml(item.plan) + "</p>" : "") +
    "</li>"
  );
}

function groupHtml(group, open) {
  return (
    '<details class="rounded-xl border border-gray-200 bg-gray-50 p-2" data-auto-group="' + escHtml(group.id) + '"' +
      (open ? " open" : "") + ">" +
      '<summary class="cursor-pointer text-xs font-black text-gray-900">' +
        escHtml(group.title) +
        ' <span class="font-semibold text-gray-500">(' + group.items.length + ")</span>" +
      "</summary>" +
      '<p class="mt-1 text-[11px] leading-snug text-gray-500">' + escHtml(group.blurb) + "</p>" +
      '<ul class="mt-1.5 flex flex-col gap-1.5">' + group.items.map(itemHtml).join("") + "</ul>" +
    "</details>"
  );
}

export function automationsSectionHtml() {
  const filters = FILTERS.map((f, i) =>
    '<button type="button" data-auto-filter="' + escHtml(f.id) + '"' +
      ' class="min-h-[36px] rounded-full border-2 border-black px-3 text-[11px] font-extrabold uppercase tracking-wide ' +
      (i === 0 ? "bg-black text-white" : "bg-white text-black") + '">' +
      escHtml(f.label) +
    "</button>"
  ).join("");
  return (
    '<section id="crew-automations" class="w-full">' +
      '<div class="mb-2 flex flex-wrap items-end justify-between gap-2">' +
        "<div>" +
          '<h2 class="text-sm font-black text-gray-900">Automations</h2>' +
          '<p class="crew-auto-intro text-xs text-gray-500">What runs on its own, what waits for Confirm, and what is planned. Grouped by owner. General is shared by every bot.</p>' +
        "</div>" +
        '<div class="flex flex-wrap gap-2" role="group" aria-label="Filter automations">' + filters + "</div>" +
      "</div>" +
      '<div data-auto-list class="crew-auto-grid">' +
        AUTOMATION_GROUPS.map((g) => groupHtml(g, true)).join("") +
      "</div>" +
    "</section>"
  );
}

function matchesFilter(status, filter) {
  if (filter === "all") return true;
  if (filter === "planned") return status === "planned" || status === "building" || status === "off" || status === "paused";
  return status === filter;
}

export function wireAutomations(panel) {
  const root = panel?.querySelector("#crew-automations");
  if (!root) return;
  const list = root.querySelector("[data-auto-list]");
  const buttons = [...root.querySelectorAll("[data-auto-filter]")];
  const apply = (filter) => {
    for (const btn of buttons) {
      const on = btn.getAttribute("data-auto-filter") === filter;
      btn.classList.toggle("bg-black", on);
      btn.classList.toggle("text-white", on);
      btn.classList.toggle("bg-white", !on);
      btn.classList.toggle("text-black", !on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    if (!list) return;
    list.innerHTML = AUTOMATION_GROUPS.map((g) => {
      const items = g.items.filter((item) => matchesFilter(item.status, filter));
      if (!items.length) return "";
      return groupHtml({ ...g, items }, true);
    }).join("") || '<p class="text-sm text-gray-500">No automations in this filter.</p>';
  };
  for (const btn of buttons) {
    btn.addEventListener("click", () => apply(btn.getAttribute("data-auto-filter") || "all"));
  }
  apply("all");
}
