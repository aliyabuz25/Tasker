"use client";

import { Check, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AUTH_BUTTON, AUTH_TITLE, AuthShell } from "@/components/AuthScreen";
import { api } from "@/lib/api";
import type { LangCode } from "@/lib/memory";
import { ui } from "@/lib/ui";

export type WaStatus = { status: "disconnected" | "qr" | "connected"; linked?: boolean; qr_data_url: string | null; phone: string | null; last_error: string | null };

const LATER = "tasker_wa_later";
/** An owner whose system has no WhatsApp yet: nobody can get a sign-in code, so this comes before the board. */
export async function needsWhatsApp(role?: string) {
  if (role !== "owner" || localStorage.getItem(LATER)) return false;
  const s = await api<WaStatus>("GET", "/whatsapp/status").catch(() => null);
  return s?.linked === false;
}

export function WhatsAppStep({ lang, onLang, onDone }: { lang: LangCode; onLang: (code: LangCode) => void; onDone: () => void }) {
  const [wa, setWa] = useState<WaStatus | null>(null);
  const [err, setErr] = useState("");
  const [sure, setSure] = useState(false);
  const linked = wa?.status === "connected";
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    let live = true;
    let timer = 0;
    const look = async () => {
      try {
        let s = await api<WaStatus>("GET", "/whatsapp/status");
        // safe to repeat: the server keeps one connection at a time
        if (s.status === "disconnected") s = await api<WaStatus>("POST", "/whatsapp/connect");
        if (!live) return;
        setWa(s);
        setErr("");
        if (s.status === "connected") return;
      } catch (e: any) {
        if (!live) return;
        setErr(e.message);
      }
      timer = window.setTimeout(look, 2000);
    };
    look();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!linked) return;
    const t = setTimeout(() => done.current(), 1600);
    return () => clearTimeout(t);
  }, [linked]);

  const later = () => {
    if (!sure) return setSure(true);
    localStorage.setItem(LATER, "1");
    onDone();
  };

  return (
    <AuthShell lang={lang} onLang={onLang}>
      <div className="auth-step">
        <h1 className={AUTH_TITLE}>{ui(linked ? "WhatsApp qoşuldu" : "WhatsApp-ı qoşun")}</h1>
        <p className="mt-2.5 text-[15px] leading-relaxed text-ink-2">
          {linked ? <span className="tabular">{wa?.phone ? `+${wa.phone}` : ""}</span> : ui("Giriş kodları və xatırlatmalar bu nömrədən göndəriləcək.")}
        </p>
        <div aria-live="polite" className="mt-7 flex h-[248px] w-[248px] items-center justify-center rounded-2xl border border-line bg-white">
          {linked ? <Check size={56} className="text-lilac-deep" aria-hidden />
            : wa?.status === "qr" && wa.qr_data_url ? <img src={wa.qr_data_url} alt={ui("WhatsApp QR kodu")} className="h-[224px] w-[224px]" />
            : <Loader2 size={26} className="animate-spin text-ink-3" aria-label={ui("QR kod hazırlanır…")} />}
        </div>
        {!linked && (
          <>
            <p className="mt-5 text-[14px] leading-relaxed text-ink-2">{ui("Telefonda WhatsApp-ı açın: Parametrlər, Bağlı cihazlar, Cihaz bağla. Sonra bu kodu oxudun.")}</p>
            <p role="alert" className="mt-3 min-h-5 text-[13.5px] font-medium leading-5 text-rose-ink">
              {sure ? ui("WhatsApp qoşulmadan çıxış etsəniz, giriş kodu gəlməyəcək və yenidən daxil ola bilməyəcəksiniz.") : err}
            </p>
          </>
        )}
        <button type="button" onClick={linked ? onDone : later} className={linked ? `${AUTH_BUTTON} mt-6` : "mt-3 h-11 w-full rounded-xl text-[14px] font-medium text-ink-2 transition-colors hover:text-ink"}>
          {ui(linked ? "Davam et" : sure ? "Başa düşdüm, sonra qoşacağam" : "Sonra qoşacağam")}
        </button>
      </div>
    </AuthShell>
  );
}
