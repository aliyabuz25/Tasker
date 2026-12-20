"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Bell, Briefcase, Calendar, Check, ChevronLeft, ChevronRight, Clock, ListChecks, Loader2, Mic, Pencil, Plus, Repeat, ScanLine, Square, Users, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ApiMember } from "@/lib/api";

const LANGS = [
  { code: "az", bcp: "az-AZ", label: "AZ" },
  { code: "tr", bcp: "tr-TR", label: "TR" },
  { code: "ru", bcp: "ru-RU", label: "RU" },
  { code: "en", bcp: "en-US", label: "EN" },
  { code: "de", bcp: "de-DE", label: "DE" },
  { code: "fr", bcp: "fr-FR", label: "FR" },
];

type VoiceMode = "idle" | "listening" | "transcribing";

type Props = {
  open: boolean;
  onClose: () => void;
  members: ApiMember[];
  meId: string;
  lang?: string;
  onCreated: () => void;
};

function pickAudioMime() {
  if (typeof window === "undefined" || !window.MediaRecorder?.isTypeSupported) return "";
  for (const m of ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
}

function detectIOS() {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function detectMobile() {
  if (typeof navigator === "undefined") return false;
  return /Android|iP(hone|ad|od)|Mobile/i.test(navigator.userAgent) || detectIOS();
}

function normPhonetic(s: string) {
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

function editDist(a: string, b: string) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = new Array(n + 1);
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

const SUFFIX_RE = /(['’]?(?:dan|dən|nin|nın|nun|nün|ya|yə|la|lə|da|də|in|ın|un|ün|a|ə|e))$/i;

function correctMemberNames(raw: string, members: ApiMember[]) {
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
  // 1. Match 2-word full names (e.g. "Ali Yavuz" -> "Ali Yabuz")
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

  // 2. Match single-word first or last names (preserving AZ/TR suffixes)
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
          const allowed = d === 0 || (d === 1 && t.norm.length >= 4 && sNorm[0] === t.norm[0]) || (d === 2 && t.norm.length >= 7 && sNorm[0] === t.norm[0]);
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

export function LeylaVoiceModal({ open, onClose, members, meId, lang: appLang = "az", onCreated }: Props) {
  const initialLangIdx = Math.max(0, LANGS.findIndex((l) => l.code === appLang));
  const [langIdx, setLangIdx] = useState(initialLangIdx);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("idle");
  const [micReady, setMicReady] = useState(false);
  const [text, setText] = useState("");
  const [hint, setHint] = useState("Ad çəksəniz sistemdəki həmin işçiyə də əlavə olunacaq.");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [thinkingLabel, setThinkingLabel] = useState("Cavab hazırlanır…");
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState<any>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alerts, setAlerts] = useState<Array<"5m_before" | "at_start" | "at_end">>(["5m_before", "at_start"]);
  const [alertSound, setAlertSound] = useState<"nudge" | "chime" | "silent">("nudge");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remindAt, setRemindAt] = useState("");
  const [durationMin, setDurationMin] = useState<number>(30);
  const [priority, setPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [subtasksText, setSubtasksText] = useState("");
  const [scanImg, setScanImg] = useState<{ mime: string; data: string; name: string } | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const orbRef = useRef<HTMLButtonElement>(null);
  const liveRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);
  const mediaRef = useRef<{ recorder?: MediaRecorder; stream?: MediaStream; timer?: number }>({});
  const rafRef = useRef(0);
  const pulseRef = useRef(0);
  const animGenRef = useRef(0);
  const audioRef = useRef<{ ctx?: AudioContext; stream?: MediaStream }>({});
  const serverSttRef = useRef(false);
  const wantListenRef = useRef(false);
  const committedTextRef = useRef("");

  const listening = voiceMode === "listening";
  const transcribing = voiceMode === "transcribing";

  const stopAnim = useCallback(() => {
    animGenRef.current += 1;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (audioRef.current.ctx) {
      audioRef.current.ctx.close().catch(() => {});
    }
    if (audioRef.current.stream) {
      audioRef.current.stream.getTracks().forEach((t) => t.stop());
    }
    audioRef.current = {};
    if (orbRef.current) {
      orbRef.current.style.borderRadius = "";
      orbRef.current.style.transform = "";
    }
  }, []);

  const stopAllCapture = useCallback(() => {
    wantListenRef.current = false;
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      try { rec.abort?.(); } catch {}
      try { rec.stop?.(); } catch {}
    }
    if (mediaRef.current.timer) {
      window.clearTimeout(mediaRef.current.timer);
      mediaRef.current.timer = undefined;
    }
    if (mediaRef.current.recorder && mediaRef.current.recorder.state !== "inactive") {
      try { mediaRef.current.recorder.stop(); } catch {}
    } else if (mediaRef.current.stream) {
      mediaRef.current.stream.getTracks().forEach((t) => t.stop());
      mediaRef.current.stream = undefined;
    }
    stopAnim();
    setVoiceMode((m) => (m === "listening" ? "idle" : m));
  }, [stopAnim]);

  useEffect(() => {
    const idx = LANGS.findIndex((l) => l.code === appLang);
    if (idx >= 0) setLangIdx(idx);
  }, [appLang]);

  useEffect(() => {
    if (!open) {
      stopAllCapture();
      setErr("");
      setMicReady(false);
      serverSttRef.current = false;
      return;
    }
    setMessages([]);
    setDraft(null);
    setAlertsOpen(false);
    setText("");
    setScanImg(null);
    setErr("");
    const onVis = () => {
      if (document.hidden) stopAllCapture();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      stopAllCapture();
    };
  }, [open, stopAllCapture]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, busy, open]);

  useEffect(() => {
    const el = liveRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextH = Math.min(el.scrollHeight, 140);
    el.style.height = `${nextH}px`;
    el.style.overflowY = el.scrollHeight > 140 ? "auto" : "hidden";
    if (el.scrollHeight > 140) el.scrollTop = el.scrollHeight;
  }, [text, open]);

  async function startAnim(existingStream: MediaStream | null, useAnalyser: boolean) {
    stopAnim();
    const myGen = animGenRef.current;
    let analyser: AnalyserNode | null = null;
    if (useAnalyser && typeof navigator !== "undefined") {
      try {
        const stream = existingStream || (await navigator.mediaDevices?.getUserMedia({ audio: true }));
        if (myGen !== animGenRef.current) {
          if (!existingStream && stream) stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (stream) {
          const AC = window.AudioContext || (window as any).webkitAudioContext;
          if (AC) {
            const ctx = new AC();
            if (ctx.state === "suspended") await ctx.resume().catch(() => {});
            analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            ctx.createMediaStreamSource(stream).connect(analyser);
            audioRef.current = { ctx, stream: existingStream ? undefined : stream };
          } else if (!existingStream) {
            audioRef.current = { stream };
          }
        }
      } catch {}
    }
    if (myGen !== animGenRef.current) return;
    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const tick = (t: number) => {
      if (myGen !== animGenRef.current) return;
      let amp = 0.08 + pulseRef.current * 0.45;
      pulseRef.current *= 0.9;
      if (analyser && bins) {
        analyser.getByteFrequencyData(bins);
        let sum = 0;
        for (let i = 0; i < 24; i++) sum += bins[i];
        amp = Math.max(amp, Math.min(1, sum / (24 * 170)));
      }
      const s = t * 0.0045;
      const w = 10 + amp * 26;
      const r1 = Math.round(50 + Math.sin(s * 1.3) * w);
      const r2 = Math.round(50 + Math.cos(s * 1.7 + 1) * w);
      const r5 = Math.round(50 + Math.cos(s * 1.2 + 0.7) * w);
      const r6 = Math.round(50 + Math.sin(s * 1.6 + 1.9) * w);
      if (orbRef.current) {
        orbRef.current.style.borderRadius = `${r1}% ${100 - r1}% ${r2}% ${100 - r2}% / ${r5}% ${r6}% ${100 - r6}% ${100 - r5}%`;
        orbRef.current.style.transform = `scale(${(1 + amp * 0.24).toFixed(3)}) rotate(${(Math.sin(s * 0.7) * (4 + amp * 12)).toFixed(1)}deg)`;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  async function startRecorderFallback() {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setErr("Bu brauzerdə səs tanıma yoxdur. Mətni aşağıya yaza bilərsiniz.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setErr("Mikrofona icazə verilməyib.");
      return;
    }
    const chunks: Blob[] = [];
    const mimeOpt = pickAudioMime();
    const recorder = mimeOpt ? new MediaRecorder(stream, { mimeType: mimeOpt }) : new MediaRecorder(stream);
    mediaRef.current = { recorder, stream };

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = async () => {
      if (mediaRef.current.timer) window.clearTimeout(mediaRef.current.timer);
      stream.getTracks().forEach((t) => t.stop());
      mediaRef.current = {};
      stopAnim();
      if (!chunks.length) {
        setVoiceMode("idle");
        setErr("Səs yazısı boşdur, yenidən cəhd edin.");
        return;
      }
      const mime = recorder.mimeType || mimeOpt || (detectIOS() ? "audio/mp4" : "audio/webm");
      setVoiceMode("transcribing");
      setHint("Mətnə çevrilir…");
      try {
        const blob = new Blob(chunks, { type: mime });
        const b64 = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || "").split(",")[1] || "");
          fr.onerror = () => reject(new Error("Səs faylı oxunmadı"));
          fr.readAsDataURL(blob);
        });
        const r = await api<{ text: string }>("POST", "/transcribe", { audio: b64, mime, lang: LANGS[langIdx].code });
        const corrected = correctMemberNames((r.text || "").trim(), members);
        const next = (text.trim() ? text.trim() + " " : "") + corrected;
        setText(next.trim());
        setHint(next.trim() ? "Səsdən yazıldı. Yoxlayıb Hazırla basın." : "Səs eşidilmədi, yenidən cəhd edin.");
      } catch (e: any) {
        setErr(e?.message || "Səsi mətnə çevirmək olmadı.");
      } finally {
        setVoiceMode("idle");
      }
    };

    recorder.start();
    setVoiceMode("listening");
    setHint("Yazılır… bitirəndə dairəyə basın");
    startAnim(stream, true);
    mediaRef.current.timer = window.setTimeout(() => {
      if (mediaRef.current.recorder?.state !== "inactive") {
        try { mediaRef.current.recorder?.stop(); } catch {}
      }
    }, 60_000);
  }

  async function handleAudioFile(file: File | undefined) {
    if (!file || transcribing) return;
    stopAllCapture();
    setErr("");
    setVoiceMode("transcribing");
    setHint("Səs faylı mətnə çevrilir…");
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || "").split(",")[1] || "");
        fr.onerror = () => reject(new Error("Səs faylı oxunmadı"));
        fr.readAsDataURL(file);
      });
      const r = await api<{ text: string }>("POST", "/transcribe", {
        audio: b64,
        mime: file.type || (detectIOS() ? "audio/mp4" : "audio/webm"),
        lang: LANGS[langIdx].code,
      });
      const corrected = correctMemberNames((r.text || "").trim(), members);
      const next = (text.trim() ? text.trim() + " " : "") + corrected;
      setText(next.trim());
      setHint(next.trim() ? "Səsdən yazıldı. Yoxlayıb Hazırla basın." : "Səs eşidilmədi, yenidən cəhd edin.");
    } catch (e: any) {
      setErr(e?.message || "Səsi mətnə çevirmək olmadı.");
    } finally {
      setVoiceMode("idle");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function toggleVoice(langOverride?: string) {
    if (transcribing) return;
    if (listening) {
      stopAllCapture();
      setHint(text.trim() ? "Səsdən yazıldı. Yoxlayıb Hazırla basın." : "Ad çəksəniz sistemdəki həmin işçiyə də əlavə olunacaq.");
      return;
    }
    setErr("");
    if (typeof window !== "undefined" && !window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      setErr("Telefonda canlı mikrofon yalnız HTTPS ünvanında işləyir. Aşağıdakı “Səs faylı” ilə yükləyə və ya klaviatura mikrofonundan istifadə edə bilərsiniz.");
      return;
    }
    const isIOS = detectIOS();
    const isMobile = detectMobile();
    const SR = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
    if (!SR || (isMobile && serverSttRef.current)) {
      startRecorderFallback();
      return;
    }

    const lang = langOverride || LANGS[langIdx].bcp;
    wantListenRef.current = true;
    committedTextRef.current = text.trim();

    const startSession = (sessionLang: string) => {
      if (!wantListenRef.current) return;
      const base = committedTextRef.current ? committedTextRef.current + " " : "";
      let sessionFinal = "";
      const rec = new SR();
      rec.lang = sessionLang;
      rec.interimResults = true;
      rec.continuous = !isMobile;
      rec.maxAlternatives = 3;

      rec.onstart = () => {
        if (recRef.current !== rec) return;
        setMicReady(true);
      };

      rec.onaudiostart = () => {
        if (recRef.current !== rec) return;
        setMicReady(true);
      };

      rec.onresult = (e: any) => {
        if (recRef.current !== rec) return;
        let finalPart = "";
        let interimPart = "";
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          let chunk = String(r[0]?.transcript || "").trim();
          if (r.isFinal && r.length > 1 && members.length) {
            for (let k = 0; k < r.length; k++) {
              const alt = String(r[k]?.transcript || "").trim();
              if (alt && correctMemberNames(alt, members) !== alt) {
                chunk = alt;
                break;
              }
            }
          }
          if (!chunk) continue;
          if (r.isFinal) finalPart += (finalPart ? " " : "") + correctMemberNames(chunk, members);
          else interimPart += (interimPart ? " " : "") + chunk;
        }
        sessionFinal = finalPart;
        pulseRef.current = 1;
        const combined = [base.trim(), finalPart, interimPart].filter(Boolean).join(" ");
        setText(combined);
      };

      rec.onerror = (e: any) => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        if (e.error === "aborted") {
          stopAnim();
          setVoiceMode("idle");
          return;
        }
        if (e.error === "no-speech" && wantListenRef.current) {
          // Brief silence — keep listening seamlessly
          return;
        }
        if (e.error === "language-not-supported" && sessionLang === "az-AZ") {
          setHint("WebKit səs tanıma TR dili ilə davam edilir…");
          return startSession("tr-TR");
        }
        wantListenRef.current = false;
        stopAnim();
        setVoiceMode("idle");
        if (isMobile && ["network", "service-not-allowed", "language-not-supported"].includes(e.error) && typeof MediaRecorder !== "undefined") {
          serverSttRef.current = true;
          return startRecorderFallback();
        }
        setErr(
          e.error === "not-allowed"
            ? "Mikrofona icazə verilməyib."
            : e.error === "no-speech"
              ? "Səs eşidilmədi, yenidən cəhd edin."
              : e.error === "network"
                ? "WebKit səs tanıma üçün internet bağlantısını yoxlayın (Chrome/Edge/Safari)."
                : "Səs tanıma xətası: " + e.error
        );
      };

      rec.onend = () => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        if (sessionFinal) {
          committedTextRef.current = [committedTextRef.current, sessionFinal].filter(Boolean).join(" ");
          setText(committedTextRef.current);
        }
        if (wantListenRef.current) {
          window.setTimeout(() => {
            if (wantListenRef.current) startSession(sessionLang);
          }, 120);
          return;
        }
        stopAnim();
        setVoiceMode("idle");
      };

      recRef.current = rec;
      setMicReady(false);
      setVoiceMode("listening");
      setHint("Dinləyirəm…");
      try {
        rec.start();
      } catch {
        recRef.current = null;
        wantListenRef.current = false;
        setMicReady(false);
        setVoiceMode("idle");
        setErr("Mikrofon başladıla bilmədi, yenidən cəhd edin.");
        return;
      }
    };

    startSession(lang);
  }

  const toBakuInput = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(new Date(iso).getTime() + 4 * 3600e3);
    return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 16);
  };

  async function handleScanImage(file: File | undefined) {
    if (!file) return;
    setErr("");
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || "").split(",")[1] || "");
        fr.onerror = () => reject(new Error("Şəkil oxunmadı"));
        fr.readAsDataURL(file);
      });
      setScanImg({ mime: file.type || "image/jpeg", data: b64, name: file.name || "scan.jpg" });
      if (!text.trim()) setText("Bu şəkildəki planı tapşırıqlara çevir");
    } catch (e: any) {
      setErr(e?.message || "Şəkil yüklənmədi");
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  }

  function openEditorFor(card: any) {
    setDraft(card);
    setStep(1);
    setAlertsOpen(false);
    setTitle(card.proposal.title || text.trim());
    setNotes(card.proposal.description || "");
    setSelected(new Set(card.proposal.assignee_ids?.length ? card.proposal.assignee_ids : [meId]));
    setRemindAt(toBakuInput(card.proposal.remind_at || card.proposal.due_at || new Date(Date.now() + 3600e3).toISOString()));
    setDurationMin(card.proposal.duration_min || 30);
    setAlerts(["5m_before", "at_start"]);
    setAlertSound("nudge");
    setPriority(card.proposal.priority === "urgent" ? "urgent" : card.proposal.priority === "high" ? "high" : "normal");
    setSubtasksText(Array.isArray(card.proposal.subtasks) ? card.proposal.subtasks.join("\n") : "");
  }

  async function prepare() {
    if ((!text.trim() && !scanImg) || busy) return;
    stopAllCapture();
    const sentPrompt = text.trim() || "Bu şəkildəki planı tapşırıqlara çevir";
    const sentImg = scanImg;
    setText("");
    setScanImg(null);
    setBusy(true);
    setErr("");
    setThinkingLabel("Cavab hazırlanır…");
    // Replace previous turn with the new message immediately
    const tempId = "temp-" + Date.now();
    setMessages([{ id: tempId, sender_id: meId, body: sentPrompt, created_at: new Date().toISOString() }]);
    const phaseTimer = window.setTimeout(() => setThinkingLabel("Vaxt blokları düzülür…"), 1400);
    try {
      const returned = await api<any[]>("POST", "/messages", {
        body: sentPrompt,
        voice: false,
        ...(sentImg ? { image: { mime: sentImg.mime, data: sentImg.data } } : {}),
      });
      setMessages(returned);
    } catch (e: any) {
      setMessages([]);
      setText(sentPrompt);
      setErr(e?.message || "Xəta baş verdi");
    } finally {
      window.clearTimeout(phaseTimer);
      setBusy(false);
    }
  }

  async function quickAcceptCard(card: any) {
    setBusy(true);
    setErr("");
    try {
      const p = card.proposal || {};
      await api("POST", `/messages/${card.id}/confirm`, {
        title: p.title || card.body || "Tapşırıq",
        description: p.description || undefined,
        assignee_ids: p.assignee_ids?.length ? p.assignee_ids : [meId],
        due_at: p.due_at || p.remind_at || null,
        remind_at: p.remind_at || p.due_at || null,
        duration_min: p.duration_min || 30,
        priority: p.priority || "normal",
        subtasks: Array.isArray(p.subtasks) ? p.subtasks : [],
      });
      setMessages((prev) => prev.map((m) => (m.id === card.id ? { ...m, proposal_state: "confirmed" } : m)));
      onCreated();
    } catch (e: any) {
      setErr(e?.message || "Saxlama xətası");
    } finally {
      setBusy(false);
    }
  }

  async function acceptAllPending() {
    const pendingCards = messages.filter((m) => m.proposal && m.proposal_state === "pending" && m.proposal.kind !== "edit" && m.proposal.kind !== "replan");
    if (!pendingCards.length) return;
    setBusy(true);
    setErr("");
    try {
      for (const card of pendingCards) {
        const p = card.proposal || {};
        await api("POST", `/messages/${card.id}/confirm`, {
          title: p.title || card.body || "Tapşırıq",
          description: p.description || undefined,
          assignee_ids: p.assignee_ids?.length ? p.assignee_ids : [meId],
          due_at: p.due_at || p.remind_at || null,
          remind_at: p.remind_at || p.due_at || null,
          duration_min: p.duration_min || 30,
          priority: p.priority || "normal",
          subtasks: Array.isArray(p.subtasks) ? p.subtasks : [],
        });
      }
      const doneIds = new Set(pendingCards.map((c) => c.id));
      setMessages((prev) => prev.map((m) => (doneIds.has(m.id) ? { ...m, proposal_state: "confirmed" } : m)));
      onCreated();
    } catch (e: any) {
      setErr(e?.message || "Saxlama xətası");
    } finally {
      setBusy(false);
    }
  }

  async function discardCard(card: any) {
    await api("POST", `/messages/${card.id}/reject`).catch(() => {});
    setMessages((prev) => prev.map((m) => (m.id === card.id ? { ...m, proposal_state: "rejected" } : m)));
  }

  async function confirm() {
    if (!draft || !title.trim() || !selected.size) return;
    setBusy(true);
    setErr("");
    try {
      const dueDate = remindAt ? new Date(remindAt + ":00+04:00") : null;
      const due_at = dueDate && !isNaN(dueDate.getTime()) ? dueDate.toISOString() : null;
      const offsetMin = alerts.includes("5m_before") ? 5 : alerts.includes("at_start") ? 0 : alerts.includes("at_end") ? -durationMin : null;
      const remind_at =
        dueDate && !isNaN(dueDate.getTime()) && alertSound !== "silent" && offsetMin !== null
          ? new Date(dueDate.getTime() - offsetMin * 60e3).toISOString()
          : null;
      const subtasks = subtasksText.split("\n").map((s) => s.trim()).filter(Boolean);
      await api("POST", `/messages/${draft.id}/confirm`, {
        title: title.trim(),
        description: notes.trim() || undefined,
        assignee_ids: [...selected],
        due_at,
        remind_at,
        duration_min: durationMin,
        priority,
        subtasks,
      });
      setMessages((prev) => prev.map((m) => (m.id === draft.id ? { ...m, proposal_state: "confirmed" } : m)));
      setDraft(null);
      setAlertsOpen(false);
      onCreated();
    } catch (e: any) {
      setErr(e?.message || "Saxlama xətası");
    } finally {
      setBusy(false);
    }
  }

  async function cancelDraft() {
    setDraft(null);
    setAlertsOpen(false);
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          stopAllCapture();
          onClose();
        }
      }}
    >
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-50 bg-ink/35"
              />
            </Dialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 flex justify-end">
              <Dialog.Content asChild forceMount>
                <motion.div
                  initial={{ x: "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "100%" }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  style={{ willChange: "transform" }}
                  className="pointer-events-auto flex h-[100dvh] w-full flex-col overflow-hidden bg-sheet text-ink shadow-[-20px_0_50px_rgba(0,0,0,0.2)] outline-none sm:max-w-[540px]"
                >
                  {/* Seamless Top Bar (no harsh divider line) */}
                  <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-4 sm:px-6">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (draft) {
                            setDraft(null);
                            setAlertsOpen(false);
                          } else {
                            stopAllCapture();
                            onClose();
                          }
                        }}
                        aria-label="Geri"
                        className="grid h-9 w-9 place-items-center rounded-full bg-transparent text-ink-2 transition hover:bg-ink/[0.06] hover:text-ink"
                      >
                        <ChevronLeft size={20} />
                      </button>
                      <Dialog.Title className="font-display text-[17px] font-bold tracking-[-0.02em] text-ink">
                        {draft ? "Tapşırığı planlaşdır" : "Tasker AI"}
                      </Dialog.Title>
                      <Dialog.Description className="sr-only">Tasker AI Planner</Dialog.Description>
                    </div>
                    <Dialog.Close asChild>
                      <button
                        type="button"
                        aria-label="Bağla"
                        className="grid h-9 w-9 place-items-center rounded-full bg-transparent text-ink-2 transition hover:bg-ink/[0.06] hover:text-ink"
                      >
                        <X size={19} />
                      </button>
                    </Dialog.Close>
                  </div>

                  {/* Spacious Full-Height Canvas */}
                  <div className="soft-scroll flex w-full flex-1 flex-col overflow-y-auto px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-7 sm:py-7">
        {!draft ? (
          <div className="jarwis-chat cs-chat-container flex flex-1 flex-col justify-between gap-4 min-h-0">
            {/* Scrollable Chatscope CDN Message List */}
            <div className="cs-message-list soft-scroll flex-1 overflow-y-auto pr-1">
              <div className="cs-message-list__scroll-wrapper flex flex-col gap-2">
              {messages.length === 0 ? (
                <div className="pt-4 sm:pt-8">
                  <div className="font-display text-[24px] font-bold text-rose-deep sm:text-[28px]">Salam!</div>
                  <h2 className="mt-1 font-display text-[32px] font-bold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[38px]">
                    Nə planlaşdırmaq istəyirsiniz?
                  </h2>
                  <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-3">
                    Söhbət edin, gününüzü planlaşdırın və ya şəkil skan edin — Tasker tapşırıqları dərhal cədvələ hazırlar.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_id && m.sender_id === meId;
                  const isProposal = Boolean(m.proposal && m.proposal.kind !== "edit" && m.proposal.kind !== "replan");
                  if (isProposal) {
                    const p = m.proposal || {};
                    const dur = p.duration_min || 30;
                    const iso = p.due_at || p.remind_at;
                    const startStr = iso ? (() => {
                      const b = new Date(new Date(iso).getTime() + 4 * 3600e3);
                      const pad = (n: number) => String(n).padStart(2, "0");
                      const end = new Date(b.getTime() + dur * 60e3);
                      return `${pad(b.getUTCDate())}.${pad(b.getUTCMonth() + 1)}.${b.getUTCFullYear()}, ${pad(b.getUTCHours())}:${pad(b.getUTCMinutes())}–${pad(end.getUTCHours())}:${pad(end.getUTCMinutes())} (${dur} dəq)`;
                    })() : `${dur} dəq`;
                    return (
                      <div key={m.id} className="max-w-[92%] self-start rounded-2xl border border-rose-deep/35 bg-canvas/80 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-medium text-ink-3 tabular">{startStr}</div>
                            <div className="mt-0.5 font-display text-[15.5px] font-bold text-ink">{p.title || m.body}</div>
                            {p.repeat && (
                              <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-ink-3">
                                <Repeat size={11} /> {p.repeat.every === "day" ? "Hər gün" : p.repeat.every === "week" ? "Hər həftə" : "Hər ay"} ({p.repeat.count}×)
                              </div>
                            )}
                          </div>
                          {m.proposal_state === "confirmed" ? (
                            <span className="shrink-0 rounded-full bg-mint px-2.5 py-0.5 text-[11px] font-bold text-mint-ink">Əlavə olundu</span>
                          ) : m.proposal_state === "rejected" ? (
                            <span className="shrink-0 rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-ink-3">Ləğv edildi</span>
                          ) : (
                            <span className="h-4 w-4 shrink-0 rounded-full border-2 border-rose-deep/70" aria-hidden="true" />
                          )}
                        </div>
                        {m.proposal_state === "pending" && (
                          <div className="mt-2.5 flex items-center gap-3 pt-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => quickAcceptCard(m)}
                              className="inline-flex items-center gap-1 bg-transparent py-1 text-[12.5px] font-bold text-rose-deep transition hover:opacity-75"
                            >
                              <Plus size={14} /> Əlavə et
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openEditorFor(m)}
                              className="inline-flex items-center gap-1 bg-transparent py-1 text-[12.5px] font-semibold text-ink-2 transition hover:text-ink"
                            >
                              <Pencil size={13} /> Redaktə
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => discardCard(m)}
                              className="ml-auto inline-flex items-center gap-1 bg-transparent py-1 text-[12.5px] font-semibold text-ink-3 transition hover:text-rose-ink"
                            >
                              <X size={13} /> Ləğv
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  }
                  return (
                    <section
                      key={m.id}
                      className={`cs-message ${isMine ? "cs-message--outgoing" : "cs-message--incoming"}`}
                    >
                      <div className="cs-message__content-wrapper">
                        <div className="cs-message__content">
                          <div className="cs-message__text">{m.body}</div>
                        </div>
                      </div>
                    </section>
                  );
                })
              )}

              {busy && (
                <div className="cs-typing-indicator mt-1">
                  <div className="cs-typing-indicator__indicator">
                    <div className="cs-typing-indicator__dot" />
                    <div className="cs-typing-indicator__dot" />
                    <div className="cs-typing-indicator__dot" />
                  </div>
                  <div className="cs-typing-indicator__text">{thinkingLabel}</div>
                </div>
              )}

              {messages.filter((m) => m.proposal && m.proposal_state === "pending" && m.proposal.kind !== "edit" && m.proposal.kind !== "replan").length > 1 && !busy && (
                <button
                  type="button"
                  onClick={acceptAllPending}
                  className="self-start inline-flex items-center gap-1.5 rounded-full border border-rose-deep/45 bg-rose/20 px-4 py-1.5 text-[12.5px] font-bold text-rose-ink transition hover:bg-rose/35"
                >
                  <Check size={14} /> Hamısını təsdiqlə
                </button>
              )}
              <div ref={chatEndRef} />
              </div>
            </div>

            {/* Bottom-anchored Suggestions + Pill Composer */}
            <div className="shrink-0 flex flex-col gap-3 pt-1">
              {messages.length === 0 && (
                <div className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1">
                  {[
                    {
                      icon: <ListChecks size={15} className="text-rose-deep" />,
                      title: "Siyahını addımlara böl",
                      sub: "Dağınıq fikirləri addım-addım tapşırığa çevir…",
                      action: () => setText("Bu işləri addım-addım planla: "),
                    },
                    {
                      icon: <ScanLine size={15} className="text-sky-deep" />,
                      title: "Cədvəli skan et",
                      sub: "Foto və ya kağız planı cədvələ köçür…",
                      action: () => imageInputRef.current?.click(),
                    },
                    {
                      icon: <Calendar size={15} className="text-peach-deep" />,
                      title: "Günü planlaşdır",
                      sub: "Sabah 09:00-dan axşama qədər saatlıq bloklar…",
                      action: () => setText("Sabah saat 09:00-da 1 saat planlama, 11:00-da 2 saat iş, 14:00-da görüş"),
                    },
                    {
                      icon: <Bell size={15} className="text-lilac-deep" />,
                      title: "Alarm & Xatırlatma",
                      sub: "Dəqiq saatda səsli bildiriş və WhatsApp…",
                      action: () => setText("Bu gün saat 18:00-da təcili hesabatı xatırlat"),
                    },
                  ].map((s) => (
                    <button
                      key={s.title}
                      type="button"
                      onClick={s.action}
                      className="flex w-[205px] shrink-0 snap-start flex-col items-start rounded-2xl border border-line bg-canvas/70 px-3.5 py-3 text-left transition hover:border-line-strong hover:bg-canvas"
                    >
                      <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
                        {s.icon}
                        <span className="truncate">{s.title}</span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-[11.5px] text-ink-3">{s.sub}</p>
                    </button>
                  ))}
                </div>
              )}

              {scanImg && (
                <div className="flex items-center justify-between rounded-xl border border-lilac-deep/40 bg-lilac/25 px-3 py-2 text-[12px] font-semibold text-lilac-ink">
                  <span className="flex items-center gap-2 truncate">
                    <ScanLine size={14} /> {scanImg.name}
                  </span>
                  <button type="button" onClick={() => setScanImg(null)} className="text-[11px] underline">
                    Sil
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <div className="flex items-end gap-2 rounded-[22px] border border-line-strong bg-white px-3.5 py-2 focus-within:border-rose-deep">
                  <textarea
                    ref={liveRef}
                    rows={1}
                    autoFocus
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && (text.trim() || scanImg)) {
                        e.preventDefault();
                        prepare();
                      }
                    }}
                    placeholder={listening ? (micReady ? "Dinləyirəm…" : "Mikrofon açılır…") : "Söhbət edin və ya planınızı yazın…"}
                    className="min-h-[34px] min-w-0 flex-1 resize-none overflow-hidden border-0 bg-transparent py-1.5 text-[14.5px] leading-snug text-ink outline-none placeholder:text-ink-3"
                  />
                  <div className="flex shrink-0 items-center gap-1 pb-0.5">
                    <button
                      ref={orbRef}
                      type="button"
                      disabled={transcribing}
                      onClick={() => toggleVoice()}
                      aria-label="Səsli dinləmə"
                      className={`grid h-9 w-9 place-items-center rounded-full bg-transparent transition active:scale-95 ${
                        listening ? "text-rose-deep" : "text-ink-2 hover:text-ink"
                      }`}
                    >
                      {listening ? <Square size={15} fill="currentColor" /> : <Mic size={19} />}
                    </button>
                    <button
                      type="button"
                      disabled={transcribing || listening}
                      onClick={() => imageInputRef.current?.click()}
                      aria-label="Planı skan et"
                      title="Planı skan et (şəkil)"
                      className="grid h-9 w-9 place-items-center rounded-full bg-transparent text-ink-2 transition hover:text-ink disabled:opacity-45"
                    >
                      <ScanLine size={19} />
                    </button>
                    <button
                      type="button"
                      disabled={busy || transcribing || (!text.trim() && !scanImg)}
                      onClick={prepare}
                      aria-label="Göndər"
                      className="grid h-9 w-9 place-items-center rounded-full bg-transparent text-rose-deep transition hover:opacity-80 disabled:opacity-30"
                    >
                      <ArrowUp size={19} strokeWidth={2.5} />
                    </button>
                  </div>
                </div>
                {err && <p className="px-1 text-[12px] font-semibold text-rose-ink">{err}</p>}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                capture
                hidden
                onChange={(e) => handleAudioFile(e.target.files?.[0])}
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => handleScanImage(e.target.files?.[0])}
              />
            </div>
          </div>
        ) : (
          (() => {
            const pad = (n: number) => String(n).padStart(2, "0");
            const baseDate = remindAt ? remindAt.slice(0, 10) : (() => {
              const b = new Date(Date.now() + 4 * 3600e3);
              return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
            })();
            const [hh, mm] = (remindAt ? remindAt.slice(11, 16) : "10:00").split(":").map(Number);
            const curMin = (Number.isFinite(hh) ? hh : 10) * 60 + (Number.isFinite(mm) ? mm : 0);
            const fmtM = (m: number) => {
              const w = ((m % 1440) + 1440) % 1440;
              return `${pad(Math.floor(w / 60))}:${pad(w % 60)}`;
            };
            const setMinutes = (m: number) => {
              const w = ((m % 1440) + 1440) % 1440;
              setRemindAt(`${baseDate}T${fmtM(w)}`);
            };
            const rangeText = `${fmtM(curMin)}–${fmtM(curMin + durationMin)}`;
            const durText =
              durationMin < 60
                ? `${durationMin} dəq`
                : durationMin % 60
                  ? `${Math.floor(durationMin / 60)} saat, ${durationMin % 60} dəq`
                  : `${durationMin / 60} saat`;

            const todayKey = (() => {
              const b = new Date(Date.now() + 4 * 3600e3);
              return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
            })();
            const tomorrowKey = (() => {
              const b = new Date(Date.now() + 4 * 3600e3 + 864e5);
              return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
            })();
            const dateBadge = baseDate === todayKey ? "Bu gün" : baseDate === tomorrowKey ? "Sabah" : baseDate;

            return (
              <div className="flex flex-col gap-4">
                {/* Structured Colored Header Preview Card */}
                <div className="flex items-center gap-3.5 rounded-[22px] bg-[#527da6] p-4 text-white shadow-sm">
                  <div className="grid h-13 w-13 shrink-0 place-items-center rounded-full border-2 border-white/85 bg-[#2d2f36] text-[#7fb2e6]">
                    <Briefcase size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11.5px] font-medium text-white/80 tabular">
                      {rangeText} ({durText})
                    </div>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Tapşırıq adı…"
                      className="mt-0.5 w-full border-0 border-b border-white/45 bg-transparent pb-1 font-display text-[18px] font-bold text-white outline-none focus:border-white placeholder:text-white/55"
                    />
                  </div>
                  <span className="h-5 w-5 shrink-0 rounded-full border-2 border-white/85" aria-hidden="true" />
                </div>

                {step === 1 ? (
                  <>
                    {/* Date Row */}
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-canvas/65 px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Calendar size={16} className="text-rose-deep" />
                        <input
                          type="date"
                          value={baseDate}
                          onChange={(e) => setRemindAt(`${e.target.value}T${fmtM(curMin)}`)}
                          className="bg-transparent text-[13.5px] font-semibold text-ink outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setRemindAt(`${todayKey}T${fmtM(curMin)}`)}
                          className={`rounded-lg px-2 py-1 text-[11.5px] font-semibold ${
                            baseDate === todayKey ? "bg-rose-deep text-white" : "text-ink-3 hover:text-ink"
                          }`}
                        >
                          Bu gün
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemindAt(`${tomorrowKey}T${fmtM(curMin)}`)}
                          className={`rounded-lg px-2 py-1 text-[11.5px] font-semibold ${
                            baseDate === tomorrowKey ? "bg-rose-deep text-white" : "text-ink-3 hover:text-ink"
                          }`}
                        >
                          Sabah
                        </button>
                      </div>
                    </div>

                    {/* Structured 15-min Time Wheel */}
                    <div>
                      <div className="mb-2 flex items-center justify-between px-1">
                        <span className="font-display text-[15px] font-bold text-ink">Vaxt</span>
                        <span className="text-[11.5px] text-ink-3">15 dəq addımlarla seçin</span>
                      </div>
                      <div
                        onWheel={(e) => {
                          e.preventDefault();
                          setMinutes(curMin + (e.deltaY > 0 ? 15 : -15));
                        }}
                        className="flex flex-col items-center gap-1 rounded-[22px] border border-line bg-canvas/65 py-3 select-none"
                      >
                        <button
                          type="button"
                          onClick={() => setMinutes(curMin - 30)}
                          className="text-[12px] font-medium text-ink-3/50 tabular hover:text-ink-2"
                        >
                          {fmtM(curMin - 30)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMinutes(curMin - 15)}
                          className="text-[13.5px] font-semibold text-ink-3 tabular hover:text-ink"
                        >
                          {fmtM(curMin - 15)}
                        </button>
                        <div className="my-1 flex items-center gap-3 rounded-full bg-rose-deep px-6 py-2 font-display text-[15px] font-bold text-white shadow-sm tabular">
                          <button type="button" onClick={() => setMinutes(curMin - 15)} aria-label="-15m" className="opacity-75 hover:opacity-100">−</button>
                          <span>{rangeText}</span>
                          <button type="button" onClick={() => setMinutes(curMin + 15)} aria-label="+15m" className="opacity-75 hover:opacity-100">+</button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setMinutes(curMin + 15)}
                          className="text-[13.5px] font-semibold text-ink-3 tabular hover:text-ink"
                        >
                          {fmtM(curMin + 15)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMinutes(curMin + 30)}
                          className="text-[12px] font-medium text-ink-3/50 tabular hover:text-ink-2"
                        >
                          {fmtM(curMin + 30)}
                        </button>
                      </div>
                    </div>

                    {/* Structured Duration Segmented Bar */}
                    <div>
                      <div className="mb-2 px-1 font-display text-[15px] font-bold text-ink">Müddət</div>
                      <div className="grid grid-cols-6 gap-1 rounded-full border border-line bg-canvas/75 p-1">
                        {[
                          { m: 15, l: "15" },
                          { m: 30, l: "30" },
                          { m: 45, l: "45" },
                          { m: 60, l: "1s" },
                          { m: 90, l: "1.5s" },
                          { m: 120, l: "2s" },
                        ].map((d) => (
                          <button
                            key={d.m}
                            type="button"
                            onClick={() => setDurationMin(d.m)}
                            className={`rounded-full py-2 text-[12.5px] font-bold tabular transition ${
                              durationMin === d.m
                                ? "bg-rose-deep text-white shadow-xs"
                                : "text-ink-2 hover:text-ink"
                            }`}
                          >
                            {d.l}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!title.trim()}
                      onClick={() => setStep(2)}
                      className="mt-1 h-12 w-full rounded-full bg-rose-deep font-display text-[15px] font-bold text-white shadow-sm transition hover:opacity-92 disabled:opacity-40"
                    >
                      Davam et
                    </button>
                  </>
                ) : (
                  <>
                    {/* Step 2: Grouped Structured Summary Card */}
                    <div className="divide-y divide-line rounded-2xl border border-line bg-canvas/65">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-canvas"
                      >
                        <span className="flex items-center gap-2.5 text-[13.5px] font-semibold text-ink">
                          <Calendar size={16} className="text-rose-deep" /> {baseDate}
                        </span>
                        <span className="flex items-center gap-1 text-[12.5px] font-medium text-ink-3">
                          {dateBadge} <ChevronRight size={14} />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-canvas"
                      >
                        <span className="flex items-center gap-2.5 text-[13.5px] font-semibold text-ink tabular">
                          <Clock size={16} className="text-rose-deep" /> {rangeText}
                        </span>
                        <span className="flex items-center gap-1 text-[12.5px] font-medium text-ink-3">
                          {durText} <ChevronRight size={14} />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAlertsOpen((o) => !o)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-canvas"
                      >
                        <span className="flex items-center gap-2.5 text-[13.5px] font-semibold text-ink">
                          <Bell size={16} className="text-rose-deep" /> {alerts.length} Alert
                        </span>
                        <span className="flex items-center gap-1 text-[12.5px] font-medium text-ink-3">
                          {alertSound === "nudge" ? "Nudge" : alertSound === "chime" ? "Zəng" : "Səssiz"} <ChevronRight size={14} />
                        </span>
                      </button>
                      {alertsOpen && (
                        <div className="flex flex-col gap-2 bg-canvas/80 px-4 py-3">
                          {([
                            ["5m_before", "5 dəqiqə əvvəl"],
                            ["at_start", "Tapşırıq başlayanda"],
                            ["at_end", "Tapşırıq bitəndə"],
                          ] as const).map(([key, label]) => {
                            const on = alerts.includes(key);
                            return (
                              <div key={key} className="flex items-center justify-between text-[13px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAlerts((prev) => (on ? prev.filter((x) => x !== key) : [...prev, key]))
                                  }
                                  className={`flex items-center gap-2 font-medium ${on ? "text-ink" : "text-ink-3 line-through"}`}
                                >
                                  <span className={`h-2 w-2 rounded-full ${on ? "bg-rose-deep" : "bg-line-strong"}`} />
                                  {label}
                                </button>
                                {on && (
                                  <button
                                    type="button"
                                    onClick={() => setAlerts((prev) => prev.filter((x) => x !== key))}
                                    aria-label="Sil"
                                    className="text-ink-3 hover:text-ink"
                                  >
                                    <X size={14} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                          <div className="mt-1 flex items-center justify-between border-t border-line pt-2.5 text-[12.5px]">
                            <span className="flex items-center gap-1.5 font-semibold text-ink-2">
                              <Volume2 size={14} className="text-rose-deep" /> Səs
                            </span>
                            <div className="flex gap-1">
                              {([["nudge", "Nudge"], ["chime", "Zəng"], ["silent", "Səssiz"]] as const).map(([v, l]) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => setAlertSound(v)}
                                  className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                                    alertSound === v ? "bg-rose-deep text-white" : "text-ink-3 hover:text-ink"
                                  }`}
                                >
                                  {l}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                      <div className="flex items-center justify-between px-4 py-2.5">
                        <span className="text-[13px] font-semibold text-ink">Vaciblik</span>
                        <div className="flex gap-1">
                          {([["normal", "Normal"], ["high", "Vacib"], ["urgent", "Təcili"]] as const).map(([v, l]) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => setPriority(v)}
                              className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition ${
                                priority === v ? "bg-rose-deep text-white" : "text-ink-3 hover:text-ink"
                              }`}
                            >
                              {l}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Participants */}
                    <div className="rounded-2xl border border-line bg-canvas/65 p-3.5">
                      <div className="mb-2 flex items-center gap-2 text-[12px] font-bold text-ink-2">
                        <Users size={14} className="text-ink-3" /> İcraçılar
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {members.map((m) => {
                          const on = selected.has(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                const next = new Set(selected);
                                if (on) next.delete(m.id);
                                else next.add(m.id);
                                setSelected(next);
                              }}
                              className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition ${
                                on ? "border-rose-deep bg-rose-deep text-white" : "border-line-strong bg-white text-ink hover:bg-canvas"
                              }`}
                            >
                              {m.full_name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Subtasks + Notes */}
                    <div className="divide-y divide-line rounded-2xl border border-line bg-canvas/65">
                      <textarea
                        rows={2}
                        value={subtasksText}
                        onChange={(e) => setSubtasksText(e.target.value)}
                        placeholder="Alt addımlar (hər sətirdə bir addım)…"
                        className="w-full resize-none bg-transparent px-4 py-2.5 text-[13px] text-ink outline-none placeholder:text-ink-3"
                      />
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Qeydlər, görüş linki və ya əlavə məlumat…"
                        className="w-full resize-none bg-transparent px-4 py-2.5 text-[13px] text-ink outline-none placeholder:text-ink-3"
                      />
                    </div>

                    {err && <div className="text-[12.5px] font-semibold text-rose-ink">{err}</div>}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={cancelDraft}
                        className="h-12 rounded-full border border-line bg-white px-5 text-[13.5px] font-semibold text-ink-2 hover:text-ink"
                      >
                        Ləğv et
                      </button>
                      <button
                        type="button"
                        disabled={busy || !title.trim() || !selected.size}
                        onClick={confirm}
                        className="h-12 flex-1 rounded-full bg-rose-deep font-display text-[15px] font-bold text-white shadow-sm transition hover:opacity-92 disabled:opacity-45"
                      >
                        {busy ? "Yaradılır…" : "Tapşırığı yarat"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })()
        )}
                  </div>
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
