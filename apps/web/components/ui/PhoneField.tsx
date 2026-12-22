"use client";

import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Search } from "lucide-react";
import { getExampleNumber } from "libphonenumber-js/min";
import examples from "libphonenumber-js/mobile/examples";
import { type ComponentType, type KeyboardEvent, type SVGProps, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Country, type CountryCode, codeUnfinished, countriesIn, dialOf, formatLocal, guessCountry, readPhone, rememberCountry, searchCountries, tooLong, TOP, toE164 } from "@/lib/phone";
import { ui, uiLang } from "@/lib/ui";

type FlagSet = Record<string, ComponentType<SVGProps<SVGSVGElement>>>;
let flags: FlagSet | null = null;
/** All flags are one file of their own, fetched the first time a phone field is shown. */
function useFlags() {
  const [set, put] = useState<FlagSet | null>(flags);
  useEffect(() => {
    if (flags) return;
    let live = true;
    import("country-flag-icons/react/1x1").then((m) => { flags = m as unknown as FlagSet; if (live) put(flags); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return set;
}

function Flag({ code, set, size }: { code: string; set: FlagSet | null; size: number }) {
  const Svg = set?.[code];
  return (
    <span aria-hidden="true" className="inline-block shrink-0 overflow-hidden rounded-full bg-line ring-1 ring-ink/10" style={{ width: size, height: size }}>
      {Svg && <Svg className="block h-full w-full" />}
    </span>
  );
}

type Props = {
  /** the whole number, "+994501234567"; "" while nothing is typed */
  value: string;
  onChange: (value: string) => void;
  label: string;
  autoFocus?: boolean;
  required?: boolean;
  /** line: the large field of the sign-in steps; box: a field in a form */
  look?: "line" | "box";
  className?: string;
};

export function PhoneField({ value, onChange, label, autoFocus, required, look = "box", className = "" }: Props) {
  const first = useRef<{ country: CountryCode; digits: string } | null>(null);
  first.current ??= readPhone(value, guessCountry());
  const [country, setCountry] = useState(first.current.country);
  const [digits, setDigits] = useState(first.current.digits);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);   // digits right of the caret, kept while the spaces move
  const set = useFlags(), line = look === "line";
  const [code, setCode] = useState("");   // "+9": a country code being typed in the number field
  const text = code || formatLocal(digits, country);

  // the form was emptied or filled from outside
  useEffect(() => {
    if (value === toE164(digits, country)) return;
    const next = readPhone(value, country);
    setCountry(next.country);
    setDigits(next.digits);
  }, [value]);   // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = input.current;
    if (caret.current === null || !el || document.activeElement !== el) return;
    let at = text.length;
    for (let right = caret.current; right > 0 && at > 0; ) if (/\d/.test(text[--at])) right--;
    while (at > 0 && caret.current > 0 && /\D/.test(text[at - 1])) at--;   // stay behind the digit just typed, not behind the space
    caret.current = null;
    el.setSelectionRange(at, at);
  });

  const put = (next: { country: CountryCode; digits: string }) => {
    if (next.country !== country) rememberCountry(next.country);
    setCountry(next.country);
    setDigits(next.digits);
    onChange(toE164(next.digits, next.country));
  };
  const [, rerender] = useState(0);
  function type(el: HTMLInputElement) {
    caret.current = el.value.slice(el.selectionStart ?? el.value.length).replace(/\D/g, "").length;
    if (codeUnfinished(el.value) && el.value.length < 5) {
      setCode(el.value.trim());
      setDigits("");
      return onChange("");
    }
    setCode("");
    const next = readPhone(el.value, country);
    rerender((n) => n + 1);   // also when only a space was deleted, so the caret is put back
    if (tooLong(next.digits, next.country) && next.country === country && next.digits.length === digits.length + 1) return;   // a full number takes no more digits
    if (next.digits.length > 17) return;
    put(next);
  }
  const example = useMemo(() => {
    const n = getExampleNumber(country, examples);
    return n ? formatLocal(String(n.nationalNumber), country) : "";
  }, [country]);

  return (
    <Popover.Root open={open} onOpenChange={setOpen} modal>
      <Popover.Anchor asChild>
        <div className={`phone-field flex items-center border-line-strong text-ink transition-colors focus-within:border-lilac-deep ${line ? "h-14 border-b" : "h-10 rounded-xl border border-line bg-white pr-3"} ${className}`}>
          <Popover.Trigger
            type="button"
            aria-label={`${ui("Ölkə kodu")}: ${countriesIn(uiLang()).find((c) => c.code === country)?.name} +${dialOf(country)}`}
            className={`flex h-full shrink-0 items-center font-medium tabular transition-opacity hover:opacity-70 ${line ? "gap-2 pr-3 text-[22px] tracking-[-0.01em]" : "gap-1.5 rounded-l-xl pl-3 pr-2 text-[14px]"}`}
          >
            <Flag code={country} set={set} size={line ? 24 : 18} />
            <span>+{dialOf(country)}</span>
            <ChevronDown size={line ? 16 : 14} className={`text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
          </Popover.Trigger>
          <input
            ref={input}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            aria-label={label}
            autoFocus={autoFocus}
            required={required}
            value={text}
            placeholder={example}
            onChange={(e) => type(e.target)}
            className={`h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-ink outline-none tabular placeholder:font-normal ${line ? "text-[22px] font-medium tracking-[-0.01em] placeholder:text-ink-3/50" : "text-[14px] font-normal placeholder:text-ink-3/60"}`}
          />
        </div>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          collisionPadding={12}
          data-select-menu-open="true"
          aria-label={ui("Ölkə kodu")}
          onOpenAutoFocus={(e) => {
            // on a phone the keyboard would cover the list; there the search waits for a tap
            if (matchMedia("(pointer: coarse)").matches) { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus(); }
          }}
          onCloseAutoFocus={(e) => { e.preventDefault(); input.current?.focus(); }}
          className="phone-menu z-[70] flex w-[max(var(--radix-popover-trigger-width),300px)] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-line-strong bg-sheet text-ink shadow-[0_16px_40px_-16px_rgba(20,16,35,0.3)] outline-none"
        >
          <CountryList current={country} set={set} onPick={(c) => { setCode(""); put({ country: c, digits: readPhone(digits, c).digits }); rememberCountry(c); setOpen(false); }} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function CountryList({ current, set, onPick }: { current: CountryCode; set: FlagSet | null; onPick: (c: CountryCode) => void }) {
  const id = useId(), lang = uiLang(), all = useMemo(() => countriesIn(lang), [lang]);
  const [query, setQuery] = useState(""), [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null), byKey = useRef(false);
  const top = useMemo(() => [current, ...TOP.filter((c) => c !== current)].map((c) => all.find((x) => x.code === c)).filter((c): c is Country => Boolean(c)), [all, current]);
  const searching = Boolean(query.trim());
  const rows = useMemo(() => (searching ? searchCountries(all, query) : [...top, ...all.filter((c) => !top.includes(c))]), [all, query, searching, top]);

  useEffect(() => {
    if (byKey.current) box.current?.querySelector(`[data-row="${active}"]`)?.scrollIntoView({ block: "nearest" });
    byKey.current = false;
  }, [active]);

  function onKey(e: KeyboardEvent) {
    const to = { ArrowDown: active + 1, ArrowUp: active - 1, PageDown: active + 6, PageUp: active - 6 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      byKey.current = true;
      setActive(Math.max(0, Math.min(rows.length - 1, to)));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (rows[active]) onPick(rows[active].code);
    }
  }

  return (
    <>
      <label className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <Search size={16} className="shrink-0 text-ink-3" />
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={rows[active] ? `${id}-${rows[active].code}` : undefined}
          aria-label={ui("Ölkə və ya kod axtar")}
          placeholder={ui("Ölkə və ya kod axtar")}
          value={query}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => { setQuery(e.target.value); setActive(0); box.current?.scrollTo({ top: 0 }); }}
          onKeyDown={onKey}
          className="phone-search h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-ink outline-none placeholder:text-ink-3 sm:text-[14px]"
        />
      </label>
      <div ref={box} id={id} role="listbox" aria-label={ui("Ölkə kodu")} className="soft-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
        {rows.map((c, i) => (
          <div key={c.code} className={!searching && i === top.length - 1 ? "mb-1.5 border-b border-line pb-1.5" : undefined} role="presentation">
            <div
              id={`${id}-${c.code}`}
              data-row={i}
              role="option"
              aria-selected={c.code === current}
              onClick={() => onPick(c.code)}
              onPointerMove={() => setActive(i)}
              className={`flex h-11 cursor-pointer items-center gap-3 rounded-xl px-2.5 text-[14px] sm:h-10 ${i === active ? "bg-canvas" : ""}`}
            >
              <Flag code={c.code} set={set} size={20} />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              {c.code === current && <Check size={15} className="shrink-0 text-lilac-deep" />}
              <span className="shrink-0 text-ink-3 tabular">+{c.dial}</span>
            </div>
          </div>
        ))}
        {!rows.length && <p className="px-3 py-8 text-center text-[13.5px] text-ink-3">{ui("Belə ölkə tapılmadı")}</p>}
      </div>
    </>
  );
}
