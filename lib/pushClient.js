"use client";
// Turning notifications on and off on this phone.
export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const isHomeScreenApp = () =>
  typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true);

function keyBytes(base64) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function registerWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try { return await navigator.serviceWorker.register("/sw.js"); } catch (_) { return null; }
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function turnOn(api) {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(perm === "denied"
    ? "Notifications are blocked. Turn them on in iPhone Settings → Notifications → Budget Savy."
    : "Notifications weren't turned on.");
  const reg = (await navigator.serviceWorker.getRegistration()) || (await registerWorker());
  await navigator.serviceWorker.ready;
  const { publicKey } = await fetch("/api/push/key").then((r) => r.json());
  if (!publicKey) throw new Error("Couldn't get the notification key. Did you run supabase/updates/003-notifications.sql?");
  const sub = (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  const device = /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : "Browser";
  await api("/api/push/subscribe", { subscription: sub.toJSON(), device });
  return true;
}

export async function turnOff(api) {
  const sub = await currentSubscription();
  if (!sub) return;
  await api("/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}
