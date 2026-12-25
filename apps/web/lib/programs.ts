import { addDays, dayDate, dayKey, ruleText } from "@/lib/tasks";
import { ui } from "@/lib/ui";
import { shortDay } from "@/lib/when";

export type ProgramFields = {
  title: string; description: string | null; icon: string | null; start_day: string; end_day: string;
  weekdays: number[] | null; start_time: string | null; end_time: string | null; step_min: number | null;
};
export type ProgramPerson = { user_id: string; name: string; done: number; passed: number; total: number; streak: number; today: boolean };
export type Program = ProgramFields & {
  id: string; by_name: string; created_by: string; days: string[]; alarms_per_day: number;
  can_edit: boolean; joined: boolean; alarms: boolean; my_days: string[]; people: ProgramPerson[];
};

export const newProgram = (): ProgramFields => ({ title: "", description: null, icon: "🎯", start_day: dayKey(), end_day: addDays(dayKey(), 29), weekdays: null, start_time: "18:00", end_time: "19:00", step_min: null });

/** "26 Ara – 24 Oca" */
export const programDates = (p: ProgramFields) => `${shortDay(dayDate(p.start_day))} – ${shortDay(dayDate(p.end_day))}`;
/** "Her gün, 18:00–19:00" */
export const programHours = (p: ProgramFields) =>
  [p.weekdays?.length ? ruleText({ every: "week", interval: 1, weekdays: p.weekdays } as any) : ui("Hər gün"), p.start_time ? `${p.start_time}${p.end_time ? `–${p.end_time}` : ""}` : ""].filter(Boolean).join(", ");
