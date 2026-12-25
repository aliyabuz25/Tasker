import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

// The phone app (apps/mobile): this same interface inside Capacitor. Everything that needs the phone itself goes through here.
export const isNative = () => typeof window !== "undefined" && Capacitor.isNativePlatform();
const LIVE = "https://tasker.octotech.az";
/** Where the server is: the same address as the page, or the live server in the phone app. */
export const API_BASE = (isNative() ? LIVE : process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");
/** The address of Tasker as other people open it. */
export const siteOrigin = () => API_BASE || window.location.origin;

type On = (event: string, f: (e: any) => void) => Promise<PluginListenerHandle>;
type Tasker = {
  session(): Promise<{ token?: string }>;
  saveSession(o: { token: string; api: string }): Promise<void>;
  saveWidget(o: { json: string }): Promise<void>;
  listen(o: { lang: string; words: string[] }): Promise<void>;
  endListening(o: { keep: boolean }): Promise<{ audio?: string; mime?: string }>;
  openSettings(): Promise<void>;
  addListener: On;
};
const Phone = registerPlugin<Tasker>("TaskerPhone");
const Notes = registerPlugin<any>("LocalNotifications");
const AppInfo = registerPlugin<any>("App");
const Bar = registerPlugin<any>("StatusBar");

// ── session: the web storage of an app can be emptied by the phone, the keychain is not; the widgets read it there too
export const nativeToken = async () => (isNative() ? (await Phone.session().catch(() => ({ token: "" }))).token || "" : "");
export const keepNativeToken = (token: string) => { if (isNative()) Phone.saveSession({ token, api: API_BASE }).catch(() => {}); };

// ── reminders: put on the phone's own clock, so they ring with the app closed and without a network
type Rem = { id: string; note?: string | null; task_title?: string | null; task_id?: string | null; remind_at: string; sound?: string | null };
const MOST = () => (Capacitor.getPlatform() === "ios" ? 60 : 400);   // an iPhone keeps 64, Android 500
const numberOf = (id: string) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) || 1; };
export const noteState = async (): Promise<"on" | "off" | "denied"> => {
  const s = (await Notes.checkPermissions()).display;
  return s === "granted" ? "on" : s === "denied" ? "denied" : "off";
};
export const askNotes = async () => { await Notes.requestPermissions(); return noteState(); };
export const openPhoneSettings = () => Phone.openSettings().catch(() => {});

export async function scheduleReminders(list: Rem[], text: { done: string; later: string; ping: string; more: string }) {
  if (!isNative() || (await noteState()) !== "on") return;
  await Notes.registerActionTypes({ types: [
    { id: "task", actions: [{ id: "done", title: text.done, foreground: true }, { id: "later", title: text.later, foreground: true }] },
    { id: "note", actions: [{ id: "later", title: text.later, foreground: true }] },
  ] }).catch(() => {});
  if (Capacitor.getPlatform() === "android") await Notes.createChannel({ id: "reminders", name: text.ping, importance: 5, visibility: 1, vibration: true }).catch(() => {});
  const next = list.filter((r) => +new Date(r.remind_at) > Date.now() + 1000).sort((a, b) => a.remind_at.localeCompare(b.remind_at)).slice(0, MOST()), cut = list.filter((r) => +new Date(r.remind_at) > Date.now() + 1000).length > next.length;
  // the phone holds no more: the last one asks to open the app, which sets the following ones
  const want = next.map((r, i) => ({
    id: numberOf(r.id), title: (r.note || r.task_title || text.ping).split("\n")[0], body: cut && i === next.length - 1 ? text.more : text.ping, channelId: "reminders",
    schedule: { at: new Date(r.remind_at), allowWhileIdle: true }, actionTypeId: r.task_id ? "task" : "note",
    ...(r.sound !== "silent" && { sound: "default" }), extra: { ring: r.id, task_id: r.task_id || null },
  }));
  const keep = new Set(want.map((n) => n.id));
  const old = ((await Notes.getPending()).notifications as { id: number }[]).filter((n) => !keep.has(n.id));
  if (old.length) await Notes.cancel({ notifications: old.map((n) => ({ id: n.id })) });
  if (want.length) await Notes.schedule({ notifications: want });
}
export async function forgetPhone() {
  if (!isNative()) return;
  const all = (await Notes.getPending().catch(() => ({ notifications: [] }))).notifications as { id: number }[];
  if (all.length) await Notes.cancel({ notifications: all.map((n) => ({ id: n.id })) }).catch(() => {});
  await Phone.saveWidget({ json: "" }).catch(() => {});
}
export const testNote = (body: string) => Notes.schedule({ notifications: [{ id: 1, title: "Tasker", body, channelId: "reminders", sound: "default", schedule: { at: new Date(Date.now() + 3000) } }] });

// ── widgets: they draw what the app saw last, and ask the server themselves when they can
export const saveWidget = (data: unknown) => { if (isNative()) Phone.saveWidget({ json: JSON.stringify(data) }).catch(() => {}); };

export const barStyle = (dark: boolean) => { if (isNative()) Bar.setStyle({ style: dark ? "DARK" : "LIGHT" }).catch(() => {}); };

export type NativeEvents = { onLink: (what: string, id: string) => void; onBack: () => boolean; onReturn: () => void; onRing: (action: string, ring: string, taskId: string | null) => void };
/** Links from widgets (tasker://voice, tasker://task/<id>), the back button, coming back to the app, buttons on a reminder. */
export function listenToPhone(on: NativeEvents): () => void {
  if (!isNative()) return () => {};
  const link = (url?: string) => { const m = String(url || "").match(/^tasker:\/\/([a-z]+)\/?([\w-]*)/); if (m) on.onLink(m[1], m[2]); };
  const all = [
    AppInfo.addListener("appUrlOpen", (e: any) => link(e.url)),
    AppInfo.addListener("resume", () => on.onReturn()),
    AppInfo.addListener("backButton", () => { if (!on.onBack()) AppInfo.minimizeApp().catch(() => {}); }),
    Notes.addListener("localNotificationActionPerformed", (e: any) => on.onRing(e.actionId, e.notification?.extra?.ring || "", e.notification?.extra?.task_id || null)),
  ];
  AppInfo.getLaunchUrl().then((r: any) => link(r?.url)).catch(() => {});
  return () => { all.forEach((h) => Promise.resolve(h).then((x: any) => x?.remove())); };
}

const root = () => document.documentElement;

/** The phone's own speech recognition with the shape of the browser's, so every microphone in Tasker works with it.
    `recording`: what was said as sound, for a second hearing on the server. */
class PhoneSpeech {
  lang = "az-AZ"; continuous = true; interimResults = true; maxAlternatives = 5; words: string[] = [];
  onstart?: () => void; onaudiostart?: () => void; onend?: () => void; onresult?: (e: any) => void; onerror?: (e: any) => void;
  recording: Promise<{ audio?: string; mime?: string }> = Promise.resolve({});
  private subs: Promise<PluginListenerHandle>[] = [];
  private over = false;
  start() {
    this.subs = [
      Phone.addListener("speech", (e: { parts: string[][]; final: boolean }) => {
        if (this.over) return;
        this.onresult?.({ results: e.parts.map((alts, i) => Object.assign(alts.map((transcript) => ({ transcript, confidence: 0 })), { isFinal: e.final || i < e.parts.length - 1 })) });
      }),
      Phone.addListener("level", (e: { level: number }) => { if (!this.over) root().style.setProperty("--level", String(e.level)); }),
      Phone.addListener("speechEnd", (e: { error?: string }) => { if (e.error && !this.over) this.onerror?.({ error: e.error }); this.finish(true); }),
    ];
    Phone.listen({ lang: this.lang, words: this.words }).then(() => { if (!this.over) { this.onstart?.(); this.onaudiostart?.(); } })
      .catch((e) => { this.onerror?.({ error: e?.code === "denied" ? "not-allowed" : e?.code === "language" ? "language-not-supported" : e?.message || "audio-capture" }); this.finish(true); });
  }
  private finish(tell: boolean) {
    if (this.over) return;
    this.over = true;
    root().style.setProperty("--level", "0");
    this.subs.forEach((s) => s.then((h) => h.remove()).catch(() => {}));
    if (tell) this.onend?.();
  }
  /** resolves the words first: the last result arrives before endListening answers */
  stop() { if (!this.over) { this.recording = Phone.endListening({ keep: true }).catch(() => ({})); this.recording.then(() => this.finish(true)); } }
  abort() { if (!this.over) { this.finish(false); Phone.endListening({ keep: false }).catch(() => {}); } }
}

if (isNative()) {
  (window as any).SpeechRecognition = PhoneSpeech;
  const html = root();
  html.classList.add("native", Capacitor.getPlatform());
  // the keyboard lies over the page on an iPhone (Android makes the page smaller itself): --kb is what it covers
  const covered = (px: number) => { html.style.setProperty("--kb", px + "px"); html.classList.toggle("typing", px > 0); };
  if (Capacitor.getPlatform() === "ios") {
    window.addEventListener("keyboardWillShow", (e: any) => covered(Math.max(0, Number(e.keyboardHeight) || 0)));
    window.addEventListener("keyboardWillHide", () => covered(0));
  }
  window.addEventListener("scroll", () => html.classList.toggle("scrolled", window.scrollY > 8), { passive: true });
}
