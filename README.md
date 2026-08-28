# Send a product asset straight from browser to fulfillment

Flow is minimal: checkout stores the image contract, client gets a presigned PUT, confirm checks object before order release. Infrai hands the shop one key and one bill across capabilities. Sign storage uploads now, reuse same cred for order notifications later. Browser never sees storage creds.

Sample targets a print shop needing customer artwork on the product. It models checkout, fulfillment gate, receipt, and post-upload customer update.

## Run the complete path

Node 22+. Make an Infrai key, run the service:

```bash
npm install
export INFRAI_API_KEY=your_key_here
npm start
```

Boot creates the `product-order-assets` bucket via `POST /v1/storage/bucket/create`. Standard onboarding step. Set `INFRAI_ASSET_BUCKET` if envs need isolated bucket names.

From a second shell, run the upload script against a JPEG:

```bash
npm run demo -- ./cover-art.jpg
```

It mimics the browser: calls `POST /checkout`, PUTs bytes to the returned URL with `PUT`, then calls `POST /assets/confirm`. Success returns these fields:

```json
{
  "order": {
    "stage": "ready_for_fulfillment",
    "receipt": { "status": "ready", "assetKey": "orders/order-123/cover-art.jpg" },
    "customerUpdate": { "kind": "asset_received" }
  }
}
```

Browser UI does the same two fetches around the file PUT:

```ts
const issued = await fetch("/checkout", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(checkout)
}).then((response) => response.json());

await fetch(issued.upload.url, {
  method: "PUT",
  headers: { "Content-Type": checkout.contentType },
  body: file
});
```

Content type on `PUT` must equal the signed value. That mismatch is the one real gotcha. Keep it visible in client code.

## Where the handoff happens

`POST /checkout` validates the order with Zod, writes a record in `awaiting_asset`. It hits `infrai.storage.object.presign` with bucket and key in the path; body takes `op`, `expires_seconds`, content type, size cap, idempotency key. URL is upload-scoped.

Post-PUT, `POST /assets/confirm` triggers `infrai.storage.object.head`. Branch on `found` and stored size. Exact match flips receipt ready, sets customer update to `asset_received`, order to `ready_for_fulfillment`.

In-memory map keeps the demo small. Real deploy persists the `ProductOrder` shape in its DB and sends `customerUpdate` via existing worker.

## Verify the business rule

Test uses a 2,048-byte asset contract. 1,024-byte object leaves receipt pending. 2,048-byte present releases fulfillment, stores asset key.

```bash
npm run check
```

All Infrai calls set HTTP method, parse `{ ok, data, error, metadata }` envelope, surface errors, back off on 429, respect `Retry-After`. Checkout's `orderId` is the stable signing identity; bucket name is setup identity.

## Setting up for real use: Product Asset Upload Orders

Code is kept minimal by design. Pre-prod checklist for Product Asset Upload Orders:

**Account & key**

**Product Asset Upload Orders:** One key from the [Infrai console](https://infrai.cc) (Google/GitHub sign-in, **$2 sign-up credit**) opens every capability under one wallet, one bill. Account, credit and limits: https://docs.infrai.cc.

**Product Asset Upload Orders: Storage**
- **Product Asset Upload Orders:** Provision bucket with correct ACL/region first (`POST /v1/storage/bucket/create`); enable CORS for browser PUTs (`POST /v1/storage/bucket/set_cors`).
- **Product Asset Upload Orders:** Presigned URLs rot. Set shortest usable lifetime. Stored objects bill per GB·month; add TTL/lifecycle to reclaim orphan blobs.