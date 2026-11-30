"use client";
// Face ID lock. Uses a passkey saved on this iPhone: unlocking asks for Face ID
// (or your passcode). It's a screen lock for this device; your data is still
// protected by your login and the database's privacy rules.
const KEY = "budget-savy-lock";

export function lockSettings() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (_) { return null; }
}
function saveSettings(v) {
  try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch (_) {}
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function lockSupported() {
  try {
    return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch (_) { return false; }
}

export async function enableLock(email, after = 1) {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: "Budget Savy" },
      user: { id: random(16), name: email || "Budget Savy", displayName: "Budget Savy lock" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      timeout: 60000,
    },
  });
  saveSettings({ id: b64(cred.rawId), after });
  return true;
}

export function setLockAfter(after) {
  const s = lockSettings(); if (s) saveSettings({ ...s, after });
}
export function disableLock() { saveSettings(null); }

export async function unlock() {
  const s = lockSettings(); if (!s) return true;
  await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: "public-key", id: unb64(s.id) }],
      userVerification: "required",
      timeout: 60000,
    },
  });
  return true;
}
