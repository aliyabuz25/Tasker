import { getToken } from "@/lib/api";

const KEY = "leyla_voice_reply";
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";
// 1 sample of silence: iOS only lets an <audio> play later if it was first started inside a tap
const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";

let audio: HTMLAudioElement | null = null;
let objectUrl = "";
let turn = 0;

export function voiceReplyOn(): boolean {
  return typeof window === "undefined" || localStorage.getItem(KEY) !== "0";
}
export function setVoiceReply(on: boolean) {
  localStorage.setItem(KEY, on ? "1" : "0");
}

export function stopSpeaking() {
  turn += 1;
  audio?.pause();
}

/** Call inside a click or key handler, before waiting for the reply. */
export function unlockSpeech() {
  stopSpeaking();
  audio ||= new Audio();
  audio.src = SILENCE;
  audio.play().catch(() => {});
}

/** Resolves when playback ends or is stopped; throws if the voice could not be loaded or played. */
export async function speak(text: string, lang: string): Promise<void> {
  stopSpeaking();
  const mine = turn;
  const r = await fetch(API_BASE + "/tts", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + getToken() },
    body: JSON.stringify({ text, lang }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
  if (r.status === 204 || mine !== turn) return;
  const blob = await r.blob();
  if (mine !== turn) return;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = URL.createObjectURL(blob);
  const el = (audio ||= new Audio());
  el.src = objectUrl;
  await new Promise<void>((resolve, reject) => {
    el.onended = () => resolve();
    el.onpause = () => resolve();
    el.onerror = () => (mine === turn ? reject(new Error("Səs oxudula bilmədi")) : resolve());
    el.play().catch((e) => (mine === turn ? reject(e) : resolve()));
  });
}
