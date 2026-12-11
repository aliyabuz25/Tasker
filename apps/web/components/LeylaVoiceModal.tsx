"use client";

import { Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type ApiMember } from "@/lib/api";

const LANGS = [
  { code: "az", bcp: "az-AZ", label: "AZ" },
  { code: "tr", bcp: "tr-TR", label: "TR" },
  { code: "ru", bcp: "ru-RU", label: "RU" },
  { code: "en", bcp: "en-US", label: "EN" },
];

type Props = {
  open: boolean;
  onClose: () => void;
  members: ApiMember[];
  meId: string;
  onCreated: () => void;
};

export function LeylaVoiceModal({ open, onClose, members, meId, onCreated }: Props) {
  const [langIdx, setLangIdx] = useState(0);
  const [listening, setListening] = useState(false);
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
  const recRef = useRef<any>(null);
  const rafRef = useRef(0);
  const pulseRef = useRef(0);
  const audioRef = useRef<{ ctx?: AudioContext; stream?: MediaStream }>({});

  const isIOS = typeof navigator !== "undefined" && (/iP(hone|ad|od)/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

  function stopAnim() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    audioRef.current.ctx?.close().catch(() => {});
    audioRef.current.stream?.getTracks().forEach((t) => t.stop());
    audioRef.current = {};
    if (orbRef.current) {
      orbRef.current.style.borderRadius = "";
      orbRef.current.style.transform = "";
    }
  }

  function stopRec() {
    try { recRef.current?.stop(); } catch {}
    recRef.current = null;
    stopAnim();
    setListening(false);
  }

  useEffect(() => {
    if (!open) stopRec();
    return () => stopRec();
  }, [open]);

  async function startAnim(useAnalyser: boolean) {
    stopAnim();
    let analyser: AnalyserNode | null = null;
    if (useAnalyser && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (AC) {
          const ctx = new AC();
          analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          ctx.createMediaStreamSource(stream).connect(analyser);
          audioRef.current = { ctx, stream };
        }
      } catch {}
    }
    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const tick = (t: number) => {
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

  function toggleVoice(langOverride?: string) {
    if (listening) return stopRec();
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setErr("Bu brauzerdə səs tanıma yoxdur. Mətni aşağıya yaza bilərsiniz.");
      return;
    }
    setErr("");
    const lang = langOverride || LANGS[langIdx].bcp;
    const base = text.trim() ? text.trim() + " " : "";
    let finalTxt = "";
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = !isIOS;
    rec.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalTxt += r[0].transcript;
        else interim += r[0].transcript;
      }
      pulseRef.current = 1;
      setText(base + finalTxt + interim);
    };
    rec.onerror = (e: any) => {
      stopRec();
      if (e.error === "language-not-supported" && isIOS && lang === "az-AZ") {
        setHint("iPhone-da TR səs tanıma ilə davam edilir…");
        return toggleVoice("tr-TR");
      }
      setErr(e.error === "not-allowed" ? "Mikrofona icazə verilməyib." : "Səs tanıma xətası: " + e.error);
    };
    rec.onend = () => stopRec();
    recRef.current = rec;
    rec.start();
    setListening(true);
    setHint("Dinləyirəm… bitirəndə dairəyə basın");
    startAnim(!isIOS);
  }

  const toBakuInput = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(new Date(iso).getTime() + 4 * 3600e3);
    return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 16);
  };

  async function prepare() {
    if (!text.trim()) return setErr("Əvvəlcə danışın və ya mətn yazın.");
    stopRec();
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
      setErr(e.message);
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
      setErr(e.message);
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
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4 backdrop-blur-md" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card-3d ai-border w-full max-w-[430px] rounded-[28px] bg-sheet p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-[17px] font-bold text-ink">JARWIS Structured AI</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLangIdx((i) => (i + 1) % LANGS.length)}
              className="rounded-full border border-line-strong bg-canvas px-3 py-1 text-[12px] font-semibold text-ink hover:bg-line"
            >
              {LANGS[langIdx].label}
            </button>
            <button
              type="button"
              onClick={onClose}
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
              onClick={() => toggleVoice()}
              aria-label="Səsli dinləmə"
              className="grid h-32 w-32 place-items-center rounded-[54%_46%_52%_48%/48%_54%_46%_52%] text-white shadow-[0_18px_42px_-10px_rgba(138,104,238,0.52)] transition-[border-radius,transform] duration-100"
              style={{
                background: "radial-gradient(circle at 32% 28%, #ffd6c2 0%, #8a68ee 42%, #4f8fea 76%, #2f9a63 100%)",
              }}
            >
              {listening ? <Square size={28} /> : <Mic size={32} />}
            </button>

            <div className="max-h-24 w-full overflow-auto rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-center text-[14px] font-medium text-ink">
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

            <div className="mt-1 flex w-full justify-end gap-2">
              <button
                type="button"
                onClick={() => toggleVoice()}
                className="rounded-xl border border-line bg-white px-4 py-2 text-[13.5px] font-semibold text-ink-2 hover:text-ink"
              >
                {listening ? "Dayandır" : "Danış"}
              </button>
              <button
                type="button"
                disabled={busy}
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
                placeholder="Məs: Rəfləri yoxla&#10;Hesabatı göndər"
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
