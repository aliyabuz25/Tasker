"use client";

import { BellRing, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { isNative, openPhoneSettings, testNote } from "@/lib/native";
import { enablePush, pushState, syncPush, type PushState } from "@/lib/push";
import { ui } from "@/lib/ui";

const LATER = "tasker_push_later";

/** Does this device ring while the app is closed? floating: a small question at the bottom of a phone (a computer has PushGate), until it is answered or put away. */
export function PushCard({ floating = false }: { floating?: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [away, setAway] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (floating) setAway(Boolean(localStorage.getItem(LATER)));
    const look = () => { (floating ? syncPush() : pushState()).then(setState).catch(() => {}); };
    look();
    window.addEventListener("tasker-push", look);
    return () => window.removeEventListener("tasker-push", look);
  }, [floating]);

  async function run(f: () => Promise<string>) {
    setBusy(true);
    setNote("");
    try { setNote(await f()); } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  }
  const enable = () => run(async () => { const s = await enablePush(); setState(s); window.dispatchEvent(new Event("tasker-push")); return s === "off" ? ui("Bildirişlər açılmadı. Yenidən yoxlayın.") : ""; });
  const test = () => run(async () => isNative() ? (await testNote(ui("Bildirişlər işləyir")), ui("Sınaq bildirişi göndərildi.")) : ((await api<{ sent: number }>("POST", "/push/test", {})).sent ? ui("Sınaq bildirişi göndərildi.") : ui("Bildiriş göndərilmədi. İcazəni yenidən verin.")));
  const button = "min-h-9 shrink-0 rounded-xl bg-ink px-3.5 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50";

  if (!state) return null;
  if (floating) {
    if (state !== "off" || away) return null;
    return (
      <div className="fixed bottom-20 left-1/2 z-[64] flex w-[min(92vw,440px)] -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-line-strong bg-sheet py-3 pl-4 pr-2 shadow-xl md:hidden">
        <BellRing size={18} className="shrink-0 text-lilac-deep" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-ink">{note || ui("Tətbiq bağlı olanda da xatırlatma gəlsin?")}</span>
        <button type="button" disabled={busy} onClick={enable} className={button}>{ui("İcazə ver")}</button>
        <button type="button" aria-label={ui("Bağla")} onClick={() => { localStorage.setItem(LATER, "1"); setAway(true); }} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-3 hover:text-ink"><X size={16} /></button>
      </div>
    );
  }
  const text = {
    on: ui("Bu cihaz tətbiq bağlı olanda da xəbər verir."),
    tab: ui("Bu cihaz yalnız Tasker açıq olanda xəbər verir."),
    insecure: ui("Bildirişlər yalnız təhlükəsiz (https) ünvanda işləyir. Tasker-i https ünvanından açın."),
    off: ui("Tətbiq bağlı olanda bu cihaz susur. Bildirişləri açın."),
    denied: isNative() ? ui("Bildirişlər bağlıdır. Telefonun ayarlarında Tasker üçün açın.") : ui("Bildirişlər bu sayt üçün bloklanıb. Brauzerin sayt ayarlarından icazə verin."),
    ios: ui("iPhone-da: Paylaş düyməsi, sonra “Ana ekrana əlavə et”. Tasker-i oradan açıb bildirişlərə icazə verin."),
    unsupported: ui("Bu brauzer tətbiq bağlı olanda bildiriş göstərə bilmir."),
  }[state];
  return (
    <section aria-label={ui("Bu cihazın bildirişləri")} className={`flex flex-wrap items-center gap-3 rounded-2xl border border-line-strong px-4 py-3 ${state === "off" || state === "denied" ? "md:hidden" : ""}`}>
      <BellRing size={18} className={`shrink-0 ${state === "on" ? "text-mint-deep" : "text-ink-3"}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-52 text-[13px] leading-snug text-ink">
        {text}
        {note && <div role="status" className="text-[12.5px] text-ink-3">{note}</div>}
      </div>
      {(state === "off" || state === "tab") && <button type="button" disabled={busy} onClick={enable} className={button}>{ui("Bildirişləri aç")}</button>}
      {state === "denied" && isNative() && <button type="button" onClick={openPhoneSettings} className={button}>{ui("Ayarlar")}</button>}
      {state === "on" && <button type="button" disabled={busy} onClick={test} className="min-h-9 shrink-0 rounded-xl border border-line-strong px-3 text-[12.5px] font-medium text-ink-2 hover:text-ink disabled:opacity-50">{ui("Sınaq göndər")}</button>}
    </section>
  );
}
