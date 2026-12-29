# Run a parcel through HAMMony

[Project overview](../README.md) · [Start locally](#start-locally) · [Set up the team](#set-up-the-team) · [Account recovery](#account-recovery) · [Pickup and delivery](#pickup-and-delivery) · [Hub collection](#hub-collection) · [Troubleshooting](#troubleshooting)

This walkthrough exercises two local orders. The first leaves the sender by courier, reaches the carrier, passes through sorting and arrives at the recipient’s door. The second starts with a drop-off and ends with collection at the hub. You can finish both without paying, buying postage or contacting anyone.

**Use these examples only in local preview.** The references and contacts below are for testing. The sample addresses identify real buildings for the address lookup. Never send a parcel to them, call a test number or open carrier checkout for these exercises.

## Start locally

Install Node.js 24, then run this command from the repository root for the first local owner.

```sh
npm run setup:local
```

The command starts the loopback preview and prints a private setup link. Open the link, choose a unique password of 12–128 characters and sign in at [Administrator sign-in](http://127.0.0.1:4189/team?owner=1) as `operator@localhost.invalid`. The email is reserved for local development. Store any recovery code privately. Do not copy tokens or passwords into issues, screenshots or commits.

For later sessions run `npm start`. This opens the same database without automatically signing you in. The preview creates `.local/parcels.sqlite` and applies pending migrations automatically. Stopping the server with Ctrl+C preserves your records. Keep it on [http://127.0.0.1:4189/](http://127.0.0.1:4189/).

For a separate QA database set `HAMMONY_QA=1` before first setup and every subsequent start. In PowerShell, use

```powershell
$env:HAMMONY_QA = '1'
npm run setup:local
```

Use separate browser **profiles** for the roles below. Ordinary tabs share the same session, as do multiple private windows in some browsers. Check the role badge after signing in. Press **Refresh** in the receiving workspace after another role changes a parcel.

| Role | Open locally | What to check |
| --- | --- | --- |
| Owner | [Sign in](http://127.0.0.1:4189/team?owner=1) · [Sorting](http://127.0.0.1:4189/team#hub) · [Team](http://127.0.0.1:4189/team#people) | Sets the receiving address, grants roles and can operate the hub. |
| Customer | [Create account](http://127.0.0.1:4189/app#register) · [My parcels](http://127.0.0.1:4189/app#orders) | Sees their own orders and the current handoff code. |
| Hub staff | [Pickups](http://127.0.0.1:4189/team#pickups) · [Sorting](http://127.0.0.1:4189/team#hub) · [Deliveries](http://127.0.0.1:4189/team#courier) | Approves requests, sorts parcels, assigns couriers and handles collection. |
| Courier | [Pickups](http://127.0.0.1:4189/team#pickups) · [Deliveries](http://127.0.0.1:4189/team#courier) | Sees assigned stops, with the sender location for pickup and the recipient location for delivery. |

## Set up the team

1. **Owner** · In the signed-in owner profile, open **Sorting → Set up hub**. Use **Edit address** if the preview already has a hub. Enter the local test hub details below and select **Save hub address**. Contact fields are optional in local preview.
2. **Owner** · Open **Team**. Use `desk@example.invalid` with role **Hub staff**, then **Create invitation link → Copy link**. Open the link in the staff profile. Repeat with `rider@example.invalid` and **Courier** in a separate profile. No email is sent.
3. **Staff and courier** · In each profile, use the exact invited address. Select **Create account** with a new password of 12–128 characters, or **Sign in** if that address already has an account. Each link works once and expires in 48 hours. The owner can replace an unused link or remove access later. Revoking a courier returns assigned stops to the operator.
4. **Customer** · Open [Create account](http://127.0.0.1:4189/app#register) in the customer profile. Choose a fictional name and `sender@example.invalid`. The customer needs no invitation. If already registered, use [customer sign-in](http://127.0.0.1:4189/app#login).

Use these local test values. The application matches the sender and recipient against the [Hamm building index](../tools/addresses/README.md). The names are fictional. The test hub is a placeholder for this exercise.

| Form | Name | Street and house number | Postcode | City |
| --- | --- | --- | --- | --- |
| Receiving hub | Local Test Hub | QA-HUB-ONLY 101 | 59063 | Hamm |
| Sender | Test Sender | Theodor-Heuss-Platz 16 | 59065 | Hamm |
| Recipient | Test Recipient | Ostenallee 12a | 59063 | Hamm |

## Account recovery

- **Reset by email** — Open the relevant sign-in page and select **Forgot password?**. On a configured deployment, enter the account email and open the single-use link within 30 minutes. Enter the new password twice and sign in again. The confirmation protects account privacy, so it cannot tell you whether the email address is registered.
- **Owner recovery code** — From [Administrator sign-in](http://127.0.0.1:4189/team?owner=1), select **Forgot password?**. If the code form opens, enter the administrator email and the recovery code issued during setup. If email recovery is also available, choose the code option. The code works once, for up to 90 days after owner enrolment. A password reset invalidates it, existing sign-ins and all outstanding reset links.
- **Local testing** — The stock preview has no outgoing email service. Test the mail flow with `node checks/recovery.mjs` or configure a sender in a controlled staging deployment. Addresses ending in `.invalid` cannot receive mail. For a fresh owner exercise, choose a separate empty QA database. Running setup again cannot overwrite an existing owner.
- **Production** — Follow the [deployment guide](DEPLOYMENT.md) for private owner provisioning and email setup. Send invitation links and recovery instructions only to their intended recipients. A new customer registration cannot claim the owner email.

## Pickup and delivery

### 1. Compare and request

1. **Customer** · Open [Arrange a pickup](http://127.0.0.1:4189/app?pickup=1#send). Choose **Send**, enter **41.5 × 25 × 12.5 cm** and **8.5 kg**, then **Compare prices**. Choose an eligible carrier. These are published postage estimates to the hub. Transit estimates start at carrier acceptance and exclude pickup and local delivery.
2. Keep **Pickup in Hamm** selected. Choose a date from tomorrow through the next 21 days, Monday to Saturday, and a window in Hamm local time. For the required phone field use a non-dialled test value such as `+12025550123`. Fill in the sender and recipient using the table. Select **Home delivery** and a preferred time.
3. Wait for **Address found** on both addresses. Select **Pickup** or **Recipient** to inspect the corresponding marker. Use **View on map** to revisit a location. A spelling or postcode mismatch may offer correction buttons. Review and select the intended address or correct the fields. Choose **Save and review**, then **Request pickup**. Saving alone produces a private draft.
4. **Hub staff** · Refresh **Pickups**. Confirm that the request is visible and choose **Approve pickup**. Approval requires a configured hub. The request now leaves the active queue while the sender registers postage. To test rejection on a different request, choose **Cancel request** instead.

### 2. Register a local reference and assign the stop

1. **Customer** · Refresh **My parcels**. Open **Review & buy label**. Skip the external **Buy label** link. Type `LOCAL-ONLY-HOME-001` into **Carrier tracking number** and choose **Register label for pickup**. This only records the reference. In real operations the sender must already have valid carrier postage addressed to the receiving hub.
2. **Hub staff** · Refresh **Pickups**. The status is **Awaiting pickup**. In **Assigned courier**, select the accepted courier and **Confirm assignment**. Leaving **Hub operator** selected keeps the work with dispatch.
3. **Courier** · Refresh **Pickups** and select **Start pickup**. To exercise a failed stop, choose **Report an issue → Sender unavailable → Record attempt**. Then choose **Retry pickup**. Alternatively, the customer or desk can **Reschedule**. A changed schedule clears the assignment, so the desk must assign it again.
4. **Customer** · Open **My parcels → View handoff code**. Read the six digits labelled **Pickup code**. **Courier** · Choose **Confirm pickup**, enter that code and confirm. Then choose **Handed to carrier**. The pickup disappears from the courier’s queue and the hub sees **Expected at hub**. The pickup code is consumed.

### 3. Sort and deliver

1. **Hub staff** · Open **Sorting**. Find the synthetic reference, choose **Confirm arrival**, then **Finish sorting**. A home-delivery parcel now moves to **Deliveries**. The sender’s account receives a new handoff code at hub receipt.
2. **Hub staff** · In **Deliveries**, assign the delivery courier. The pickup assignment did not carry over. **Courier** · Refresh **Deliveries**, inspect the stop and choose **Start delivery**. To exercise a second attempt, use **Report an issue → Recipient unavailable → Record attempt**, then **Retry delivery**. Dispatch can also reassign after a failed attempt.
3. **Customer** · Open **View handoff code** again. The sender normally shares this new code with the recipient. **Courier** · Select **Confirm delivery**, enter the current code and confirm. **My parcels** should show **Delivered**, with both handoffs recorded in history and no remaining code. The stop leaves the active route.
4. **Hub staff** · Open [Heatmap](http://127.0.0.1:4189/team#heat). A home-delivery parcel contributes from hub receipt onward. The time filter uses receipt time. The map groups locations into areas. The courier map instead groups stops by street and postcode.

## Hub collection

Create a second parcel through [Choose hub collection](http://127.0.0.1:4189/app?collect=1#send). Choose **Drop off myself** for the sender and **Hub collection** for the recipient. These are independent choices. Use the same recipient address and confirm its automatic match. After **Save and review**, enter `LOCAL-ONLY-COLLECT-002` and choose **Register parcel for sorting**. No pickup request or courier assignment is needed.

In **Sorting**, have staff choose **Confirm arrival → Finish sorting → Ready for collection**. Get the new code from the customer’s **My parcels**. Staff use **Confirm collection** and enter that code. Check for **Collected**. This parcel should not appear in the home-delivery heatmap.

For a return, [start a return](http://127.0.0.1:4189/app?return=1#send) and follow the same steps with **Return** selected. This records a return shipment. Refunds are handled by the retailer.

## Local checks and merchant test mode

The stock preview has no merchant credentials. Run these checks locally to verify parcel transitions, address matches, identity, recovery and simulated transactions.

```sh
node test.mjs
node checks/geocode.mjs
node checks/recovery.mjs
node checks/checkout.mjs
```

### Paired practice accounts

A deployment can designate two separate accounts as a practice pair through `PRACTICE_CUSTOMER_ID` and `PRACTICE_COURIER_ID`. These settings contain account IDs. Public registration cannot select a practice role. Use separate browser profiles and check for the **Test account** banner before starting.

1. As the practice customer, enter the sample dimensions and use **Pickup in Hamm** plus **Home delivery**. Save the shipment and select **Request test pickup**. The assigned practice courier can now see it in **Pickups**.
2. As the courier, start the pickup, verify the sender’s current code and choose **Handed to carrier**. Simulated hub sorting moves the shipment to **Deliveries**. Start delivery and confirm with the fresh code from the customer’s parcel details.
3. For the other journey, choose **Drop off myself** and **Hub collection**. After **Simulate drop-off**, choose **Simulate hub collection** in the customer’s parcel details.

Practice parcels stay out of real dispatch, analytics and payments. No real label is issued. These accounts need no access to the operating team.

**Merchant test mode is separate.** A staging deployment with `CHECKOUT_MODE=test` and matching Stripe and Shippo test accounts can exercise rate retrieval, checkout and label generation. Its test labels cannot enter the physical pickup, sorting or delivery queues. Use the local manual-reference walkthrough above to exercise those queues. A live deployment needs an authorised hub, merchant and carrier accounts, and a reachable signed payment webhook. Never put secrets, invitation URLs or customer records in the repository.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Preview rejects the link | Open `http://127.0.0.1:4189/` exactly while the server is running. |
| Wrong role or missing Team menu | Check the profile badge. Only the owner manages roles. For the local owner, open [administrator sign-in](http://127.0.0.1:4189/team?owner=1) and use the password set during owner setup. |
| No matching building | Check the spelling, postcode and any letter after the house number. A new building may require a refreshed address index. Only select a suggestion if it identifies the intended building. |
| No reset email | Confirm the deployment has a sender, check the mailbox and spam folder, and allow time for delivery. Practice accounts are excluded. Review delivery failures in the mail provider’s dashboard without exposing reset links. |
| Pickup disappeared after approval | The customer must register the reference. If the date was changed before registration, approval may be needed again. |
| A courier sees no stops | Check that the invitation was accepted, the shipment has reached the right stage and the assignment was confirmed. Couriers cannot be assigned their own orders. Refresh after changing roles or assignments. |
| Reference rejected | Use a fresh synthetic suffix for each local exercise. Active references are unique per carrier. |
| Code rejected | Use the current code from the sender’s account, preserving leading zeros. Five incorrect attempts trigger a 15-minute lock. |
| Map is blank | Street tiles need internet access. Check connectivity and use the map controls to centre on Hamm. Empty queues have no markers. |
| A record changed during an action | Refresh the workspace and read the current history before retrying. For an unresolved payment, reopen the existing checkout rather than creating a second purchase. |
