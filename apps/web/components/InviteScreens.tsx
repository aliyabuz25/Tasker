"use client";

import { siteOrigin } from "@/lib/native";
import { ArrowRight, Check, Copy, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { AUTH_BUTTON, AUTH_TITLE, AuthShell } from "@/components/AuthScreen";
import { Modal } from "@/components/ui/Modal";
import { api, type ApiMember, setToken } from "@/lib/api";
import { ui } from "@/lib/ui";

const PREFIX = "#invite=";
const DARK_BTN = "inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-[13.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50";

/** The token of an opened sign-in link. It sits after "#", so it never reaches the server log. */
export function useInviteToken() {
  const [token, setInvite] = useState("");
  useEffect(() => {
    const read = () => setInvite(location.hash.startsWith(PREFIX) ? location.hash.slice(PREFIX.length) : "");
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return token;
}

/** What the invited person sees: one button, no code. The button (not opening the link) uses it up, so link previews do no harm. */
export function InviteWelcome({ token, currentName }: { token: string; currentName?: string }) {
  const [who, setWho] = useState<{ full_name: string; company: string } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setWho(null);
    setErr("");
    api("POST", "/auth/invite", { token }).then(setWho).catch((e) => setErr(e.message));
  }, [token]);

  const leave = () => {
    history.replaceState(null, "", location.pathname);
    location.reload();
  };
  async function enter() {
    setBusy(true);
    try {
      const r = await api<{ token: string }>("POST", "/auth/invite", { token, enter: true });
      setToken(r.token);
      leave();
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  }

  return (
    <AuthShell>
        {who && !err && (
          <>
            <h1 className={AUTH_TITLE}>{ui("Xoş gəldiniz")}, {who.full_name}</h1>
            <p className="mt-2.5 text-[15px] text-ink-2">{who.company}</p>
            {currentName && <p className="mt-4 text-[13.5px] text-ink-2">{ui("Bu brauzerdə açıq hesab")}: <b>{currentName}</b>. {ui("Davam etsəniz, həmin hesabdan çıxılacaq.")}</p>}
            <button type="button" disabled={busy} onClick={enter} className={`${AUTH_BUTTON} mt-8`}>
              {ui("Daxil ol")} <ArrowRight size={17} />
            </button>
          </>
        )}
        {err && <p role="alert" className="mb-5 text-[16px] font-medium leading-relaxed text-rose-ink">{err}</p>}
        {(err || currentName) && (
          <button type="button" onClick={leave} className="mt-3 h-12 w-full rounded-xl border border-line-strong text-[15px] font-medium text-ink">
            {ui(err ? "Giriş səhifəsinə keç" : "Ləğv et")}
          </button>
        )}
    </AuthShell>
  );
}

/** The link to pass on, or (own) the link into one's own account for another device. */
export function InviteDialog({ member, own, companyId, onClose }: { member: ApiMember | null; own?: boolean; companyId: string; onClose: () => void }) {
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLink("");
    setErr("");
    setCopied(false);
    if (!member) return;
    let live = true;
    api<{ token: string }>("POST", `/companies/${companyId}/members/${member.id}/invite`, {})
      .then((r) => live && setLink(`${siteOrigin()}/${PREFIX}${r.token}`))
      .catch((e) => live && setErr(e.message));
    return () => {
      live = false;
    };
  }, [member, companyId]);

  const text = `${ui("Tasker-ə giriş linkiniz")}: ${link}`;
  const local = typeof location !== "undefined" && /^(localhost|127\.)/.test(location.hostname);
  return (
    <Modal open={Boolean(member)} onOpenChange={(o) => !o && onClose()} title={member ? `${member.full_name}: ${ui("giriş linki")}` : ""} maxWidthClass="max-w-[440px]">
      <p className="text-[13.5px] leading-relaxed text-ink-2">{ui(own
        ? "Bu link sizin öz hesabınızı kod yazmadan açır. Onu başqa cihazınızda açın və heç kimə verməyin. Link bir dəfə işləyir və 1 saat etibarlıdır."
        : "Bu linki yalnız həmin adama göndərin: linki açan kod yazmadan onun hesabına daxil olur. Link bir dəfə işləyir və 7 gün etibarlıdır.")}</p>
      {err && <p role="alert" className="mt-3 text-[13.5px] font-semibold text-rose-ink">{err}</p>}
      {!err && (
        <>
          <input readOnly aria-label={ui("giriş linki")} value={link} onFocus={(e) => e.target.select()} className="mt-3 w-full rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink outline-none" />
          {local && <p className="mt-2 text-[12.5px] leading-relaxed text-ink-3">{ui("Tətbiq hazırda bu kompüterdə işləyir, ona görə link yalnız burada açılır.")}</p>}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <a
              href={link ? `https://wa.me/${member?.phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}` : undefined}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-[13.5px] font-semibold text-ink"
            >
              <MessageCircle size={15} /> WhatsApp
            </a>
            <button
              type="button"
              disabled={!link}
              onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true)).catch(() => {})}
              className={DARK_BTN}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />} {ui(copied ? "Kopyalandı" : "Linki kopyala")}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
