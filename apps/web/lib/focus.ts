import { useCallback, useEffect, useState } from "react";
import { playAlarmSound } from "@/lib/alarms";
import { ui } from "@/lib/ui";

export type FocusPlan = "25/5" | "50/10";
export type Focus = { plan: FocusPlan; phase: "work" | "rest"; round: number; endsAt: number | null; left: number; taskId: string };
const KEY = "tasker_focus_v1";
const START: Focus = { plan: "25/5", phase: "work", round: 1, endsAt: null, left: 25 * 60e3, taskId: "" };

/** how long a phase lasts; every fourth break is three times as long */
export function phaseMs(plan: FocusPlan, phase: Focus["phase"], round: number) {
  const [work, rest] = plan.split("/").map(Number);
  return (phase === "work" ? work : round % 4 === 0 ? rest * 3 : rest) * 60e3;
}
export function nextPhase(f: Focus): Focus {
  const phase = f.phase === "work" ? "rest" : "work", round = f.phase === "rest" ? f.round + 1 : f.round;
  return { ...f, phase, round, endsAt: null, left: phaseMs(f.plan, phase, round) };
}

/** Pomodoro timer. It keeps the time it ends, not the seconds left, so a sleeping tab or a reload does not slow it down. */
export function useFocusTimer() {
  const [focus, setFocus] = useState<Focus>(START);
  const [now, setNow] = useState(0);

  useEffect(() => {
    try {
      const f = JSON.parse(localStorage.getItem(KEY) || "null");
      if (f && (f.plan === "25/5" || f.plan === "50/10") && typeof f.left === "number") setFocus({ ...START, ...f });
    } catch {}
    setNow(Date.now());
  }, []);
  const save = useCallback((next: Focus) => {
    setFocus(next);
    setNow(Date.now());
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  }, []);

  const running = focus.endsAt !== null;
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      if (Date.now() < focus.endsAt!) return setNow(Date.now());
      const next = nextPhase(focus);
      save(next);   // the next phase waits for a tap
      if (Date.now() - focus.endsAt! > 10 * 60e3) return;   // it ended long ago, while the page was closed
      playAlarmSound("chime");
      if ("Notification" in window && Notification.permission === "granted") {
        try { new Notification(next.phase === "rest" ? ui("Fokus bitdi, fasilə vaxtıdır") : ui("Fasilə bitdi, işə qayıdın"), { tag: "tasker-focus" }); } catch {}
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [running, focus, save]);

  const left = running ? Math.max(0, focus.endsAt! - now) : focus.left;
  return {
    focus, running, left,
    toggle: () => save(running ? { ...focus, endsAt: null, left: Math.max(0, focus.endsAt! - Date.now()) } : { ...focus, endsAt: Date.now() + focus.left }),
    skip: () => save(nextPhase(focus)),
    reset: () => save({ ...START, plan: focus.plan, taskId: focus.taskId, left: phaseMs(focus.plan, "work", 1) }),
    setPlan: (plan: FocusPlan) => save({ ...START, plan, taskId: focus.taskId, left: phaseMs(plan, "work", 1) }),
    setTask: (taskId: string) => save({ ...focus, taskId }),
  };
}
export type FocusTimerState = ReturnType<typeof useFocusTimer>;
