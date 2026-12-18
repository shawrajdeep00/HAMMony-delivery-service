![HAMMony. Delivery, together. Three parcels converge at a hub and continue to one home.](docs/hammony.svg)

# HAMMony delivery service

**HAMMony brings parcels from different carriers together at one sorting hub in Hamm, Germany.** Senders compare postage, choose how to get a parcel to the carrier, and select home delivery or hub collection. Hub staff can then group parcels for the same address into a single local stop.

[Run locally](#run-locally) · [Explore the portals](#explore-the-portals) · [Follow a parcel](docs/OPERATIONS.md) · [Find the code](#find-the-code) · [Hosting](docs/DEPLOYMENT.md) · [Watch the 30-second film](dist/media/film.mp4)

> **What works on a fresh clone?** Accounts, stored parcels, price estimates, pickup requests, sorting, courier assignment, handoff codes and the delivery heatmap all work locally. The preview uses SQLite and a development owner identity. It makes no payment or label purchases. Live service requires a staffed hub, carrier and merchant accounts, and a configured deployment.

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

**The label and the final address serve different purposes.** The carrier transports the parcel to the hub. A separate local record tells the team where to deliver it or who will collect it. The rate comparison covers the carrier leg to the hub. The app does not collect a separate fee for local pickup or final delivery.

## Run locally

Install **Node.js 24** with npm and Git. The app uses the built-in `node:sqlite` module, native browser APIs and plain JavaScript. No package installation, database server or API keys are needed for the preview. Python and FFmpeg are optional tools for re-rendering the films.

```sh
git clone https://github.com/shawrajdeep00/HAMMony-delivery-service.git
cd HAMMony-delivery-service
node --version
npm start
```

Open **[http://127.0.0.1:4189/](http://127.0.0.1:4189/)**. Use that exact host and port. The server checks its Host header and the application needs its API routes. Opening an HTML file directly will skip those routes.

1. Open [Compare prices](http://127.0.0.1:4189/app#send). Enter **30 × 20 × 10 cm** and **2 kg**, then select **Compare prices**. The first screen asks for measurements before showing any carrier names.
2. Choose a service. Try **Pickup in Hamm** to see available dates and windows. Enter addresses and place the appropriate map pins. **Save and review** stores a draft.
3. For an end-to-end trial, use the [two-parcel walkthrough](docs/OPERATIONS.md). It supplies fictional inputs, explains how to open separate profiles for each role and shows how to complete the journey with local references and no purchases.

Press **Ctrl+C** to stop. Local records persist in `.local/parcels.sqlite`. Set `HAMMONY_QA=1` before starting for a separate practice database. The automated tests use independent in-memory databases.

> The preview supplies an owner identity on loopback. Keep it on your own machine. For another user's view, open [Create account](http://127.0.0.1:4189/app#register) in a separate browser profile. Ordinary tabs share the same login.

## Explore the portals

The following links open the local server after `npm start`. On a hosted instance, use the same path after the site's domain. **Refresh** a queue after another person updates a parcel.

| Who | Where to go | What to do |
| --- | --- | --- |
| Visitor | [Homepage](http://127.0.0.1:4189/) | Watch the film, compare delivery routes, try the impact calculator or open accessibility settings. |
| Sender | [Register](http://127.0.0.1:4189/app#register) · [Sign in](http://127.0.0.1:4189/app#login) · [Send](http://127.0.0.1:4189/app#send) | Compare eligible services by price and estimated transit, choose a carrier and save delivery details. |
| Sender | [Pickup](http://127.0.0.1:4189/app?pickup=1#send) · [Collection](http://127.0.0.1:4189/app?collect=1#send) · [Return](http://127.0.0.1:4189/app?return=1#send) | Preselect how to hand over the parcel, how the recipient gets it, or whether it is a return. |
| Sender | [My parcels](http://127.0.0.1:4189/app#orders) | Request pickup, reschedule, register postage, retrieve codes and follow the history. |
| Owner | [Team](http://127.0.0.1:4189/team#people) · [Sorting](http://127.0.0.1:4189/team#hub) | Configure the receiving hub, create single-use staff and courier invitations and revoke access. |
| Hub staff | [Pickups](http://127.0.0.1:4189/team#pickups) · [Sorting](http://127.0.0.1:4189/team#hub) · [Deliveries](http://127.0.0.1:4189/team#courier) | Approve pickup windows, match labels, record arrival, sort, assign drivers and confirm collection. |
| Courier | [Assigned pickups](http://127.0.0.1:4189/team#pickups) · [Delivery stops](http://127.0.0.1:4189/team#courier) | Find assigned stops on the map, start a visit, report an issue, retry and confirm a handoff. |
| Owner and hub staff | [Heatmap](http://127.0.0.1:4189/team#heat) | Examine home-delivery density by area and receipt period. New databases have no sample deliveries. |

### Details worth knowing

- **Measurement.** The optional photo tool estimates two sides from a top-down image and the long edge of a blank 85.6 mm card. The image stays in the browser. Enter the height and weight separately and verify the measurements.
- **Service area.** Drop-off senders can be in Germany. The final recipient, local pickup point and receiving hub are in Hamm. Enter the address before placing a pin. Editing the address can clear the pin. You can also pan with the arrow keys and press Enter to pin.
- **Postage.** [The tariff table](dist/rates.js) stores dated estimates and links to the sources. The server rechecks parcel eligibility. Carrier transit begins at acceptance. The pickup window and local handoff preference are separate. A connected Shippo account can return a different set of purchasable rates.
- **Handoffs.** An approved pickup needs a label before dispatch. The courier checks the sender's six-digit pickup code. At hub receipt, HAMMony issues a fresh code that the sender shares with the recipient. Each code is consumed at its handoff.
- **Maps and privacy.** The route view groups stops by address. The staff heatmap groups received home deliveries into geographic cells. The landing-page route illustration uses a separate canvas. It does not display live orders.

## Find the code

| I want to change… | Start here |
| --- | --- |
| Homepage, film controls or accessibility | [index.html](dist/index.html), [site.css](dist/site.css), [site.js](dist/site.js) |
| Route illustration or impact calculator | [streets.js](dist/streets.js), [impact.js](dist/impact.js), [impact.css](dist/impact.css) |
| Customer or team navigation | [app.html](dist/app.html), [team.html](dist/team.html), [app.js](dist/app.js), [app.css](dist/app.css) |
| Sign-in, invitations or role checks | [portals.js](dist/portals.js) and [accounts.mjs](accounts.mjs) |
| Parcel sizing, rates or address pins | [shipping.js](dist/shipping.js), [rates.js](dist/rates.js), [pickup.js](dist/pickup.js), [maps.js](dist/maps.js) |
| Status rules, dispatch or proof codes | [api.mjs](api.mjs) and the [state diagram](docs/ARCHITECTURE.md#parcel-lifecycle) |
| Stripe checkout, Shippo labels or callbacks | [commerce.mjs](commerce.mjs), [webhook.mjs](webhook.mjs), [checkout tests](checks/checkout.mjs) |
| Database structure or local server | [SQL migrations](drizzle/), [database.mjs](database.mjs), [preview.mjs](preview.mjs) |
| Worker packaging and continuous integration | [build.mjs](build.mjs), [project checks](.github/workflows/checks.yml), [build verification](checks/verify.mjs) |
| The two videos and their soundtracks | [Finished assets](dist/media/) and [film production guide](film-source/README.md) |

**Edit the tracked source files** directly under `dist/` and `dist/media/`. Only `dist/client/`, `dist/server/` and `dist/.openai/` are generated. Keep the parent directory when cleaning the build.

Read the [architecture guide](docs/ARCHITECTURE.md) for the HTTP actions, database tables, status transitions, payment retries and an example change to pickup windows.

## Test and build

| Command | Result |
| --- | --- |
| `npm start` | Starts the loopback preview with an automatically migrated SQLite database. |
| `npm test` | Runs [parcel and role tests](test.mjs) in isolated and shared-preview identity modes, then [simulated checkout](checks/checkout.mjs). |
| `npm run build` | Rebuilds the public client and Worker. A private hosting manifest is optional. |
| `npm run check` | Runs tests, builds the project and verifies client assets, film hashes, rates, Worker routes and documentation links. |
| `npm run build:hosting` | Requires a configured private Sites manifest and packages the schema for that deployment. |

The [GitHub Actions workflow](.github/workflows/checks.yml) runs the checks on pull requests into `main` and pushes to `main`. It also compiles the Python sources for syntax checking. The checkout tests simulate provider responses and signed events, including retries. They never charge a card or buy a label.

## Hosting and service readiness

The hosted app uses a Worker and D1. A deployment needs a trusted identity gateway, a private operator setting and a verified receiving hub. The optional merchant path uses Shippo for live rates and labels and Stripe Checkout for payment. Read the [hosting and payment guide](docs/DEPLOYMENT.md) before connecting any services.

Hub staff and couriers carry out the physical steps. Account recovery, email verification, automated invitations and SMS notifications are outside this version. Manual tracking registration alone does not verify payment. The public source contains no production database, private deployment ID, owner address or merchant keys.

## Project background and credits

HAMMony grew out of the **2026 Hamm–Lippstadt Makeathon**. The project explores how combining final deliveries can reduce repeated visits to the same address.

The [impact calculator](dist/impact.js) starts with the 2018 ICEM study's estimate of 4,000 parcels per day in Hamm-Mitte (final report, p. 82). The model assumes an 80% address-delivery share and 300 operating days. At an 8% failed first-attempt rate and a 50% reduction in repeats, it estimates **38,400 avoided visits** per year. The sliders change the assumptions. These figures describe a hypothetical scenario. Operating results have yet to be measured.

Street maps credit [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [Manrope font](dist/media/manrope.ttf) comes with its [SIL Open Font License](dist/media/manrope-OFL.txt). The [homepage loop](dist/media/product.mp4) and [explainer](dist/media/film.mp4) include original synthesized scores. Their source and rendering instructions are in [film-source](film-source/README.md).
