import { api, type ApiMember } from "@/lib/api";

export function normPhonetic(s: string): string {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ə/g, "e")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9]/g, "");
}

function editDist(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}

// everyday words that sound like a name
const COMMON = new Set(["salam", "sabah", "hesab", "hesabat", "anbar", "bazar", "nahar", "aksam", "axsam", "alan", "emek", "kamera", "selam", "gelin", "satis", "marka", "meral", "eleme", "aylik", "ayliq", "anlat", "hazir", "nezer", "evden", "elave", "tamam", "tarix", "tarih", "deniz", "omur", "zeyil"]);

const SUFFIX_RE = /(['’]?(?:dan|dən|nin|nın|nun|nün|ya|yə|la|lə|da|də|in|ın|un|ün|a|ə|e))$/i;

export function correctMemberNames(raw: string, members: ApiMember[]): string {
  if (!raw || !members.length) return raw;
  const entries = members
    .map((m) => {
      const full = String(m.full_name || "").trim();
      const parts = full.split(/\s+/).filter(Boolean);
      return {
        full,
        fullNorm: normPhonetic(full),
        first: parts[0] || "",
        firstNorm: normPhonetic(parts[0] || ""),
        last: parts.slice(1).join(" "),
        lastNorm: normPhonetic(parts.slice(1).join(" ")),
      };
    })
    .filter((e) => e.first.length >= 2);

  if (!entries.length) return raw;

  const tokens = raw.split(/(\s+)/);
  for (let i = 0; i < tokens.length - 2; i += 2) {
    const w1 = tokens[i];
    const w2 = tokens[i + 2];
    if (!w1 || !w2) continue;
    const sufMatch = w2.match(SUFFIX_RE);
    const suf = sufMatch ? sufMatch[1] : "";
    const w2Stem = suf ? w2.slice(0, -suf.length) : w2;
    const pairNorm = normPhonetic(w1 + w2Stem);
    if (pairNorm.length < 5) continue;
    for (const e of entries) {
      if (!e.last) continue;
      const d = editDist(pairNorm, e.fullNorm);
      const maxD = e.fullNorm.length >= 7 ? 2 : 1;
      if (d <= maxD) {
        tokens[i] = e.first;
        tokens[i + 2] = e.last + suf;
        break;
      }
    }
  }

  for (let i = 0; i < tokens.length; i += 2) {
    const tok = tokens[i];
    if (!tok || tok.length < 3) continue;
    const punctMatch = tok.match(/^([^a-zA-ZəƏöÖüÜğĞşŞçÇıİ]*)(.*?)([^a-zA-ZəƏöÖüÜğĞşŞçÇıİ]*)$/);
    if (!punctMatch) continue;
    const [, lead, core, trail] = punctMatch;
    if (core.length < 3) continue;

    const candidates: Array<{ stem: string; suf: string }> = [{ stem: core, suf: "" }];
    const sm = core.match(SUFFIX_RE);
    if (sm && core.length - sm[1].length >= 3) {
      candidates.push({ stem: core.slice(0, -sm[1].length), suf: sm[1] });
    }

    let best: { replacement: string; dist: number } | null = null;
    for (const { stem, suf } of candidates) {
      const sNorm = normPhonetic(stem);
      if (sNorm.length < 3) continue;
      for (const e of entries) {
        const targets = [
          { name: e.first, norm: e.firstNorm },
          ...(e.lastNorm.length >= 4 ? [{ name: e.last, norm: e.lastNorm }] : []),
        ];
        for (const t of targets) {
          if (!t.norm) continue;
          const d = editDist(sNorm, t.norm);
          // a short word one letter longer or shorter is usually a word of its own: "anbar" is not Anar, "ayın" not Aylin
          const allowed =
            d === 0 ||
            (sNorm[0] === t.norm[0] && !COMMON.has(sNorm) && !COMMON.has(normPhonetic(core)) &&
              ((d === 1 && t.norm.length >= 4 && (t.norm.length >= 7 || sNorm.length === t.norm.length)) || (d === 2 && t.norm.length >= 8)));
          if (allowed && (!best || d < best.dist)) {
            best = { replacement: lead + t.name + suf + trail, dist: d };
          }
        }
      }
    }
    if (best) tokens[i] = best.replacement;
  }

  return tokens.join("");
}

export function cleanSpokenTranscript(raw: string, members: ApiMember[]): string {
  if (!raw) return "";
  let out = raw.replace(/\s+/g, " ").trim();

  // Remove consecutive stuttered duplicate words (e.g. "sabah sabah saat" -> "sabah saat")
  // (letters only: "10 10" is a time; "tez tez" and "bir bir" are said that way)
  out = out.replace(/(?<![\p{L}\p{N}])(\p{L}{2,})(?:\s+\1(?![\p{L}\p{N}]))+/giu, (all, w) => (/^(tez|bir|yavaş|az|çox|ayrı|tək|sıra)$/i.test(w) ? all : w));

  // Normalize spoken AZ/TR/EN durations & times
  out = out
    .replace(/\bsaat\s+([01]?\d|2[0-3])\s+(yarım|yarim|buçuk|bucuk)\b/gi, "saat $1:30")
    .replace(/\bsaat\s+([01]?\d|2[0-3])\s+([0-5]\d)\b(?!\s*(?:dəq|deq|dak|dk|min))/gi, "saat $1:$2")
    .replace(/\b([01]?\d|2[0-3])\s+(sıfır\s*sıfır|00)\b/gi, "$1:00")
    .replace(/\s+([,.;:!?])/g, "$1");

  return correctMemberNames(out, members).trim();
}

export function buildSpeechGrammar(rec: any, members: ApiMember[]): void {
  try {
    const SGL =
      typeof window !== "undefined"
        ? (window as any).SpeechGrammarList || (window as any).webkitSpeechGrammarList
        : null;
    if (!SGL || !rec) return;
    const vocab = [
      "sabah", "bu gün", "bugün", "təcili", "vacib", "xatırlat", "hər gün", "həftəlik",
      "saat", "dəq", "dəqiqə", "yarım saat",
      ...members.map((m) => m.full_name.trim()).filter(Boolean),
    ];
    const unique = [...new Set(vocab.map((w) => w.replace(/[;|]/g, "")))];
    const grammar = `#JSGF V1.0; grammar tasker; public <term> = ${unique.join(" | ")} ;`;
    const list = new SGL();
    list.addFromString(grammar, 1);
    rec.grammars = list;
  } catch {}
}

export function pickBestAlternative(result: any, members: ApiMember[]): string {
  if (!result || !result.length) return "";
  let bestText = String(result[0]?.transcript || "").trim();
  let bestConf = Number(result[0]?.confidence || 0);
  let matchedMember = bestText ? correctMemberNames(bestText, members) !== bestText : false;

  for (let k = 1; k < result.length; k++) {
    const alt = String(result[k]?.transcript || "").trim();
    if (!alt) continue;
    const conf = Number(result[k]?.confidence || 0);
    const hasMember = correctMemberNames(alt, members) !== alt;
    if (hasMember && !matchedMember) {
      bestText = alt;
      bestConf = conf;
      matchedMember = true;
    } else if (hasMember === matchedMember && conf > bestConf + 0.04) {
      bestText = alt;
      bestConf = conf;
    }
  }
  return bestText;
}

/** the microphone as speech recognition likes it */
export const MIC: MediaStreamConstraints = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } };

/** What else the recogniser may have heard: the whole text once more with its second, third… guess for every part. */
export function otherHearings(parts: string[][], before = ""): string[] {
  const n = Math.min(4, Math.max(0, ...parts.map((p) => p.length)));
  return [...new Set(Array.from({ length: n }, (_, k) => [before, ...parts.map((p) => p[k] ?? p[0])].filter(Boolean).join(" ").trim()))].filter(Boolean);
}

/** The words as they were meant: the company's AI settles the hearings. When it cannot, the first one stays. */
export async function mendHeard(heard: string[], lang: string): Promise<string> {
  const list = [...new Set(heard.map((t) => t.trim()).filter(Boolean))].slice(0, 5);
  if (!list.length) return "";
  try { return (await api<{ text: string }>("POST", "/transcribe/fix", { heard: list, lang })).text || list[0]; } catch { return list[0]; }
}

export const readBase64 = (file: Blob) => new Promise<string>((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result || "").split(",")[1] || "");
  fr.onerror = () => reject(new Error("unread"));
  fr.readAsDataURL(file);
});
