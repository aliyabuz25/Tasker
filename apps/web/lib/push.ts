import { api } from "@/lib/api";
import { askNotes, forgetPhone, isNative, noteState } from "@/lib/native";

/** Can this device ring while the app is closed? ios: an iPhone needs the app on its home screen first; tab: allowed, but only while Tasker is open; insecure: no HTTPS. */
export type PushState = "on" | "tab" | "insecure" | "off" | "denied" | "ios" | "unsupported";

const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const registered = () => navigator.serviceWorker.register("/sw.js");
const keyBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function pushState(): Promise<PushState> {
  if (isNative()) return noteState();   // the phone rings by itself, no push service is needed
  if (typeof window !== "undefined" && !window.isSecureContext) return "insecure";
  if (!supported()) return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "ios" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission === "default") return "off";
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  return sub ? "on" : "tab";
}

async function subscribe() {
  await registered();
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await api<{ publicKey: string }>("GET", "/push/key");
  const key = keyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  // the server has a new key: the old subscription would stay silent
  const old = sub?.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
  if (sub && old && (old.length !== key.length || old.some((b, i) => b !== key[i]))) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api("POST", "/push/subscribe", sub.toJSON());
}

/** Call it from a click: browsers ask for permission only then. */
export async function enablePush(): Promise<PushState> {
  if (isNative()) return askNotes();
  if (!supported()) return pushState();
  if ((await Notification.requestPermission()) === "granted") await subscribe().catch(() => {});   // no push service here: it still rings while the page is open
  return pushState();
}

/** On opening: the permission is there already, so the subscription is kept fresh and belongs to whoever is signed in. */
export async function syncPush(): Promise<PushState> {
  if (supported() && Notification.permission === "granted") await subscribe().catch(() => {});
  return pushState();
}

/** On signing out: the next person at this device must not get my reminders. Needs the session, so call it first. */
export async function disablePush(): Promise<void> {
  if (isNative()) return forgetPhone();
  if (!supported()) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  await api("POST", "/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}
