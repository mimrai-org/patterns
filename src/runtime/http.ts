const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export async function readJsonResponse(response: Response, maxBytes = MAX_RESPONSE_BYTES): Promise<unknown> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`response exceeds ${maxBytes} bytes`);
  }
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new Error(`response exceeds ${maxBytes} bytes`);
  return JSON.parse(text);
}

export function isLoopback(url: URL): boolean {
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname);
}
