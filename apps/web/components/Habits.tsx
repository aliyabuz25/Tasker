"use client";

import { Check, Flame, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { addDays } from "@/lib/tasks";
import { ui } from "@/lib/ui";

type HabitItem = { id: string; title: string; dates: string[] };
const HABITS_KEY = "tasker_habits_v1";
const QUICK_HABITS = ["Səhər planı (10 dəq)", "Su içmək", "Günün yekunu"];

function calcStreak(dates: string[], refKey: string): number {
  const set = new Set(dates);
  let cursor = set.has(refKey) ? refKey : addDays(refKey, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Small daily habits with their streak; kept on this device. */
export function Habits({ selectedKey }: { selectedKey: string }) {
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [newHabit, setNewHabit] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HABITS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setHabits(parsed);
      }
    } catch {}
  }, []);

  const persistHabits = (next: HabitItem[]) => {
    setHabits(next);
    try {
      localStorage.setItem(HABITS_KEY, JSON.stringify(next));
    } catch {}
  };

  const addHabit = (title: string) => {
    const clean = title.trim();
    if (!clean) return;
    if (habits.some((h) => h.title.toLowerCase() === clean.toLowerCase())) {
      setNewHabit("");
      return;
    }
    persistHabits([
      ...habits,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: clean, dates: [] },
    ]);
    setNewHabit("");
  };

  const toggleHabit = (id: string) => {
    persistHabits(
      habits.map((h) => {
        if (h.id !== id) return h;
        const has = h.dates.includes(selectedKey);
        return { ...h, dates: has ? h.dates.filter((d) => d !== selectedKey) : [...h.dates, selectedKey] };
      }),
    );
  };

  const removeHabit = (id: string) => {
    persistHabits(habits.filter((h) => h.id !== id));
  };

  return (
    <div className="border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div>
            <h3 className="text-[14px] font-semibold text-ink">{ui("Gündəlik Vərdişlər")}</h3>
          </div>
        </div>
        {habits.length > 0 && (
          <span className="text-[13px] text-ink-3 tabular">
            {habits.filter((h) => h.dates.includes(selectedKey)).length}/{habits.length}
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {habits.map((h) => {
          const done = h.dates.includes(selectedKey);
          const streak = calcStreak(h.dates, selectedKey);
          return (
            <div
              key={h.id}
              className={`inline-flex items-center gap-2 rounded-full border py-1 pl-1.5 pr-2 text-[12.5px] transition ${
                done
                  ? "border-mint-deep/40 bg-mint/35 text-mint-ink"
                  : "border-line bg-white text-ink hover:bg-canvas"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleHabit(h.id)}
                className="inline-flex items-center gap-2"
              >
                <span
                  className={`grid h-5 w-5 place-items-center rounded-full border transition ${
                    done ? "border-mint-deep bg-mint-deep text-white" : "border-line-strong bg-white"
                  }`}
                >
                  {done && <Check size={11} strokeWidth={3} />}
                </span>
                <span className={done ? "font-semibold" : "font-medium"}>{h.title}</span>
                {streak > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-peach/45 px-1.5 py-0.5 text-[10.5px] font-semibold text-peach-ink tabular">
                    <Flame size={10} /> {streak} {ui("gün")}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => removeHabit(h.id)}
                aria-label={ui("Vərdişi sil")}
                className="grid h-4 w-4 place-items-center rounded-full text-ink-3 hover:bg-rose/35 hover:text-rose-ink"
              >
                <X size={11} />
              </button>
            </div>
          );
        })}
        {habits.length === 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_HABITS.map((lbl) => (
              <button
                key={lbl}
                type="button"
                onClick={() => addHabit(ui(lbl))}
                className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[11.5px] font-medium text-ink-2 transition hover:border-ink/40 hover:bg-white hover:text-ink"
              >
                <Plus size={11} /> {ui(lbl)}
              </button>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          addHabit(newHabit);
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={newHabit}
          onChange={(e) => setNewHabit(e.target.value)}
          placeholder={ui("Yeni gündəlik vərdiş…")}
          className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink outline-none focus:border-lilac-deep focus:bg-white"
        />
        <button
          type="submit"
          disabled={!newHabit.trim()}
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-white px-3 py-1.5 text-[12px] font-semibold text-ink transition hover:bg-canvas disabled:opacity-45"
        >
          <Plus size={13} /> {ui("Vərdiş")}
        </button>
      </form>
    </div>
  );
}
