"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Mascot } from "@/components/ui/Brand";
import { ChatDemo, ConnectDemo } from "@/components/TourDemo";
import { ui } from "@/lib/ui";

/** at: the data-tour names of the element a step points to, the first visible one counts; none = in the middle. */
const STEPS: { at?: string[]; demo?: "chat" | "connect"; owner?: boolean; title: string; text: string }[] = [
  { title: "Tasker-ə xoş gəlmisiniz", text: "Əsas yerləri bir dəqiqəyə göstərək." },
  { at: ["ai"], title: "Yazın, Tasker AI planlasın", text: "Söhbət buradan açılır. Necə yazıldığını indi göstərək." },
  { demo: "chat", title: "Bir mesaj, bir tapşırıq", text: "Kim, nə, nə vaxt: adi danışdığınız kimi yazın. Çatışmayan olsa, Tasker AI soruşur. Siz təsdiqləməsəniz, heç nə yadda saxlanmır." },
  { demo: "connect", owner: true, title: "Süni intellekt necə qoşulur?", text: "Bir dəfə, Ayarlar bölməsində. Açarı seçdiyiniz xidmət verir, Tasker onu şifrələnmiş saxlayır. Açarsız da işləyir, amma yalnız sadə cümlələri başa düşür." },
  { at: ["board"], title: "İşlər burada irəliləyir", text: "Kartı sütundan sütuna çəkin, ya da açıb təfərrüatına baxın." },
  { at: ["new"], title: "Özünüz də əlavə edin", text: "Adı, vaxtı və adamı seçin, tapşırıq hazırdır." },
  { at: ["tab-day"], title: "Gününüz bir baxışda", text: "Bu günün işləri saat-saat burada durur." },
  { at: ["tab-alarms"], title: "Heç nə yaddan çıxmasın", text: "Bir dəfəlik və ya təkrarlanan xatırlatma qurun. İstəsəniz, cavab verənə qədər çalır." },
  { at: ["invite", "tab-more"], title: "Komandanızı gətirin", text: "Adamları əlavə edin, işləri paylaşın, kimin nə etdiyini görün." },
  { title: "Hazırsınız", text: "Bu tanıtımı profilinizdən istədiyiniz vaxt yenidən aça bilərsiniz." },
];
type Box = { left: number; top: number; width: number; height: number };

function find(at?: string[]): HTMLElement | null {
  for (const name of at || []) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) if (el.offsetWidth && el.offsetHeight) return el;
  }
  return null;
}

/** first: nobody leaves it before the last step. Opened again from the profile it may be closed at any time.
    The first visit, step by step: each step lights up the real thing on the page. */
export function Tour({ first, canInvite, isOwner, onClose, onTry }: { first: boolean; canInvite: boolean; isOwner: boolean; onClose: () => void; onTry: () => void }) {
  const [steps, setSteps] = useState(STEPS);
  // only once the page is drawn is it known what is there: an employee, for one, has nobody to invite
  useLayoutEffect(() => setSteps(STEPS.filter((s) => !s.at ? isOwner || !s.owner : (find(s.at) && (canInvite || !s.at.includes("invite"))))), [canInvite, isOwner]);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const step = steps[i], last = i === steps.length - 1;

  const measure = useCallback(() => {
    const el = find(step.at);
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect(), pad = 6;
    const left = Math.max(6, r.left - pad), top = Math.max(6, r.top - pad);
    // a long column is lit only as far as there is room left for the words
    const height = Math.min(r.bottom + pad, innerHeight - 6, top + innerHeight * 0.5) - top;
    setBox({ left, top, width: Math.min(r.right + pad, innerWidth - 6) - left, height });
  }, [step]);

  useLayoutEffect(() => {
    find(step.at)?.scrollIntoView({ block: "nearest", inline: "center" });
    measure();
    const late = setTimeout(measure, 700);   // the cards of the board are still flying in
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { clearTimeout(late); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [measure, step]);

  const next = () => (last ? onClose() : setI(i + 1));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && !last) setI(i + 1);
      if (e.key === "ArrowLeft" && i) setI(i - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, last]);

  const W = Math.min(step.demo ? 460 : 340, innerWidth - 24);
  const below = box ? box.top + box.height + 240 < innerHeight : false;
  const place = box
    ? { width: W, left: Math.min(Math.max(12, box.left + box.width / 2 - W / 2), innerWidth - W - 12), ...(below ? { top: box.top + box.height + 14 } : { bottom: innerHeight - box.top + 14 }) }
    : { width: W, left: (innerWidth - W) / 2, top: "50%", transform: "translateY(-50%)" };

  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o && (!first || last)) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={`fixed inset-0 z-[80] ${box ? "" : "dim"}`}>
          {box && <span className="absolute rounded-[20px] ring-2 ring-white/80 transition-all duration-300 ease-out motion-reduce:transition-none" style={{ ...box, boxShadow: "0 0 0 9999px rgba(20,16,35,.62)" }} />}
        </Dialog.Overlay>
        <Dialog.Content onInteractOutside={(e) => e.preventDefault()} style={place} className="fixed z-[81] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-[24px] border border-line bg-sheet p-5 text-ink shadow-[0_24px_60px_-20px_rgba(20,16,35,0.5)] outline-none">
          {!step.at && !step.demo && <div className="mb-3"><Mascot size={56} /></div>}
          <Dialog.Title className="font-display text-[19px] font-bold leading-snug tracking-[-0.02em]">{ui(step.title)}</Dialog.Title>
          <Dialog.Description className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{ui(step.text)}</Dialog.Description>
          {step.demo && <div className="mt-4">{step.demo === "chat" ? <ChatDemo /> : <ConnectDemo />}</div>}
          <div role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={i + 1} className="mt-4 flex gap-1">
            {steps.map((_, k) => <span key={k} className={`h-1 flex-1 rounded-full ${k <= i ? "bg-lilac-deep" : "bg-line-strong"}`} />)}
          </div>
          {last && <button type="button" onClick={() => { onClose(); onTry(); }} className="mt-4 h-11 w-full rounded-xl border border-lilac-deep/50 bg-lilac/40 text-[13.5px] font-semibold text-lilac-ink transition hover:bg-lilac">{ui("Nümunə mesajı özüm göndərim")}</button>}
          <div className="mt-4 flex items-center gap-1">
            {!last && !first && <button type="button" onClick={onClose} className="-ml-2 h-10 rounded-xl px-2 text-[13px] font-medium text-ink-3 hover:text-ink">{ui("Tanıtımı keç")}</button>}
            <span className="flex-1" />
            {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="h-10 rounded-xl px-3 text-[13.5px] font-medium text-ink-2 hover:text-ink">{ui("Geri")}</button>}
            <button key={i} type="button" autoFocus onClick={next} className="h-10 rounded-xl bg-lilac-deep px-4 text-[13.5px] font-semibold text-white transition hover:opacity-92">{ui(last ? "Başlayaq" : i ? "Növbəti" : "Göstər")}</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
