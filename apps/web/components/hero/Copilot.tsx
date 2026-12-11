"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Check, CornerDownLeft, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { CopilotOrb, type OrbMode } from "@/components/hero/CopilotOrb";
import { JELLY } from "@/components/motion";
import { api } from "@/lib/api";

type Props = {
  run: boolean;
  onStep: (i: number) => void;
  onDone: () => void;
  onReplay: () => void;
};

export function Copilot({ onDone }: Props) {
  const reduce = useReducedMotion();
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<OrbMode>("idle");
  const [reply, setReply] = useState("");
  const [pending, setPending] = useState<any>(null);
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
      const card = msgs.find((m) => m.proposal && m.proposal_state === "pending");
      const last = msgs[msgs.length - 1];
      setReply(last?.body || "");
      setPending(card || null);
      setMode("done");
      setPrompt("");
    } catch (e: any) {
      setErr(e.message || "Xəta baş verdi");
      setMode("idle");
    }
  }

  async function confirmPending() {
    if (!pending) return;
    setMode("thinking");
    try {
      await api("POST", `/messages/${pending.id}/confirm`, {});
      setPending(null);
      setReply("Tapşırıq yaradıldı və lövhəyə əlavə olundu.");
      setMode("done");
      onDone();
    } catch (e: any) {
      setErr(e.message);
      setMode("idle");
    }
  }

  async function rejectPending() {
    if (!pending) return;
    await api("POST", `/messages/${pending.id}/reject`).catch(() => {});
    setPending(null);
    setReply("");
    setMode("idle");
  }

  const thinking = mode === "thinking";

  return (
    <motion.section
      aria-label="Leyla AI copilot"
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

        <div className="shrink-0">
          <CopilotOrb mode={mode} size={74} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-display text-[15px] font-bold text-ink">
              <Sparkles size={15} className="text-lilac-deep" />
              Leyla Copilot
            </span>
            {thinking && <span className="text-[12px] font-medium text-ink-3">Hazırlanır…</span>}
          </div>

          <form onSubmit={submit} className="flex items-center gap-2 rounded-none border border-line-strong bg-white px-3.5 py-2 focus-within:border-lilac-deep">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Kimə, nə, nə vaxt… (məs: Rəşada sabah saat 15:00-da depo sayımını xatırlat)"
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

          {err && <p className="mt-2 text-[12.5px] font-semibold text-rose-ink">{err}</p>}

          {reply && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/75 px-3.5 py-2.5 text-[13px] text-ink">
              <span className="whitespace-pre-wrap">{reply}</span>
              {pending && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={confirmPending}
                    className="inline-flex items-center gap-1 rounded-xl bg-ink px-3 py-1.5 text-[12px] font-semibold text-white"
                  >
                    <Check size={13} /> Təsdiqlə
                  </button>
                  <button
                    type="button"
                    onClick={rejectPending}
                    className="inline-flex items-center gap-1 rounded-xl border border-line bg-white px-2.5 py-1.5 text-[12px] font-semibold text-ink-2"
                  >
                    <X size={13} /> İmtina
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </motion.section>
  );
}
