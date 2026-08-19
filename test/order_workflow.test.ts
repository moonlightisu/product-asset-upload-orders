import assert from "node:assert/strict";
import test from "node:test";
import { confirmAsset, openCheckout } from "../src/order_asset_workflow.js";

test("moves a custom product order to fulfillment only after the complete asset arrives", () => {
  const order = openCheckout({
    orderId: "ord-1042",
    customerEmail: "maker@example.com",
    productSku: "PRINT-CUSTOM-01",
    fileName: "front cover.jpg",
    contentType: "image/jpeg",
    expectedBytes: 2048
  });

  const partial = confirmAsset(order, { found: true, size: 1024 });
  assert.equal(partial.stage, "awaiting_asset");
  assert.equal(partial.receipt.status, "pending");

  const complete = confirmAsset(order, { found: true, size: 2048 });
  assert.equal(complete.stage, "ready_for_fulfillment");
  assert.deepEqual(complete.receipt, {
    status: "ready",
    assetKey: "orders/ord-1042/front-cover.jpg"
  });
  assert.equal(complete.customerUpdate.kind, "asset_received");
});
