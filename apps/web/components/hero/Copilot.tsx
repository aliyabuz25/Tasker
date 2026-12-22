"use client";

import { ui } from "@/lib/ui";
import { motion, useReducedMotion } from "framer-motion";
import { Check, CornerDownLeft, Sparkles } from "lucide-react";
import { useState } from "react";
import { CopilotOrb, type OrbMode } from "@/components/hero/CopilotOrb";
import { JELLY } from "@/components/motion";
import { Modal } from "@/components/ui/Modal";
import { api, type ApiMember } from "@/lib/api";
import { getSavedLang } from "@/lib/memory";

type Props = {
  onDone: () => void;
  members?: ApiMember[];
  meId?: string;
  placeholder?: string;
  onOpenChat?: () => void;
};

const toBakuInput = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 4 * 3600e3);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 16);
};

export function Copilot({ onDone, members = [], meId = "", placeholder, onOpenChat }: Props) {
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
      const msgs = await api<any[]>("POST", "/messages", { body, lang: getSavedLang(), chat_id: "new" });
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
      setErr(e.message || ui("Xəta baş verdi"));
      setMode("idle");
    }
  }

  async function confirmPending() {
    if (!pending || !title.trim() || !selected.size) return;
    setSaving(true);
    setErr("");
    try {
      const due_at = dueInput ? new Date(dueInput + ":00+04:00").toISOString() : null;
      await api("POST", `/messages/${pending.id}/confirm`, {
        title: title.trim(),
        assignee_ids: [...selected],
        ...(pending.proposal?.kind === "reminder" ? {} : { due_at }),
        lang: getSavedLang(),
      });
      setPending(null);
      setReply(ui("Tapşırıq təsdiqləndi və lövhəyə əlavə olundu."));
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
        aria-label="Tasker Copilot"
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden rounded-2xl border-[1.5px] border-lilac-deep/35 bg-white transition-colors focus-within:border-lilac-deep hover:border-lilac-deep/70"
      >
        <div
          onClick={onOpenChat ? () => onOpenChat() : undefined}
          role={onOpenChat ? "button" : undefined}
          tabIndex={onOpenChat ? 0 : undefined}
          onKeyDown={onOpenChat ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenChat(); } } : undefined}
          className={`relative flex flex-row items-center gap-3 py-2.5 pl-3 pr-2.5 ${onOpenChat ? "cursor-pointer" : ""}`}
        >
          {thinking && (
            <div
              className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-lilac/40 to-transparent"
              style={{ animation: "shimmer 1.4s ease-in-out infinite" }}
            />
          )}

          <div className="shrink-0 overflow-hidden rounded-full">
            <CopilotOrb mode={mode} size={36} />
          </div>

          <div className="min-w-0 flex-1">
            {onOpenChat ? (
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[15.5px] text-ink-2">
                  {placeholder || ui("Kimə, nə, nə vaxt…")}
                </span>
                <span
                  aria-hidden="true"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lilac-deep text-white"
                >
                  <CornerDownLeft size={16} />
                </span>
              </div>
            ) : (
            <form onSubmit={submit} className="flex items-center gap-2">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={placeholder || ui("Kimə, nə, nə vaxt…")}
                className="min-w-0 flex-1 border-0 bg-transparent text-[14.5px] font-medium text-ink placeholder:text-ink-3"
              />
              <button
                type="submit"
                disabled={thinking || !prompt.trim()}
                aria-label={ui("Göndər")}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lilac-deep text-white transition hover:opacity-90 disabled:opacity-35"
              >
                <CornerDownLeft size={16} />
              </button>
            </form>
            )}

            {thinking && <p className="mt-1 text-[11.5px] font-medium text-ink-3">{ui("Hazırlanır…")}</p>}
            {err && !pending && <p className="mt-1.5 text-[12.5px] font-semibold text-rose-ink">{err}</p>}
            {reply && !pending && <p className="mt-1.5 text-[13px] font-medium text-ink-2">{reply}</p>}
          </div>
        </div>
      </motion.section>

      {/* Radix Dialog Confirmation Modal */}
      <Modal
        open={Boolean(pending)}
        onOpenChange={(o) => { if (!o) rejectPending(); }}
        title={ui("Tapşırığı təsdiqləyin")}
        description={ui("Məlumatları yoxlayın, icraçıları seçin və təsdiqləyin.")}
        maxWidthClass="max-w-[450px]"
      >
        <div className="flex flex-col gap-3.5">
              <label className="block text-[12.5px] font-medium text-ink-3">
                {ui("Tapşırıq")}
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[14.5px] font-semibold text-ink outline-none focus:border-lilac-deep"
                />
              </label>

              <div>
                <div className="mb-1.5 text-[12.5px] font-medium text-ink-3">{ui("İcraçılar")}</div>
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
                        <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-semibold ${on ? "bg-white/25 text-white" : "bg-peach text-peach-ink"}`}>
                          {m.full_name.slice(0, 1).toUpperCase()}
                        </span>
                        {m.full_name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block text-[12.5px] font-medium text-ink-3">
                {ui("Vaxt")}
                <input
                  type="datetime-local"
                  value={dueInput}
                  onChange={(e) => setDueInput(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2 text-[13.5px] text-ink outline-none focus:border-lilac-deep"
                />
              </label>

              {err && <div className="text-[12.5px] font-semibold text-rose-ink">{err}</div>}

              <div className="mt-1 flex items-center justify-between gap-2 border-t border-line pt-3.5">
                <span className="text-[13px] font-semibold text-ink-2">{ui("Əlavə etməyə əminsinizmi?")}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={rejectPending}
                    className="rounded-xl border border-line bg-white px-3.5 py-2 text-[13px] font-semibold text-ink-2 hover:text-ink"
                  >
                    {ui("İmtina")}
                  </button>
                  <button
                    type="button"
                    disabled={saving || !title.trim() || !selected.size}
                    onClick={confirmPending}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-45"
                  >
                    <Check size={14} />
                    {saving ? ui("Yaradılır…") : ui("Bəli, təsdiqlə")}
                  </button>
                </div>
              </div>
            </div>
      </Modal>
    </>
  );
}
