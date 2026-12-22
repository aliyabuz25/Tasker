"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { BOUNCY, SOFT } from "@/components/motion";

/** A small raised box in the page header. */
export function Stat({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 14, scaleY: 0.8 }}
      animate={{ opacity: 1, y: 0, scaleY: 1 }}
      transition={{ ...BOUNCY, delay, opacity: { duration: 0.2, delay } }}
      className="clay flex h-[54px] min-w-0 items-center gap-3 whitespace-nowrap rounded-[18px] border border-white bg-white px-3.5"
    >
      {children}
    </motion.div>
  );
}

export function ProgressRing({ value, size = 40, stroke = 6 }: { value: number; size?: number; stroke?: number }) {
  const reduce = useReducedMotion();
  const r = (size - stroke) / 2;
  const line = { cx: size / 2, cy: size / 2, r, fill: "none", strokeWidth: stroke };
  return (
    <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
      <circle {...line} className="stroke-ink/10" />
      {value > 0 && <motion.circle {...line} className="stroke-peach-deep" strokeLinecap="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: value / 100 }} transition={{ ...SOFT, delay: 0.3 }} />}
    </svg>
  );
}

const TINTS = ["bg-peach text-peach-ink", "bg-mint text-mint-ink", "bg-sky text-sky-ink", "bg-lilac text-lilac-ink", "bg-butter text-butter-ink", "bg-rose text-rose-ink"];
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toLocaleUpperCase("tr")).join("");
/** The same person has the same colour everywhere. */
const tint = (name: string) => TINTS[[...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];

/** Initials of people, overlapping; the full names are in the tooltip. */
export function PeopleStack({ names, max, size = 24 }: { names: string[]; max: number; size?: number }) {
  if (!names.length) return null;
  const box = { height: size, minWidth: size, fontSize: Math.round(size * 0.37) };
  return (
    <span className="isolate flex items-center" title={names.join(", ")} role="img" aria-label={names.join(", ")}>
      {names.slice(0, max).map((n, i) => (
        <span key={i} style={{ ...box, marginLeft: i ? -size * 0.2 : 0, zIndex: max - i }} className={`relative grid place-items-center rounded-full font-bold ring-2 ring-card ${tint(n)}`}>
          {initials(n)}
        </span>
      ))}
      {names.length > max && (
        <span style={{ ...box, marginLeft: -size * 0.2 }} className="relative grid place-items-center rounded-full bg-ink px-1 font-bold text-white ring-2 ring-card tabular">
          +{names.length - max}
        </span>
      )}
    </span>
  );
}
