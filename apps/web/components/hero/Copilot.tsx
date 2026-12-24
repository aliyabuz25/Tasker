"use client";

import { motion, useReducedMotion } from "framer-motion";
import { CornerDownLeft } from "lucide-react";
import { CopilotOrb } from "@/components/hero/CopilotOrb";
import { BOUNCY, CountUp, JELLY } from "@/components/motion";
import { Emoji } from "@/components/ui/Emoji";
import { ui } from "@/lib/ui";

export type Facts = {
  /** work due this week */
  week: { done: number; total: number };
  /** what comes next */
  next: { id: string; title: string; when: string; icon?: string | null }[];
};

type Props = { facts: Facts; placeholder: string; weekLabel: string; planLabel: string; onOpenChat: () => void; onPlan: () => void; onOpenTask: (id: string) => void };

/** The assistant's band on the board: where a request is written, and how the week stands. */
export function Copilot({ facts, placeholder, weekLabel, planLabel, onOpenChat, onPlan, onOpenTask }: Props) {
  const reduce = useReducedMotion();
  return (
    <motion.section
      aria-label="Tasker AI"
      data-tour="ai"
      initial={reduce ? false : { opacity: 0, y: 26, scaleY: 0.82 }}
      animate={{ opacity: 1, y: 0, scaleY: 1 }}
      transition={{ ...JELLY, delay: 0.1, opacity: { duration: 0.3, delay: 0.1 } }}
      style={{ originY: 0 }}
      className="clay-panel relative overflow-hidden rounded-[24px] border border-white/90 md:rounded-[30px]"
    >
      <div aria-hidden="true" className="mesh-copilot absolute inset-0" />
      <div aria-hidden="true" className="grain absolute inset-0 opacity-[0.35]" />

      <div className="relative flex items-stretch gap-4 p-3">
        <div className="relative -my-2 -ml-1 hidden h-[196px] w-[196px] shrink-0 place-items-center lg:grid">
          <CopilotOrb size={196} mode="idle" />
        </div>

        <div className="min-w-0 flex-1 px-0.5 lg:py-2">
          <div className="flex items-center gap-2">
            <span className="-my-1 overflow-hidden rounded-full lg:hidden"><CopilotOrb size={36} mode="idle" /></span>
            <span className="font-display text-[17px] font-bold tracking-[-0.01em]">Tasker AI</span>
          </div>

          <button
            type="button"
            onClick={onOpenChat}
            className="group mt-2.5 flex h-12 w-full items-center gap-2.5 rounded-[18px] border border-white bg-white/85 pl-3.5 pr-1.5 text-left shadow-[inset_0_-2px_0_rgba(35,33,43,.04),0_10px_24px_-16px_rgba(90,60,194,.55)] hover:bg-white"
          >
            <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-ink-3">{placeholder}</span>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[13px] bg-ink text-white transition-transform group-hover:scale-105">
              <CornerDownLeft size={16} strokeWidth={2.4} />
            </span>
          </button>

          {facts.next.length > 0 && (
            <>
              <h3 className="mt-3.5 text-[12.5px] font-semibold text-ink-2">{ui("Növbəti iş")}</h3>
              <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2 2xl:grid-cols-3">
                {facts.next.map((n, i) => (
                  <motion.li key={n.id} className={i > 0 ? `hidden ${i === 1 ? "sm:block" : "2xl:block"}` : ""} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...BOUNCY, delay: 0.3 + i * 0.07 }}>
                    <button type="button" onClick={() => onOpenTask(n.id)} className="flex w-full items-center gap-2.5 rounded-[16px] bg-white/70 px-3 py-2 text-left hover:bg-white">
                      <Emoji e={n.icon && n.icon !== "✅" ? n.icon : "📌"} size={26} />
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate text-[13px] font-semibold">{n.title}</span>
                        <span className="block truncate text-[12px] text-ink-2 tabular">{n.when}</span>
                      </span>
                    </button>
                  </motion.li>
                ))}
              </ul>
            </>
          )}
        </div>

        <Gauge {...facts.week} label={weekLabel} action={planLabel} onAction={onPlan} />
      </div>
    </motion.section>
  );
}

/** How much of this week's work is done. */
function Gauge({ done, total, label, action, onAction }: { done: number; total: number; label: string; action: string; onAction: () => void }) {
  const reduce = useReducedMotion();
  const pct = total ? (done / total) * 100 : 0;
  const r = 78;
  const arc = `M ${100 - r} 96 A ${r} ${r} 0 0 1 ${100 + r} 96`;
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, x: 30, rotate: 3 }}
      animate={{ opacity: 1, x: 0, rotate: 0 }}
      transition={{ ...JELLY, delay: 0.25 }}
      className="relative hidden w-[248px] shrink-0 overflow-hidden rounded-[24px] bg-gradient-to-br from-[#8465e6] via-[#7552da] to-[#6C4FDB] p-4 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35),inset_0_-4px_0_rgba(40,20,110,.25),0_18px_34px_-18px_rgba(90,60,194,.9)] xl:block"
    >
      <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-white/10" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-16 -left-8 h-32 w-32 rounded-full bg-[#FFD6C2]/20" />
      <div className="relative text-[12px] font-semibold text-white/90">{label}</div>
      <div className="relative mx-auto mt-1 h-[92px] w-[184px]">
        <svg viewBox="0 0 200 104" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="gauge-g" x1="0" x2="1">
              <stop offset="0%" stopColor="#FFF1B8" />
              <stop offset="60%" stopColor="#FFD6C2" />
              <stop offset="100%" stopColor="#FFFFFF" />
            </linearGradient>
          </defs>
          <path d={arc} fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="16" strokeLinecap="round" />
          {Array.from({ length: 11 }).map((_, i) => {
            const a = Math.PI - (i / 10) * Math.PI;
            return <line key={i} x1={100 + Math.cos(a) * 60} y1={96 - Math.sin(a) * 60} x2={100 + Math.cos(a) * 64} y2={96 - Math.sin(a) * 64} stroke="rgba(255,255,255,.45)" strokeWidth="2" strokeLinecap="round" />;
          })}
          {pct > 0 && <motion.path d={arc} fill="none" stroke="url(#gauge-g)" strokeWidth="16" strokeLinecap="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: pct / 100 }} transition={{ type: "spring", stiffness: 70, damping: 14 }} />}
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center leading-none">
          <span className="font-display text-[36px] font-bold tracking-[-0.03em] tabular"><CountUp value={pct} duration={1.1} format={(v) => `${Math.round(v)}`} /></span>
          <span className="font-display text-[18px] font-bold text-white/80">%</span>
        </div>
      </div>
      <div className="relative mt-2.5 flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-white/90 tabular">{done} / {total}</span>
        <button type="button" onClick={onAction} className="h-8 truncate rounded-[12px] bg-[#fff] px-3 text-[12px] font-bold text-[#5a3cc2] shadow-[inset_0_-2px_0_rgba(90,60,194,.18),0_6px_12px_-6px_rgba(40,20,110,.6)]">
          {action}
        </button>
      </div>
    </motion.div>
  );
}
