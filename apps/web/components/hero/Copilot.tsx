"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Check, CornerDownLeft, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { CopilotOrb, type OrbMode } from "@/components/hero/CopilotOrb";
import { JELLY } from "@/components/motion";
import { api, type ApiMember } from "@/lib/api";

type Props = {
  run: boolean;
  onStep: (i: number) => void;
  onDone: () => void;
  onReplay: () => void;
  members?: ApiMember[];
  meId?: string;
  placeholder?: string;
};

const toBakuInput = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 4 * 3600e3);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 16);
};

export function Copilot({ onDone, members = [], meId = "", placeholder }: Props) {
  const reduce = useReducedMotion();
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<OrbMode>("idle");
  const [reply, setReply] = useState("");
  const [pending, setPending] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dueInput, setDueInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = prompt.trim();
    if (!body || mode === "thinking") return;
    setMode("thinking");
    setErr("");
    setReply("");
    setPending(null);
    try {
      const msgs = await api<any[]>("POST", "/messages", { body });
      const card = msgs.find((m) => m.proposal && m.proposal_state === "pending" && m.proposal.kind !== "edit" && m.proposal.kind !== "replan");
      const last = msgs[msgs.length - 1];
      if (card) {
        setPending(card);
        setTitle(card.proposal.title || body);
        setSelected(new Set(card.proposal.assignee_ids?.length ? card.proposal.assignee_ids : meId ? [meId] : []));
        setDueInput(toBakuInput(card.proposal.due_at || card.proposal.remind_at));
      } else {
        setReply(last?.body || "");
      }
      setMode("done");
      setPrompt("");
    } catch (e: any) {
      setErr(e.message || "Xəta baş verdi");
      setMode("idle");
    }
  }

  async function confirmPending() {
    if (!pending || !title.trim() || !selected.size) return;
    setSaving(true);
    setErr("");
    try {
      const due_at = dueInput ? new Date(dueInput + ":00+04:00").toISOString() : null;
      const remind_at = pending.proposal?.remind_at || due_at;
      await api("POST", `/messages/${pending.id}/confirm`, {
        title: title.trim(),
        assignee_ids: [...selected],
        due_at,
        remind_at,
      });
      setPending(null);
      setReply("Tapşırıq təsdiqləndi və lövhəyə əlavə olundu.");
      setMode("done");
      onDone();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function rejectPending() {
    if (pending) await api("POST", `/messages/${pending.id}/reject`).catch(() => {});
    setPending(null);
    setMode("idle");
  }

  const thinking = mode === "thinking";

  return (
    <>
      <motion.section
        aria-label="JARWIS Copilot"
        initial={reduce ? false : { opacity: 0, y: 20, scaleY: 0.9 }}
        animate={{ opacity: 1, y: 0, scaleY: 1 }}
        transition={{ ...JELLY, delay: 0.12, opacity: { duration: 0.25, delay: 0.12 } }}
        style={{ originY: 0 }}
        className="clay-panel relative overflow-hidden rounded-[30px] border border-white/90"
      >
        <div className="mesh-copilot relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-5 sm:px-6 sm:py-5">
          {thinking && (
            <div
              className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/60 to-transparent"
              style={{ animation: "shimmer 1.4s ease-in-out infinite" }}
            />
          )}

          <div className="shrink-0 overflow-hidden rounded-full">
            <CopilotOrb mode={mode} size={74} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-display text-[15px] font-bold text-ink">
                <Sparkles size={15} className="text-lilac-deep" />
                JARWIS Copilot
              </span>
              {thinking && <span className="text-[12px] font-medium text-ink-3">Hazırlanır…</span>}
            </div>

            <form onSubmit={submit} className="flex items-center gap-2 rounded-none border border-line-strong bg-white px-3.5 py-2 focus-within:border-lilac-deep">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={placeholder || "Kimə, nə, nə vaxt… (məs: Rəşada sabah saat 15:00-da depo sayımını xatırlat)"}
                style={{ outline: "none", boxShadow: "none" }}
                className="min-w-0 flex-1 rounded-none border-0 bg-transparent text-[14px] text-ink outline-none focus:outline-none focus-visible:outline-none placeholder:text-ink-3"
              />
              <button
                type="submit"
                disabled={thinking || !prompt.trim()}
                aria-label="Göndər"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-none bg-ink text-white transition hover:opacity-90 disabled:opacity-40"
              >
                <CornerDownLeft size={15} />
              </button>
            </form>

            {err && !pending && <p className="mt-2 text-[12.5px] font-semibold text-rose-ink">{err}</p>}
            {reply && !pending && <p className="mt-2 text-[13px] font-medium text-ink-2">{reply}</p>}
          </div>
        </div>
      </motion.section>

      {/* Kanbo Confirmation Modal */}
      {pending && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4 backdrop-blur-sm"
          onClick={(e) => e.target === e.currentTarget && rejectPending()}
        >
          <div className="modal-card-3d clay w-full max-w-[440px] rounded-[28px] border border-white/90 bg-sheet p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-[19px] font-bold text-ink">Tapşırığı təsdiqləyin</h3>
                <p className="text-[12.5px] text-ink-3">Məlumatları yoxlayın, icraçıları seçin və təsdiqləyin.</p>
              </div>
              <button
                type="button"
                onClick={rejectPending}
                aria-label="Bağla"
                className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-canvas text-ink-2 hover:bg-line hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-3.5">
              <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                Tapşırıq
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[14.5px] font-semibold text-ink outline-none focus:border-lilac-deep"
                />
              </label>

              <div>
                <div className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wider text-ink-3">İcraçılar</div>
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
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition ${
                          on ? "border-lilac-deep bg-lilac-deep text-white" : "border-line-strong bg-white text-ink hover:bg-canvas"
                        }`}
                      >
                        <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${on ? "bg-white/25 text-white" : "bg-peach text-peach-ink"}`}>
                          {m.full_name.slice(0, 1).toUpperCase()}
                        </span>
                        {m.full_name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                Vaxt / Xatırlatma
                <input
                  type="datetime-local"
                  value={dueInput}
                  onChange={(e) => setDueInput(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2 text-[13.5px] text-ink outline-none focus:border-lilac-deep"
                />
              </label>

              {err && <div className="text-[12.5px] font-semibold text-rose-ink">{err}</div>}

              <div className="mt-1 flex items-center justify-between gap-2 border-t border-line pt-3.5">
                <span className="text-[13px] font-semibold text-ink-2">Əlavə etməyə əminsinizmi?</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={rejectPending}
                    className="rounded-xl border border-line bg-white px-3.5 py-2 text-[13px] font-semibold text-ink-2 hover:text-ink"
                  >
                    İmtina
                  </button>
                  <button
                    type="button"
                    disabled={saving || !title.trim() || !selected.size}
                    onClick={confirmPending}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-45"
                  >
                    <Check size={14} />
                    {saving ? "Yaradılır…" : "Bəli, təsdiqlə"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
