"use client";

import { ArrowUp, Bell, Check, KeyRound, Pointer, RotateCcw } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ui } from "@/lib/ui";

/** What the hand writes in the tour, and what the reader may then send for real. */
export const samplePrompt = () => ui("Sabah 10:00 müştəri görüşü, 30 dəqiqə əvvəl xatırlat");

/** Plays 0 … last, each phase as long as its entry says. */
function usePlay(waits: number[]) {
  const reduce = useReducedMotion();
  const last = waits.length;
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (reduce) { setAt(last); return; }
    if (at >= last) return;
    const t = setTimeout(() => setAt(at + 1), waits[at]);
    return () => clearTimeout(t);
  }, [at, reduce, last]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { at, over: at >= last, replay: () => setAt(0) };
}

/** Letters one by one while on; all of them once done. */
function Typed({ text, state, mask = false }: { text: string; state: "before" | "on" | "done"; mask?: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (state !== "on") return setN(0);
    const t = setInterval(() => setN((k) => Math.min(k + 1, text.length)), TYPE_MS);
    return () => clearInterval(t);
  }, [state, text]);
  const shown = text.slice(0, state === "done" ? text.length : state === "on" ? n : 0);
  return <>{mask ? "•".repeat(shown.length) : shown}{state === "on" && <span aria-hidden="true" className="ml-px inline-block h-[1.1em] w-[2px] translate-y-[2px] animate-pulse bg-lilac-deep" />}</>;
}
const TYPE_MS = 42;

/** The picture with the hand: it goes to the element marked data-hand={at}, and presses when told. */
function Stage({ target, press, label, children, over, onReplay }: { target: string; press: boolean; label: string; children: ReactNode; over: boolean; onReplay: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const move = () => {
      const box = ref.current, el = box?.querySelector<HTMLElement>(`[data-hand="${target}"]`);
      if (!box || !el) return;
      const a = box.getBoundingClientRect(), b = el.getBoundingClientRect();
      setPos({ x: b.left - a.left + Math.min(b.width / 2, 120), y: b.top - a.top + b.height * 0.6 });
    };
    move();
    const late = setTimeout(move, 60);
    return () => clearTimeout(late);
  }, [target]);
  return (
    <div>
      <div ref={ref} aria-hidden="true" className="relative overflow-hidden rounded-[20px] border border-line-strong bg-canvas p-3 text-left select-none">
        {children}
        {pos && !over && (
          <span className="pointer-events-none absolute left-0 top-0 z-10 transition-transform duration-500 ease-out" style={{ transform: `translate(${pos.x - 10}px, ${pos.y}px)` }}>
            <span className={`block transition-transform duration-150 ${press ? "scale-75" : ""}`}><Pointer size={30} strokeWidth={1.8} className="fill-white text-[#23212b] drop-shadow-md" /></span>
          </span>
        )}
      </div>
      <div className="mt-2.5 flex min-h-8 items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-[13.5px] font-semibold text-lilac-ink">{label}</p>
        {over && <button type="button" onClick={onReplay} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium text-ink-2 hover:text-ink"><RotateCcw size={13} />{ui("Yenidən izlə")}</button>}
      </div>
    </div>
  );
}

/** The hand writes a request, sends it, and adds the card that comes back. Nothing here is saved. */
export function ChatDemo() {
  const text = samplePrompt();
  // 0 goes to the box, 1 writes, 2 goes to send, 3 presses, 4 thinking, 5 the card, 6 goes to add, 7 presses, 8 added
  const { at, over, replay } = usePlay([700, text.length * TYPE_MS + 500, 700, 250, 1300, 1700, 700, 250]);
  const labels = [ui("1. İstəyinizi adi sözlərlə yazın"), ui("2. Göndərin"), ui("3. Tasker AI oxuyub kart hazırlayır"), ui("4. Yoxlayın və “Əlavə et” basın"), ui("Oldu! Tapşırıq lövhədə, xatırlatma da qurulub.")];
  const label = labels[at < 2 ? 0 : at < 4 ? 1 : at < 5 ? 2 : at < 8 ? 3 : 4];
  return (
    <Stage target={at < 2 ? "box" : at < 5 ? "send" : "add"} press={at === 3 || at === 7} label={label} over={over} onReplay={replay}>
      <div className="flex h-[196px] flex-col justify-end gap-2.5 max-[380px]:h-[220px]">
        {at >= 4 && <div className="max-w-[85%] self-end rounded-[16px] rounded-br-md bg-lilac px-3 py-2 text-[12.5px] leading-snug text-ink">{text}</div>}
        {at === 4 && <div className="flex gap-1 py-2">{[0, 1, 2].map((i) => <span key={i} className="chat-dot h-1.5 w-1.5 rounded-full bg-lilac-deep" style={{ animationDelay: `${i * 0.16}s` }} />)}</div>}
        {at >= 5 && (
          <div className="w-[88%] rounded-2xl border border-line-strong bg-white p-3">
            <div className="text-[11.5px] text-ink-2 tabular">{ui("Sabah")}, 10:00–10:30</div>
            <div className="text-[14px] font-semibold text-ink">{ui("Müştəri görüşü")}</div>
            <div className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-2 tabular"><Bell size={12} className="text-lilac-deep" />09:30</div>
            <span data-hand="add" className={`mt-2 inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold ${at >= 8 ? "bg-mint text-mint-ink" : "bg-lilac-deep text-white"}`}>{at >= 8 && <Check size={13} />}{ui(at >= 8 ? "Əlavə olundu" : "Əlavə et")}</span>
          </div>
        )}
      </div>
      <div className="mt-2.5 flex items-center gap-2 rounded-[20px] border border-line-strong bg-white p-1 pl-3.5">
        <span data-hand="box" className="flex min-h-8 min-w-0 flex-1 items-center text-[13px] leading-tight text-ink">
          <span>{at >= 4 || at === 0 ? <span className="text-ink-3">{ui("Mesaj yazın…")}</span> : <Typed text={text} state={at === 1 ? "on" : "done"} />}</span>
        </span>
        <span data-hand="send" className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${at >= 1 && at < 4 ? "bg-lilac-deep text-white" : "bg-ink/10 text-ink-3"}`}><ArrowUp size={16} strokeWidth={2.5} /></span>
      </div>
    </Stage>
  );
}

const PROVIDERS = ["OpenAI", "Anthropic", "Groq", "OpenRouter"];
/** Where the assistant's model comes from: provider, key, test, save. */
export function ConnectDemo() {
  const key = "sk-xxxxxxxxxxxxxxxxxxxx";
  // 0 goes to the provider, 1 presses, 2 goes to the key, 3 writes, 4 goes to test, 5 presses, 6 connected
  const { at, over, replay } = usePlay([900, 700, 700, key.length * TYPE_MS + 500, 700, 500]);
  const label = at < 2 ? ui("1. Ayarlarda xidməti seçin") : at < 4 ? ui("2. Ondan aldığınız API açarını yapışdırın") : at < 6 ? ui("3. “Test et”, sonra “Yadda saxla” basın") : ui("Qoşuldu! İndi istəklərinizi süni intellekt oxuyur.");
  return (
    <Stage target={at < 2 ? "provider" : at < 4 ? "key" : "test"} press={at === 1 || at === 5} label={label} over={over} onReplay={replay}>
      <div className="flex flex-wrap gap-1.5">
        {PROVIDERS.map((p, i) => <span key={p} data-hand={i ? undefined : "provider"} className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-semibold ${at >= 1 && !i ? "border-lilac-deep bg-lilac text-lilac-ink" : "border-line-strong bg-white text-ink-2"}`}>{p}</span>)}
      </div>
      <div data-hand="key" className="mt-3 flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-white px-3 text-[13px] text-ink">
        <KeyRound size={14} className="shrink-0 text-ink-3" />
        <span className="truncate">{at < 3 ? <span className="text-ink-3">sk-…</span> : <Typed text={key} mask state={at === 3 ? "on" : "done"} />}</span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-mint-ink">{at >= 6 && <span className="inline-flex items-center gap-1"><Check size={14} />{ui("Əlaqə var")}</span>}</span>
        <span data-hand="test" className="inline-flex h-9 items-center rounded-xl bg-ink px-4 text-[12.5px] font-semibold text-white">{ui("Test et")}</span>
      </div>
    </Stage>
  );
}
