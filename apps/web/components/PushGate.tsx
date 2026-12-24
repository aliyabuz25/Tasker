"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { BellOff, BellRing, Check, Loader2, Monitor } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { enablePush, pushState, syncPush, type PushState } from "@/lib/push";
import { ui } from "@/lib/ui";

const LATER = "tasker_push_not_now";   // until this tab is closed; the next opening asks again
const wanted = (s: PushState | null) => s === "off" || s === "denied";

function howToUnblock(): string[] {
  const ua = navigator.userAgent;
  if (/Firefox/.test(ua)) return [ui("Ünvan sətrinin solundakı kilid işarəsinə basın."), ui("“Bildiriş göndər” sətrindəki bloku silin."), ui("Səhifəni yeniləyin və icazə verin.")];
  if (/Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return [ui("Yuxarıdakı menyuda Safari, Parametrlər, Vebsaytlar, Bildirişlər bölməsini açın."), ui("Siyahıda bu saytı tapın."), ui("Yanında “İcazə ver” seçin.")];
  return [ui("Ünvan sətrinin solundakı işarəyə basın."), ui("“Bildirişlər” açarını açın."), ui("Bu səhifəyə qayıdın, qalanını Tasker özü edəcək.")];
}

/** wait: something else is being shown first (the tour).
    Notifications on a computer: a question on every opening and a strip at the top until they are on. A browser gives the permission only to a click. */
export function PushGate({ wait = false }: { wait?: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  const [note, setNote] = useState("");

  // a phone has its own small question (PushCard): an open window here would lock its page
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = matchMedia("(min-width: 768px)"), set = () => setWide(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);

  const look = useCallback(() => pushState().then((s) => (s === "tab" || s === "on" ? syncPush() : s)).then((s) => { setState(s); return s; }).catch(() => null), []);

  useEffect(() => {
    let live = true, watched: PermissionStatus | null = null;
    look().then((s) => { if (live && wanted(s) && !sessionStorage.getItem(LATER)) setOpen(true); });
    const back = () => { if (!document.hidden) look(); };
    // allowed in the browser's own settings: the page notices by itself
    navigator.permissions?.query({ name: "notifications" }).then((p) => { if (live) { watched = p; p.addEventListener("change", back); } }).catch(() => {});
    document.addEventListener("visibilitychange", back);
    window.addEventListener("tasker-push", back);
    return () => { live = false; watched?.removeEventListener("change", back); document.removeEventListener("visibilitychange", back); window.removeEventListener("tasker-push", back); };
  }, [look]);

  // the permission came while the window was open: show that it works
  useEffect(() => {
    if (!open || !wide || wait || done || (state !== "on" && state !== "tab")) return;
    setDone(true);
    setAsking(false);
    const here = () => { try { new Notification("Tasker", { body: ui("Bildirişlər işləyir"), icon: "/icon-192.png" }); } catch {} };
    if (state === "on") api<{ sent: number }>("POST", "/push/test", {}).then((r) => { if (!r.sent) here(); }).catch(here);
    else here();
  }, [state, open, wide, wait, done]);

  async function ask() {
    setAsking(true);
    setNote("");
    try {
      const s = await enablePush();
      setState(s);
      if (s === "off") setNote(ui("İcazə verilmədi. Yenidən basın və brauzerin sualında “İcazə ver” seçin."));
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setAsking(false);
      window.dispatchEvent(new Event("tasker-push"));
    }
  }
  const later = () => { sessionStorage.setItem(LATER, "1"); setOpen(false); };
  const main = "inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-lilac-deep text-[15px] font-semibold text-white transition hover:opacity-92 disabled:opacity-60";

  return (
    <>
      {wanted(state) && !open && (
        <div role="status" className="hidden shrink-0 items-center gap-3 border-b border-butter-deep/30 bg-butter/60 px-7 py-2 text-[13px] font-medium text-butter-ink md:flex">
          <BellOff size={16} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{ui("Bu kompüterdə bildirişlər bağlıdır, xatırlatmaları qaçıra bilərsiniz.")}</span>
          <button type="button" onClick={() => { setDone(false); setNote(""); setOpen(true); }} className="h-8 shrink-0 rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-white transition hover:opacity-90">{ui("Bildirişləri aç")}</button>
        </div>
      )}
      <Dialog.Root open={open && wide && !wait} onOpenChange={(o) => { if (!o) { if (done) setOpen(false); else later(); } }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dim fixed inset-0 z-[70]" />
          <Dialog.Content onInteractOutside={(e) => e.preventDefault()} className="fixed left-1/2 top-1/2 z-[71] flex w-[440px] -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-[28px] border border-line bg-sheet p-8 text-center text-ink shadow-[0_24px_60px_-20px_rgba(20,16,35,0.45)] outline-none">
            <span className={`grid h-16 w-16 place-items-center rounded-full ${done ? "bg-mint text-mint-ink" : "bg-lilac text-lilac-ink"}`}>
              {done ? <Check size={30} /> : state === "denied" ? <BellOff size={28} /> : <BellRing size={28} />}
            </span>
            <Dialog.Title className="mt-5 font-display text-[23px] font-bold leading-tight tracking-[-0.02em]">
              {ui(done ? "Bildirişlər açıldı" : state === "denied" ? "Bildirişlər bloklanıb" : "Bildirişləri açın")}
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-[14.5px] leading-relaxed text-ink-2">
              {ui(done
                ? "Sınaq bildirişi göndərildi. Görmədinizsə, kompüterin bildiriş ayarlarında brauzerə icazə verin."
                : state === "denied" ? "Brauzer bu saytın bildirişlərini saxlayır. Üç addımla açın:" : "Tapşırıq və xatırlatmalar vaxtında ekranınıza gəlsin, Tasker bağlı olanda da.")}
            </Dialog.Description>
            {!done && state === "denied" && (
              <ol className="mt-5 flex w-full flex-col gap-3 text-left text-[14px] leading-snug">
                {howToUnblock().map((s, i) => (
                  <li key={s} className="flex items-start gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-lilac text-[12.5px] font-bold text-lilac-ink">{i + 1}</span><span className="pt-0.5">{s}</span></li>
                ))}
              </ol>
            )}
            <div className="mt-6 w-full">
              {done ? <button type="button" onClick={() => setOpen(false)} className={main}>{ui("Oldu")}</button>
                : state === "denied" ? <button type="button" onClick={async () => { if (wanted(await look())) setNote(ui("Hələ bloklanıb. Addımları yoxlayın.")); }} className={main}>{ui("Açdım, yoxla")}</button>
                : <button type="button" autoFocus disabled={asking} onClick={ask} className={main}>{asking ? <Loader2 size={17} className="animate-spin" /> : <BellRing size={17} />}{ui("Bildirişlərə icazə ver")}</button>}
            </div>
            {asking && <p className="mt-3 flex items-center gap-1.5 text-[13px] font-medium text-lilac-ink"><Monitor size={14} aria-hidden="true" />{ui("İndi brauzerin sualında “İcazə ver” seçin.")}</p>}
            {note && <p role="alert" className="mt-3 text-[13px] font-medium text-rose-ink">{note}</p>}
            {!done && <button type="button" onClick={later} className="mt-3 h-9 px-3 text-[13px] font-medium text-ink-3 transition hover:text-ink">{ui("İndi yox")}</button>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
