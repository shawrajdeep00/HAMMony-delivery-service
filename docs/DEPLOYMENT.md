# Hosting and payment setup

[Overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Operator walkthrough](OPERATIONS.md) · [Configuration](#configuration-reference) · [Recovery](#recovery)

Deploy **one Cloudflare Worker with a D1 database and static assets**. The Worker serves the homepage, both portals, the films, address lookup, account and parcel requests, and signed payment callbacks. The operator controls the Cloudflare account, database and secrets. Keep staging and production on separate Workers with separate databases and provider credentials.

## Automatic releases

The [GitHub Actions workflow](../.github/workflows/checks.yml) checks pull requests and pushes to `main`. Only a passing push on the original repository's `main` branch can start a production release. Manual workflow dispatch runs tests only. A failed test leaves the previous version online.

1. Review the changes, especially the workflow, build scripts and lockfile. Merge into `main`.
2. In [Actions](https://github.com/shawrajdeep00/HAMMony-delivery-service/actions/workflows/checks.yml), watch `verify` and then `deploy`. Production jobs run one at a time. A superseded commit skips the upload.
3. The deployment builds the tested commit, uses [the release configuration script](../tools/production.mjs) to bind the existing EU D1 database and publishes the Worker and assets together. It preserves runtime variables and secrets. Keep database schema changes separate. Review, back up and apply compatible migrations before merging code that depends on them.
4. [Live checks](../checks/live.mjs) compare [release.txt](https://hammony.quaint-squid.workers.dev/release.txt) with the Git commit, compare the homepage and portals with the build, verify anonymous access restrictions and request a short range from both films. A failure at this stage means the upload already happened. Inspect the live version and follow [Recovery](#recovery) if needed. Reverting the bad commit on `main` also triggers a tested release.

The `production` GitHub environment allows only the `main` branch. Its encrypted secrets are `CLOUDFLARE_ACCOUNT_ID`, `HAMMONY_D1_ID` and `CLOUDFLARE_API_TOKEN`. Use a Cloudflare account token with Individual Workers Editor limited to `hammony`. For rotation, replace the environment secret, verify the next push and then revoke the old token. Keep app secrets and user records in Cloudflare. Do not enable a second deployment pipeline for the same Worker.

The workflow uses standard Ubuntu runners on a public repository and saves no build artifacts. Check [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) before making the repository private. [Workers Free](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) have separate runtime limits.

## Build from a clean clone

Use Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci
npm run check
npm run build
```

The check command already builds the application. Use `npm run build` on its own after edits to refresh the deployment bundle. The checks simulate paid checkout and exercise accounts, password recovery, address lookup, tariff limits, parcel handoffs and video streaming.

| Path | Purpose |
| --- | --- |
| [`dist/`](../dist/) | Tracked HTML, CSS, JavaScript, address data and media. Preserve this directory when cleaning a build. |
| `dist/client/` and `dist/server/` | Generated browser copy and application modules from [build.mjs](../build.mjs). |
| `.local/cloud-assets/` | Only this generated asset directory is uploaded through the `ASSETS` binding. Keep secrets and databases outside it. |
| [`worker.mjs`](../worker.mjs) | Wrangler entry point. Serves video requests and delegates application requests to the built Worker. |
| [`wrangler.jsonc`](../wrangler.jsonc) | Shared template for Worker routing, assets and the D1 binding. |

[The packaging script](../tools/edge.mjs) divides each original MP4 into 4 MiB parts and writes a manifest to `dist/server/videos.js`. The Worker streams the requested bytes under the original URLs, including single-range requests for seeking. The files are byte-identical to the source videos. Deploy the manifest and asset parts together.

## Connect the Cloudflare account

```sh
npx wrangler login
npx wrangler whoami
npx wrangler d1 list
```

Complete the browser sign-in with the **existing organisation account**. Confirm that the intended account owns the Worker and database before changing anything. In **Workers & Pages**, check the account’s [workers.dev subdomain](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). If the account has none, claim a subdomain there. Keep the existing subdomain when upgrading. The template sets `workers_dev` to true. Use the actual public HTTPS origin for recovery links and payment callbacks.

Make a private copy of the template alongside it in the repository root. The following command refuses to overwrite an existing configuration. Skip it when `wrangler.live.jsonc` already exists.

```sh
node -e "require('node:fs').copyFileSync('wrangler.jsonc','wrangler.live.jsonc',1)"
```

`wrangler.live.jsonc` is explicitly gitignored. Keep its Worker name aligned with the intended deployment. When several Cloudflare accounts are accessible, set the correct `account_id` in this private file. Review changes to the shared template on every upgrade and transfer relevant settings into the private copy.

## Bind D1 and apply migrations

**Existing deployment** — Reuse the database already bound to the Worker. Confirm its name and ID in the Worker’s bindings and compare them with the output of `npx wrangler d1 list`. If you cannot find the expected database, check your account and permissions before proceeding. A new empty database would leave existing accounts, orders and checkout history inaccessible.

**First installation only** — After confirming there is no database to reuse, create one in the intended account.

```sh
npx wrangler d1 create hammony --config wrangler.live.jsonc --update-config=false
```

Edit the existing `d1_databases` entry in **wrangler.live.jsonc**. Keep the binding `DB`, set `database_name` to the actual database name, add `database_id` with its exact UUID and keep `migrations_dir` set to `drizzle`. Keep the account details and database ID private.

For a database created using `--jurisdiction eu`, preserve `"jurisdiction": "eu"` on its binding. When you claim an existing installation, keep the same account, subdomain, Worker, database and secrets. Use `npx wrangler login` after the claim and check the account with `npx wrangler whoami` before updating it. Never paste an ownership link into source control, build logs or issue reports.

Review the [ordered SQL migrations](../drizzle/). On an existing deployment, take a protected backup and record a recovery point first. Inspect the migration history before applying anything. If the schema already exists but migration records are missing, reconcile the history on a copy before proceeding.

```sh
npx wrangler d1 migrations list DB --remote --config wrangler.live.jsonc
npx wrangler d1 migrations apply DB --remote --config wrangler.live.jsonc
npx wrangler d1 migrations list DB --remote --config wrangler.live.jsonc
```

The final list should have no pending migrations. Keep previously applied scripts unchanged. Add new numbered migrations for schema changes. The local preview database and its migration records stay on your machine. See [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/).

## Configuration reference

Use the Worker’s secrets for private values. Avoid placing keys in browser assets, shell command arguments, screenshots, commits or build logs.

| Name | Use |
| --- | --- |
| `DB`, `ASSETS` | D1 and static file bindings configured in Wrangler. |
| `OPERATOR_EMAIL` | The single owner mailbox. Set this before opening registration. Keep it unchanged after enrolment. |
| `OWNER_SETUP_HASH` | Lowercase SHA-256 digest of the first-owner setup token’s lowercase hexadecimal text. |
| `OWNER_SETUP_UNTIL` | Setup deadline as a string containing Unix time in **milliseconds**. |
| `OWNER_BACKUP_HASH` | Lowercase SHA-256 digest of a separate owner recovery code’s lowercase hexadecimal text. Supply before enrolment to enable one-time backup recovery. |
| `PUBLIC_ORIGIN` | Canonical HTTPS origin for reset links, with no trailing slash, path or query. |
| `RESEND_API_KEY`, `MAIL_FROM` | Sending-only API key and an authorised sender address for recovery and password-change mail. |
| `PRACTICE_CUSTOMER_ID`, `PRACTICE_COURIER_ID` | Optional IDs of two dedicated accounts for [isolated practice](OPERATIONS.md#paired-practice-accounts). Keep separate from live accounts. |
| `CHECKOUT_MODE` | Omit for manual label registration. Use `test` for merchant testing or `live` after verification. |
| `STRIPE_SECRET_KEY`, `SHIPPO_API_KEY` | Server-side credentials for the selected mode. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for the exact Stripe endpoint and mode. Required for signed events and live checkout. |

The loopback preview has its own SQLite storage. `HAMMONY_QA=1` selects a second local database. Neither local mode processes live purchases.

## Provision the first owner

Skip this step if an owner is already enrolled. The public registration form cannot claim the reserved address. An existing account cannot be promoted or overwritten through setup. Use the owner’s password recovery flow for an existing deployment.

1. Prepare a private, access-restricted directory under `.local/` outside `cloud-assets/`. Keep its contents out of shared or synced folders. Use a protected workstation and a secret manager for long-term storage.
2. Generate **two independent random strings**. The setup token contains 32 random bytes encoded as 64 lowercase hexadecimal characters. The backup code contains 16 random bytes encoded as 32 lowercase hexadecimal characters. Hash each **encoded string** as UTF-8. Retain the original values privately for the owner.
3. Put only the two digests, the setup deadline and the owner mailbox into the secret upload file. The example below creates the files locally without printing any secret. Run it immediately before a first deployment. Choose a new private working location if the files already exist.

Save the following as `.local/prepare-owner.mjs` and run `node .local/prepare-owner.mjs` from the repository root. The example uses a 30-minute setup window.

```js
import { randomBytes, createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'

const setup = randomBytes(32).toString('hex')
const backup = randomBytes(16).toString('hex')
const hash = text => createHash('sha256').update(text, 'utf8').digest('hex')
const save = (path, data) =>
  writeFileSync(path, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 })

save('.local/owner-delivery.json', { setup, backup })
save('.local/worker-secrets.json', {
  OPERATOR_EMAIL: '',
  OWNER_SETUP_HASH: hash(setup),
  OWNER_SETUP_UNTIL: String(Date.now() + 30 * 60_000),
  OWNER_BACKUP_HASH: hash(backup)
})
```

In `.local/worker-secrets.json`, replace the empty `OPERATOR_EMAIL` with the intended mailbox and add any other authorised secrets as string values. Check file access permissions on your operating system. **Upload only worker-secrets.json.** The delivery file contains the raw credentials. A setup link must stay private.

## Deploy and verify

For a **new Worker**, bind secrets in the first deployment so the reserved owner email is in effect when the site becomes reachable.

```sh
npx wrangler deploy --config wrangler.live.jsonc --secrets-file .local/worker-secrets.json
```

For an **existing Worker**, retain current secrets unless rotating them. To change several values, prepare an ignored JSON file containing only the intended changes. To change a single secret, use the interactive prompt. Either operation can publish a new Worker version. Review the target and use only the command you need.

```sh
npx wrangler secret bulk .local/worker-secrets.json --config wrangler.live.jsonc
npx wrangler secret put MAIL_FROM --config wrangler.live.jsonc
```

For subsequent code releases, rebuild and deploy using the private configuration.

```sh
npm run build
npx wrangler deploy --config wrangler.live.jsonc
```

Record the deployment version and actual HTTPS URL. See [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) for deployment and rotation options.

1. Open the published homepage and both portals at `/app#login` and `/team#login`. A signed-out request to `/api` must return HTTP 401. Check both films, including seeking. A valid byte-range request to `/media/film.mp4` or `/media/product.mp4` should return HTTP 206.
2. For first enrolment, privately provide the owner with the published origin plus `/team?owner=1#setup=<token>`, replacing the placeholder with the original setup string. Deliver the backup code privately and store it separately. The owner chooses a password and signs in at `/team?owner=1`. Confirm that **Sorting** and **Team** are available.
3. Remove the initial setup variables after successful enrolment. Keep `OPERATOR_EMAIL` and the database binding. The one-time backup digest is now in D1. Retire the plaintext delivery file and temporary upload copy after transferring their contents securely. A new setup token cannot replace the existing owner.
4. Configure the mail sender, verified domain and canonical origin. Disable click tracking on authentication mail. Request **Forgot password?** using a controlled ordinary account, verify actual receipt and open the link within 30 minutes. Confirm that the old password, previous sessions and used link fail after the change. The generic inbox message alone cannot prove delivery. Resetting the owner password also consumes the backup code.
5. Sign in as a customer and test multiple weights and addresses. Check that the selected building appears automatically and an incorrect postcode produces a correction or error. Confirm a customer cannot open dispatch and an invited courier sees only assigned stops. Test live dispatch permissions using staging accounts and a separate staging database.

The owner backup code works once for up to 90 days after enrolment. The admin **Forgot password?** form offers backup recovery when the sender is unavailable or the owner selects the code option. Public registration has no automatic email verification. Team invitations require private delivery by the owner.

## Commission the hub

- In **Sorting**, save an authorised receiving company, street, postcode, city, contact email and international telephone. The carrier label names this receiving hub. The local delivery record keeps the final recipient and matched building location.
- Check every saved label destination before dispatch. Existing drafts can hold an earlier hub address. If checkout reports a changed destination, create a new parcel with the current address.
- Add individual staff and courier accounts through **Team**. Use the [operations guide](OPERATIONS.md) to practise acceptance, assignment, codes, rescheduling and revocation. People at the hub confirm receipt, sorting and dispatch manually.
- Confirm pricing and staffing for the local service. The integrated purchase charges for postage to the hub. No separate local pickup or final-mile charge is collected.

## Verify checkout in staging

1. Connect the relevant German domestic carrier accounts to Shippo. Use Stripe and Shippo credentials for the same mode. Verify eligible EUR services with a test address your organisation controls. The published comparison and the rates returned by the connected account may differ.
2. Configure a reachable HTTPS endpoint at `/stripe/webhook`. Subscribe to `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Preserve the original body and `Stripe-Signature` header. A private sign-in gate can block Stripe before it reaches the Worker. **Keep live payments off until signed callbacks reach the handler.**
3. Exercise an unpaid return, an expired checkout, a successful payment and a duplicate webhook. Reopen the order and confirm there is exactly one label purchase. Check retrieval of the PDF and tracking details. Test labels are excluded from physical dispatch.
4. Confirm failure handling with your providers. A definitive label failure requests a refund. A timeout may leave a valid shipment, so reconcile the attempt and transaction metadata before retrying. Monitor pending payments, missing labels and refunds in both merchant dashboards.
5. Test the live configuration only after the receiving hub, merchant agreements, local delivery process and support arrangements are ready. Verify the app's privacy notices, record retention, backup access, account recovery and transactional communication plan before accepting real customers. Verify actual reset email delivery to a controlled address. Plan separate handling for customer email verification, invitations and SMS.

The [checkout code](../commerce.mjs) and [signed webhook handler](../webhook.mjs) are the implementation reference. The server verifies payment independently of the browser return URL. Manual tracking registration records a reference supplied by the sender. Staff must verify the physical label.

## Recovery

1. Pause new bookings and payments when a release fails. Record the current Worker version, intended earlier version, active database binding, migrations and open provider transactions. Keep the webhook monitored.
2. Compare the earlier version with the current schema, bindings, secrets and media manifest. Use [Cloudflare’s rollback workflow](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) only for a compatible version. Otherwise deploy a corrected release against the current schema.
3. Worker rollback leaves D1 data and provider transactions unchanged. When data recovery is necessary, preserve the current database, evaluate the recovery point with writes paused, and validate a restored copy before redirecting production. Reconcile all payments, labels and refunds with their providers.
4. Verify owner access, customer privacy, courier assignment, pending purchases and callbacks before reopening service. Rotate exposed credentials at the provider and update Worker secrets. Never clear a database to regain owner access.
