# Hosting and payment setup

[Overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Operator walkthrough](OPERATIONS.md)

The local app works with Node.js 24 and SQLite. Hosting needs a server that can run the Worker, serve the client, supply a D1 database and establish trusted identity. A static host alone cannot handle accounts, parcel records or payment callbacks.

## Build from a clean clone

```sh
npm run check
```

This runs both identity modes and a simulated purchase with signed webhook retries, builds the browser files and Worker, and checks routes, links and assets. The tests use isolated databases. No account data, production secrets or private hosting identifiers ship with the project.

| Path | Purpose |
| --- | --- |
| `dist/client/` | Generated static assets. Serve only this directory as the public asset root. |
| `dist/server/index.js` | Generated Worker entry point with a default `fetch(request, env)` handler. |
| `dist/.openai/` | Optional Sites manifest and ordered D1 migrations. Included only when a local manifest exists. |
| `dist/*.html`, `dist/*.js`, `dist/*.css`, `dist/media/` | Hand-maintained source files. **Do not remove the whole dist folder** when cleaning a build. |

The build refreshes the three generated directories. It joins a small fixed list of ES modules, so keep imports and exported functions compatible with [build.mjs](../build.mjs) when changing server code. Run the Worker checks after adding a module.

## Sites deployment

1. Create your own server-backed Sites project with D1. Copy [the example manifest](../.openai/hosting.example.json) to `.openai/hosting.json` in your private working copy. Set its `project_id` to that project's ID and keep the D1 binding as `DB`. The real manifest is ignored.
2. Run `npm run build:hosting`. This requires the manifest and stages [the migrations](../drizzle/) with the Worker. Use the Sites deployment workflow for your project. The GitHub checks do not publish or reconfigure a site.
3. Apply the numbered migrations in order, exactly once per database. Preserve existing rows when upgrading. Back up production data and verify the recovery procedure before schema changes. The local adapter tracks migrations separately for each local database.
4. Configure the runtime bindings below through your host. Apply the configuration to a new deployment and verify its active revision. Never embed a secret in browser JavaScript or the manifest.
5. Keep staging access limited to testers. Verify that the authorised operator can open **Team → Sorting** and **Team → Team**. Confirm that customers cannot read the dispatch queue. The app's invitation system and the host's audience restrictions are separate. A team link cannot pass a private hosting gate on its own.

On a different hosting platform, provide equivalent D1, asset routing and authentication. The Worker reads `oai-authenticated-user-id`, `oai-authenticated-user-email` and optional display-name headers. The gateway must **strip all client-supplied identity headers** and set them only after verification. Never run [preview.mjs](../preview.mjs) as a public server. It supplies a development owner identity on loopback.

## Configuration reference

| Binding | Use | Handling |
| --- | --- | --- |
| `DB` | D1 database | Required for accounts, orders, the hub and checkout records. |
| `ASSETS` | Static asset fetcher | Routes the landing page and portal files. |
| `OPERATOR_EMAIL` | Trusted host identity for the owner | Set privately. Registering a local account with the same email does not grant owner access. |
| `CHECKOUT_MODE` | Omit for manual labels, or set to `test` or `live` | Keep test and live environments separate. |
| `STRIPE_SECRET_KEY` | Stripe Checkout and refunds | Secret, matching the selected mode. |
| `SHIPPO_API_KEY` | Current rates, labels and tracking | Secret, matching the selected mode. |
| `STRIPE_WEBHOOK_SECRET` | Verifies the Stripe event signature | Secret tied to the endpoint and mode. Required for signed events and live checkout. |
| `HAMMONY_QA` | Set to `1` for the separate local practice database | Local preview only. |

[preview.mjs](../preview.mjs) intentionally omits the merchant bindings. Setting shell variables or adding an environment file does not turn the preview into a payment server.

## Commission the hub

- In **Sorting**, save an authorised receiving company, street, postcode, city, contact email and international telephone. The carrier label names this receiving hub. The final recipient and map pin stay in the local delivery record.
- Check every saved label destination before dispatch. Existing drafts can hold an earlier hub address. If checkout reports a changed destination, create a new parcel with the current address.
- Add individual staff and courier accounts through **Team**. Use the [operations guide](OPERATIONS.md) to practise acceptance, assignment, codes, rescheduling and revocation. People at the hub confirm receipt, sorting and dispatch manually.
- Confirm pricing and staffing for the local service. The integrated purchase charges for postage to the hub. No separate local pickup or final-mile charge is collected.

## Verify checkout in staging

1. Connect the relevant German domestic carrier accounts to Shippo. Use Stripe and Shippo credentials for the same mode. Verify eligible EUR services with a test address your organisation controls. The published comparison and the rates returned by the connected account may differ.
2. Configure a reachable HTTPS endpoint at `/stripe/webhook`. Subscribe to `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Preserve the original body and `Stripe-Signature` header. A private sign-in gate can block Stripe before it reaches the Worker. **Keep live payments off until signed callbacks reach the handler.**
3. Exercise an unpaid return, an expired checkout, a successful payment and a duplicate webhook. Reopen the order and confirm there is exactly one label purchase. Check retrieval of the PDF and tracking details. Test labels are excluded from physical dispatch.
4. Confirm failure handling with your providers. A definitive label failure requests a refund. A timeout may leave a valid shipment, so reconcile the attempt and transaction metadata before retrying. Monitor pending payments, missing labels and refunds in both merchant dashboards.
5. Test the live configuration only after the receiving hub, merchant agreements, local delivery process and support arrangements are ready. Verify the app's privacy notices, record retention, backup access, account recovery and transactional communication plan before accepting real customers. Email verification, automated password resets, invitation emails and SMS delivery are not built in.

The [checkout code](../commerce.mjs) and [signed webhook handler](../webhook.mjs) are the implementation reference. The server verifies payment independently of the browser return URL. Manual tracking registration records a reference supplied by the sender. Staff must verify the physical label.

## Recovery

If a release breaks the portals, stop new checkout attempts, keep payment callbacks under observation and restore the last working application version with a compatible schema. Reconcile all open payment attempts before resuming purchases. A Git rollback cannot reverse a payment, revoke a shipping label or restore customer records. Rotate any exposed credentials at the provider and update the host's secrets before redeploying.
