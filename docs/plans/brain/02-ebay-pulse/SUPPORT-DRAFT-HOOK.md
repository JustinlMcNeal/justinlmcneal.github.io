# Support draft hook (phase 14)

**Rule:** Every buyer message → **draft** + notify Justin to approve. **Never** auto-send to the buyer. Full order PII OK per foundation lock.

## v1 path (documented)

| Step | Behavior |
|---|---|
| Detect | eBay Messages API **or** manual/admin paste into a future Brain inbox (not built yet) |
| Draft | Smojo/Support dept drafts chill-but-professional reply |
| Notify | Same channel as Pulse — email `mcneal.justin99@gmail.com` (later PWA push) |
| Approve | Justin sends from eBay (or future “approve” button) |

## Wire later

- Prefer eBay Sell Messaging / Notification API when usage allows
- Pulse assembler can include `theme: support` items when a message queue exists
- Until then: operator forwards message text → ask Smojo for draft → paste reply

## Do not

- Auto-reply to buyers
- Skip notify
