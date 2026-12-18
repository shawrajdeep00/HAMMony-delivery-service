# Run a parcel through HAMMony

[Project overview](../README.md) · [Start locally](#start-locally) · [Set up the team](#set-up-the-team) · [Pickup and delivery](#pickup-and-delivery) · [Hub collection](#hub-collection) · [Troubleshooting](#troubleshooting)

This walkthrough exercises two local orders. The first leaves the sender by courier, reaches the carrier, passes through sorting and arrives at the recipient’s door. The second starts with a drop-off and ends with collection at the hub. You can finish both without paying, buying postage or contacting anyone.

**Use the loopback preview only for these examples.** The references below are invented strings for local testing. They are not shipping labels or evidence of payment. Don't open carrier checkout, call a number, request directions or dispatch a real parcel.

## Start locally

With Node.js 24 installed, run the preview from the repository root.

```sh
node preview.mjs
```

Open [the homepage](http://127.0.0.1:4189/) using the exact host and port shown. Keep the terminal open. The preview creates a local SQLite database in `.local/` and applies the migrations automatically. Stopping the server with Ctrl+C preserves your records. The preview injects a local owner identity, so keep it on loopback.

For a separate practice database, set `HAMMONY_QA=1` **before** launching. For example, start it from PowerShell with these commands.

```powershell
$env:HAMMONY_QA = '1'
node preview.mjs
```

Use separate browser **profiles** for the roles below. Ordinary tabs share the same session, as do multiple private windows in some browsers. Check the role badge after signing in. Press **Refresh** in the receiving workspace after another role changes a parcel.

| Role | Open locally | What to check |
| --- | --- | --- |
| Owner | [Sorting](http://127.0.0.1:4189/team#hub) · [Team](http://127.0.0.1:4189/team#people) | Sets the receiving address, grants roles and can operate the hub. |
| Customer | [Create account](http://127.0.0.1:4189/app#register) · [My parcels](http://127.0.0.1:4189/app#orders) | Sees their own orders and the current handoff code. |
| Hub staff | [Pickups](http://127.0.0.1:4189/team#pickups) · [Sorting](http://127.0.0.1:4189/team#hub) · [Deliveries](http://127.0.0.1:4189/team#courier) | Approves requests, sorts parcels, assigns couriers and handles collection. |
| Courier | [Pickups](http://127.0.0.1:4189/team#pickups) · [Deliveries](http://127.0.0.1:4189/team#courier) | Sees assigned stops, with the sender location for pickup and the recipient location for delivery. |

## Set up the team

1. **Owner** · In a fresh profile, open **Sorting → Set up hub**. Use **Edit address** if the preview already has a hub. Enter the fictional hub data below and select **Save hub address**. Contact fields are optional in local preview.
2. **Owner** · Open **Team**. Use `desk@example.invalid` with role **Hub staff**, then **Create invitation link → Copy link**. Open the link in the staff profile. Repeat with `rider@example.invalid` and **Courier** in a separate profile. No email is sent.
3. **Staff and courier** · In each profile, use the exact invited address. Select **Create account** with a new password of 12–128 characters, or **Sign in** if that address already has an account. Each link works once and expires in 48 hours. The owner can replace an unused link or remove access later. Revoking a courier returns assigned stops to the operator.
4. **Customer** · Open [Create account](http://127.0.0.1:4189/app#register) in the customer profile. Choose a fictional name and `sender@example.invalid`. The customer needs no invitation. If already registered, use [customer sign-in](http://127.0.0.1:4189/app#login).

Use invented input like this to satisfy the form's street, house number and postcode checks. The place names are deliberately fictional. The map pins are independent of these inputs.

| Form | Name | Street and house number | Postcode | City |
| --- | --- | --- | --- | --- |
| Receiving hub | Local Test Hub | QA-HUB-ONLY 101 | 59063 | Hamm |
| Sender | Test Sender | QA-ORIGIN-ONLY 202 | 59065 | Hamm |
| Recipient | Test Recipient | QA-DESTINATION-ONLY 303 | 59067 | Hamm |

## Pickup and delivery

### 1. Compare and request

1. **Customer** · Open [Arrange a pickup](http://127.0.0.1:4189/app?pickup=1#send). Choose **Send**, enter **30 × 20 × 10 cm** and **2 kg**, then **Compare prices**. Choose an eligible carrier. These are published postage estimates to the hub. Transit estimates start at carrier acceptance and exclude pickup and local delivery.
2. Keep **Pickup in Hamm** selected. Choose a date from tomorrow through the next 21 days, Monday to Saturday, and a window in Hamm local time. For the required phone field use a non-dialled test value such as `+12025550123`. Fill in the sender and recipient using the table. Select **Home delivery** and a preferred time.
3. On the shared map select **Pickup**, then **Pin centre**. Switch to **Recipient**, pan slightly and place a second pin. Do this after entering addresses because an address edit can clear a pin. Select **Save and review**, then **Request pickup**. Saving alone produces a private draft.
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

Create a second parcel through [Choose hub collection](http://127.0.0.1:4189/app?collect=1#send). Choose **Drop off myself** for the sender and **Hub collection** for the recipient. These are independent choices. Supply the recipient pin even for hub collection. After **Save and review**, enter `LOCAL-ONLY-COLLECT-002` and choose **Register parcel for sorting**. No pickup request or courier assignment is needed.

In **Sorting**, have staff choose **Confirm arrival → Finish sorting → Ready for collection**. Get the new code from the customer’s **My parcels**. Staff use **Confirm collection** and enter that code. Check for **Collected**. This parcel should not appear in the home-delivery heatmap.

For a return, [start a return](http://127.0.0.1:4189/app?return=1#send) and follow the same steps with **Return** selected. This records a return shipment. Refunds are handled by the retailer.

## Local checks and merchant test mode

The stock preview does not load payment credentials. Both commands below run against separate in-memory databases with external requests disabled. The second exercises the local preview identity model. Neither buys postage.

```sh
node test.mjs
node test.mjs --preview
```

**Merchant test mode is separate.** A staging deployment with `CHECKOUT_MODE=test` and matching Stripe and Shippo test accounts can exercise rate retrieval, checkout and label generation. Its test labels cannot enter the physical pickup, sorting or delivery queues. Use the local manual-reference walkthrough above to exercise those queues. A live deployment needs an authorised hub, merchant and carrier accounts, and a reachable signed payment webhook. Never put secrets, invitation URLs or customer records in the repository.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Preview rejects the link | Use `http://127.0.0.1:4189/` exactly, not a file URL or a different hostname. |
| Wrong role or missing Team menu | Verify the profile badge. Only the owner manages roles. For the preview owner, sign out of the local account and use **Continue with ChatGPT** on [team sign-in](http://127.0.0.1:4189/team#login). |
| Pickup disappeared after approval | The customer must register the reference. If the date was changed before registration, approval may be needed again. |
| A courier sees no stops | Check that the invitation was accepted, the shipment has reached the right stage and the assignment was confirmed. Couriers cannot be assigned their own orders. Refresh after changing roles or assignments. |
| Reference rejected | Use a fresh synthetic suffix for each local exercise. Active references are unique per carrier. |
| Code rejected | Use the current code from the sender’s account, preserving leading zeros. Five incorrect attempts trigger a 15-minute lock. |
| Map is blank | Street tiles need internet access. Check connectivity and use the map controls to centre on Hamm. Empty queues have no markers. |
| A record changed during an action | Refresh the workspace and read the current history before retrying. For an unresolved payment, reopen the existing checkout rather than creating a second purchase. |
