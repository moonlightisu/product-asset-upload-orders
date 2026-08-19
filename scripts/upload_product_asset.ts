import { readFile } from "node:fs/promises";
import { basename } from "node:path";

const assetPath = process.argv[2];
if (!assetPath) throw new Error("Run with an image path: npm run demo -- ./product.jpg");

const bytes = await readFile(assetPath);
const orderId = `order-${Date.now()}`;
const checkout = await fetch("http://localhost:3000/checkout", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    orderId,
    customerEmail: "creator@example.com",
    productSku: "PRINT-CUSTOM-01",
    fileName: basename(assetPath),
    contentType: "image/jpeg",
    expectedBytes: bytes.byteLength
  })
});
if (!checkout.ok) throw new Error(await checkout.text());
const issued = (await checkout.json()) as { upload: { url: string; method: "PUT" } };

const upload = await fetch(issued.upload.url, {
  method: "PUT",
  headers: { "Content-Type": "image/jpeg" },
  body: bytes
});
if (!upload.ok) throw new Error(`Upload returned HTTP ${upload.status}`);

const confirmation = await fetch("http://localhost:3000/assets/confirm", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ orderId })
});
if (!confirmation.ok) throw new Error(await confirmation.text());
console.log(JSON.stringify(await confirmation.json(), null, 2));
