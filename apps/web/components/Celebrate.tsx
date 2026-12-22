"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useMemo } from "react";
import { Emoji } from "@/components/ui/Emoji";
import { ui } from "@/lib/ui";

const PARTY = ["🎉", "⭐", "🚀", "💪", "🏆", "🔥", "🙌", "💎"];

export type Finished = { key: number; id: string; title: string; from: string };

/** A finished task: a handful of 3D emojis fly up, and for a few seconds it can be taken back. */
export function Celebrate({ done, onUndo }: { done: Finished | null; onUndo: (d: Finished) => void }) {
  const reduce = useReducedMotion();
  const bits = useMemo(
    () => Array.from({ length: 14 }, (_, i) => ({ e: PARTY[(i + (done?.key || 0)) % PARTY.length], x: (i / 13 - 0.5) * 520 + (Math.random() - 0.5) * 60, y: -(180 + Math.random() * 260), r: (Math.random() - 0.5) * 220, s: 26 + Math.random() * 26 })),
    [done?.key],
  );
  return (
    <AnimatePresence>
      {done && (
        <motion.div key={done.key} exit={{ opacity: 0, y: 12 }} className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 md:bottom-8">
          {!reduce && (
            <span aria-hidden="true" className="absolute bottom-4 left-1/2">
              {bits.map((b, i) => (
                <motion.span key={i} className="absolute" initial={{ x: 0, y: 0, scale: 0, rotate: 0, opacity: 1 }} animate={{ x: b.x, y: [0, b.y, b.y + 160], scale: [0, 1, 0.8], rotate: b.r, opacity: [1, 1, 0] }} transition={{ duration: 1.7, delay: i * 0.018, ease: "easeOut", times: [0, 0.45, 1] }}>
                  <Emoji e={b.e} size={b.s} />
                </motion.span>
              ))}
            </span>
          )}
          <motion.div role="status" initial={reduce ? false : { opacity: 0, y: 24, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="pointer-events-auto flex min-w-0 max-w-[440px] items-center gap-2.5 rounded-[18px] bg-ink py-2 pl-3 pr-2 text-[13.5px] text-white shadow-xl">
            <Emoji e="🎉" size={24} />
            <span className="min-w-0 truncate"><span className="font-semibold">{ui("Bitdi")}:</span> {done.title}</span>
            <button type="button" onClick={() => onUndo(done)} className="h-8 shrink-0 rounded-[12px] bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25">{ui("Geri al")}</button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
