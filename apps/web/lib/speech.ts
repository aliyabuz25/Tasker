import { getToken } from "@/lib/api";
import { API_BASE } from "@/lib/native";

const KEY = "leyla_voice_reply";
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

/** Whole sentences, short ones together: the first is heard while the next is still being made. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const s of text.split(/(?<=[.!?…])\s+(?=\p{L})|\n+/u).map((x) => x.trim()).filter(Boolean)) {
    if (out.length && out[out.length - 1].length < 50) out[out.length - 1] += (/[.!?…:,]$/.test(out[out.length - 1]) ? " " : ". ") + s;
    else out.push(s);
  }
  return out;
}

// Short months are read as they are written ("26 Ara"), so they are written out for the voice.
const MONTHS: Record<string, string> = { Oca: "Ocak", Şub: "Şubat", Mar: "Mart", Nis: "Nisan", May: "Mayıs", Haz: "Haziran", Tem: "Temmuz", Ağu: "Ağustos", Eyl: "Eylül", Eki: "Ekim", Kas: "Kasım", Ara: "Aralık" };
const readable = (text: string, lang: string) => (lang === "tr" ? text.replace(/(\d{1,2}) (Oca|Şub|Mar|Nis|May|Haz|Tem|Ağu|Eyl|Eki|Kas|Ara)(?!\p{L})/gu, (_, d, m) => `${d} ${MONTHS[m]}`) : text);

async function voiceOf(text: string, lang: string): Promise<Blob | null> {
  const r = await fetch(API_BASE + "/tts", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + getToken() },
    body: JSON.stringify({ text, lang }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
  return r.status === 204 ? null : r.blob();
}

/** Resolves when playback ends or is stopped; throws if the voice could not be loaded or played. */
export async function speak(text: string, lang: string): Promise<void> {
  stopSpeaking();
  const mine = turn, parts = sentences(readable(text, lang));
  const get = (i: number) => { const p = i < parts.length ? voiceOf(parts[i], lang) : null; p?.catch(() => {}); return p; };
  for (let i = 0, next = get(0); next; i++) {
    const blob = await next;
    if (mine !== turn) return;
    next = get(i + 1);
    if (blob) await play(blob, mine);
    if (mine !== turn) return;
  }
}

// Her lips follow the sound itself: loudness opens the mouth, the share of high notes (e, i, s) draws it wide.
const FPS = 60;
let shape: { open: Float32Array; wide: Float32Array } | null = null;
async function readShape(blob: Blob, mine: number) {
  const ctx = new OfflineAudioContext(1, 1, 24000), sound = await ctx.decodeAudioData(await blob.arrayBuffer());
  const x = sound.getChannelData(0), step = Math.floor(sound.sampleRate / FPS), n = Math.floor(x.length / step), open = new Float32Array(n), wide = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0, turns = 0;
    for (let i = f * step + 1, end = (f + 1) * step; i < end; i++) { sum += x[i] * x[i]; if (x[i] > 0 !== x[i - 1] > 0) turns++; }
    open[f] = Math.sqrt(sum / step);
    wide[f] = (turns / step) * sound.sampleRate / 2;   // roughly the main pitch in Hz
  }
  const loud = [...open].sort((a, b) => a - b)[Math.floor(n * 0.93)] || 1;
  for (let f = 0; f < n; f++) { open[f] = Math.pow(Math.max(0, Math.min(1, open[f] / loud - 0.06)), 0.8); wide[f] = Math.max(-1, Math.min(1, (wide[f] - 900) / 900)); }
  if (mine === turn) shape = { open, wide };
}
/** What her mouth does at this moment. */
export function mouth(): { open: number; wide: number } {
  if (!audio || audio.paused || audio.ended || audio.src.startsWith("data:")) return { open: 0, wide: 0 };
  const t = audio.currentTime;
  if (!shape) return { open: 0.3 + 0.3 * Math.sin(t * 17) * Math.sin(t * 5.3), wide: Math.sin(t * 7) * 0.4 };
  const f = Math.min(shape.open.length - 1, Math.floor((t + 0.03) * FPS));   // the lips are a little ahead of the sound
  return { open: shape.open[f] || 0, wide: shape.wide[f] || 0 };
}

async function play(blob: Blob, mine: number) {
  shape = null;
  await Promise.race([readShape(blob, mine).catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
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
