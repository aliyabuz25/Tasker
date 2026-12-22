"use client";

import { Loader2 } from "lucide-react";
import { type FormEvent, type InputHTMLAttributes, type ReactNode, useRef, useState } from "react";
import { Backdrop } from "@/components/Sidebar";
import { LogoMark } from "@/components/ui/Brand";
import { LanguageFab } from "@/components/ui/LanguageFab";
import type { LangCode } from "@/lib/memory";
import { ui } from "@/lib/ui";

export const AUTH_TITLE = "font-display text-[28px] font-semibold leading-[1.15] tracking-[-0.03em] text-ink [overflow-wrap:anywhere] sm:text-[32px]";
export const AUTH_BUTTON = "inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40";

/** Sign-in, first setup and invitation: a plain sheet with one question on it, always in the light theme. */
export function AuthShell({ lang, onLang, children }: { lang?: LangCode; onLang?: (code: LangCode) => void; children: ReactNode }) {
  return (
    <div className="relative isolate flex min-h-[100dvh] flex-col bg-canvas text-ink">
      <div className="absolute inset-0 -z-10"><Backdrop /></div>
      <header className="flex h-16 shrink-0 items-center justify-between px-6 sm:px-8">
        <span className="flex items-center gap-2.5 font-display text-[19px] font-semibold tracking-[-0.02em]"><LogoMark size={34} />Tasker</span>
        {lang && onLang && <LanguageFab lang={lang} onChange={onLang} />}
      </header>
      {/* the question hangs from a fixed line, so nothing jumps from step to step */}
      <main className="flex flex-1 justify-center px-6 pb-10 pt-[clamp(1.5rem,16vh,10rem)]">
        <div className="w-full max-w-[380px]">{children}</div>
      </main>
    </div>
  );
}

type StepProps = {
  step?: number;
  of?: number;
  title: string;
  hint?: ReactNode;
  error?: string;
  action: string;
  /** false keeps the button off until the field holds something usable */
  ready?: boolean;
  onBack?: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  children: ReactNode;
};

/** One step: one question, one field, one button. Give it a key per step, so the field is new and focused. */
export function AuthStep({ step = 1, of = 1, title, hint, error, action, ready = true, onBack, onSubmit, children }: StepProps) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (running.current || !ready) return;
    running.current = true;
    setBusy(true);
    try {
      await onSubmit(e);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="auth-step">
      {of > 1 && (
        <div role="progressbar" aria-valuemin={1} aria-valuemax={of} aria-valuenow={step} className="mb-8 flex gap-1.5">
          {Array.from({ length: of }, (_, i) => <span key={i} className={`h-1 w-7 rounded-full ${i < step ? "bg-lilac-deep" : "bg-line-strong"}`} />)}
        </div>
      )}
      <h1 className={AUTH_TITLE}>{title}</h1>
      {hint && <p className="mt-2.5 text-[15px] leading-relaxed text-ink-2">{hint}</p>}
      <div className="mt-8">{children}</div>
      <p role="alert" className="mt-3 min-h-5 text-[13.5px] font-medium leading-5 text-rose-ink">{error}</p>
      <button type="submit" disabled={busy || !ready} className={`${AUTH_BUTTON} mt-4`}>
        {busy ? <Loader2 size={18} className="animate-spin" aria-label={action} /> : action}
      </button>
      {onBack && (
        <button type="button" onClick={onBack} disabled={busy} className="mt-2 h-11 w-full rounded-xl text-[14px] font-medium text-ink-2 transition-colors hover:text-ink">
          {ui("Geri")}
        </button>
      )}
    </form>
  );
}

export function AuthField({ label, className = "", ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...input}
      aria-label={label}
      className={`auth-field h-14 w-full border-0 border-b border-line-strong bg-transparent px-0 text-[22px] font-medium tracking-[-0.01em] text-ink transition-colors placeholder:font-normal placeholder:text-ink-3/50 focus:border-lilac-deep ${className}`}
    />
  );
}
