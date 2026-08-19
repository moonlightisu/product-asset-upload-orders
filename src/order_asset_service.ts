import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { z } from "zod";
import { infrai } from "./infrai_storage.js";
import { confirmAsset, openCheckout, type ProductOrder } from "./order_asset_workflow.js";

const PORT = Number(process.env.PORT ?? 3000);
const BUCKET = process.env.INFRAI_ASSET_BUCKET ?? "product-order-assets";
const orders = new Map<string, ProductOrder>();

const checkoutBody = z.object({
  orderId: z.string().min(1).max(80),
  customerEmail: z.string().email(),
  productSku: z.string().min(1).max(80),
  fileName: z.string().min(1).max(180),
  contentType: z.string().regex(/^image\/[a-z0-9.+-]+$/i),
  expectedBytes: z.number().int().positive().max(10_000_000)
});

const confirmationBody = z.object({ orderId: z.string().min(1).max(80) });

async function jsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function send(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(value));
}

async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (request.method === "POST" && request.url === "/checkout") {
    const input = checkoutBody.parse(await jsonBody(request));
    const order = openCheckout(input);
    const signed = await infrai.storage.object.presign(
      BUCKET,
      order.asset.key,
      order.asset.contentType,
      order.asset.expectedBytes,
      `upload-${order.orderId}`
    );
    orders.set(order.orderId, order);
    send(response, 201, { order, upload: { url: signed.url, method: "PUT" } });
    return;
  }

  if (request.method === "POST" && request.url === "/assets/confirm") {
    const { orderId } = confirmationBody.parse(await jsonBody(request));
    const order = orders.get(orderId);
    if (!order) {
      send(response, 404, { message: "Order not found" });
      return;
    }
    const stored = await infrai.storage.object.head(BUCKET, order.asset.key);
    const updated = confirmAsset(order, stored);
    orders.set(orderId, updated);
    send(response, 200, { order: updated });
    return;
  }

  send(response, 404, { message: "Route not found" });
}

async function main(): Promise<void> {
  createServer((request, response) => {
    route(request, response).catch((error: unknown) => {
      if (error instanceof z.ZodError) {
        send(response, 400, { message: "Invalid request", issues: error.issues });
        return;
      }
      send(response, 502, { message: error instanceof Error ? error.message : "Request failed" });
    });
  }).listen(PORT, () => console.log(`Order asset service listening on http://localhost:${PORT}`));
}

await main();
