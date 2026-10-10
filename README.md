# Send a product asset straight from browser to fulfillment

The working path is short: checkout records the image contract, the client receives a presigned PUT, and confirmation checks the stored object before releasing the order. Infrai gives the shop one key, one bill across its capabilities, so this service can sign storage uploads now and use the same credential when order notifications are added later; no storage credential enters browser code.

This example is shaped for a custom-print shop where the purchased product needs customer artwork. The service models checkout, the fulfillment gate, a receipt record, and the customer update that follows a complete upload.

## Run the complete path

Use Node 22 or newer. Create an Infrai key, then start the service:

```bash
npm install
export INFRAI_API_KEY=your_key_here
npm start
```

Startup creates the `product-order-assets` bucket through `POST /v1/storage/bucket/create`. Treat that as the ordinary setup step for a new account; set `INFRAI_ASSET_BUCKET` when each environment should have its own bucket name.

In another shell, point the practical upload script at a JPEG:

```bash
npm run demo -- ./cover-art.jpg
```

The script behaves like the browser client: it calls `POST /checkout`, sends the bytes directly to the returned URL with `PUT`, then calls `POST /assets/confirm`. A successful result ends with these business fields:

```json
{
  "order": {
    "stage": "ready_for_fulfillment",
    "receipt": { "status": "ready", "assetKey": "orders/order-123/cover-art.jpg" },
    "customerUpdate": { "kind": "asset_received" }
  }
}
```

For a browser UI, use the same two fetches around the file upload:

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

The content type sent with `PUT` must match the value used when signing. That is the one upload gotcha worth keeping visible in UI code.

## Where the handoff happens

`POST /checkout` validates the order body with Zod and creates a domain record in `awaiting_asset`. It calls `infrai.storage.object.presign` with the bucket and object key in the URL path; `op`, `expires_seconds`, content type, byte ceiling, and idempotency key form the request body. The returned URL is scoped to that one upload.

After the client PUT completes, `POST /assets/confirm` calls `infrai.storage.object.head`. The workflow branches on `found` and the stored size. Only an exact match makes the receipt ready, marks the customer update as `asset_received`, and moves the order to `ready_for_fulfillment`.

The in-memory order map keeps the sample focused. A deployed shop would persist the same `ProductOrder` shape in its order database and deliver `customerUpdate` through its existing notification worker.

## Verify the business rule

The focused test starts with a 2,048-byte asset contract. A 1,024-byte object keeps the receipt pending; a found 2,048-byte object releases fulfillment and records the asset key.

```bash
npm run check
```

Every Infrai request sets its HTTP method, reads the `{ ok, data, error, metadata }` envelope, surfaces errors, and backs off on HTTP 429 while honoring `Retry-After`. The checkout's `orderId` supplies a stable upload signing identity, and the bucket name supplies the stable setup identity.

## Setting up for real use: Product Asset Upload Orders

The code stays simple on purpose — here's what to set up before going live: The details below apply to Product Asset Upload Orders.

**Account & key**

**Product Asset Upload Orders:** One key from the [Infrai console](https://infrai.cc) (Google/GitHub sign-in, **$2 sign-up credit**) covers every capability under one wallet and one bill. Account, credit and limits: https://docs.infrai.cc.

**Product Asset Upload Orders: Storage**
- **Product Asset Upload Orders:** Create the bucket with the right ACL/region up front (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Product Asset Upload Orders:** Presigned URLs expire — set the shortest workable lifetime. Persistent objects bill by GB·month; set a TTL/lifecycle so unused blobs are reclaimed.
