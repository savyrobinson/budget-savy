// Checks that a webhook really came from Plaid (Plaid-Verification header, ES256 JWT).
import crypto from "crypto";
import { plaid } from "./plaid";

const keys = new Map(); // kid → public key, so we only ask Plaid once per key

const b64url = (s) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

export async function verifyPlaidWebhook(rawBody, jwt) {
  if (!jwt) return false;
  const parts = jwt.split(".");
  if (parts.length !== 3) return false;
  let header, payload;
  try { header = JSON.parse(b64url(parts[0]).toString("utf8")); payload = JSON.parse(b64url(parts[1]).toString("utf8")); }
  catch (_) { return false; }
  if (header.alg !== "ES256" || !header.kid) return false;

  let key = keys.get(header.kid);
  if (!key) {
    const { data } = await plaid().webhookVerificationKeyGet({ key_id: header.kid });
    if (data.key.expired_at) return false;
    const { kty, crv, x, y } = data.key;
    key = crypto.createPublicKey({ key: { kty, crv, x, y }, format: "jwk" });
    keys.set(header.kid, key);
  }
  const ok = crypto.verify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), { key, dsaEncoding: "ieee-p1363" }, b64url(parts[2]));
  if (!ok) return false;
  if (!payload.iat || Date.now() / 1000 - payload.iat > 5 * 60) return false; // no older than 5 minutes
  const hash = crypto.createHash("sha256").update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(hash), b = Buffer.from(String(payload.request_body_sha256 || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
