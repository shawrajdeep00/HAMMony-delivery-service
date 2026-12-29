# HAMMony architecture

HAMMony coordinates two journeys. A carrier takes a labelled parcel to the sorting hub in Hamm. The hub team then prepares it for collection or sends a local courier to the recipient. A sender in Hamm can also request a courier to collect the parcel before the carrier journey.

The **carrier label goes to the hub**. The local delivery record holds the final recipient address and the coordinates of the matched building. Keep these destinations separate when changing checkout, dispatch or maps.

## Find the code

| Start here | Responsibility |
| --- | --- |
| [`dist/index.html`](../dist/index.html), [`dist/site.js`](../dist/site.js) | Public site, film controls, accessibility preferences and links into the portals |
| [`dist/portals.js`](../dist/portals.js) | `gate()` checks the account, `signForm()` handles sign-in and invitations, and `teamPage()` manages team access |
| [`dist/app.js`](../dist/app.js) | `send()` compares prices, `review()` opens an order, `board()` filters queues and `orderRow()` offers actions |
| [`dist/pickup.js`](../dist/pickup.js), [`dist/maps.js`](../dist/maps.js) | Address form, pickup schedule, automatic location matching, saved address selection and interactive maps |
| [`geocode.mjs`](../geocode.mjs), [address index guide](../tools/addresses/README.md) | Normalise address spelling, identify one building and suggest corrections |
| [`dist/rates.js`](../dist/rates.js) | Shared `quotes()` and `explainLimits()` functions for eligible services, rates and exclusion reasons |
| [`accounts.mjs`](../accounts.mjs) | Identity, password verification, recovery, owner setup, invitations and revocation |
| [`api.mjs`](../api.mjs) | `snapshot()` controls record visibility. `draft()`, `schedulePickup()`, `assign()` and `transition()` enforce parcel rules |
| [`commerce.mjs`](../commerce.mjs), [`webhook.mjs`](../webhook.mjs) | Shippo rates and labels, Stripe Checkout, payment verification and refunds |

The editable browser files live directly under `dist/`. [`build.mjs`](../build.mjs) copies client assets to `dist/client/` and bundles the server modules into `dist/server/index.js`. Make changes in the source files. A rebuild replaces generated copies.

## Routes and requests

The Cloudflare Worker serves the browser assets and dispatches account, address, parcel and payment requests by path. See [Deployment](DEPLOYMENT.md) for D1, mail and payment configuration. The browser reads the fragment after `#` to choose a view. Both [`app.html`](../dist/app.html) and [`team.html`](../dist/team.html) load the same JavaScript and select their portal through `data-portal`.

| Route | Behavior |
| --- | --- |
| `/` | Public landing page |
| `/app#register`, `/app#login` | Create an email account or sign in |
| `/app#send`, `/app#orders` | Compare services and manage personal parcels. The form accepts `?return=1`, `?pickup=1` or `?collect=1` before the fragment |
| `/team?owner=1`, `/team#login` | Owner sign-in and team sign-in respectively. The server verifies credentials and assigns the role |
| `#forgot`, `#setup=…`, `#reset=…` | Request a reset, enrol the first owner or choose a replacement password. The form removes setup and reset fragments from the address bar |
| `/team#pickups`, `/team#courier` | Pickup and delivery queues for dispatch or the assigned courier |
| `/team#hub`, `/team#heat` | Sorting and delivery density for staff and the owner |
| `/team#people`, `/team#invite=…` | Owner manages access. Invitees open a one-use link and register or sign in with the invited email |
| `/app?paid=…#orders`, `/app?cancel=…#orders` | Reopen the sender's matching parcel. The server verifies payment independently of these query parameters |
| `POST /stripe/webhook` | Hosted endpoint for signed Stripe events. Requires the original request body and signature header |

The browser sends same-origin JSON requests. Account and parcel writes use an `action` field. Address requests need only the location fields. Errors carry an `error` message and a non-success HTTP status.

| Endpoint | Action or method | Input and result |
| --- | --- | --- |
| `/account` | GET | Current user or guest, email delivery configuration status and owner-only team list |
| `/account` | `register`, `login`, `logout` | Email and password, plus `name` for registration. Team invitation acceptance requires the matching email and `token`. Owner sign-in requests `owner: true`. Logout revokes the browser session |
| `/account` | `forgot`, `reset`, `recover` | Request a link by email, submit a setup or reset token with a new password, or use the one-time owner backup code with the owner email and a new password |
| `/geocode` | POST | Authenticated lookup with `street` including the house number, `zip` and `city`. Returns the matched address and coordinates or a validation error with possible suggestions |
| `/account` | `invite`, `revoke` | Owner supplies `email` and `role` to create a link, or a team entry `id` to remove access |
| `/api` | GET | Role-filtered orders, hub, permissions, available couriers and checkout mode |
| `/api` | `create` | `parcel` dimensions in cm and weight in kg, `carrier`, quoted `price`, `from`, `to`, `kind`, `mode`, `slot` and optional `pickup`. The server recomputes eligibility, price and building coordinates |
| `/api` | `configure` | Owner sets the receiving `hub` |
| `/api` | `requestPickup`, `approvePickup`, `reschedule` | Parcel `id` and `revision`. Rescheduling also needs `date` and `window` |
| `/api` | `assign`, `update` | Send `id` and current `revision`. Assignment takes a courier email or an empty string to unassign. An update takes a target `status` and, where required, `tracking`, `reason` or `code` |
| `/api` | `simulateDropoff` | Practice sender only. Simulates hub acceptance and sorting for a drop-off draft identified by `id` and `revision` |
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

- **Scheduling.** The server accepts Monday through Saturday, starting tomorrow and up to 21 days ahead in the Berlin calendar. Rescheduling clears an operational courier assignment. Changing an approved draft sends it back for approval. If the pickup date is no longer valid when the label purchase finishes, the order enters `pickupfailed` so the sender can reschedule.
- **Handoffs.** Pickup registration issues a six-digit sender code. Hub receipt issues a new code for the recipient. The sender retrieves it under My parcels and shares it with the recipient. Successful verification clears the code. Five incorrect attempts trigger a 15-minute lockout.
- **Assignment.** Dispatch can assign or reassign a pickup, a sorted home delivery or a failed attempt. An assigned courier cannot handle their own order. Carrier handoff clears the pickup assignment. Final delivery or collection releases the active tracking reference.

## Identity and storage

[`preview.mjs`](../preview.mjs) serves the local application on loopback. `npm run setup:local` starts a preview and produces a private first-owner setup link. `npm start` starts the regular preview. Every role uses email and password. [`database.mjs`](../database.mjs) adapts Node SQLite to the prepared-statement and batch methods used by the hosted D1 binding. Both use the ordered SQL migrations in [`drizzle/`](../drizzle/). The preview omits merchant bindings and the webhook route. Keep it local.

| Tables | What persists |
| --- | --- |
| `orders`, `sorting_hub` | Order ownership, revision, JSON journey and history, unique active tracking reference, assignment, proof code and attempt counters. The single hub record holds the receiving details |
| `checkout` | Quote set and hub snapshot for an order revision, mode, submission claim and provider references for payment, label purchase and refund |
| `app_accounts`, `app_sessions` | Salted password verifiers, owner flag and hashed session tokens tied to the credential version and any team grant |
| `app_password_resets`, `app_owner_backup` | Expiring hashes of recovery tokens, linked to the account and its current credential version |
| `app_team`, `app_login_limits` | Invitation hashes, accepted roles, expiry and login throttling counters |

`identity()` checks the session, password salt and any team grant on each API request. A successful login issues a new random session cookie. Sessions expire after 12 hours. The owner role requires both an explicit owner flag and a match with the configured `OPERATOR_EMAIL`. A partial unique index permits a single owner. Public registration cannot use the reserved email. Invitations expire after 48 hours and can be accepted once. Revocation removes grant sessions and releases courier assignments.

**Recovery** — The initial owner setup link is validated against a configured digest and deadline. It only creates a new owner. With a configured sender, `forgot` accepts a valid email address, applies throttling and issues a generic response. The Worker builds the reset URL from the configured HTTPS origin. It sends a one-time link through Resend for eligible accounts and deletes the token if delivery fails. The link expires after 30 minutes. A separate optional owner backup code lasts up to 90 days after enrolment. A successful reset rotates the password salt, invalidates previous sessions, outstanding links and the backup code, and requires a fresh login. See [recovery tests](../checks/recovery.mjs).

**Record visibility** — Customers receive their own orders. Staff and the owner also see operational records, excluding other senders’ drafts and cancellations. Couriers receive their own orders plus assigned stops with fields limited to the current journey. A pickup stop exposes the sender’s contact and location. A delivery stop exposes the destination. Only the sender receives the handoff code. Both `snapshot()` and the action handlers enforce access.

**Practice mode** — Two configured account IDs identify a test sender and courier. A server-owned flag separates practice records from operational snapshots, analytics and payments. The courier uses a separate assignment identifier. The simulated pickup, carrier handoff and drop-off flows bypass live label purchases and simulate hub sorting. The two accounts retain real session and handoff-code checks. [Practice walkthrough](OPERATIONS.md#paired-practice-accounts).

## Postage, failures and retries

The comparison uses published tariffs. Manual checkout opens a carrier site and records a tracking reference supplied by the sender. That reference alone cannot verify payment. Integrated checkout prices postage to the hub through Shippo. There is no separate last-mile charge.

1. `liveRates` stores eligible EUR rates for the current order revision and hub. It can reuse a matching quote for one minute. `pay` requires a rate from the latest matching quote less than 15 minutes old.
2. The server marks checkout pending and creates a Stripe session with an idempotency key. A pending purchase blocks manual registration. The sender can resume an open session or use `abandon` to expire it. An expired unpaid session releases the draft.
3. The browser return and signed webhook both use `fulfil`. The server retrieves the session and checks its order, mode, amount, currency and payment state. A database claim permits one Shippo submission. Test labels stay out of dispatch.
4. HTTP 202 means processing continues. The open dialog polls up to five more times at six-second intervals. The webhook returns HTTP 503 for incomplete fulfilment so Stripe can retry.
5. After an uncertain Shippo response, a retry waits until the submission claim is at least 30 seconds old before looking for a matching transaction by metadata. If the server cannot reconcile the result, investigate with the provider before attempting another purchase. A confirmed label rejection starts a refund. A timeout alone does not.

## Maps and delivery density

The [address form](../dist/pickup.js) waits for complete location fields and sends them to `POST /geocode`. Changing an address clears its previous match. The form discards stale responses, rechecks previous addresses and waits for pending lookups on submit. A recipient always needs a Hamm match. Only a sender requesting a local pickup needs a second Hamm match.

[`locate()`](../geocode.mjs) normalises common German spelling variants and checks the postcode, street and exact house number against a [GeoBasis NRW snapshot](../tools/addresses/README.md). It returns coordinates only for an unambiguous match. A possible correction requires explicit selection. The hosted Worker loads the index through the assets binding and caches it in the current isolate. The local preview loads the same file at startup. The API resolves addresses again at draft creation, ignoring browser-supplied coordinates.

[`mountMap()`](../dist/maps.js) centres on the matched building. The marker may differ from the entrance. OpenStreetMap receives requests for tiles covering the displayed area. Address text is processed by HAMMony.

In [`board()`](../dist/app.js), route markers group stops by postcode and normalized street. The heatmap groups home deliveries by geographic cell, using hub receipt time for the optional 7- and 30-day filters. It displays cell counts and postcode totals. The underlying staff snapshot still contains operational addresses. Opening Directions passes the selected stop coordinates to Google Maps.

## Example change — add a pickup window

1. Update `windows` in [`dist/pickup.js`](../dist/pickup.js). Both initial scheduling and rescheduling use `scheduleFields()`.
2. Add the identical value to `pickupRequest()` in [`api.mjs`](../api.mjs). Preserve existing values for orders awaiting approval. Change `pickupDay()` in [`commerce.mjs`](../commerce.mjs) only if the calendar rules also change.
3. Extend [`test.mjs`](../test.mjs) with an accepted window and an invalid one. Check approval, rescheduling and removal of the old assignment. Run the integration suite from the repository root.

   ```sh
   node test.mjs
   node test.mjs --preview
   ```

4. Run `node preview.mjs` to inspect the sender form and team queue. Run `node build.mjs` to regenerate the hosted bundle. The integration checks use in-memory databases and disable external requests, so provider behavior needs separate test-mode verification.
