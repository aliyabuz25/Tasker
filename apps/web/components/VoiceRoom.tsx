"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Keyboard, Loader2, Mic, Square, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { CopilotOrb } from "@/components/hero/CopilotOrb";
import type { Mood, Secretary } from "@/lib/secretary";
import { mouth } from "@/lib/speech";
import { ui } from "@/lib/ui";

type Props = {
  mood: Mood;
  /** what goes on now, in words */
  status: string;
  /** what is being said, by either side */
  caption: string;
  mine: boolean;
  error: string;
  sound: boolean;
  waiting: boolean;
  mainLabel: string;
  mainRef: Ref<HTMLButtonElement>;
  onMain: () => void;
  onSound: () => void;
  onType: () => void;
  onLeave: () => void;
  /** the plans of this turn */
  children?: ReactNode;
};

/** The room of Tasker AI: Leyla sits at her desk, listens, thinks and answers aloud. */
export function VoiceRoom({ mood, status, caption, mine, error, sound, waiting, mainLabel, mainRef, onMain, onSound, onType, onLeave, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), her = useRef<Secretary | null>(null), moodRef = useRef(mood);
  const [ready, setReady] = useState<"" | "yes" | "no">("");
  const still = useReducedMotion();
  moodRef.current = mood;

  useEffect(() => {
    let gone = false;
    import("@/lib/secretary").then(({ createSecretary }) => {
      if (gone || !canvas.current) return;
      her.current = createSecretary(canvas.current, mouth, { dark: document.documentElement.dataset.theme === "dark", still: Boolean(still) });
      her.current.mood(moodRef.current);
      setReady("yes");
    }).catch(() => { if (!gone) setReady("no"); });   // no 3D here: the orb takes her place
    return () => { gone = true; her.current?.dispose(); her.current = null; };
  }, [still]);
  useEffect(() => { her.current?.mood(mood); }, [mood]);

  const round = "grid h-14 w-14 place-items-center rounded-full bg-black/35 text-white backdrop-blur-xl transition active:scale-95";
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} aria-label={ui("Səsli söhbət")} className="voice-room absolute inset-0 z-20 overflow-hidden">
      <canvas ref={canvas} aria-hidden="true" className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${ready === "yes" ? "opacity-100" : "opacity-0"}`} />
      {ready === "no" && <div className="absolute inset-x-0 top-[22%] flex justify-center"><CopilotOrb size={210} mode={mood === "idle" || mood === "listening" ? "idle" : "thinking"} /></div>}
      <div aria-hidden="true" className="voice-shade pointer-events-none absolute inset-x-0 bottom-0 h-[58%]" />

      <header className="absolute inset-x-0 top-0 flex items-center justify-between px-3 pt-[calc(env(safe-area-inset-top)+0.5rem)]">
        <span className="inline-flex h-9 items-center gap-2 rounded-full bg-black/35 px-3.5 text-[13.5px] font-semibold text-white backdrop-blur-xl">
          <span className={`h-2 w-2 rounded-full ${mood === "listening" ? "bg-[#7ee2a8]" : mood === "idle" ? "bg-white/60" : "bg-[#cbbcff]"}`} />Leyla
        </span>
        <button type="button" onClick={onType} aria-label={ui("Yazıya keç")} title={ui("Yazıya keç")} className="grid h-11 w-11 place-items-center rounded-full bg-black/35 text-white backdrop-blur-xl transition active:scale-95"><Keyboard size={20} /></button>
      </header>

      <div className="absolute inset-x-0 bottom-0 flex max-h-[82%] flex-col items-center gap-3.5 px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        {children && <div className="soft-scroll flex min-h-0 w-full max-w-[440px] flex-col gap-3 overflow-y-auto overscroll-contain rounded-[24px]">{children}</div>}
        <div className="flex w-full max-w-[440px] shrink-0 flex-col items-center gap-1.5 text-center">
          <AnimatePresence mode="popLayout" initial={false}>
            {caption && (
              <motion.p key={mine ? "me" : caption.slice(0, 24)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} aria-live="polite"
                className={`voice-caption text-[18px] font-semibold leading-snug text-white ${children ? "is-short" : ""}`}>{caption}</motion.p>
            )}
          </AnimatePresence>
          <p role="status" className="text-[13.5px] font-medium text-white/80">{status}</p>
          {error && <p role="alert" className="rounded-2xl bg-rose px-3 py-1.5 text-[13px] font-semibold text-rose-ink">{error}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-8 pt-1">
          <button type="button" onClick={onSound} aria-pressed={sound} aria-label={ui(sound ? "Cavablar səsli oxunur" : "Cavablar səssizdir")} title={ui(sound ? "Cavablar səsli oxunur" : "Cavablar səssizdir")} className={round}>{sound ? <Volume2 size={22} /> : <VolumeX size={22} />}</button>
          <button ref={mainRef} type="button" disabled={waiting} onClick={onMain} aria-label={mainLabel} className="voice-orb grid h-19 w-19 place-items-center rounded-full bg-white text-lilac-deep transition active:scale-95 disabled:opacity-90">
            {waiting ? <Loader2 size={28} className="animate-spin" /> : mood === "listening" || mood === "speaking" ? <Square size={22} fill="currentColor" /> : <Mic size={30} />}
          </button>
          <button type="button" onClick={onLeave} aria-label={ui("Səsli söhbəti bağla")} title={ui("Səsli söhbəti bağla")} className="grid h-14 w-14 place-items-center rounded-full bg-[#e5484d] text-white transition active:scale-95"><X size={24} strokeWidth={2.4} /></button>
        </div>
      </div>
    </motion.section>
  );
}
