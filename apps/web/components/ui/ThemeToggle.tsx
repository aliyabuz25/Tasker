"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";

type Props = {
  theme: "light" | "dark";
  onToggle: () => void;
  lightLabel: string;
  darkLabel: string;
};

export function ThemeToggle({ theme, onToggle, lightLabel, darkLabel }: Props) {
  const isDark = theme === "dark";

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (!doc.startViewTransition || reduce) {
      onToggle();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    const transition = doc.startViewTransition(() => {
      onToggle();
    });
    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 420,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {});
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={isDark ? lightLabel : darkLabel}
      title={isDark ? lightLabel : darkLabel}
      className={`relative flex h-[34px] w-[62px] shrink-0 items-center rounded-full border p-1 transition-colors duration-300 ${
        isDark
          ? "border-white/10 bg-[#262238] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]"
          : "border-line bg-white/90 shadow-[inset_0_2px_4px_rgba(70,50,110,0.08),0_2px_8px_rgba(70,50,110,0.1)]"
      }`}
    >
      {/* Tiny stars visible in dark mode */}
      <span
        className={`pointer-events-none absolute left-2 top-2 h-1 w-1 rounded-full bg-lilac-ink/80 transition-opacity duration-300 ${
          isDark ? "opacity-100" : "opacity-0"
        }`}
      />
      <span
        className={`pointer-events-none absolute bottom-2 left-4 h-[3px] w-[3px] rounded-full bg-sky-ink/80 transition-opacity duration-300 ${
          isDark ? "opacity-90" : "opacity-0"
        }`}
      />
      {/* Warm dot visible in light mode */}
      <span
        className={`pointer-events-none absolute right-2.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-peach-deep/60 transition-opacity duration-300 ${
          isDark ? "opacity-0" : "opacity-100"
        }`}
      />

      {/* Sliding GPU-composited spring orb */}
      <motion.span
        initial={false}
        animate={{ x: isDark ? 28 : 0 }}
        transition={{ type: "spring", stiffness: 580, damping: 34, mass: 0.7 }}
        style={{ willChange: "transform" }}
        className={`relative grid h-[24px] w-[24px] place-items-center rounded-full ${
          isDark
            ? "bg-gradient-to-br from-[#9e7cff] to-[#6848d6] text-white shadow-[0_0_12px_rgba(138,104,238,0.65)]"
            : "bg-gradient-to-br from-[#ffd970] to-[#f59f42] text-white shadow-[0_0_12px_rgba(245,159,66,0.55)]"
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {isDark ? (
            <motion.span
              key="moon"
              initial={{ rotate: -60, scale: 0.4, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              exit={{ rotate: 60, scale: 0.4, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="grid"
            >
              <Moon size={13} strokeWidth={2.6} />
            </motion.span>
          ) : (
            <motion.span
              key="sun"
              initial={{ rotate: 60, scale: 0.4, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              exit={{ rotate: -60, scale: 0.4, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="grid"
            >
              <Sun size={13} strokeWidth={2.6} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.span>
    </button>
  );
}
