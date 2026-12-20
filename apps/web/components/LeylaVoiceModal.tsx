"use client";

import { Mic, Square, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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

export function LeylaVoiceModal({ open, onClose, members, meId, onCreated }: Props) {
  const [langIdx, setLangIdx] = useState(0);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("idle");
  const [text, setText] = useState("");
  const [hint, setHint] = useState("Ad çəksəniz sistemdəki həmin işçiyə də əlavə olunacaq.");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remindAt, setRemindAt] = useState("");
  const [durationMin, setDurationMin] = useState<number>(30);
  const [priority, setPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [subtasksText, setSubtasksText] = useState("");

  const orbRef = useRef<HTMLButtonElement>(null);
  const liveRef = useRef<HTMLDivElement>(null);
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
    if (!open) {
      stopAllCapture();
      setErr("");
      serverSttRef.current = false;
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stopAllCapture();
        onClose();
      }
    };
    const onVis = () => {
      if (document.hidden) stopAllCapture();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVis);
      stopAllCapture();
    };
  }, [open, onClose, stopAllCapture]);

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
      try {
        rec.start();
      } catch {
        recRef.current = null;
        wantListenRef.current = false;
        stopAnim();
        setVoiceMode("idle");
        setErr("Mikrofon başladıla bilmədi, yenidən cəhd edin.");
        return;
      }
      setVoiceMode("listening");
      setHint("Dinləyirəm… bitirəndə dairəyə basın");
      // Avoid opening a second competing getUserMedia stream alongside WebKit SpeechRecognition
      startAnim(null, false);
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
      setTitle(card.proposal.title || text.trim());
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

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopAllCapture();
          onClose();
        }
      }}
    >
      <div className="modal-card-3d ai-border w-full max-w-[430px] rounded-[28px] bg-sheet p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-[17px] font-bold text-ink">JARWIS Structured AI</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={listening || transcribing}
              onClick={() => setLangIdx((i) => (i + 1) % LANGS.length)}
              className="rounded-full border border-line-strong bg-canvas px-3 py-1 text-[12px] font-semibold text-ink hover:bg-line disabled:opacity-50"
            >
              {LANGS[langIdx].label}
            </button>
            <button
              type="button"
              onClick={() => {
                stopAllCapture();
                onClose();
              }}
              aria-label="Bağla"
              className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-canvas text-ink-2 hover:bg-line hover:text-ink"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {!draft ? (
          <div className="mt-4 flex flex-col items-center gap-3">
            <button
              ref={orbRef}
              type="button"
              disabled={transcribing}
              onClick={() => toggleVoice()}
              aria-label="Səsli dinləmə"
              className={`grid h-32 w-32 touch-manipulation select-none place-items-center rounded-[54%_46%_52%_48%/48%_54%_46%_52%] text-white shadow-[0_18px_42px_-10px_rgba(138,104,238,0.52)] transition-[border-radius,transform,opacity] duration-100 disabled:opacity-60 ${
                listening ? "ring-8 ring-lilac-deep/20" : ""
              }`}
              style={{
                background: "radial-gradient(circle at 32% 28%, #ffd6c2 0%, #8a68ee 42%, #4f8fea 76%, #2f9a63 100%)",
              }}
            >
              {listening ? <Square size={28} /> : <Mic size={32} />}
            </button>

            <div
              ref={liveRef}
              className="max-h-24 w-full overflow-auto rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-center text-[14px] font-medium text-ink"
            >
              {text.trim() || <span className="font-normal text-ink-3">Dairəyə basıb danışın… sözləriniz burada canlı görünəcək</span>}
            </div>

            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Və ya bura yazın (məs: Rəşada sabah saat 15:00-da depo sayımını xatırlat)"
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-[13.5px] text-ink outline-none focus:border-lilac-deep"
            />
            <div className="text-center text-[12px] text-ink-3">{err ? <span className="font-semibold text-rose-ink">{err}</span> : hint}</div>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              capture
              hidden
              onChange={(e) => handleAudioFile(e.target.files?.[0])}
            />
            <div className="mt-1 flex w-full flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={transcribing || listening}
                onClick={() => fileInputRef.current?.click()}
                className="mr-auto rounded-xl border border-line bg-canvas px-3 py-2 text-[12.5px] font-semibold text-ink-2 hover:text-ink disabled:opacity-50"
              >
                Səs faylı
              </button>
              <button
                type="button"
                disabled={transcribing}
                onClick={() => toggleVoice()}
                className="rounded-xl border border-line bg-white px-4 py-2 text-[13.5px] font-semibold text-ink-2 hover:text-ink disabled:opacity-50"
              >
                {transcribing ? "Çevrilir…" : listening ? "Dayandır" : "Danış"}
              </button>
              <button
                type="button"
                disabled={busy || transcribing}
                onClick={prepare}
                className="rounded-xl bg-ink px-4 py-2 text-[13.5px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Hazırlanır…" : "Hazırla"}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-[14px] font-semibold text-ink outline-none focus:border-lilac-deep"
            />
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-ink-3">Kimə əlavə olunsun:</div>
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
                      className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold transition ${
                        on ? "border-lilac-deep bg-lilac-deep text-white" : "border-line-strong bg-canvas text-ink hover:bg-line"
                      }`}
                    >
                      {m.full_name}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="block text-[12px] font-medium text-ink-3">
              Xatırlatma / Başlanğıc vaxtı
              <input
                type="datetime-local"
                value={remindAt}
                onChange={(e) => setRemindAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-[13.5px] text-ink"
              />
            </label>
            <div>
              <div className="mb-1 text-[12px] font-medium text-ink-3">Müddət (Structured)</div>
              <div className="flex flex-wrap gap-1.5">
                {[15, 30, 45, 60, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDurationMin(m)}
                    className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold ${
                      durationMin === m ? "border-ink bg-ink text-white" : "border-line-strong bg-canvas text-ink"
                    }`}
                  >
                    {m >= 60 ? `${m / 60} saat` : `${m} dəq`}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 text-[12px] font-medium text-ink-3">Vaciblik</div>
              <div className="flex gap-1.5">
                {([["normal", "Normal"], ["high", "Vacib"], ["urgent", "Təcili"]] as const).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setPriority(v)}
                    className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${
                      priority === v ? "border-lilac-deep bg-lilac-deep text-white" : "border-line-strong bg-canvas text-ink"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-[12px] font-medium text-ink-3">
              Alt addımlar (hər sətirdə bir addım)
              <textarea
                rows={2}
                value={subtasksText}
                onChange={(e) => setSubtasksText(e.target.value)}
                placeholder={"Məs: Rəfləri yoxla\nHesabatı göndər"}
                className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink outline-none focus:border-lilac-deep"
              />
            </label>
            {err && <div className="text-[12.5px] font-semibold text-rose-ink">{err}</div>}
            <div className="mt-1 flex justify-end gap-2">
              <button type="button" onClick={cancelDraft} className="rounded-xl border border-line bg-white px-4 py-2 text-[13.5px] font-semibold text-ink-2">
                Ləğv et
              </button>
              <button type="button" disabled={busy} onClick={confirm} className="rounded-xl bg-ink px-4 py-2 text-[13.5px] font-semibold text-white">
                {busy ? "Saxlanır…" : "Təsdiqlə"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
