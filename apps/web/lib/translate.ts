"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api";

// What people wrote, in the language of the reader. The server asks the company's AI once for each text and remembers it;
// this device remembers it too. The original is never changed.
const OFF = "tasker_translate_off", store = (lang: string) => `tasker_tr_${lang}`;
const cache: Record<string, Record<string, string>> = {};
const asked = new Set<string>();
const heard = new Set<() => void>();
let version = 0, queue = Promise.resolve(), pausedUntil = 0;
const tell = () => { version++; heard.forEach((f) => f()); };

function known(lang: string) {
  if (!cache[lang]) { try { cache[lang] = JSON.parse(localStorage.getItem(store(lang)) || "{}"); } catch { cache[lang] = {}; } }
  return cache[lang];
}
/** Azerbaijani for sure: the letter ə in a word that is no name */
const same = (t: string, lang: string) => lang === "az" && /(?<!\p{L})\p{Ll}*ə/u.test(t);
export const translateOn = () => typeof window !== "undefined" && localStorage.getItem(OFF) !== "1";
export function setTranslate(on: boolean) {
  if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, "1");
  tell();
}
/** the texts of one person are not left on the device for the next one */
export function forgetTranslations() {
  for (const k of Object.keys(localStorage)) if (k.startsWith("tasker_tr_")) localStorage.removeItem(k);
  for (const k of Object.keys(cache)) delete cache[k];
  asked.clear();
}

async function ask(texts: string[], lang: string) {
  if (Date.now() < pausedUntil) return;
  try {
    const r = await api<{ texts: (string | null)[] }>("POST", "/translate", { texts, lang });
    const have = known(lang);
    r.texts.forEach((t, i) => { if (t) have[texts[i]] = t; });
    const keys = Object.keys(have);
    for (const k of keys.slice(0, Math.max(0, keys.length - 1500))) delete have[k];
    try { localStorage.setItem(store(lang), JSON.stringify(have)); } catch {}
    tell();
  } catch {
    // no AI connected, or it is down: the originals stay on the screen and we try again later
    pausedUntil = Date.now() + 5 * 60e3;
    texts.forEach((t) => asked.delete(lang + t));
  }
}

/** Gives a function that shows a text in `lang`, or as it was written until its translation is there. */
export function useTranslated(texts: (string | null | undefined)[], lang: string) {
  const v = useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f); }; }, () => version, () => 0);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const on = ready && translateOn();
  const key = JSON.stringify(texts);
  useEffect(() => {
    if (!on) return;
    const have = known(lang);
    const need = [...new Set((JSON.parse(key) as (string | null)[]).filter((t): t is string => Boolean(t && t.length <= 2000 && /\p{L}{2}/u.test(t) && !same(t, lang) && !have[t] && !asked.has(lang + t))))];
    need.forEach((t) => asked.add(lang + t));
    for (let i = 0; i < need.length; i += 25) { const part = need.slice(i, i + 25); queue = queue.then(() => ask(part, lang)); }
  }, [key, lang, on]);
  return useCallback((t: string) => (on && !same(t, lang) && known(lang)[t]) || t, [on, lang, v]);
}
