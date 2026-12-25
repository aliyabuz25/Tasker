// Text → speech for Leyla's replies. Uses Microsoft Edge's online neural voices: free, no key, but unofficial
// (it can change or be limited without notice) and the reply text leaves the server.
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

// A voice of the language itself wherever there is one: the multilingual voices guess the language of every sentence
// and slip into another one at a name or a few words. Russian has to use one: the service fails on nearly every request to its ru-RU voices
export const TTS_VOICES = {
  az: 'az-AZ-BanuNeural', tr: 'tr-TR-EmelNeural', ru: 'en-US-EmmaMultilingualNeural',
  en: 'en-US-AvaMultilingualNeural', de: 'de-DE-TanjaNeural', fr: 'fr-FR-YvetteNeural',
};
export const TTS_MAX = 1000;
const CACHE_MAX = 40;
const cache = new Map();

// the language chosen in the app decides; a name such as "Rəşad" in a Turkish reply must not switch the voice
export const pickVoice = lang => (Object.hasOwn(TTS_VOICES, lang) ? TTS_VOICES[lang] : TTS_VOICES.az);

export function speechText(raw) {
  const t = String(raw || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*(→|->)\s*/g, ', ')
    .replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, '')
    .replace(/[*_`#>~|“”«»"]/g, '')
    .replace(/\s+·\s+/g, ', ')
    .replace(/[ \t]*\n+[ \t]*/g, '. ')
    .replace(/([.!?:,])\s*\./g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= TTS_MAX) return t;
  const cut = t.slice(0, TTS_MAX);
  return cut.slice(0, Math.max(cut.lastIndexOf('. ') + 1, cut.lastIndexOf(' '), 1)).trim();
}

const escapeXml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function synthesize(raw, lang) {
  const text = speechText(raw);
  if (!/[\p{L}\p{N}]/u.test(text)) return null;
  const voice = pickVoice(lang);
  const key = voice + '\n' + text;
  const hit = cache.get(key);
  if (hit) return hit;
  // the service now and then drops the connection halfway so a failed try is repeated
  let audio, lastError;
  for (let i = 0; i < 3 && !audio; i++) {
    try { audio = await speakOnce(voice, text); } catch (e) { lastError = e; }
  }
  if (!audio) throw lastError;
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, audio);
  return audio;
}

async function speakOnce(voice, text) {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 5000, synthesisTimeoutMs: 12000 });
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const chunks = [];
    for await (const c of tts.toStream(escapeXml(text)).audioStream) chunks.push(c);
    const audio = Buffer.concat(chunks);
    if (!audio.length) throw new Error('empty audio');
    return audio;
  } finally { tts.close(); }
}
