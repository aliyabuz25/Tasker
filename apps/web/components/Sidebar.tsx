"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Plus, Search, Settings2, X } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { BOUNCY, CountUp, JELLY, SOFT } from "@/components/motion";
import { LogoMark, Mascot } from "@/components/ui/Brand";
import { TONE, type Tone } from "@/lib/data";
import { ui } from "@/lib/ui";

export type SideTeam = { id: string | null; name: string; tone: Tone; done: number; total: number };
export type SideLink = { id: string; label: string; icon: ReactNode; count?: number; on: boolean; go: () => void };

const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);

type Props = {
  company: string;
  search: string;
  onSearch: (v: string) => void;
  searchRef: Ref<HTMLInputElement>;
  searchLabel: string;
  closeLabel: string;
  onCommand: () => void;
  links: SideLink[];
  teamsLabel: string;
  teams: SideTeam[];
  team: string | null;
  onTeam: (id: string | null) => void;
  /** only for people who may make a team */
  onAddTeam?: () => void;
  addTeamLabel: string;
  today: { done: number; total: number };
  onToday: () => void;
  me: { name: string; role: string; photo?: string | null };
  onProfile: () => void;
  profileLabel: string;
};

export function Sidebar(p: Props) {
  const reduce = useReducedMotion();
  const hop = (i: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 16, scaleY: 0.85 },
          animate: { opacity: 1, y: 0, scaleY: 1 },
          transition: { ...BOUNCY, delay: 0.1 + i * 0.04, opacity: { duration: 0.2, delay: 0.1 + i * 0.04 } },
        };
  const left = p.today.total - p.today.done;
  const part = pct(p.today.done, p.today.total);

  return (
    <motion.aside
      initial={reduce ? false : { opacity: 0, x: -28 }}
      animate={{ opacity: 1, x: 0 }}
      transition={SOFT}
      className="relative z-10 hidden h-full w-[248px] shrink-0 flex-col px-4 pb-4 pt-5 md:flex"
    >
      {/* brand */}
      <div className="flex items-center gap-2.5 px-1.5">
        <LogoMark size={36} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="font-display text-[21px] font-bold tracking-[-0.02em]">Tasker</div>
          <div className="truncate text-[11.5px] font-medium text-ink-3">{p.company}</div>
        </div>
      </div>

      {/* search */}
      <motion.label {...hop(0)} className="mt-5 flex h-10 shrink-0 items-center gap-2 rounded-2xl border border-white/70 bg-white/60 px-3 text-[13px] text-ink-3 shadow-[0_1px_0_rgba(35,33,43,.03)] focus-within:bg-white">
        <Search size={15} />
        <input ref={p.searchRef} value={p.search} onChange={(e) => p.onSearch(e.target.value)} placeholder={p.searchLabel} className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3" />
        {p.search ? (
          <button type="button" onClick={() => p.onSearch("")} aria-label={p.closeLabel} className="grid h-5 w-5 place-items-center rounded-md hover:text-ink">
            <X size={13} />
          </button>
        ) : (
          <button type="button" onClick={p.onCommand} aria-label={ui("Əmr paneli")} className="rounded-md bg-ink/[0.06] px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-3 hover:text-ink">
            ⌘K
          </button>
        )}
      </motion.label>

      <div className="no-scrollbar -mx-2 mt-3 min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <nav className="flex flex-col gap-0.5">
          {p.links.map((l, i) => (
            <motion.button
              key={l.id}
              type="button"
              onClick={l.go}
              aria-current={l.on ? "page" : undefined}
              {...hop(i + 1)}
              className={`flex h-9 shrink-0 items-center gap-2.5 rounded-xl px-2.5 text-[13.5px] ${l.on ? "bg-white/80 font-semibold text-ink" : "font-medium text-ink-2 hover:bg-white/60 hover:text-ink"}`}
            >
              <span className={l.on ? "text-lilac-deep" : "text-ink-3"}>{l.icon}</span>
              <span className="truncate">{l.label}</span>
              {l.count ? <span className="ml-auto rounded-full bg-white/80 px-1.5 text-[11px] font-semibold text-ink-3 tabular">{l.count}</span> : null}
            </motion.button>
          ))}
        </nav>

        {/* teams, each with how much of its work is done */}
        <div className="mt-5 flex h-6 items-center justify-between px-2.5">
          <span className="text-[12px] font-bold text-ink-3">{p.teamsLabel}</span>
          {p.onAddTeam && (
            <motion.button
              type="button"
              aria-label={p.addTeamLabel}
              onClick={p.onAddTeam}
              whileHover={{ rotate: 90 }}
              whileTap={{ scale: 0.85 }}
              transition={BOUNCY}
              className="grid h-6 w-6 place-items-center rounded-lg bg-white/70 text-ink-2 hover:bg-white"
            >
              <Plus size={14} strokeWidth={2.5} />
            </motion.button>
          )}
        </div>
        <ul className="mt-2 flex flex-col gap-1">
          {p.teams.map((b, i) => {
            const active = b.id === p.team;
            const t = TONE[b.tone];
            const v = pct(b.done, b.total);
            return (
              <motion.li key={b.id || "all"} {...hop(i + 5)}>
                <button type="button" onClick={() => p.onTeam(b.id)} aria-pressed={active} className="group relative block w-full rounded-[18px] px-3 py-2.5 text-left">
                  {active ? (
                    <motion.span layoutId="team-active" transition={reduce ? { duration: 0 } : JELLY} className="clay absolute inset-0 rounded-[18px] bg-white" />
                  ) : (
                    <span className="absolute inset-0 rounded-[18px] bg-white/0 transition-colors group-hover:bg-white/50" />
                  )}
                  <span className="relative flex items-center gap-2.5">
                    <span className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-[8px] ${t.chip}`}>
                      <span className={`h-2 w-2 rounded-full ${t.dot}`} />
                    </span>
                    <span className={`min-w-0 flex-1 truncate text-[13.5px] ${active ? "font-semibold text-ink" : "font-medium text-ink-2"}`}>{b.name}</span>
                    <span className="font-display text-[12px] font-semibold text-ink-3 tabular">
                      <CountUp value={v} delay={0.3} duration={0.9} format={(n) => `${Math.round(n)}%`} />
                    </span>
                  </span>
                  <span className="relative mt-2 flex items-center gap-2 pl-[32px]">
                    <span className="h-[5px] flex-1 overflow-hidden rounded-full bg-ink/[0.07]">
                      <motion.span className={`block h-full rounded-full ${t.dot}`} initial={reduce ? false : { width: 0 }} animate={{ width: `${v}%` }} transition={{ ...SOFT, delay: 0.3 + i * 0.05 }} />
                    </span>
                    <span className="whitespace-nowrap text-right text-[10.5px] font-medium text-ink-3 tabular">{ui(`${b.total - b.done} açıq`)}</span>
                  </span>
                </button>
              </motion.li>
            );
          })}
        </ul>
      </div>

      {/* today */}
      <motion.button
        type="button"
        onClick={p.onToday}
        initial={reduce ? false : { opacity: 0, y: 30, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ ...JELLY, delay: 0.35 }}
        className="today-card clay-panel relative hidden shrink-0 overflow-hidden rounded-[24px] border border-white/90 p-3.5 text-left [@media(min-height:680px)]:block"
      >
        <span className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-[#fff]/40 dark-dim" />
        <span className="relative flex items-center gap-2.5">
          <Mascot size={52} />
          <span className="min-w-0 font-display text-[14.5px] font-bold leading-tight">{left > 0 ? ui(`Bu gün ${left} iş qalıb`) : ui("Bu gün üçün hər şey hazırdır")}</span>
        </span>
        <span className="relative mt-3 flex items-center gap-1" aria-hidden="true">
          {Array.from({ length: 10 }).map((_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < Math.round(part / 10) || (!p.today.total) ? "bg-ink" : "bg-ink/15"}`} />
          ))}
        </span>
        <span className="relative mt-1.5 flex justify-between text-[10.5px] font-semibold text-ink-2 tabular">
          <span>{ui("Bu gün")}</span>
          <span>{p.today.done}/{p.today.total}</span>
        </span>
      </motion.button>

      {/* me */}
      <button type="button" onClick={p.onProfile} title={p.profileLabel} className="mt-3 flex shrink-0 items-center gap-2.5 rounded-2xl px-1.5 py-1 text-left hover:bg-white/50">
        <span className="grid h-[34px] w-[34px] shrink-0 place-items-center overflow-hidden rounded-full bg-peach text-[13px] font-bold text-peach-ink ring-2 ring-white">
          {p.me.photo ? <img src={p.me.photo} alt="" className="h-full w-full object-cover" /> : p.me.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[13px] font-semibold">{p.me.name}</span>
          <span className="block truncate text-[11.5px] text-ink-3">{p.me.role}</span>
        </span>
        <span className="grid h-8 w-8 shrink-0 place-items-center text-ink-3">
          <Settings2 size={16} />
        </span>
      </button>
    </motion.aside>
  );
}

/** Soft pastel glows drifting behind everything, with a faint dot texture. */
export function Backdrop() {
  const glows = [
    { cls: "-left-40 -top-40 h-[640px] w-[640px]", color: "rgba(255,214,194,.85)", dx: "50px", dy: "30px", d: "16s" },
    { cls: "-bottom-56 -left-32 h-[700px] w-[700px]", color: "rgba(226,217,255,.95)", dx: "40px", dy: "-40px", d: "19s" },
    { cls: "-right-48 top-[20%] h-[620px] w-[620px]", color: "rgba(207,227,255,.8)", dx: "-40px", dy: "30px", d: "22s" },
    { cls: "left-[30%] -bottom-72 h-[560px] w-[560px]", color: "rgba(255,241,184,.7)", dx: "30px", dy: "-30px", d: "25s" },
  ];
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <div className="canvas-dots absolute inset-0" />
      {glows.map((g, i) => (
        <div
          key={i}
          className={`glow absolute animate-drift rounded-full ${g.cls}`}
          style={{ background: `radial-gradient(closest-side, ${g.color}, rgba(255,255,255,0))`, animationDuration: g.d, ["--dx" as string]: g.dx, ["--dy" as string]: g.dy }}
        />
      ))}
      <div className="grain absolute inset-0 opacity-60" />
    </div>
  );
}
