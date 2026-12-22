"use client";

import { ui } from "@/lib/ui";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type SelectOption = { value: string; label: string };

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
};

export function SelectMenu({ value, onChange, options, placeholder = ui("Seçin"), className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const active = options.find((o) => o.value === value);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-white px-3.5 py-2.5 text-left text-[14px] font-medium text-ink transition ${
          open ? "border-lilac-deep ring-2 ring-lilac-deep/20" : "border-line hover:border-line-strong"
        }`}
      >
        <span className="truncate">{active ? active.label : placeholder}</span>
        <ChevronDown size={16} className={`shrink-0 text-ink-3 transition-transform duration-150 ${open ? "rotate-180 text-lilac-deep" : ""}`} />
      </button>

      {open && (
        <div data-select-menu-open="true" className="clay absolute left-0 right-0 z-50 mt-1.5 max-h-56 overflow-auto rounded-2xl border border-line bg-white p-1.5 shadow-xl">
          {options.map((opt) => {
            const on = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13.5px] transition ${
                  on ? "bg-lilac/35 font-semibold text-lilac-ink" : "text-ink hover:bg-canvas"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {on && <Check size={14} className="shrink-0 text-lilac-deep" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
