import { createHash, createHmac, timingSafeEqual } from "crypto";

export const LICENSE_SESSION_TTL_SECONDS = 300;
export const LICENSE_HEARTBEAT_INTERVAL_SECONDS = 90;
export const LICENSE_CHALLENGE_TTL_SECONDS = 90;

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function hmacBase64Url(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value, "utf8").digest("base64url");
}

export function deriveLicenseSessionKey(sessionToken: string, serverSecret: string): string {
  return hmacBase64Url(
    serverSecret,
    `MR0C-LICENSE-SESSION-KEY-V1\n${sessionToken}`
  );
}

export function safeEqualText(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function cleanString(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export function isValidProductId(value: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
}

export function licenseCorsHeaders(origin: string | null): Headers {
  const headers = new Headers();
  headers.set("Access-Control-Allow-Origin", origin || "*");
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  headers.set("Cache-Control", "no-store");
  return headers;
}

export function getLicenseServerSecret(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}
