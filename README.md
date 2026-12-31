![HAMMony. Delivery, together. Three parcels converge at a hub and continue to one home.](docs/hammony.svg)

# HAMMony delivery service

**HAMMony brings parcels from different carriers together at one sorting hub in Hamm, Germany.** Senders compare postage, choose how to get a parcel to the carrier, and select home delivery or hub collection. Hub staff can then group parcels for the same address into a single local stop.

[Run locally](#run-locally) · [Explore the portals](#explore-the-portals) · [Follow a parcel](docs/OPERATIONS.md) · [Find the code](#find-the-code) · [Hosting](docs/DEPLOYMENT.md) · [Watch the 30-second film](dist/media/film.mp4)

> **Try the entire journey locally.** Start the preview, sign in with email and password and follow [two shipments from intake to handoff](docs/OPERATIONS.md). The preview saves accounts and parcels in SQLite. The sample workflow uses no paid services. For a hosted instance, [deploy the application and its database](docs/DEPLOYMENT.md) with Cloudflare Workers and D1.

## How a parcel moves

Imagine two shops sending separate parcels to the same home in Hamm. Each shop can choose its own carrier. Both labels point to the receiving hub. The hub keeps each parcel's final destination and tracking history, groups the two parcels into one stop and verifies each handoff separately.

```mermaid
flowchart LR
    A["Enter size and weight"] --> B["Compare postage"]
    B --> C{"How will it leave?"}
    C -->|Drop-off| D["Register or buy a label"]
    C -->|Pickup in Hamm| E["Hub approves a time"]
    E --> D
    D --> F["Carrier transports to hub"]
    F --> G["Receive and sort"]
    G -->|Home delivery| H["Assign a local courier"]
    G -->|Hub collection| I["Mark ready to collect"]
    H --> J["Verify recipient code"]
    I --> J
```

**Address the carrier label to the receiving hub.** HAMMony keeps the recipient’s address with the order for the final journey. The rate comparison covers the carrier leg to the hub. The app does not collect a separate fee for local pickup or final delivery.

## Run locally

Install **Node.js 24** with npm and Git. The app uses the built-in `node:sqlite` module, native browser APIs and plain JavaScript. The local application needs no external database or merchant keys. Python and FFmpeg are optional tools for re-rendering the films.

```sh
git clone https://github.com/shawrajdeep00/HAMMony-delivery-service.git
cd HAMMony-delivery-service
node --version
npm run setup:local
```

**First visit as the owner** — The setup command starts the local server and prints a private setup link. Open that link to create the password for `operator@localhost.invalid`. Use the [administrator sign-in](http://127.0.0.1:4189/team?owner=1) for later visits. A fresh database has no default password or automatic login. Setup cannot replace an existing owner.

**First visit as a customer** — Open [Create account](http://127.0.0.1:4189/app#register) in a separate browser profile. To try the customer flow alone, start the preview with `npm start` and skip owner setup. Drafts and price estimates work before a hub is configured.

1. Open [Compare prices](http://127.0.0.1:4189/app#send). Try **41.5 × 25 × 12.5 cm** and **8.5 kg**. The form starts empty. Select **Compare prices** to see available services and estimated delivery times.
2. Choose a service and select **Pickup in Hamm**. Enter the sender and recipient addresses. HAMMony automatically identifies each building and displays it on the map. **Save and review** stores a draft.
3. To practice approval, delivery, collection and handoff codes without buying postage, follow the [operator walkthrough](docs/OPERATIONS.md). Use its example contacts and addresses only in local preview.

Keep the preview on [http://127.0.0.1:4189/](http://127.0.0.1:4189/). Opening an HTML file directly skips the API routes. Press **Ctrl+C** to stop and run `npm start` to return to the same database. Local records persist in `.local/parcels.sqlite`. Set `HAMMONY_QA=1` before both setup and startup to use a separate QA database. Each browser profile shares one session across its tabs.

## Explore the portals

The following links open the local server while it is running. On a hosted instance, use the same path after the site's domain. **Refresh** a queue after another person updates a parcel.

| Who | Where to go | What to do |
| --- | --- | --- |
| Visitor | [Homepage](http://127.0.0.1:4189/) | Watch the film, compare delivery routes, try the impact calculator or open accessibility settings. |
| Sender | [Register](http://127.0.0.1:4189/app#register) · [Sign in](http://127.0.0.1:4189/app#login) · [Send](http://127.0.0.1:4189/app#send) | Compare eligible services by price and estimated transit, choose a carrier and save delivery details. |
| Sender | [Pickup](http://127.0.0.1:4189/app?pickup=1#send) · [Collection](http://127.0.0.1:4189/app?collect=1#send) · [Return](http://127.0.0.1:4189/app?return=1#send) | Preselect how to hand over the parcel, how the recipient gets it, or whether it is a return. |
| Sender | [My parcels](http://127.0.0.1:4189/app#orders) | Request pickup, reschedule, register postage, retrieve codes and follow the history. |
| Owner | [Admin sign-in](http://127.0.0.1:4189/team?owner=1) · [Team](http://127.0.0.1:4189/team#people) · [Sorting](http://127.0.0.1:4189/team#hub) | Configure the receiving hub, create single-use staff and courier invitations and revoke access. |
| Hub staff | [Pickups](http://127.0.0.1:4189/team#pickups) · [Sorting](http://127.0.0.1:4189/team#hub) · [Deliveries](http://127.0.0.1:4189/team#courier) | Approve pickup windows, match labels, record arrival, sort, assign drivers and confirm collection. |
| Courier | [Assigned pickups](http://127.0.0.1:4189/team#pickups) · [Delivery stops](http://127.0.0.1:4189/team#courier) | Find assigned stops on the map, start a visit, report an issue, retry and confirm a handoff. |
| Owner and hub staff | [Heatmap](http://127.0.0.1:4189/team#heat) | Examine home-delivery density by area and receipt period. New databases have no sample deliveries. |

### Details worth knowing

- **Measurements** — Enter the outside dimensions in centimetres or millimetres and packed weight in kilograms or grams. Decimal commas and points are accepted. Changing the unit preserves the physical measurement. The form calculates volume in litres. The optional photo tool estimates two sides from a top-down image and the long edge of a blank 85.6 mm card. The image stays in the browser. Check both estimates and enter height and weight separately.
- **Postage** — [The tariff table](dist/rates.js) compares standard tracked domestic drop-off services. It checks each carrier’s weight, size and girth limits and explains exclusions. The current model handles parcels up to 20 kg for DPD, 25 kg for Hermes, 31.5 kg for DHL and 40 kg for GLS, subject to dimensions. Freight, irregular parcels and direct carrier collection are outside this comparison. HAMMony pickup is a separate local service. Confirm final rates, packaging and content restrictions with the carrier.
- **Service area** — Senders using drop-off can be elsewhere in Germany. The recipient and any local pickup address must match Hamm’s [building address index](tools/addresses/README.md). Enter the street, house number, postcode and city. Correct an unmatched address using a suggestion or by checking the spelling. The server verifies each match before saving.
- **Handoffs** — An approved pickup needs a label before dispatch. The courier checks the sender’s six-digit pickup code. At hub receipt, HAMMony issues a fresh code that the sender shares with the recipient. Each code works once.
- **Maps and privacy** — Route views group stops by address. The staff heatmap groups received home deliveries into geographic cells. The application resolves address text itself. OpenStreetMap receives tile requests for the viewed area. The homepage route illustration runs independently of live orders.

### Sign-in and recovery

All roles use HAMMony email and password sign-in. Customers register themselves. Staff and couriers follow a private, single-use invitation from the owner. The owner account requires a separate first-time setup. Sessions last up to 12 hours.

**Forgot password?** requests a single-use link valid for 30 minutes on a deployment with a configured mail sender. The owner may also use the separate one-time recovery code issued during setup, if configured. That code expires 90 days after enrolment or on a password reset. Resetting a password invalidates existing sessions, outstanding links and the recovery code. See [account recovery](docs/OPERATIONS.md#account-recovery) for prerequisites.

## Find the code

| I want to change… | Start here |
| --- | --- |
| Homepage, film controls or accessibility | [index.html](dist/index.html), [site.css](dist/site.css), [site.js](dist/site.js) |
| Route illustration or impact calculator | [streets.js](dist/streets.js), [impact.js](dist/impact.js), [impact.css](dist/impact.css) |
| Customer or team navigation | [app.html](dist/app.html), [team.html](dist/team.html), [app.js](dist/app.js), [app.css](dist/app.css) |
| Sign-in, invitations or role checks | [portals.js](dist/portals.js) and [accounts.mjs](accounts.mjs) |
| Parcel sizing and rates | [shipping.js](dist/shipping.js), [rates.js](dist/rates.js), [rate checks](checks/rates.mjs) |
| Address matching and maps | [pickup.js](dist/pickup.js), [maps.js](dist/maps.js), [geocode.mjs](geocode.mjs), [index refresh guide](tools/addresses/README.md) |
| Status rules, dispatch or proof codes | [api.mjs](api.mjs) and the [state diagram](docs/ARCHITECTURE.md#parcel-lifecycle) |
| Stripe checkout, Shippo labels or callbacks | [commerce.mjs](commerce.mjs), [webhook.mjs](webhook.mjs), [checkout tests](checks/checkout.mjs) |
| Database structure or local server | [SQL migrations](drizzle/), [database.mjs](database.mjs), [preview.mjs](preview.mjs) |
| Worker packaging and continuous integration | [build.mjs](build.mjs), [project checks](.github/workflows/checks.yml), [build verification](checks/verify.mjs) |
| The two videos and their soundtracks | [Finished assets](dist/media/) and [film production guide](film-source/README.md) |

**Edit the tracked source files** directly under `dist/` and `dist/media/`. `dist/client/` and `dist/server/` are generated during the build. Preserve the parent `dist/` directory.

Read the [architecture guide](docs/ARCHITECTURE.md) for the HTTP actions, database tables, status transitions, payment retries and an example change to pickup windows.

## Test and build

| Command | Result |
| --- | --- |
| `npm run setup:local` | Starts a local preview with a private first-owner setup link. |
| `npm start` | Starts the loopback preview and applies pending SQLite migrations. |
| `npm test` | Runs the test suite. See [package.json](package.json) for the exact command list. |
| `npm run build` | Rebuilds the client and Worker from tracked sources. |
| `npm run check` | Runs tests, builds the project and checks assets, film hashes, routes and documentation links. |

For a targeted check, run `node checks/geocode.mjs`, `node checks/recovery.mjs`, `node checks/rates.mjs`, `node test.mjs` or `node checks/checkout.mjs`. The [continuous integration workflow](.github/workflows/checks.yml) checks the project on pull requests into `main` and pushes to `main`. Simulated checkout tests exercise retries without charging a card or buying a label.

## Hosting and service readiness

The [production workflow](.github/workflows/checks.yml) deploys passing pushes to `main` to [HAMMony](https://hammony.quaint-squid.workers.dev). Compare [the live commit](https://hammony.quaint-squid.workers.dev/release.txt) with the latest successful deployment in [GitHub Actions](https://github.com/shawrajdeep00/HAMMony-delivery-service/actions/workflows/checks.yml). See [automatic releases](docs/DEPLOYMENT.md#automatic-releases) for access, testing, migrations and rollback.

The full application targets **Cloudflare Workers and D1**. Follow [Deployment](docs/DEPLOYMENT.md) to configure `wrangler.jsonc`, migrate the database, provision the owner and manage secrets. Configure a verified sender for password reset emails. Keep credentials, one-time links, recovery codes, databases and customer records outside version control.

Before taking bookings, configure an authorised receiving hub and arrange staff and courier coverage. Optional integrated checkout uses Shippo for live rates and labels and Stripe Checkout for payment. Actual service availability depends on the connected carrier accounts. Manual tracking registration alone cannot verify payment. The owner delivers invitation links privately. Automatic email verification at registration and SMS notifications are outside this version.

## Project background and credits

HAMMony grew out of the **2026 Hamm–Lippstadt Makeathon**. The project explores how combining final deliveries can reduce repeated visits to the same address.

The [impact calculator](dist/impact.js) starts with the 2018 ICEM study's estimate of 4,000 parcels per day in Hamm-Mitte (final report, p. 82). The model assumes an 80% address-delivery share and 300 operating days. At an 8% failed first-attempt rate and a 50% reduction in repeats, it estimates **38,400 avoided visits** per year. The sliders change the assumptions. These figures describe a hypothetical scenario. Operating results have yet to be measured.

Street maps credit [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [Manrope font](dist/media/manrope.ttf) comes with its [SIL Open Font License](dist/media/manrope-OFL.txt). The [homepage loop](dist/media/product.mp4) and [explainer](dist/media/film.mp4) include original synthesized scores. Their source and rendering instructions are in [film-source](film-source/README.md).
