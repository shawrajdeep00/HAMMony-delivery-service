# HAMMony architecture

HAMMony coordinates two journeys. A carrier takes a labelled parcel to the sorting hub in Hamm. The hub team then prepares it for collection or sends a local courier to the recipient. A sender in Hamm can also request a courier to collect the parcel before the carrier journey.

The **carrier label goes to the hub**. The recipient address and pin belong to the local delivery record. Keep these destinations separate when changing checkout, dispatch or maps.

## Find the code

| Start here | Responsibility |
| --- | --- |
| [`dist/index.html`](../dist/index.html), [`dist/site.js`](../dist/site.js) | Public site, film controls, accessibility preferences and links into the portals |
| [`dist/portals.js`](../dist/portals.js) | `gate()` checks the account, `signForm()` handles sign-in and invitations, and `teamPage()` manages team access |
| [`dist/app.js`](../dist/app.js) | `send()` compares prices, `review()` opens an order, `board()` filters queues and `orderRow()` offers actions |
| [`dist/pickup.js`](../dist/pickup.js), [`dist/maps.js`](../dist/maps.js) | Address form, pickup schedule, saved address selection and interactive maps |
| [`dist/rates.js`](../dist/rates.js) | Shared `quotes()` function for browser estimates and server-side validation |
| [`accounts.mjs`](../accounts.mjs) | Identity, password verification, sessions, invitations and revocation |
| [`api.mjs`](../api.mjs) | `snapshot()` controls record visibility. `draft()`, `schedulePickup()`, `assign()` and `transition()` enforce parcel rules |
| [`commerce.mjs`](../commerce.mjs), [`webhook.mjs`](../webhook.mjs) | Shippo rates and labels, Stripe Checkout, payment verification and refunds |

The editable browser files live directly under `dist/`. [`build.mjs`](../build.mjs) copies client assets to `dist/client/` and bundles the server modules into `dist/server/index.js`. Make changes in the source files. A rebuild replaces generated copies.

## Routes and requests

The hosted Worker dispatches requests by path. The browser reads the fragment after `#` to choose a view. Both [`app.html`](../dist/app.html) and [`team.html`](../dist/team.html) load the same JavaScript and select their portal through `data-portal`.

| Route | Behavior |
| --- | --- |
| `/` | Public landing page |
| `/app#register`, `/app#login` | Create an email account or sign in |
| `/app#send`, `/app#orders` | Compare services and manage personal parcels. The form accepts `?return=1`, `?pickup=1` or `?collect=1` before the fragment |
| `/team#pickups`, `/team#courier` | Pickup and delivery queues for dispatch or the assigned courier |
| `/team#hub`, `/team#heat` | Sorting and delivery density for staff and the owner |
| `/team#people`, `/team#invite=…` | Owner manages access. Invitees open a one-use link and register or sign in with the invited email |
| `/app?paid=…#orders`, `/app?cancel=…#orders` | Reopen the sender's matching parcel. The server verifies payment independently of these query parameters |
| `POST /stripe/webhook` | Hosted endpoint for signed Stripe events. Requires the original request body and signature header |

The two browser APIs accept same-origin JSON requests. POST bodies use an `action` field. Errors carry an `error` message and a non-success HTTP status.

| Endpoint | Action or method | Input and result |
| --- | --- | --- |
| `/account` | GET | Current user or guest, platform sign-in availability and owner-only team list |
| `/account` | `register`, `login`, `sites`, `logout` | Email and password for local sign-in, plus `name` for registration and optional invitation `token`. The last two actions select platform identity or end the app session |
| `/account` | `invite`, `revoke` | Owner supplies `email` and `role` to create a link, or a team entry `id` to remove access |
| `/api` | GET | Role-filtered orders, hub, permissions, available couriers and checkout mode |
| `/api` | `create` | `parcel` dimensions in cm and weight in kg, `carrier`, quoted `price`, `from`, `to`, `kind`, `mode`, `slot` and optional `pickup`. The server recomputes eligibility and price |
| `/api` | `configure` | Owner sets the receiving `hub` |
| `/api` | `requestPickup`, `approvePickup`, `reschedule` | Parcel `id` and `revision`. Rescheduling also needs `date` and `window` |
| `/api` | `assign`, `update` | Send `id` and current `revision`. Assignment takes a courier email or an empty string to unassign. An update takes a target `status` and, where required, `tracking`, `reason` or `code` |
| `/api` | `liveRates`, `pay`, `fulfil`, `abandon`, `track` | Sender's parcel `id`, plus `rateId` for payment. Returns a commerce-specific result such as rates, a checkout URL, a label or tracking information |

Ordinary parcel writes return a fresh snapshot. Other open clients need to refresh to see changes. If a stale revision produces HTTP 409, reload the parcel and review the current action before retrying.

## Parcel lifecycle

The diagram uses the stored status strings. Approval returns the order to `draft` with `pickupApproved` set. That flag unlocks postage for a pickup order. A drop-off draft skips approval.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> requested : Request pickup or change approved date
    requested --> draft : Hub approves
    draft --> cancelled : Cancel draft
    requested --> cancelled : Cancel request
    draft --> registered : Drop-off label registered
    draft --> pickup : Approved pickup label registered
    draft --> pickupfailed : Pickup date expired during checkout
    pickup --> collecting : Start pickup
    collecting --> pickupfailed : Record issue
    pickupfailed --> collecting : Retry
    pickupfailed --> pickup : Reschedule
    collecting --> pickedup : Verify sender code
    pickedup --> registered : Hand to carrier
    registered --> received : Hub confirms arrival
    received --> sorted
    sorted --> ready : Hub collection
    ready --> collected : Verify recipient code
    sorted --> out : Home delivery
    out --> failed : Record issue
    failed --> out : Retry
    out --> delivered : Verify recipient code
    cancelled --> [*]
    collected --> [*]
    delivered --> [*]
```

- **Scheduling.** The server accepts Monday through Saturday, starting tomorrow and up to 21 days ahead in the Berlin calendar. Rescheduling clears the courier assignment. Changing an approved draft sends it back for approval. If the pickup date is no longer valid when the label purchase finishes, the order enters `pickupfailed` so the sender can reschedule.
- **Handoffs.** Pickup registration issues a six-digit sender code. Hub receipt issues a new code for the recipient. The sender retrieves it under My parcels and shares it with the recipient. Successful verification clears the code. Five incorrect attempts trigger a 15-minute lockout.
- **Assignment.** Dispatch can assign or reassign a pickup, a sorted home delivery or a failed attempt. An assigned courier cannot handle their own order. Carrier handoff clears the pickup assignment. Final delivery or collection releases the active tracking reference.

## Identity and storage

[`preview.mjs`](../preview.mjs) supplies a development owner identity on loopback. [`database.mjs`](../database.mjs) adapts Node SQLite to the prepared-statement and batch methods used by the hosted D1 binding. Both use the ordered SQL migrations in [`drizzle/`](../drizzle/). The preview omits merchant bindings and the webhook route. Keep it local.

| Tables | What persists |
| --- | --- |
| `orders`, `sorting_hub` | Order ownership, revision, JSON journey and history, unique active tracking reference, assignment, proof code and attempt counters. The single hub record holds the receiving details |
| `checkout` | Quote set and hub snapshot for an order revision, mode, submission claim and provider references for payment, label purchase and refund |
| `app_accounts`, `app_sessions` | Salted password verifiers and hashed session tokens bound to a visitor and, where applicable, a team grant |
| `app_team`, `app_login_limits` | Invitation hashes, accepted roles, expiry and login throttling counters |

`identity()` checks the session on each API request. Local email accounts remain separate from platform identities. The owner role requires a trusted platform identity matching the operator setting. Any alternative host must prevent clients from supplying trusted identity headers. Sessions last up to 12 hours. Invitations expire after 48 hours. Revocation removes grant sessions and releases courier assignments.

Customers receive their own orders. Staff and the owner also see operational records, excluding other senders' drafts and cancellations. Couriers receive their own orders plus assigned stops with fields limited to the current journey. A pickup stop exposes the sender contact and pin. A delivery stop exposes the destination. Only the sender receives the handoff code. Enforce these boundaries in both `snapshot()` and action handlers, even when the corresponding UI is hidden.

## Postage, failures and retries

The comparison uses published tariffs. Manual checkout opens a carrier site and records a tracking reference supplied by the sender. That reference alone cannot verify payment. Integrated checkout prices postage to the hub through Shippo. There is no separate last-mile charge.

1. `liveRates` stores eligible EUR rates for the current order revision and hub. It can reuse a matching quote for one minute. `pay` requires a rate from the latest matching quote less than 15 minutes old.
2. The server marks checkout pending and creates a Stripe session with an idempotency key. A pending purchase blocks manual registration. The sender can resume an open session or use `abandon` to expire it. An expired unpaid session releases the draft.
3. The browser return and signed webhook both use `fulfil`. The server retrieves the session and checks its order, mode, amount, currency and payment state. A database claim permits one Shippo submission. Test labels stay out of dispatch.
4. HTTP 202 means processing continues. The open dialog polls up to five more times at six-second intervals. The webhook returns HTTP 503 for incomplete fulfilment so Stripe can retry.
5. After an uncertain Shippo response, a retry waits until the submission claim is at least 30 seconds old before looking for a matching transaction by metadata. If the server cannot reconcile the result, investigate with the provider before attempting another purchase. A confirmed label rejection starts a refund. A timeout alone does not.

## Maps and delivery density

[`mountMap()`](../dist/maps.js) renders OpenStreetMap tiles and converts clicks or keyboard selections to coordinates. Senders choose the recipient pin and, for local pickup, a separate sender pin. The API checks postcode, city and coordinate bounds. These checks cannot confirm that a pin matches a building.

In [`board()`](../dist/app.js), route markers group stops by postcode and normalized street. The heatmap groups home deliveries by geographic cell, using hub receipt time for the optional 7- and 30-day filters. It displays cell counts and postcode totals. The underlying staff snapshot still contains operational addresses. Opening Directions passes the selected stop coordinates to Google Maps.

## Example change — add a pickup window

1. Update `windows` in [`dist/pickup.js`](../dist/pickup.js). Both initial scheduling and rescheduling use `scheduleFields()`.
2. Add the identical value to `pickupRequest()` in [`api.mjs`](../api.mjs). Preserve existing values for orders awaiting approval. Change `pickupDay()` in [`commerce.mjs`](../commerce.mjs) only if the calendar rules also change.
3. Extend [`test.mjs`](../test.mjs) with an accepted window and an invalid one. Check approval, rescheduling and removal of the old assignment. Run both identity modes from the repository root.

   ```sh
   node test.mjs
   node test.mjs --preview
   ```

4. Run `node preview.mjs` to inspect the sender form and team queue. Run `node build.mjs` to regenerate the hosted bundle. The integration checks use in-memory databases and disable external requests, so provider behavior needs separate test-mode verification.
