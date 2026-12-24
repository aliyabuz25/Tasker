"use client";

import { ArrowRight, Check, Pencil } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { AUTH_BUTTON, AUTH_TITLE, AuthField, AuthShell, AuthStep, CodeField } from "@/components/AuthScreen";
import { PhoneField } from "@/components/ui/PhoneField";
import { api, type ApiCompany, ApiError, type ApiUser, getToken, setToken } from "@/lib/api";
import type { LangCode } from "@/lib/memory";
import { phoneReady, prettyPhone } from "@/lib/phone";
import { ui } from "@/lib/ui";

const LINK = "h-11 rounded-xl text-[14px] font-medium text-lilac-ink transition-colors hover:text-ink disabled:text-ink-3";
const QUIET = "h-11 w-full rounded-xl text-[14px] font-medium text-ink-2 transition-colors hover:text-ink";
const LAST_PHONE = "tasker_phone";
const lastPhone = () => { try { return localStorage.getItem(LAST_PHONE) || ""; } catch { return ""; } };
const keepPhone = (phone: string) => { try { if (phone) localStorage.setItem(LAST_PHONE, phone); else localStorage.removeItem(LAST_PHONE); } catch { /* private window */ } };

/** Everything before the app: the first setup, signing in with a code, and asking to join. */
export function SignIn({ lang, onLang, needsSetup, canSkip, onIn }: { lang: LangCode; onLang: (code: LangCode) => void; needsSetup: boolean; canSkip: boolean; onIn: (owner: boolean) => Promise<void> }) {
  const [setup] = useState(needsSetup);   // it turns false while the new owner is still being signed in
  const [joining, setJoining] = useState(false);
  const [phone, setPhone] = useState(lastPhone);
  return (
    <AuthShell lang={lang} onLang={onLang}>
      {setup ? <Setup onIn={() => onIn(true)} />
        : joining ? <Join phone={phone} onPhone={setPhone} onLeave={() => setJoining(false)} />
        : <Login phone={phone} onPhone={setPhone} onJoin={() => setJoining(true)} onIn={() => onIn(false)} />}
      {canSkip && <Skip onIn={() => onIn(false)} />}
    </AuthShell>
  );
}

const GUEST = "tasker_guest";
/** For now the app opens without an account too, in a space of one's own. This device keeps the key, so skipping again opens the same space. */
function Skip({ onIn }: { onIn: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function skip() {
    setBusy(true);
    setErr("");
    try {
      const saved = localStorage.getItem(GUEST);
      let mine = false;
      if (saved) {
        setToken(saved);
        mine = await api<{ user?: ApiUser; companies: ApiCompany[] }>("GET", "/me").then((r) => Boolean(r.user && r.companies.length), (e) => { if (getToken()) throw e; return false; });
      }
      if (!mine) {
        setToken("");
        const r = await api<{ token: string }>("POST", "/auth/skip", {});
        localStorage.setItem(GUEST, r.token);
        setToken(r.token);
      }
      await onIn();
    } catch (e: any) {
      setToken("");
      setErr(e.message);
      setBusy(false);
    }
  }
  return (
    <div className="mt-6 border-t border-line-strong pt-5">
      <button type="button" disabled={busy} onClick={skip} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-line-strong bg-white/60 text-[15px] font-medium text-ink transition-colors hover:bg-white disabled:opacity-60">
        {ui("Hələlik girişsiz davam et")}<ArrowRight size={16} aria-hidden="true" />
      </button>
      {err && <p role="alert" className="mt-3 text-center text-[13.5px] font-medium text-rose-ink">{err}</p>}
    </div>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Login({ phone, onPhone, onJoin, onIn }: { phone: string; onPhone: (v: string) => void; onJoin: () => void; onIn: () => Promise<void> }) {
  // when the code dies and when another one may be asked for
  const [sent, setSent] = useState<{ until: number; resend: number } | null>(null);
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!sent) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sent]);

  async function send() {
    setErr("");
    setUnknown(false);
    setSending(true);
    try {
      const r = await api<{ expires_in: number; resend_in: number }>("POST", "/auth/request", { phone });
      const at = Date.now();
      setNow(at);
      setCode("");
      setSent({ until: at + r.expires_in * 1000, resend: at + r.resend_in * 1000 });
    } catch (e: any) {
      setErr(e.message);
      setUnknown(e instanceof ApiError && e.reason === "not_registered");
    } finally {
      setSending(false);
    }
  }
  async function verify() {
    setErr("");
    try {
      const r = await api<{ token: string }>("POST", "/auth/verify", { phone, code, remember });
      setToken(r.token, remember);
      keepPhone(remember ? phone : "");
      await onIn();
    } catch (e: any) {
      setErr(e.message);
      setCode("");
    }
  }

  if (!sent) {
    return (
      <AuthStep key="phone" step={1} of={2} title={ui("Hesabınıza daxil olun")} hint={ui("Giriş kodunu WhatsApp ilə göndərəcəyik.")} error={err} action={ui("Kod göndər")} ready={phoneReady(phone)} onSubmit={send}
        footer={
          <div className={`mt-6 text-center text-[14px] text-ink-2 ${unknown ? "rounded-2xl border border-line-strong bg-white/60 p-4" : ""}`}>
            <p>{ui("Hesabınız yoxdur?")}</p>
            <button type="button" onClick={onJoin} className={LINK}>{ui("Komandaya qoşulmaq üçün müraciət edin")}</button>
          </div>
        }>
        <PhoneField look="line" label={ui("Telefon nömrəsi")} autoFocus value={phone} onChange={(v) => { onPhone(v); setErr(""); setUnknown(false); }} />
      </AuthStep>
    );
  }

  const left = Math.max(0, Math.ceil((sent.until - now) / 1000)), wait = Math.max(0, Math.ceil((sent.resend - now) / 1000));
  return (
    <AuthStep key="code" step={2} of={2} title={ui("Kodu daxil edin")} hint={<>{ui("6 rəqəmli kod göndərildi:")} <span className="whitespace-nowrap font-medium text-ink tabular">{prettyPhone(phone)}</span></>} error={err} action={ui("Daxil ol")} ready={code.length === 6 && left > 0}
      backLabel={ui("Nömrəni dəyiş")} onBack={() => { setSent(null); setCode(""); setErr(""); }} onSubmit={verify}
      footer={<p className="mt-4 text-center text-[13px] leading-relaxed text-ink-3">{ui("Kod gəlmir? Bu nömrədə WhatsApp olduğunu yoxlayın və ya admindən giriş linki istəyin.")}</p>}>
      <CodeField label={ui("6 rəqəmli kod")} value={code} invalid={Boolean(err)} onChange={(v) => { setCode(v); if (v) setErr(""); }} />
      <div className="mt-3 flex min-h-11 items-center justify-between gap-3 text-[13.5px] text-ink-2">
        <span className="tabular">{left > 0 ? <>{ui("Kodun vaxtı:")} {clock(left)}</> : ui("Kodun vaxtı bitdi")}</span>
        <button type="button" disabled={wait > 0 || sending} onClick={send} className={`${LINK} tabular`}>
          {ui("Yenidən göndər")}{wait > 0 && ` (${clock(wait)})`}
        </button>
      </div>
      <label className="mt-1 flex cursor-pointer items-start gap-3 py-2 text-[14px] text-ink">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-lilac-deep" />
        <span>
          {ui("Bu cihazda açıq qalsın")}
          <span className="block text-[12.5px] text-ink-3">{ui(remember ? "Hesab 30 gün açıq qalır." : "Brauzer bağlananda hesabdan çıxılır.")}</span>
        </span>
      </label>
    </AuthStep>
  );
}

function Join({ phone, onPhone, onLeave }: { phone: string; onPhone: (v: string) => void; onLeave: () => void }) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [known, setKnown] = useState(false);
  const go = (n: number) => { setErr(""); setKnown(false); setStep(n); };

  async function ask() {
    setErr("");
    try {
      await api("POST", "/auth/join", { full_name: name.trim(), phone, note: note.trim() });
      go(4);
    } catch (e: any) {
      setErr(e.message);
      setKnown(e instanceof ApiError && e.reason === "registered");
    }
  }

  if (step === 4) return <JoinSent phone={phone} action={ui("Giriş səhifəsinə keç")} onAction={onLeave} />;
  if (step === 1) {
    return (
      <AuthStep key="join-name" step={1} of={3} title={ui("Adınız nədir?")} hint={ui("Admin müraciətinizi bu adla görəcək.")} action={ui("Davam et")} ready={name.trim().length >= 2} backLabel={ui("Hesabım var, daxil ol")} onBack={onLeave} onSubmit={() => go(2)}>
        <AuthField label={ui("Ad Soyad")} autoFocus autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </AuthStep>
    );
  }
  if (step === 2) {
    return (
      <AuthStep key="join-phone" step={2} of={3} title={ui("Telefon nömrəniz?")} hint={ui("WhatsApp olan nömrəni yazın: giriş kodları ora gələcək.")} action={ui("Davam et")} ready={phoneReady(phone)} onBack={() => go(1)} onSubmit={() => go(3)}>
        <PhoneField look="line" label={ui("Telefon nömrəsi")} autoFocus value={phone} onChange={onPhone} />
      </AuthStep>
    );
  }
  return (
    <AuthStep key="join-note" step={3} of={3} title={ui("Adminə qeyd")} hint={ui("İstəyə bağlı: hansı filialda və ya hansı işdə çalışırsınız?")} error={err} action={ui("Müraciəti göndər")} onBack={() => go(2)} onSubmit={ask}
      footer={known && <button type="button" onClick={onLeave} className={`${LINK} w-full`}>{ui("Giriş səhifəsinə keç")}</button>}>
      <AuthField label={ui("Adminə qeyd")} autoFocus maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
    </AuthStep>
  );
}

function JoinSent({ phone, action, onAction }: { phone: string; action: string; onAction: () => void }) {
  return (
    <div className="auth-step" role="status">
      <span className="mb-6 grid h-12 w-12 place-items-center rounded-full bg-lilac text-lilac-ink"><Check size={24} aria-hidden /></span>
      <h1 className={AUTH_TITLE}>{ui("Müraciətiniz göndərildi")}</h1>
      <p className="mt-2.5 text-[15px] leading-relaxed text-ink-2">{ui("Admin təsdiqləyəndən sonra bu nömrə ilə daxil ola bilərsiniz:")} <span className="whitespace-nowrap font-medium text-ink tabular">{prettyPhone(phone)}</span></p>
      <button type="button" onClick={onAction} className={`${AUTH_BUTTON} mt-8`}>{action}</button>
    </div>
  );
}

const STEPS = 5;
function Setup({ onIn }: { onIn: () => Promise<void> }) {
  const [step, setStep] = useState(1);
  const [company, setCompany] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [teams, setTeams] = useState("");
  const [err, setErr] = useState("");
  const [review, setReview] = useState(false);   // came back from the last page to change one thing
  const go = (n: number) => { setErr(""); if (n === STEPS) setReview(true); setStep(n); };
  const next = () => go(review ? STEPS : step + 1);
  const back = () => go(review && step < STEPS ? STEPS : step - 1);
  const list = [...new Set(teams.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean))].slice(0, 20);

  async function create() {
    setErr("");
    try {
      const r = await api<{ token: string; user: ApiUser; company: ApiCompany }>("POST", "/auth/setup-admin", { company_name: company.trim(), full_name: name.trim(), phone, branches: list });
      setToken(r.token);
      keepPhone(phone);
      await onIn();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  const common = { step, of: STEPS, action: ui("Davam et"), onSubmit: next };
  if (step === 1) {
    return (
      <AuthStep key="company" {...common} title={ui("Şirkətinizin adı nədir?")} hint={ui("İlk admin hesabını qururuq. Bunu kompüterdə edin: sonda ekrandakı QR kodu telefonla oxudacaqsınız.")} ready={company.trim().length >= 2}>
        <AuthField label={ui("Şirkət adı")} autoFocus autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} />
      </AuthStep>
    );
  }
  if (step === 2) {
    return (
      <AuthStep key="name" {...common} title={ui("Adınız nədir?")} hint={ui("Komandanız sizi bu adla görəcək.")} ready={name.trim().length >= 2} onBack={back}>
        <AuthField label={ui("Ad Soyad")} autoFocus autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </AuthStep>
    );
  }
  if (step === 3) {
    return (
      <AuthStep key="admin-phone" {...common} title={ui("Telefon nömrəniz?")} hint={ui("Sonra bu nömrə ilə daxil olacaqsınız.")} ready={phoneReady(phone)} onBack={back}>
        <PhoneField look="line" label={ui("Telefon nömrəsi")} autoFocus value={phone} onChange={setPhone} />
      </AuthStep>
    );
  }
  if (step === 4) {
    return (
      <AuthStep key="teams" {...common} title={ui("Hansı komandalarınız var?")} hint={ui("İstəyə bağlı: adları vergüllə ayırın. Sonra da əlavə edə bilərsiniz.")} onBack={back}>
        <AuthField label={ui("Komandalar")} autoFocus autoComplete="off" placeholder={ui("Mərkəz, Anbar, Satış")} value={teams} onChange={(e) => setTeams(e.target.value)} />
        {list.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{list.map((t) => <span key={t} className="max-w-full truncate rounded-full bg-lilac px-3 py-1 text-[13px] font-medium text-lilac-ink">{t}</span>)}</div>}
      </AuthStep>
    );
  }
  return (
    <AuthStep key="review" {...common} title={ui("Hər şey düzdür?")} hint={ui("Nömrəni xüsusilə yoxlayın: hesaba yalnız onunla daxil olacaqsınız.")} error={err} action={ui("Hesabı yarat")} onBack={() => { setReview(false); go(4); }} onSubmit={create}>
      <dl className="divide-y divide-line border-y border-line">
        <Row label={ui("Şirkət adı")} onEdit={() => go(1)}>{company.trim()}</Row>
        <Row label={ui("Ad Soyad")} onEdit={() => go(2)}>{name.trim()}</Row>
        <Row label={ui("Telefon nömrəsi")} onEdit={() => go(3)}><span className="tabular">{prettyPhone(phone)}</span></Row>
        <Row label={ui("Komandalar")} onEdit={() => go(4)}>{list.join(", ") || "—"}</Row>
      </dl>
    </AuthStep>
  );
}

function Row({ label, onEdit, children }: { label: string; onEdit: () => void; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <dt className="text-[12.5px] text-ink-3">{label}</dt>
        <dd className="text-[16px] font-medium text-ink [overflow-wrap:anywhere]">{children}</dd>
      </div>
      <button type="button" onClick={onEdit} aria-label={`${label}: ${ui("Dəyiş")}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink-3 transition-colors hover:text-ink"><Pencil size={16} /></button>
    </div>
  );
}

/** Signed in, but in no company (removed, or never added). */
export function NoCompany({ lang, onLang, me, onLeave }: { lang: LangCode; onLang: (code: LangCode) => void; me: ApiUser; onLeave: () => void }) {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  return (
    <AuthShell lang={lang} onLang={onLang}>
      {sent ? <JoinSent phone={me.phone} action={ui("Hesabdan çıx")} onAction={onLeave} /> : (
        <AuthStep title={ui("Hələ heç bir komandada deyilsiniz")} hint={ui("Adminə müraciət göndərin. O təsdiqləyəndən sonra tapşırıqlarınız burada görünəcək.")} error={err} action={ui("Müraciəti göndər")} backLabel={ui("Hesabdan çıx")} onBack={onLeave}
          onSubmit={async () => {
            setErr("");
            try {
              await api("POST", "/auth/join", { full_name: me.full_name, phone: me.phone });
              setSent(true);
            } catch (e: any) {
              if (e instanceof ApiError && e.reason === "registered") return location.reload();   // added in the meantime
              setErr(e.message);
            }
          }}>
          <p className="text-[16px] font-medium text-ink">{me.full_name}<span className="block text-[14px] font-normal text-ink-2 tabular">{prettyPhone(me.phone)}</span></p>
        </AuthStep>
      )}
    </AuthShell>
  );
}
