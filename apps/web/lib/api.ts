import type { Rule } from "@/lib/tasks";
import { ui, uiLang } from "@/lib/ui";

const API_BASE = typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_API_URL || "") : "";

export function getToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("leyla_token") || "";
}

export function setToken(t: string) {
  if (typeof window === "undefined") return;
  if (t) localStorage.setItem("leyla_token", t);
  else localStorage.removeItem("leyla_token");
}

export async function api<T = any>(method: string, path: string, body?: any): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { "accept-language": uiLang() };   // the language of messages sent to other people
  if (token) headers.authorization = "Bearer " + token;
  if (body !== undefined) headers["content-type"] = "application/json";
  const r = await fetch(API_BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error(ui("Şəbəkə xətası. İnterneti yoxlayın."));
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && path !== "/auth/verify") {
      setToken("");
    }
    throw new Error(data.error ? ui(String(data.error)) : `HTTP ${r.status}`);
  }
  return data as T;
}

export interface ApiUser {
  id: string;
  full_name: string;
  phone: string;
  language?: string;
  timezone?: string;
  /** points a day may take; null: no limit */
  energy_limit?: number | null;
}

export interface ApiCompany {
  id: string;
  name: string;
  role: "owner" | "manager" | "employee";
  branch_id: string | null;
}

export interface ApiBranch {
  id: string;
  company_id: string;
  name: string;
}

export interface ApiMember {
  id: string;
  full_name: string;
  phone: string;
  role: "owner" | "manager" | "employee";
  branch_id: string | null;
}

export interface ApiTask {
  id: string;
  company_id: string;
  project_id: string;
  parent_task_id: string | null;
  title: string;
  description: string | null;
  status: "todo" | "in_progress" | "review" | "done" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent";
  due_at: string | null;
  icon: string | null;
  color: string | null;
  /** no hour: it belongs to the whole day, due_at is the last minute of it */
  all_day: boolean;
  /** -1 gives energy back, 0 neutral, 1 to 3 demanding */
  energy: number | null;
  /** one occurrence of a repeating task */
  series_id: string | null;
  detached?: number;
  rule?: Rule | null;
  postponed: number;
  duration_min: number | null;
  created_by: string;
  created_at: string;
  completed_at?: string | null;
  comment_count?: number;
  assignees: { user_id: string; name: string }[];
  sub_total: number;
  /** its number in the company, in the order the tasks were made */
  no: number;
  sub_done: number;
}

export interface ApiMessage {
  id: string;
  company_id: string;
  user_id: string;
  sender: "user" | "ai";
  kind: string;
  body: string;
  proposal: any;
  proposal_state: "pending" | "confirmed" | "rejected" | null;
  created_at: string;
}
