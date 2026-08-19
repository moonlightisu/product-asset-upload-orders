export type OrderStage = "awaiting_asset" | "ready_for_fulfillment";

export type ProductOrder = {
  orderId: string;
  customerEmail: string;
  productSku: string;
  asset: {
    key: string;
    contentType: string;
    expectedBytes: number;
  };
  stage: OrderStage;
  receipt: { status: "pending" | "ready"; assetKey?: string };
  customerUpdate: { kind: "upload_requested" | "asset_received" };
};

export function openCheckout(input: {
  orderId: string;
  customerEmail: string;
  productSku: string;
  fileName: string;
  contentType: string;
  expectedBytes: number;
}): ProductOrder {
  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
  return {
    orderId: input.orderId,
    customerEmail: input.customerEmail,
    productSku: input.productSku,
    asset: {
      key: `orders/${input.orderId}/${safeName}`,
      contentType: input.contentType,
      expectedBytes: input.expectedBytes
    },
    stage: "awaiting_asset",
    receipt: { status: "pending" },
    customerUpdate: { kind: "upload_requested" }
  };
}

export function confirmAsset(
  order: ProductOrder,
  stored: { found: boolean; size?: number }
): ProductOrder {
  if (!stored.found || stored.size !== order.asset.expectedBytes) return order;

  return {
    ...order,
    stage: "ready_for_fulfillment",
    receipt: { status: "ready", assetKey: order.asset.key },
    customerUpdate: { kind: "asset_received" }
  };
}
