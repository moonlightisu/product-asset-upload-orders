const BASE_URL = "https://api.infrai.cc";

type InfraiError = { message?: string; hint?: string };
type Envelope<T> = {
  ok: boolean;
  data?: T;
  error?: InfraiError;
  metadata?: unknown;
};

function apiKey(): string {
  const value = process.env.INFRAI_API_KEY;
  if (!value) throw new Error("Set INFRAI_API_KEY before starting the service");
  return value;
}

function retryDelay(response: Response, attempt: number): number {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return seconds * 1000;
    const dateDelay = Date.parse(retryAfter) - Date.now();
    if (dateDelay > 0) return dateDelay;
  }
  return 250 * 2 ** attempt;
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(BASE_URL + path, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        "Content-Type": "application/json"
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    if (response.status === 429 && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, retryDelay(response, attempt)));
      continue;
    }

    const envelope = (await response.json()) as Envelope<T>;
    if (!envelope.ok) {
      throw new Error(envelope.error?.hint ?? envelope.error?.message ?? "Infrai request failed");
    }
    if (envelope.data === undefined) throw new Error("Infrai response did not include data");
    return envelope.data;
  }
  throw new Error("Infrai request retry budget exhausted");
}

export type PresignedPut = { url: string; method?: string };
export type ObjectHead = { ok: true; found: boolean; size?: number; content_type?: string };

export const infrai = {
  storage: {
    bucket: {
      create: (name: string) =>
        call<unknown>("POST", "/v1/storage/bucket/create", { name })
    },
    object: {
      presign: (bucket: string, key: string, contentType: string, maxBytes: number, requestId: string) =>
        call<PresignedPut>(
          "POST",
          `/v1/storage/object/presign/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`,
          {
            op: "put",
            expires_seconds: 600,
            content_type: contentType,
            max_bytes: maxBytes,
            idempotency_key: requestId
          }
        ),
      head: (bucket: string, key: string) =>
        call<ObjectHead>(
          "GET",
          `/v1/storage/object/head/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`
        )
    }
  }
};
