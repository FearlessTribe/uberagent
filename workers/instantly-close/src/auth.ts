import type { Env } from "./types";

/** Instantly → Worker: optional shared secret via X-Webhook-Secret header. */
export function checkInstantlySecret(req: Request, env: Env): boolean {
  if (!env.WEBHOOK_SECRET) return true;
  const got = req.headers.get("X-Webhook-Secret");
  return got === env.WEBHOOK_SECRET;
}

/**
 * Close webhook HMAC (sha256 of timestamp + payload, key = hex signature_key).
 * Headers: close-sig-hash, close-sig-timestamp
 * If CLOSE_WEBHOOK_SECRET is unset, accept (for local curl tests).
 */
export async function checkCloseSignature(
  req: Request,
  env: Env,
  rawBody: string
): Promise<boolean> {
  if (!env.CLOSE_WEBHOOK_SECRET) return true;

  const hash = req.headers.get("close-sig-hash");
  const timestamp = req.headers.get("close-sig-timestamp");
  if (!hash || !timestamp) return false;

  // Reject very old timestamps (> 5 min) to limit replay
  const ts = Number(timestamp);
  if (Number.isFinite(ts)) {
    const ageMs = Math.abs(Date.now() - ts * 1000);
    if (ageMs > 5 * 60 * 1000) return false;
  }

  const keyBytes = hexToBytes(env.CLOSE_WEBHOOK_SECRET);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const data = new TextEncoder().encode(`${timestamp}${rawBody}`);
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, data);
  const expected = bytesToHex(new Uint8Array(sig));
  return timingSafeEqual(expected, hash.toLowerCase());
}

function hexToBytes(hex: string): ArrayBuffer {
  const clean = hex.replace(/^0x/, "").trim();
  if (clean.length % 2 !== 0) throw new Error("invalid hex key");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out.buffer;
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
