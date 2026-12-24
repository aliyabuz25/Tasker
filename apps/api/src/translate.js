// Translation without a key: Google's public web endpoint (not an official API: no contract, it may slow down or refuse).
// TRANSLATE_URL: another address with the same answers, or "off" to use only the connected AI.
const URL_ = process.env.TRANSLATE_URL || 'https://translate.googleapis.com/translate_a/t';
const PART = 4000, REST_MS = 60_000;   // characters in one request; how long a service that refused is left alone
let restUntil = 0;

export const freeOn = () => URL_ !== 'off' && Date.now() >= restUntil;

/** texts in order, in groups of at most `max` characters */
export function parts(texts, max = PART) {
  const out = [];
  let size = 0;
  for (const t of texts) {
    if (!out.length || size + t.length > max) { out.push([]); size = 0; }
    out.at(-1).push(t); size += t.length;
  }
  return out;
}
/** [["text","detected language"], …] -> texts; what is already in `lang` stays word for word, null where nothing usable came */
export function readAnswer(answer, texts, lang) {
  if (!Array.isArray(answer) || answer.length !== texts.length) throw new Error('unexpected answer of the translator');
  return texts.map((t, i) => {
    const [raw, from] = Array.isArray(answer[i]) ? answer[i] : [answer[i]], text = typeof raw === 'string' ? raw.replace(/\u200b/g, '') : '';
    return from === lang ? t : text.trim() ? text.trim().slice(0, 4000) : null;
  });
}
/** A short text is often taken for a language nobody here writes ("Süd al" for German or Friulian): those are asked again as Azerbaijani.
    `spoken`: languages of the people in the company. English is believed from two words on ("Anbar", "Bank"). */
export const misread = (text, from, spoken = []) => typeof from === 'string' && !['az', 'tr', 'ru', ...spoken].includes(from)
  && (from !== 'en' || text.trim().split(/\s+/).length < 2);

async function send(texts, from, lang) {
  const r = await fetch(`${URL_}?client=gtx&sl=${from}&tl=${lang}&format=text`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), body: new URLSearchParams(texts.map(t => ['q', t])),
  });
  if (!r.ok) throw new Error('translator answered ' + r.status);
  return r.json();
}
/** Same order as `texts`; null for what could not be translated. Throws only when nothing at all came back. */
export async function translateFree(texts, lang, spoken = []) {
  const out = [];
  for (const part of parts(texts)) {
    try {
      const answer = await send(part, 'auto', lang), done = readAnswer(answer, part, lang);
      const again = part.map((t, i) => i).filter(i => misread(part[i], answer[i]?.[1], spoken));
      if (again.length) {
        const list = again.map(i => part[i]), better = lang === 'az' ? list : readAnswer(await send(list, 'az', lang), list, lang);
        again.forEach((i, k) => { done[i] = better[k] ?? done[i]; });
      }
      out.push(...done);
    } catch (e) {
      restUntil = Date.now() + REST_MS;
      if (!out.some(Boolean)) throw e;
      break;
    }
  }
  return texts.map((_, i) => out[i] ?? null);
}
