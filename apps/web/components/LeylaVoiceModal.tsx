"use client";

import { Bell, Briefcase, Calendar, ChevronRight, Clock, Mic, Paperclip, Square, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { api, type ApiMember } from "@/lib/api";

const LANGS = [
  { code: "az", bcp: "az-AZ", label: "AZ" },
  { code: "tr", bcp: "tr-TR", label: "TR" },
  { code: "ru", bcp: "ru-RU", label: "RU" },
  { code: "en", bcp: "en-US", label: "EN" },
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

export function LeylaVoiceModal({ open, onClose, members, meId, lang: appLang = "az", onCreated }: Props) {
  const initialLangIdx = Math.max(0, LANGS.findIndex((l) => l.code === appLang));
  const [langIdx, setLangIdx] = useState(initialLangIdx);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("idle");
  const [micReady, setMicReady] = useState(false);
  const [text, setText] = useState("");
  const [hint, setHint] = useState("Ad çəksəniz sistemdəki həmin işçiyə də əlavə olunacaq.");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<any>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remindAt, setRemindAt] = useState("");
  const [durationMin, setDurationMin] = useState<number>(30);
  const [priority, setPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [subtasksText, setSubtasksText] = useState("");

  const orbRef = useRef<HTMLButtonElement>(null);
  const liveRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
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
    const onVis = () => {
      if (document.hidden) stopAllCapture();
    };
    document.addEventListener("visibilitychange", onVis);
    // Auto-start WebKit speech recognition immediately on desktop when opened via mic button
    const SR = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
    if (SR && !detectMobile() && !draft && !recRef.current) {
      const t = window.setTimeout(() => {
        if (!recRef.current) toggleVoice();
      }, 30);
      return () => {
        window.clearTimeout(t);
        document.removeEventListener("visibilitychange", onVis);
        stopAllCapture();
      };
    }
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      stopAllCapture();
    };
  }, [open, stopAllCapture]);

  useEffect(() => {
    if (liveRef.current) liveRef.current.scrollTop = liveRef.current.scrollHeight;
  }, [text]);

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
        const next = (text.trim() ? text.trim() + " " : "") + (r.text || "").trim();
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
      const next = (text.trim() ? text.trim() + " " : "") + (r.text || "").trim();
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
      rec.maxAlternatives = 1;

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
          const chunk = String(r[0]?.transcript || "").trim();
          if (!chunk) continue;
          if (r.isFinal) finalPart += (finalPart ? " " : "") + chunk;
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

  async function prepare() {
    if (!text.trim()) return setErr("Əvvəlcə danışın və ya mətn yazın.");
    stopAllCapture();
    setBusy(true);
    setErr("");
    try {
      const msgs = await api<any[]>("POST", "/messages", { body: text.trim(), voice: true });
      const card = msgs.find((m) => m.proposal && m.proposal_state === "pending" && m.proposal.kind !== "edit" && m.proposal.kind !== "replan");
      if (!card) {
        setErr(msgs[msgs.length - 1]?.body || "Xatırlatma anlaşılmadı.");
        return;
      }
      setDraft(card);
      setStep(1);
      setTitle(card.proposal.title || text.trim());
      setNotes(card.proposal.description || "");
      setSelected(new Set(card.proposal.assignee_ids?.length ? card.proposal.assignee_ids : [meId]));
      setRemindAt(toBakuInput(card.proposal.remind_at || card.proposal.due_at || new Date(Date.now() + 3600e3).toISOString()));
      setDurationMin(card.proposal.duration_min || 30);
      setPriority(card.proposal.priority === "urgent" ? "urgent" : card.proposal.priority === "high" ? "high" : "normal");
      setSubtasksText(Array.isArray(card.proposal.subtasks) ? card.proposal.subtasks.join("\n") : "");
    } catch (e: any) {
      setErr(e?.message || "Xəta baş verdi");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!draft || !title.trim() || !selected.size) return;
    setBusy(true);
    setErr("");
    try {
      const remind_at = remindAt ? new Date(remindAt + ":00+04:00").toISOString() : null;
      const due_at = draft.proposal?.due_at || remind_at;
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
      setDraft(null);
      setText("");
      onCreated();
      onClose();
    } catch (e: any) {
      setErr(e?.message || "Saxlama xətası");
    } finally {
      setBusy(false);
    }
  }

  async function cancelDraft() {
    if (draft) await api("POST", `/messages/${draft.id}/reject`).catch(() => {});
    setDraft(null);
  }

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          stopAllCapture();
          onClose();
        }
      }}
      title={draft ? "Tapşırığı planlaşdır" : "Yeni tapşırıq"}
      maxWidthClass="max-w-[430px]"
    >
      <div>
        {!draft ? (
          <div className="flex flex-col gap-4">
            {/* Clean compact voice control bar */}
            <div className="flex items-center gap-3.5 rounded-2xl border border-line bg-canvas/60 px-3.5 py-3">
              <button
                ref={orbRef}
                type="button"
                disabled={transcribing}
                onClick={() => toggleVoice()}
                aria-label="Səsli dinləmə"
                className={`relative grid h-12 w-12 shrink-0 touch-manipulation select-none place-items-center rounded-full text-white transition-all duration-150 disabled:opacity-50 ${
                  listening
                    ? "bg-rose-deep ring-4 ring-rose-deep/20"
                    : "bg-ink hover:opacity-90 active:scale-95"
                }`}
              >
                {listening ? <Square size={16} fill="currentColor" /> : <Mic size={20} strokeWidth={2.2} />}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-semibold text-ink">
                    {transcribing
                      ? "Mətnə çevrilir…"
                      : listening
                        ? micReady
                          ? "Dinləyirəm…"
                          : "Mikrofon açılır…"
                        : "Səsli əmr"}
                  </span>
                  {listening && (
                    <span className="inline-flex items-end gap-[2px] h-3.5" aria-hidden="true">
                      <span className="w-[2.5px] h-2 rounded-full bg-rose-deep animate-pulse" />
                      <span className="w-[2.5px] h-3.5 rounded-full bg-rose-deep animate-pulse [animation-delay:120ms]" />
                      <span className="w-[2.5px] h-2.5 rounded-full bg-rose-deep animate-pulse [animation-delay:240ms]" />
                    </span>
                  )}
                </div>
                <p className="truncate text-[12px] text-ink-3">
                  {listening ? "Bitirəndə dayandırın və ya davam edin" : "Mikrofona basın və ya aşağıya yazın"}
                </p>
              </div>

              <button
                type="button"
                disabled={listening || transcribing}
                onClick={() => setLangIdx((i) => (i + 1) % LANGS.length)}
                className="shrink-0 rounded-xl border border-line-strong bg-white px-2.5 py-1.5 text-[12px] font-bold text-ink hover:bg-canvas disabled:opacity-50"
              >
                {LANGS[langIdx].label}
              </button>
            </div>

            <div>
              <textarea
                ref={liveRef}
                rows={4}
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && text.trim()) {
                    e.preventDefault();
                    prepare();
                  }
                }}
                placeholder="Məs: Sabah saat 10:00-da Rəşada kassa yoxlamasını xatırlat…"
                className="w-full resize-none rounded-2xl border border-line bg-white px-4 py-3 text-[14.5px] leading-relaxed text-ink outline-none transition-colors focus:border-line-strong placeholder:text-ink-3"
              />
              {err && <p className="mt-2 text-[12.5px] font-semibold text-rose-ink">{err}</p>}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              capture
              hidden
              onChange={(e) => handleAudioFile(e.target.files?.[0])}
            />

            <div className="flex w-full items-center justify-between gap-2 border-t border-line pt-3.5">
              <button
                type="button"
                disabled={transcribing || listening}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-2 text-[12.5px] font-semibold text-ink-2 hover:text-ink disabled:opacity-50"
              >
                <Paperclip size={14} />
                Səs faylı
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopAllCapture();
                    onClose();
                  }}
                  className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold text-ink-2 hover:text-ink"
                >
                  Ləğv et
                </button>
                <button
                  type="button"
                  disabled={busy || transcribing || !text.trim()}
                  onClick={prepare}
                  className="rounded-xl bg-ink px-5 py-2 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:opacity-35"
                >
                  {busy ? "Hazırlanır…" : "Davam et"}
                </button>
              </div>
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
                      <div className="flex items-center justify-between px-4 py-2.5">
                        <span className="flex items-center gap-2.5 text-[13px] font-semibold text-ink">
                          <Bell size={16} className="text-rose-deep" /> Vaciblik
                        </span>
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
    </Modal>
  );
}
