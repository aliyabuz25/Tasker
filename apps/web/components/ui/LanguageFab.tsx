"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LANGUAGES, type LangCode } from "@/lib/memory";

export function FlagCircle({ code, size = 24 }: { code: LangCode; size?: number }) {
  return (
    <span
      className="inline-grid shrink-0 overflow-hidden rounded-full border border-white/25 shadow-xs"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {code === "az" && (
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <rect width="24" height="8" y="0" fill="#00b5e2" />
          <rect width="24" height="8" y="8" fill="#ef3340" />
          <rect width="24" height="8" y="16" fill="#509e2f" />
          <circle cx="11.5" cy="12" r="2.6" fill="#fff" />
          <circle cx="12.3" cy="12" r="2.1" fill="#ef3340" />
          <circle cx="14.2" cy="12" r="0.9" fill="#fff" />
        </svg>
      )}
      {code === "tr" && (
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <rect width="24" height="24" fill="#e30a17" />
          <circle cx="10.2" cy="12" r="4.6" fill="#fff" />
          <circle cx="11.5" cy="12" r="3.7" fill="#e30a17" />
          <polygon points="15.8,12 14,12.6 14.7,10.8 14.7,13.2 14,11.4" fill="#fff" />
        </svg>
      )}
      {code === "en" && (
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <rect width="24" height="24" fill="#012169" />
          <path d="M0 0l24 24M24 0L0 24" stroke="#fff" strokeWidth="4.2" />
          <path d="M0 0l24 24M24 0L0 24" stroke="#c8102e" strokeWidth="2" />
          <path d="M12 0v24M0 12h24" stroke="#fff" strokeWidth="6" />
          <path d="M12 0v24M0 12h24" stroke="#c8102e" strokeWidth="3.2" />
        </svg>
      )}
      {code === "ru" && (
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <rect width="24" height="8" y="0" fill="#fff" />
          <rect width="24" height="8" y="8" fill="#0039a6" />
          <rect width="24" height="8" y="16" fill="#d52b1e" />
        </svg>
      )}
      {code === "de" && (
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <rect width="24" height="8" y="0" fill="#111" />
          <rect width="24" height="8" y="8" fill="#dd0000" />
          <rect width="24" height="8" y="16" fill="#ffce00" />
        </svg>
      )}
      {code === "fr" && (
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <rect width="8" height="24" x="0" fill="#0055a4" />
          <rect width="8" height="24" x="8" fill="#fff" />
          <rect width="8" height="24" x="16" fill="#ef4135" />
        </svg>
      )}
    </span>
  );
}

type Props = {
  lang: LangCode;
  onChange: (code: LangCode) => void;
  placement?: "floating" | "inline";
  alwaysVisible?: boolean;
};

export function LanguageFab({ lang, onChange, placement = "floating", alwaysVisible = false }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];
  const isFloating = placement === "floating";

  return (
    <div
      ref={ref}
      className={
        isFloating
          ? "fixed right-5 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+68px)] z-40 hidden md:block"
          : alwaysVisible
            ? "relative"
            : "relative md:hidden"
      }
    >
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: isFloating ? 10 : -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: isFloating ? 8 : -4 }}
            transition={{ type: "spring", stiffness: 460, damping: 28 }}
            className={`clay absolute right-0 z-50 w-44 rounded-2xl border border-line-strong bg-sheet/95 p-1.5 backdrop-blur-xl ${
              isFloating ? "bottom-16" : "top-11"
            }`}
          >
            {LANGUAGES.map((l) => {
              const active = l.code === lang;
              return (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => {
                    onChange(l.code);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-semibold transition ${
                    active ? "bg-lilac text-lilac-ink" : "text-ink hover:bg-canvas"
                  }`}
                >
                  <FlagCircle code={l.code} size={22} />
                  <span className="flex-1 truncate">{l.label}</span>
                  {active && <Check size={14} className="shrink-0 text-lilac-deep" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Language: ${current.label}`}
        title={current.label}
        className={`clay grid place-items-center rounded-full border border-line-strong bg-sheet transition hover:-translate-y-0.5 active:scale-95 ${
          isFloating ? "h-14 w-14 shadow-[0_12px_28px_rgba(20,16,35,0.28)]" : "h-9 w-9"
        }`}
      >
        <FlagCircle code={lang} size={isFloating ? 30 : 22} />
      </button>
    </div>
  );
}
