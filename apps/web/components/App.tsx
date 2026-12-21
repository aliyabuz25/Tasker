"use client";

import { AnimatePresence, motion } from "framer-motion";
import { io } from "socket.io-client";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BellRing,
  CalendarRange,
  Check,
  Download,
  Inbox,
  KanbanSquare,
  Keyboard,
  LayoutGrid,
  LogOut,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommandPaletteModal } from "@/components/CommandPaletteModal";
import { LeylaSettings } from "@/components/LeylaSettings";
import { LeylaVoiceModal } from "@/components/LeylaVoiceModal";
import { QuickTaskModal } from "@/components/QuickTaskModal";
import { TaskDetailModal } from "@/components/TaskDetailModal";
import { getTaskAlarmPref, playAlarmSound, type AlarmSound } from "@/lib/alarms";
import { BlobTabs } from "@/components/ui/BlobTabs";
import { LanguageFab } from "@/components/ui/LanguageFab";
import { Modal } from "@/components/ui/Modal";
import { SelectMenu } from "@/components/ui/SelectMenu";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ProgressRing } from "@/components/ui/Stats";
import { Board } from "@/components/views/Board";
import { AlarmsHub } from "@/components/views/AlarmsHub";
import { AnalyticsView } from "@/components/views/AnalyticsView";
import { EisenhowerMatrix } from "@/components/views/EisenhowerMatrix";
import { SmartInbox } from "@/components/views/SmartInbox";
import { StructuredTimeline } from "@/components/views/StructuredTimeline";
import type { BoardFilter, ColumnId, PersonId, Task as KanboTask } from "@/lib/data";
import { LANGUAGES, getSavedLang, saveLang, tMemory, type LangCode } from "@/lib/memory";
import {
  api,
  getToken,
  setToken,
  type ApiBranch,
  type ApiCompany,
  type ApiMember,
  type ApiTask,
  type ApiUser,
} from "@/lib/api";

type ViewId = "board" | "inbox" | "day" | "alarms" | "matrix" | "analytics" | "team" | "ai";

const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avq", "sen", "okt", "noy", "dek"];
const fmtDate = (iso: string | null) => {
  if (!iso) return "Tarixsiz";
  const d = new Date(new Date(iso).getTime() + 4 * 3600e3);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

const I18N = {
  az: {
    board: "Lövhə", day: "Gün planı", team: "Komanda", ai: "Ayarlar",
    branches: "Komandalar", allBranches: "Bütün komandalar", search: "Tapşırıq axtar…",
    done: "Tamamlandı", late: "Gecikir", all: "Hamısı", mine: "Mənim", urgent: "Təcili",
    editProfile: "Profili redaktə et", voiceReady: "Səsli xatırlatma üçün hazırdır", voiceTitle: "Səsli asistan",
    addMember: "İşçi əlavə et", addBranch: "Komanda əlavə et", openTasks: "Açıq tapşırıq",
    avatarPack: "Avatar paketi seçin", fullName: "Ad Soyad", language: "Dil", close: "Bağla", save: "Yadda saxla", logout: "Çıxış",
    darkMode: "Tünd rejim", lightMode: "İşıqlı rejim",
  },
  tr: {
    board: "Pano", day: "Gün Planı", team: "Ekip", ai: "Ayarlar",
    branches: "Şubeler", allBranches: "Tüm şubeler", search: "Görev ara…",
    done: "Tamamlandı", late: "Geciken", all: "Tümü", mine: "Benim", urgent: "Acil",
    editProfile: "Profili düzenle", voiceReady: "Sesli hatırlatma için hazır", voiceTitle: "Sesli asistan",
    addMember: "Üye ekle", addBranch: "Şube ekle", openTasks: "Açık görev",
    avatarPack: "Avatar paketi seçin", fullName: "Ad Soyad", language: "Dil", close: "Kapat", save: "Kaydet", logout: "Çıkış",
    darkMode: "Koyu mod", lightMode: "Açık mod",
  },
  en: {
    board: "Board", day: "Day Plan", team: "Team", ai: "Settings",
    branches: "Branches", allBranches: "All branches", search: "Search tasks…",
    done: "Completed", late: "Overdue", all: "All", mine: "Mine", urgent: "Urgent",
    editProfile: "Edit profile", voiceReady: "Ready for voice reminders", voiceTitle: "Voice assistant",
    addMember: "Add member", addBranch: "Add branch", openTasks: "Open tasks",
    avatarPack: "Choose avatar", fullName: "Full name", language: "Language", close: "Close", save: "Save", logout: "Sign out",
    darkMode: "Dark mode", lightMode: "Light mode",
  },
  ru: {
    board: "Доска", day: "План дня", team: "Команда", ai: "Настройки",
    branches: "Филиалы", allBranches: "Все филиалы", search: "Поиск задач…",
    done: "Готово", late: "Просрочено", all: "Все", mine: "Мои", urgent: "Срочно",
    editProfile: "Редактировать профиль", voiceReady: "Готов к голосовым задачам", voiceTitle: "Голосовой ассистент",
    addMember: "Добавить участника", addBranch: "Добавить филиал", openTasks: "Открытые задачи",
    avatarPack: "Выберите аватар", fullName: "Имя и фамилия", language: "Язык", close: "Закрыть", save: "Сохранить", logout: "Выход",
    darkMode: "Тёмная тема", lightMode: "Светлая тема",
  },
} as const;

const AVATAR_PACK = [
  { id: "elif", src: "/avatars/elif-demir.svg", label: "Avatar 1" },
  { id: "jonas", src: "/avatars/jonas-weber.svg", label: "Avatar 2" },
  { id: "priya", src: "/avatars/priya-nair.svg", label: "Avatar 3" },
  { id: "leo", src: "/avatars/leo-martins.svg", label: "Avatar 4" },
  { id: "mia", src: "/avatars/mia-okafor.svg", label: "Avatar 5" },
  { id: "noah", src: "/avatars/noah-fischer.svg", label: "Avatar 6" },
  { id: "hana", src: "/avatars/hana-sato.svg", label: "Avatar 7" },
  { id: "sam", src: "/avatars/sam-rivera.svg", label: "Avatar 8" },
];

export default function App() {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<ApiUser | null>(null);
  const [co, setCo] = useState<ApiCompany | null>(null);
  const [branches, setBranches] = useState<ApiBranch[]>([]);
  const [members, setMembers] = useState<ApiMember[]>([]);
  const [tasks, setTasks] = useState<ApiTask[]>([]);
  const [toastErr, setToastErr] = useState("");
  const [notifPerm, setNotifPerm] = useState<string>("granted");
  const [activeAlarm, setActiveAlarm] = useState<{ task: ApiTask; subtitle: string; phase: "before" | "start" | "end"; sound?: AlarmSound; nagging?: boolean } | null>(null);
  const [defaultProjectId, setDefaultProjectId] = useState("");
  const [quickCreateStatus, setQuickCreateStatus] = useState<ApiTask["status"] | null>(null);
  const [remindersCount, setRemindersCount] = useState(0);
  const alertedRef = useRef<Set<string>>(new Set());

  const [view, setView] = useState<ViewId>("board");
  const [branchFilter, setBranchFilter] = useState<string | null>(null);
  const [boardFilter, setBoardFilter] = useState<BoardFilter>("All");
  const [hops, setHops] = useState<Record<string, number>>({});
  const [planRun, setPlanRun] = useState(false);
  const [planKey, setPlanKey] = useState(0);
  const [search, setSearch] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [lang, setLang] = useState<LangCode>("az");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [focusSec, setFocusSec] = useState(25 * 60);
  const [focusRun, setFocusRun] = useState(false);

  useEffect(() => {
    setLang(getSavedLang("az"));
  }, []);

  const changeLang = useCallback((code: LangCode) => {
    setLang(code);
    saveLang(code);
  }, []);

  useEffect(() => {
    if (!focusRun) return;
    const id = setInterval(() => {
      setFocusSec((s) => {
        if (s <= 1) { setFocusRun(false); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [focusRun]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("jarwis_theme");
      const next = saved === "dark" || saved === "light"
        ? saved
        : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      setTheme(next);
    } catch {}
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("jarwis_theme", next); } catch {}
      return next;
    });
  }, []);

  // Auth / Setup / Company states
  const [needsSetup, setNeedsSetup] = useState(false);
  const [phone, setPhone] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [authErr, setAuthErr] = useState("");

  // Add member / branch quick modal
  const [addMode, setAddMode] = useState<null | "member" | "branch">(null);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState<"employee" | "manager" | "owner">("employee");
  const [newBranchId, setNewBranchId] = useState("");

  // Edit / Delete task modal
  const [editTask, setEditTask] = useState<ApiTask | null>(null);

  // Profile edit + PFP pack modal
  const [profileOpen, setProfileOpen] = useState(false);
  const [profName, setProfName] = useState("");
  const [profLang, setProfLang] = useState("az");
  const [profPfp, setProfPfp] = useState("");
  const [myPfp, setMyPfp] = useState("");

  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const showErr = useCallback((e: any) => {
    setToastErr(e?.message || "Xəta baş verdi");
    setTimeout(() => setToastErr(""), 4000);
  }, []);

  const loadAll = useCallback(async (companyId: string) => {
    const [b, m, t, pr, rems] = await Promise.all([
      api<ApiBranch[]>("GET", `/companies/${companyId}/branches`),
      api<ApiMember[]>("GET", `/companies/${companyId}/members`),
      api<ApiTask[]>("GET", "/tasks"),
      api<Array<{ id: string }>>("GET", `/projects?company_id=${companyId}`).catch(() => []),
      api<any[]>("GET", "/reminders").catch(() => []),
    ]);
    setBranches(b);
    setMembers(m);
    setTasks(t);
    setRemindersCount(Array.isArray(rems) ? rems.length : 0);
    if (Array.isArray(pr) && pr[0]?.id) setDefaultProjectId(pr[0].id);
    else if (t[0]?.project_id) setDefaultProjectId(t[0].project_id);
  }, []);

  const boot = useCallback(async () => {
    try {
      const st = await api<{ needs_setup: boolean }>("GET", "/auth/setup-status").catch(() => ({ needs_setup: false }));
      setNeedsSetup(Boolean(st.needs_setup));
    } catch {}
    if (!getToken()) {
      setReady(true);
      return;
    }
    try {
      const r = await api<{ user: ApiUser; companies: ApiCompany[] }>("GET", "/me");
      setMe(r.user);
      const savedPfp = typeof window !== "undefined" ? localStorage.getItem(`jarwis_pfp_${r.user.id}`) || "" : "";
      setMyPfp(savedPfp);
      const c = r.companies[0] || null;
      setCo(c);
      if (c) await loadAll(c.id);
    } catch {
      setToken("");
    } finally {
      setReady(true);
    }
  }, [loadAll]);

  useEffect(() => {
    boot();
  }, [boot]);

  useEffect(() => {
    if (!me || typeof window === "undefined") return;
    if ("Notification" in window) {
      setNotifPerm(Notification.permission);
      if (Notification.permission === "default") {
        Notification.requestPermission().then(setNotifPerm).catch(() => {});
      }
    }
    const token = getToken();
    if (!token) return;
    const base = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "") || window.location.origin;
    const socket = io(base, {
      auth: { token },
      transports: ["websocket", "polling"],
    });
    socket.on("alarm", (payload: { id?: string; title?: string; subtitle?: string; due_at?: string; phase?: "before" | "start" | "end" }) => {
      const title = payload?.title || "Tasker";
      const subtitle = payload?.subtitle || "Bildiriş";
      setActiveAlarm({
        task: {
          id: payload?.id || "sock-" + Date.now(),
          project_id: "",
          title,
          description: null,
          status: "todo",
          priority: "normal",
          due_at: payload?.due_at || new Date().toISOString(),
          duration_min: 30,
          assignees: [],
        } as unknown as ApiTask,
        subtitle,
        phase: payload?.phase || "start",
      });
      try {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (AC) {
          const ctx = new AC();
          const t0 = ctx.currentTime;
          [587.33, 880].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, t0 + i * 0.14);
            gain.gain.setValueAtTime(0.001, t0 + i * 0.14);
            gain.gain.exponentialRampToValueAtTime(0.18, t0 + i * 0.14 + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.14 + 0.45);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0 + i * 0.14);
            osc.stop(t0 + i * 0.14 + 0.46);
          });
        }
      } catch {}
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification(title, { body: subtitle, requireInteraction: true });
        } catch {}
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [me]);

  // Live Alarm & Persistent Nagging Engine (custom offsets + synthesized audio + native Notification + Snooze banner)
  useEffect(() => {
    if (!me || !tasks.length) return;
    const pad = (n: number) => String(n).padStart(2, "0");
    const fmtRange = (iso: string, durMin?: number | null) => {
      const dur = durMin || 30;
      const s = new Date(new Date(iso).getTime() + 4 * 3600e3);
      const e = new Date(s.getTime() + dur * 60e3);
      const durLabel = dur < 60 ? `${dur} dəq` : dur % 60 ? `${Math.floor(dur / 60)} saat, ${dur % 60} dəq` : `${dur / 60} saat`;
      return `${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())}–${pad(e.getUTCHours())}:${pad(e.getUTCMinutes())} (${durLabel})`;
    };
    const labelForOffset = (off: number) => {
      if (off === 9999) return "Müddət bitdi";
      if (off === 0) return "İndi başlayır";
      if (off <= -60) return `${Math.round(Math.abs(off) / 60)} saat sonra başlayır`;
      return `${Math.abs(off)} dəq sonra başlayır`;
    };
    const checkAlarms = () => {
      const now = Date.now();
      for (const t of tasks) {
        if (!t.due_at || t.status === "done" || t.status === "cancelled") continue;
        const pref = getTaskAlarmPref(t.id);
        const startMs = new Date(t.due_at).getTime();
        const durMs = (t.duration_min || 30) * 60e3;
        const endMs = startMs + durMs;
        const range = fmtRange(t.due_at, t.duration_min);
        const offsets = pref.offsets.length ? pref.offsets : [-5, 0];
        const triggers = offsets.map((off) => ({
          phase: (off === 9999 ? "end" : off === 0 ? "start" : "before") as "before" | "start" | "end",
          at: off === 9999 ? endMs : startMs + off * 60e3,
          prefix: labelForOffset(off),
          off,
        }));
        for (const tr of triggers) {
          const diff = tr.at - now;
          const key = `${t.id}:${t.due_at}:${tr.off}`;
          if (diff <= 30_000 && diff >= -60_000 && !alertedRef.current.has(key)) {
            alertedRef.current.add(key);
            const subtitle = `${tr.prefix} | ${range}`;
            setActiveAlarm({ task: t, subtitle, phase: tr.phase, sound: pref.sound, nagging: pref.nagging });
            playAlarmSound(pref.sound);
            if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
              try {
                new Notification(t.title, {
                  body: subtitle,
                  tag: key,
                  requireInteraction: tr.phase !== "before" || pref.nagging,
                });
              } catch {}
            }
            return;
          }
        }
      }
    };
    checkAlarms();
    const id = window.setInterval(checkAlarms, 15_000);
    return () => window.clearInterval(id);
  }, [me, tasks]);

  // Persistent nagging alarm re-ring (every 90s until dismissed, snoozed, or completed)
  useEffect(() => {
    if (!activeAlarm?.nagging) return;
    const id = window.setInterval(() => {
      playAlarmSound(activeAlarm.sound || "urgent");
    }, 90_000);
    return () => window.clearInterval(id);
  }, [activeAlarm]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA";
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (!typing && !e.metaKey && !e.ctrlKey && e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
      } else if (!typing && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "v") {
        setVoiceOpen(true);
      } else if (!typing && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setQuickCreateStatus("todo");
      } else if (!typing && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "t") {
        toggleTheme();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleTheme]);

  const switchView = (v: ViewId) => {
    setView(v);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    window.scrollTo(0, 0);
  };

  async function setupAdmin(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr("");
    try {
      const r = await api<{ token: string; user: ApiUser; company: ApiCompany }>("POST", "/auth/setup-admin", {
        company_name: companyName.trim(),
        full_name: fullName.trim(),
        phone,
      });
      setToken(r.token);
      setNeedsSetup(false);
      setMe(r.user);
      setCo(r.company);
      await boot();
    } catch (err: any) {
      setAuthErr(err.message);
    }
  }

  async function requestOtp(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr("");
    try {
      const r = await api<{ sent: boolean; dev_code?: string }>("POST", "/auth/request", { phone });
      setOtpSent(true);
      if (r.dev_code) setOtpCode(r.dev_code);
    } catch (err: any) {
      setAuthErr(err.message);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr("");
    try {
      const r = await api<{ token: string; user: ApiUser }>("POST", "/auth/verify", {
        phone,
        code: otpCode,
        full_name: fullName || undefined,
      });
      setToken(r.token);
      setMe(r.user);
      await boot();
    } catch (err: any) {
      setAuthErr(err.message);
    }
  }

  async function createCompany(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr("");
    try {
      await api("POST", "/companies", { name: companyName });
      await boot();
    } catch (err: any) {
      setAuthErr(err.message);
    }
  }

  async function advanceTask(t: ApiTask, nextStatus: string) {
    try {
      await api("PATCH", `/tasks/${t.id}`, { status: nextStatus });
      if (co) await loadAll(co.id);
    } catch (err) {
      showErr(err);
    }
  }

  async function submitQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!co) return;
    try {
      if (addMode === "branch") {
        await api("POST", `/companies/${co.id}/branches`, { name: newName });
      } else if (addMode === "member") {
        await api("POST", `/companies/${co.id}/members`, {
          full_name: newName,
          phone: newPhone,
          role: newRole,
          branch_id: newBranchId || null,
        });
      }
      setAddMode(null);
      setNewName("");
      setNewPhone("");
      setNewRole("employee");
      await loadAll(co.id);
    } catch (err) {
      showErr(err);
    }
  }

  const memberBranchMap = useMemo(() => new Map(members.map((m) => [m.id, m.branch_id])), [members]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (t.status === "cancelled") return false;
      if (branchFilter && !t.assignees.some((a) => memberBranchMap.get(a.user_id) === branchFilter)) return false;
      if (q && !t.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, branchFilter, search, memberBranchMap]);

  const visibleBoardTasks = useMemo(() => {
    return filteredTasks.filter((t) => {
      if (boardFilter === "Mine" && me) return t.assignees.some((a) => a.user_id === me.id);
      if ((boardFilter as string) === "Urgent") return t.priority === "urgent";
      return true;
    });
  }, [filteredTasks, boardFilter, me]);

  const PERSON_IDS: PersonId[] = ["priya", "jonas", "mia", "sam", "elif", "hana", "noah", "leo"];
  const kanboTasks = useMemo<KanboTask[]>(() => {
    const statusToCol: Record<string, ColumnId> = { todo: "backlog", in_progress: "progress", review: "review", done: "done" };
    return visibleBoardTasks.map((t, i) => ({
      id: t.id,
      key: `TSK-${i + 1}`,
      column: statusToCol[t.status] || "backlog",
      title: t.title,
      tags: [t.priority === "urgent" ? "Bug" : t.priority === "high" ? "iOS" : "Design"],
      priority: t.priority === "urgent" ? "urgent" : t.priority === "high" ? "high" : undefined,
      due: fmtDate(t.due_at),
      dueTone: t.due_at && t.status !== "done" && new Date(t.due_at) < new Date() ? "late" : undefined,
      assignees: (t.assignees.length ? t.assignees : [{ user_id: "0", name: "" }]).map((_, idx) => PERSON_IDS[(i + idx) % PERSON_IDS.length]),
      comments: 0,
      attachments: 0,
      checklist: [t.sub_done || 0, t.sub_total || 0] as [number, number],
      estimate: t.duration_min ? `${t.duration_min}d` : undefined,
    }));
  }, [visibleBoardTasks]);

  const handleKanboDrop = useCallback(async (id: string, col: ColumnId) => {
    const colToStatus: Record<ColumnId, string> = { backlog: "todo", progress: "in_progress", review: "review", done: "done" };
    const nextStatus = colToStatus[col];
    const t = tasks.find((x) => x.id === id);
    if (!t || t.status === nextStatus) return;
    setHops((h) => ({ ...h, [id]: (h[id] || 0) + 1 }));
    try {
      await api("PATCH", `/tasks/${id}`, { status: nextStatus });
      if (co) await loadAll(co.id);
    } catch (err) {
      showErr(err);
    }
  }, [tasks, co, loadAll, showErr]);

  const handleKanboAdvance = useCallback(async (id: string) => {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    const nextMap: Record<string, string> = { todo: "in_progress", in_progress: "review", review: "done", done: "todo" };
    setHops((h) => ({ ...h, [id]: (h[id] || 0) + 1 }));
    try {
      await api("PATCH", `/tasks/${id}`, { status: nextMap[t.status] || "in_progress" });
      if (co) await loadAll(co.id);
    } catch (err) {
      showErr(err);
    }
  }, [tasks, co, loadAll, showErr]);

  const doneCount = filteredTasks.filter((t) => t.status === "done").length;
  const openCount = filteredTasks.length - doneCount;
  const lateCount = filteredTasks.filter((t) => t.due_at && t.status !== "done" && new Date(t.due_at) < new Date()).length;
  const pct = filteredTasks.length ? Math.round((doneCount / filteredTasks.length) * 100) : 0;

  if (!ready) return null;

  // Cardless Full-Screen Login / First-run Admin Setup screen
  if (!me) {
    const authL = tMemory(lang);
    const stepKey = needsSetup ? "setup" : otpSent ? "otp" : "phone";
    return (
      <div data-theme="dark" className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-canvas text-ink">
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          <div
            className="animate-drift-glow absolute -left-24 -top-24 h-[520px] w-[520px] rounded-full"
            style={{
              background: "radial-gradient(circle, rgba(138,104,238,0.22) 0%, rgba(138,104,238,0.06) 45%, transparent 72%)",
              animationDuration: "22s",
            }}
          />
          <div
            className="animate-drift-glow absolute -right-24 bottom-0 h-[500px] w-[500px] rounded-full"
            style={{
              background: "radial-gradient(circle, rgba(79,143,234,0.20) 0%, rgba(79,143,234,0.05) 45%, transparent 72%)",
              animationDuration: "26s",
              animationDirection: "reverse",
            }}
          />
          <div
            className="animate-drift-glow absolute left-1/2 top-1/2 h-[460px] w-[460px] rounded-full"
            style={{
              background: "radial-gradient(circle, rgba(240,139,94,0.18) 0%, rgba(240,139,94,0.05) 45%, transparent 72%)",
              animationDuration: "19s",
              animationDelay: "-6s",
            }}
          />
        </div>

        {/* Full-width top bar */}
        <header className="relative z-10 flex w-full items-center justify-between px-6 py-5 sm:px-10 sm:py-7">
          <span className="font-display text-[22px] font-bold tracking-[-0.03em] text-ink">Tasker</span>
          <div className="flex items-center gap-2.5">
            <LanguageFab lang={lang} onChange={changeLang} placement="inline" alwaysVisible />
          </div>
        </header>

        {/* Centered cardless flow */}
        <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-16 sm:px-10">
          <div className="w-full max-w-[440px]">
            <AnimatePresence mode="wait">
              {stepKey === "setup" && (
                <motion.form
                  key="setup"
                  onSubmit={setupAdmin}
                  initial="hidden"
                  animate="show"
                  exit={{ opacity: 0, x: -20, transition: { duration: 0.2 } }}
                  variants={{
                    hidden: { opacity: 0 },
                    show: { opacity: 1, transition: { staggerChildren: 0.085, delayChildren: 0.08 } },
                  }}
                  className="flex flex-col gap-7"
                >
                  <motion.div
                    variants={{
                      hidden: { opacity: 0, y: 22, filter: "blur(6px)" },
                      show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.62, ease: [0.16, 1, 0.3, 1] } },
                    }}
                  >
                    <h1 className="font-display text-[36px] font-bold leading-[1.06] tracking-[-0.035em] text-ink sm:text-[44px]">
                      İlk Admin hesabı
                    </h1>
                    <p className="mt-2.5 text-[15px] leading-relaxed text-ink-2">
                      Sistemdə yalnız bir dəfə qurulur. Admin yaradıldıqdan sonra bu səhifə qalıcı bağlanır.
                    </p>
                  </motion.div>

                  <div className="flex flex-col gap-6">
                    <motion.label
                      variants={{
                        hidden: { opacity: 0, y: 18 },
                        show: { opacity: 1, y: 0, transition: { duration: 0.56, ease: [0.16, 1, 0.3, 1] } },
                      }}
                      className="block"
                    >
                      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-3">Şirkət adı</span>
                      <input
                        required
                        autoFocus
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Şirkət adı"
                        className="mt-1 w-full border-0 border-b border-line-strong bg-transparent py-2.5 text-[21px] font-medium tracking-[-0.01em] text-ink transition-colors duration-200 focus:border-ink placeholder:text-ink-3/45"
                      />
                    </motion.label>
                    <motion.label
                      variants={{
                        hidden: { opacity: 0, y: 18 },
                        show: { opacity: 1, y: 0, transition: { duration: 0.56, ease: [0.16, 1, 0.3, 1] } },
                      }}
                      className="block"
                    >
                      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-3">{authL.fullName}</span>
                      <input
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ad Soyad"
                        className="mt-1 w-full border-0 border-b border-line-strong bg-transparent py-2.5 text-[21px] font-medium tracking-[-0.01em] text-ink transition-colors duration-200 focus:border-ink placeholder:text-ink-3/45"
                      />
                    </motion.label>
                    <motion.label
                      variants={{
                        hidden: { opacity: 0, y: 18 },
                        show: { opacity: 1, y: 0, transition: { duration: 0.56, ease: [0.16, 1, 0.3, 1] } },
                      }}
                      className="block"
                    >
                      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-3">Telefon</span>
                      <input
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+994501112233"
                        className="mt-1 w-full border-0 border-b border-line-strong bg-transparent py-2.5 text-[21px] font-medium tabular tracking-[-0.01em] text-ink transition-colors duration-200 focus:border-ink placeholder:text-ink-3/45"
                      />
                    </motion.label>
                  </div>

                  {authErr && <p className="text-[13px] font-semibold text-rose-ink">{authErr}</p>}

                  <motion.button
                    type="submit"
                    variants={{
                      hidden: { opacity: 0, y: 16, scale: 0.96 },
                      show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.58, ease: [0.16, 1, 0.3, 1] } },
                    }}
                    whileHover={{ scale: 1.015 }}
                    whileTap={{ scale: 0.985 }}
                    className="mt-2 inline-flex h-13 w-full items-center justify-center gap-2 rounded-full border-0 bg-ink text-[15px] font-semibold text-white shadow-[0_12px_28px_-10px_rgba(35,33,43,0.45)] transition-opacity hover:opacity-92"
                  >
                    <span>Admin kimi başla</span>
                    <ArrowRight size={17} />
                  </motion.button>
                </motion.form>
              )}

              {stepKey === "phone" && (
                <motion.form
                  key="phone"
                  onSubmit={requestOtp}
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -24 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  className="flex flex-col gap-6"
                >
                  <div>
                    <h1 className="font-display text-[36px] font-bold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[46px]">
                      Xoş gəldiniz
                    </h1>
                    <p className="mt-2.5 text-[15px] text-ink-2">
                      Davam etmək üçün telefon nömrənizi daxil edin.
                    </p>
                  </div>

                  <label className="block">
                    <span className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-ink-3">Telefon nömrəsi</span>
                    <input
                      required
                      autoFocus
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+994501112233"
                      className="mt-1.5 w-full border-0 border-b-2 border-line-strong bg-transparent py-3 text-[24px] font-medium tabular tracking-tight text-ink outline-none transition-colors focus:border-lilac-deep placeholder:text-ink-3/45"
                    />
                  </label>

                  {authErr && <p className="text-[13px] font-semibold text-rose-ink">{authErr}</p>}

                  <button
                    type="submit"
                    className="mt-2 inline-flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-white transition hover:opacity-90 active:scale-[0.99]"
                  >
                    <span>Kod göndər</span>
                    <ArrowRight size={17} />
                  </button>
                </motion.form>
              )}

              {stepKey === "otp" && (
                <motion.form
                  key="otp"
                  onSubmit={verifyOtp}
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -24 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  className="flex flex-col gap-6"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => { setOtpSent(false); setOtpCode(""); setAuthErr(""); }}
                      className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-3 transition hover:text-ink"
                    >
                      <ArrowLeft size={15} /> Nömrəni dəyiş · {phone}
                    </button>
                    <h1 className="font-display text-[36px] font-bold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[44px]">
                      Təsdiq kodu
                    </h1>
                    <p className="mt-2 text-[15px] text-ink-2">
                      Göndərilən 6 rəqəmli kodu daxil edin.
                    </p>
                  </div>

                  <label className="block">
                    <span className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-ink-3">6 rəqəmli kod</span>
                    <input
                      required
                      autoFocus
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="••••••"
                      className="mt-1.5 w-full border-0 border-b-2 border-line-strong bg-transparent py-3 text-[32px] font-bold tabular tracking-[0.35em] text-ink outline-none transition-colors focus:border-lilac-deep placeholder:text-ink-3/35"
                    />
                  </label>

                  {authErr && <p className="text-[13px] font-semibold text-rose-ink">{authErr}</p>}

                  <button
                    type="submit"
                    className="mt-2 inline-flex h-13 w-full items-center justify-center gap-2 rounded-full border-0 bg-ink text-[15px] font-semibold text-white transition hover:opacity-90 active:scale-[0.99]"
                  >
                    <Check size={17} />
                    <span>Daxil ol</span>
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </main>

        <footer className="relative z-10 pb-[max(1rem,env(safe-area-inset-bottom))] text-center font-mono text-[11px] tracking-wide text-ink-3/60 select-none">
          9f14967a7b04a952e0910c6f5ec99922 · v1.0.0
        </footer>
      </div>
    );
  }

  // Company setup screen
  if (!co) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas p-4">
        <div className="clay w-full max-w-[400px] rounded-[28px] bg-sheet p-7">
          <div className="mb-4">
            <h1 className="font-display text-[20px] font-bold text-ink">Şirkətinizi yaradın</h1>
          </div>
          <form onSubmit={createCompany} className="flex flex-col gap-3">
            <input
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Şirkət adı"
              className="w-full rounded-2xl border border-line bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-lilac-deep"
            />
            {authErr && <p className="text-[13px] font-semibold text-rose-ink">{authErr}</p>}
            <button type="submit" className="rounded-2xl bg-ink py-2.5 text-[14px] font-semibold text-white">
              Yarat
            </button>
          </form>
        </div>
      </div>
    );
  }

  const L = tMemory(lang);

  const exportCsv = () => {
    const rows = [
      ["Title", "Status", "Priority", "Due", "Assignees"],
      ...filteredTasks.map((t) => [
        `"${(t.title || "").replace(/"/g, '""')}"`,
        t.status,
        t.priority,
        t.due_at || "",
        `"${t.assignees.map((a) => a.name).join(", ")}"`,
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tasker-tasks-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const focusMm = String(Math.floor(focusSec / 60)).padStart(2, "0");
  const focusSs = String(focusSec % 60).padStart(2, "0");

  const inboxCount = filteredTasks.filter((t) => t.status !== "done" && (!t.due_at || new Date(t.due_at) < new Date())).length;

  const NAV: { id: ViewId; label: string; icon: React.ReactNode; count?: number; ownerOnly?: boolean }[] = [
    { id: "board", label: L.board, icon: <KanbanSquare size={16} />, count: openCount },
    { id: "inbox", label: L.inbox, icon: <Inbox size={16} />, count: inboxCount || undefined },
    { id: "day", label: L.day, icon: <CalendarRange size={16} /> },
    { id: "alarms", label: L.alarms, icon: <BellRing size={16} />, count: remindersCount || undefined },
    { id: "matrix", label: L.matrix, icon: <LayoutGrid size={16} /> },
    { id: "analytics", label: L.analytics, icon: <BarChart3 size={16} /> },
    { id: "team", label: L.team, icon: <Users size={16} />, count: members.length },
    { id: "ai", label: L.ai, icon: <Settings size={16} />, ownerOnly: true },
  ];

  return (
    <div className="relative flex min-h-screen overflow-x-hidden bg-canvas text-ink md:h-screen md:overflow-hidden">
      {/* Lightweight static ambient background (zero GPU blur-3xl overhead) */}
      <div
        className="pointer-events-none fixed inset-0 z-0"
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(45% 45% at 8% 6%, color-mix(in srgb, var(--color-lilac) 55%, transparent), transparent 70%), radial-gradient(40% 40% at 92% 28%, color-mix(in srgb, var(--color-peach) 45%, transparent), transparent 70%), radial-gradient(45% 45% at 38% 96%, color-mix(in srgb, var(--color-sky) 45%, transparent), transparent 70%)",
        }}
      />

      {/* Desktop Sidebar (07-kanbo) */}
      <aside className="relative z-10 hidden h-screen w-[240px] shrink-0 flex-col overflow-hidden px-4 pb-4 pt-5 md:sticky md:top-0 md:flex">
        <div className="px-1.5">
          <div className="font-display text-[21px] font-bold tracking-[-0.02em] text-ink">Tasker</div>
          <div className="truncate text-[12px] font-medium text-ink-3">{co.name}</div>
        </div>

        <label className="mt-5 flex h-10 items-center gap-2 rounded-2xl border border-white/70 bg-white/60 px-3 text-[13px] text-ink-3 focus-within:bg-white">
          <Search size={15} />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (view !== "board") switchView("board");
            }}
            placeholder={L.search}
            className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label={L.close}
              className="grid h-5 w-5 place-items-center rounded-md text-ink-3 hover:bg-ink/[0.08] hover:text-ink"
            >
              <X size={13} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Əmr paneli"
              className="rounded-md bg-ink/[0.06] px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-3 transition hover:bg-ink/[0.12] hover:text-ink"
            >
              ⌘K
            </button>
          )}
        </label>

        <button
          type="button"
          onClick={() => setQuickCreateStatus("todo")}
          className="mt-2.5 flex h-9 items-center gap-2 rounded-xl bg-ink px-3 text-[13px] font-semibold text-white transition hover:opacity-90 active:scale-[0.98]"
        >
          <Plus size={15} strokeWidth={2.5} />
          <span className="truncate">{L.newTask}</span>
          <kbd className="ml-auto rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold text-white/85">N</kbd>
        </button>

        <nav className="mt-3 flex flex-col gap-0.5">
          {NAV.filter((n) => !n.ownerOnly || co.role === "owner").map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => switchView(n.id)}
              className={`flex h-9 items-center gap-2.5 rounded-xl px-2.5 text-[13.5px] font-medium transition ${
                view === n.id ? "bg-white font-semibold text-ink shadow-xs" : "text-ink-2 hover:bg-white/60 hover:text-ink"
              }`}
            >
              <span className={view === n.id ? "text-lilac-deep" : "text-ink-3"}>{n.icon}</span>
              {n.label}
              {n.count != null && (
                <span className="ml-auto rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-ink-3 tabular">{n.count}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="mt-5 flex items-center justify-between px-2.5">
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-3">{L.branches}</span>
          <button
            type="button"
            onClick={() => setAddMode("branch")}
            className="grid h-6 w-6 place-items-center rounded-lg bg-white/70 text-ink-2 hover:bg-white"
            title={L.addBranch}
          >
            <Plus size={14} />
          </button>
        </div>
        <div className="no-scrollbar mt-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          <button
            type="button"
            onClick={() => setBranchFilter(null)}
            className={`rounded-xl px-2.5 py-1.5 text-left text-[13px] font-medium ${!branchFilter ? "bg-white font-semibold text-ink" : "text-ink-2 hover:bg-white/50"}`}
          >
            {L.allBranches}
          </button>
          {branches.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBranchFilter(b.id)}
              className={`truncate rounded-xl px-2.5 py-1.5 text-left text-[13px] font-medium ${
                branchFilter === b.id ? "bg-white font-semibold text-ink" : "text-ink-2 hover:bg-white/50"
              }`}
            >
              {b.name}
            </button>
          ))}
        </div>

        <div className="mt-3 shrink-0 pt-2">
          <div className="flex items-center gap-1.5 rounded-2xl bg-white/75 p-2">
            <button
              type="button"
              onClick={() => {
                setProfName(me.full_name);
                setProfLang(lang);
                setProfPfp(myPfp);
                setProfileOpen(true);
              }}
              className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden text-left"
              title={L.editProfile}
            >
              {myPfp ? (
                <img src={myPfp} alt={me.full_name} className="h-9 w-9 shrink-0 rounded-full border border-white object-cover shadow-xs" />
              ) : (
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-lilac font-display text-[13px] font-bold text-lilac-ink">
                  {me.full_name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-[13px] font-semibold text-ink">{me.full_name}</div>
                <div className="truncate text-[11px] text-ink-3">{L.editProfile}</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title={L.shortcuts}
              aria-label={L.shortcuts}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-ink-3 hover:bg-canvas hover:text-ink"
            >
              <Keyboard size={15} />
            </button>
            <button
              type="button"
              onClick={() => { setToken(""); setMe(null); setCo(null); }}
              title={L.logout}
              aria-label={L.logout}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-ink-3 hover:bg-canvas hover:text-ink"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Floating Sheet (07-kanbo) */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col md:h-full md:overflow-hidden md:p-3 md:pl-0">
        <div className="sheet flex min-h-screen flex-1 flex-col overflow-hidden bg-sheet md:h-full md:min-h-0 md:rounded-[32px] md:border md:border-white/80">
          {/* Header */}
          <header className="border-b border-line px-4 pt-3.5 pb-3 md:px-5 md:pt-5 lg:px-7">
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="truncate text-[11.5px] font-medium text-ink-3 md:text-[12px]">
                  {co.name} › {branchFilter ? branches.find((b) => b.id === branchFilter)?.name : L.allBranches}
                </div>
                <h1 className="truncate font-display text-[22px] font-bold tracking-[-0.03em] text-ink md:mt-1 md:text-[26px] lg:text-[32px]">
                  {NAV.find((n) => n.id === view)?.label}
                </h1>
              </div>

              <div className="flex shrink-0 items-center gap-2 md:gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileSearchOpen((s) => !s)}
                  aria-label={L.search}
                  className="clay grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-ink-2 transition hover:text-ink md:hidden"
                >
                  {mobileSearchOpen ? <X size={16} /> : <Search size={16} />}
                </button>
                <LanguageFab lang={lang} onChange={changeLang} placement="inline" />
                <ThemeToggle
                  theme={theme}
                  onToggle={toggleTheme}
                  lightLabel={L.lightMode}
                  darkLabel={L.darkMode}
                />
                <button
                  type="button"
                  onClick={() => {
                    setProfName(me.full_name);
                    setProfLang(me.language || "az");
                    setProfPfp(myPfp);
                    setProfileOpen(true);
                  }}
                  title={L.editProfile}
                  className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border border-white bg-lilac font-display text-[13px] font-bold text-lilac-ink shadow-xs md:hidden"
                >
                  {myPfp ? <img src={myPfp} alt={me.full_name} className="h-full w-full object-cover" /> : me.full_name.slice(0, 1).toUpperCase()}
                </button>
                <div className="hidden items-center gap-5 rounded-2xl border border-line bg-white/60 px-4 py-2 md:flex">
                  <div className="flex items-center gap-2.5">
                    <ProgressRing value={pct} size={32} color="#2f9a63" />
                    <div>
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-3">{L.done}</div>
                      <div className="font-display text-[15px] font-bold leading-none tabular">{doneCount}/{filteredTasks.length}</div>
                    </div>
                  </div>
                  <span className="h-6 w-px bg-line-strong" />
                  <div>
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-3">{L.late}</div>
                    <div className="font-display text-[15px] font-bold leading-none text-rose-ink tabular">{lateCount}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile expandable search */}
            {mobileSearchOpen && (
              <label className="mt-2.5 flex h-10 items-center gap-2 rounded-2xl border border-line bg-white px-3 text-[13.5px] text-ink-3 md:hidden">
                <Search size={15} />
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    if (view !== "board") switchView("board");
                  }}
                  placeholder={L.search}
                  className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
                />
                {search && (
                  <button type="button" onClick={() => setSearch("")} aria-label={L.close} className="grid h-6 w-6 place-items-center rounded-lg text-ink-3">
                    <X size={14} />
                  </button>
                )}
              </label>
            )}

            {/* Mobile quick view switcher pills */}
            <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto md:hidden">
              {(["inbox", "matrix", "analytics", "ai"] as ViewId[]).map((vid) => {
                const n = NAV.find((x) => x.id === vid);
                if (!n || (n.ownerOnly && co.role !== "owner")) return null;
                const active = view === vid;
                return (
                  <button
                    key={vid}
                    type="button"
                    onClick={() => switchView(vid)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition ${
                      active ? "bg-ink text-white" : "bg-ink/[0.06] text-ink-2"
                    }`}
                  >
                    {n.icon}
                    <span>{n.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Mobile compact KPI + branch chips */}
            <div className="no-scrollbar mt-2.5 flex items-center gap-2 overflow-x-auto md:hidden">
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink/[0.06] px-2.5 py-1 text-[11.5px] font-semibold text-ink-2 tabular">
                <span className="h-2 w-2 rounded-full bg-mint-deep" />
                {L.done}: {doneCount}/{filteredTasks.length}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-rose/40 px-2.5 py-1 text-[11.5px] font-semibold text-rose-ink tabular">
                {L.late}: {lateCount}
              </span>
              {branches.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setBranchFilter(null)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${
                      !branchFilter ? "bg-ink text-white" : "bg-ink/[0.06] text-ink-2"
                    }`}
                  >
                    {L.allBranches}
                  </button>
                  {branches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBranchFilter(b.id)}
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${
                        branchFilter === b.id ? "bg-ink text-white" : "bg-ink/[0.06] text-ink-2"
                      }`}
                    >
                      {b.name}
                    </button>
                  ))}
                </>
              )}
            </div>

            {/* Desktop BlobTabs (07-kanbo) + Board filter row beneath */}
            <div className="mt-3 flex flex-col gap-2.5 md:mt-4">
              <div className="no-scrollbar hidden max-w-full overflow-x-auto md:block">
                <BlobTabs
                  tabs={NAV.filter((n) => !n.ownerOnly || co.role === "owner").map((n) => ({
                    id: n.id,
                    label: n.label,
                    icon: n.icon,
                    badge: n.count,
                  }))}
                  value={view}
                  onChange={switchView}
                  introDelay={0.1}
                />
              </div>

              {view === "board" && (
                <div className="flex w-full items-center md:w-auto">
                  <div className="inline-flex w-full rounded-xl bg-ink/[0.05] p-1 md:w-auto">
                    {(["All", "Mine", "Urgent"] as BoardFilter[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setBoardFilter(f)}
                        className={`flex-1 rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors md:flex-none ${
                          boardFilter === f ? "bg-white text-ink shadow-xs" : "text-ink-3 hover:text-ink-2"
                        }`}
                      >
                        {f === "All" ? L.all : f === "Mine" ? L.mine : L.urgent}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </header>

          {/* Body */}
          <div ref={bodyRef} className="flex-1 overflow-y-auto px-4 pt-3.5 pb-28 md:p-5 lg:p-7">
            {view === "board" && (
              <Board
                tasks={kanboTasks}
                filter={boardFilter}
                hops={hops}
                estimates={false}
                scan={0}
                lang={lang}
                onAdvance={handleKanboAdvance}
                onDropTask={handleKanboDrop}
                onSelectTask={(id) => {
                  const found = tasks.find((x) => x.id === id);
                  if (found) setEditTask(found);
                }}
                onAddTask={(col) => {
                  if (col) {
                    const colMap: Record<ColumnId, ApiTask["status"]> = {
                      backlog: "todo",
                      progress: "in_progress",
                      review: "review",
                      done: "done",
                    };
                    setQuickCreateStatus(colMap[col] || "todo");
                  } else {
                    setVoiceOpen(true);
                  }
                }}
                members={members}
                meId={me.id}
                plan={{
                  run: planRun,
                  key: planKey,
                  onStep: () => {},
                  onDone: () => { setPlanRun(false); if (co) loadAll(co.id); },
                  onReplay: () => { setPlanKey((k) => k + 1); setPlanRun(true); },
                }}
              />
            )}

            {view === "inbox" && (
              <SmartInbox
                tasks={filteredTasks}
                members={members}
                meId={me.id}
                projectId={defaultProjectId || tasks[0]?.project_id || ""}
                onSelectTask={(t) => setEditTask(t)}
                onRefresh={async () => {
                  if (co) await loadAll(co.id);
                }}
              />
            )}

            {view === "alarms" && (
              <AlarmsHub
                tasks={filteredTasks}
                onSelectTask={(t) => setEditTask(t)}
                onRefresh={async () => {
                  if (co) await loadAll(co.id);
                }}
              />
            )}

            {view === "matrix" && (
              <EisenhowerMatrix
                tasks={filteredTasks}
                onSelectTask={(t) => setEditTask(t)}
                onToggleDone={(t) => advanceTask(t, t.status === "done" ? "todo" : "done")}
                onUpdateTask={async (id, patch) => {
                  try {
                    await api("PATCH", `/tasks/${id}`, patch);
                    if (co) await loadAll(co.id);
                  } catch (err) {
                    showErr(err);
                  }
                }}
              />
            )}

            {view === "analytics" && (
              <AnalyticsView
                tasks={filteredTasks}
                members={members}
                branches={branches}
                focusSec={focusSec}
                focusRun={focusRun}
                onToggleFocus={() => setFocusRun((r) => !r)}
                onResetFocus={() => { setFocusRun(false); setFocusSec(25 * 60); }}
                onExportCsv={exportCsv}
              />
            )}

            {view === "day" && (
              <div className="mx-auto flex max-w-[920px] flex-col gap-4">
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="rounded-2xl border border-line bg-ink p-3.5 text-white sm:p-4">
                    <div className="truncate text-[11px] font-medium text-white/75 sm:text-[12px]">{L.openTasks}</div>
                    <div className="mt-1 font-display text-[22px] font-bold tabular sm:text-[28px]">{openCount}</div>
                  </div>
                  <div className="rounded-2xl border border-line bg-white/75 p-3.5 sm:p-4">
                    <div className="truncate text-[11px] font-medium text-ink-3 sm:text-[12px]">{L.done}</div>
                    <div className="mt-1 font-display text-[22px] font-bold text-mint-ink tabular sm:text-[28px]">{doneCount}</div>
                  </div>
                  <div className="rounded-2xl border border-line bg-white/75 p-3.5 sm:p-4">
                    <div className="truncate text-[11px] font-medium text-ink-3 sm:text-[12px]">{L.late}</div>
                    <div className="mt-1 font-display text-[22px] font-bold text-rose-ink tabular sm:text-[28px]">{lateCount}</div>
                  </div>
                </div>

                <div className="clay flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-white px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-lilac text-lilac-ink">
                      <Timer size={18} />
                    </span>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-3">{L.focusTimer}</div>
                      <div className="font-display text-[20px] font-bold tabular text-ink">{focusMm}:{focusSs}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFocusRun((r) => !r)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90"
                    >
                      {focusRun ? <Pause size={14} /> : <Play size={14} />}
                      {focusRun ? L.pause : L.start}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setFocusRun(false); setFocusSec(25 * 60); }}
                      aria-label={L.reset}
                      className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-canvas text-ink-2 hover:text-ink"
                    >
                      <RotateCcw size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={exportCsv}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-line"
                    >
                      <Download size={14} />
                      <span className="hidden sm:inline">{L.exportCsv}</span>
                    </button>
                  </div>
                </div>

                <StructuredTimeline
                  tasks={filteredTasks}
                  onSelectTask={(t) => setEditTask(t)}
                  onToggleDone={(t) => advanceTask(t, t.status === "done" ? "todo" : "done")}
                  onAddTask={() => setQuickCreateStatus("todo")}
                  onReplanOverdue={async (overdue) => {
                    const tomorrow = new Date(Date.now() + 864e5);
                    for (const t of overdue) {
                      const orig = new Date(t.due_at!);
                      const next = new Date(tomorrow);
                      next.setUTCHours(orig.getUTCHours(), orig.getUTCMinutes(), 0, 0);
                      await api("PATCH", `/tasks/${t.id}`, { due_at: next.toISOString() }).catch(() => {});
                    }
                    if (co) await loadAll(co.id);
                  }}
                  voiceLabel={L.voiceTitle}
                />
              </div>
            )}

            {view === "team" && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                  <div className="rounded-2xl border border-line bg-ink p-4 text-white">
                    <div className="text-[12px] font-medium text-white/75">{L.team}</div>
                    <div className="mt-1 font-display text-[30px] font-bold tabular">{members.length}</div>
                  </div>
                  <div className="rounded-2xl border border-line bg-white/75 p-4">
                    <div className="text-[12px] font-medium text-ink-3">{L.branches}</div>
                    <div className="mt-1 font-display text-[30px] font-bold tabular">{branches.length}</div>
                  </div>
                  <div className="rounded-2xl border border-line bg-white/75 p-4">
                    <div className="text-[12px] font-medium text-ink-3">{L.openTasks}</div>
                    <div className="mt-1 font-display text-[30px] font-bold text-lilac-ink tabular">{openCount}</div>
                  </div>
                  <div className="rounded-2xl border border-line bg-white/75 p-4">
                    <div className="text-[12px] font-medium text-ink-3">{L.late}</div>
                    <div className="mt-1 font-display text-[30px] font-bold text-rose-ink tabular">{lateCount}</div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAddMode("member")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-[13.5px] font-semibold text-white"
                  >
                    <UserPlus size={15} /> {L.addMember}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddMode("branch")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-[13.5px] font-semibold text-ink"
                  >
                    <Plus size={15} /> {L.addBranch}
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {members.map((m) => {
                    const mOpen = tasks.filter((t) => t.status !== "done" && t.status !== "cancelled" && t.assignees.some((a) => a.user_id === m.id));
                    const mLate = mOpen.filter((t) => t.due_at && new Date(t.due_at) < new Date()).length;
                    const maxLoad = Math.max(4, ...members.map((x) => tasks.filter((t) => t.status !== "done" && t.status !== "cancelled" && t.assignees.some((a) => a.user_id === x.id)).length));
                    const brName = branches.find((b) => b.id === m.branch_id)?.name || "Komandasız";
                    return (
                      <div key={m.id} className="clay flex items-center gap-3.5 rounded-[22px] bg-white p-4">
                        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-peach font-display text-[16px] font-bold text-peach-ink">
                          {m.full_name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="truncate font-display text-[15px] font-bold text-ink">{m.full_name}</div>
                            {co.role === "owner" && (
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  title="Test bildirişi göndər"
                                  aria-label="Test bildirişi göndər"
                                  onClick={async () => {
                                    const nowIso = new Date().toISOString();
                                    const subtitle = `Test bildirişi (${m.full_name}) | ${fmtDate(nowIso)}`;
                                    setActiveAlarm({
                                      task: {
                                        id: "test-" + m.id,
                                        project_id: "",
                                        title: `Test · ${m.full_name}`,
                                        description: null,
                                        status: "todo",
                                        priority: "normal",
                                        due_at: nowIso,
                                        duration_min: 30,
                                        assignees: [{ user_id: m.id, name: m.full_name }],
                                      } as ApiTask,
                                      subtitle,
                                      phase: "start",
                                    });
                                    try {
                                      const AC = window.AudioContext || (window as any).webkitAudioContext;
                                      if (AC) {
                                        const ctx = new AC();
                                        const t0 = ctx.currentTime;
                                        [587.33, 880].forEach((freq, i) => {
                                          const osc = ctx.createOscillator();
                                          const gain = ctx.createGain();
                                          osc.type = "sine";
                                          osc.frequency.setValueAtTime(freq, t0 + i * 0.14);
                                          gain.gain.setValueAtTime(0.001, t0 + i * 0.14);
                                          gain.gain.exponentialRampToValueAtTime(0.18, t0 + i * 0.14 + 0.03);
                                          gain.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.14 + 0.45);
                                          osc.connect(gain);
                                          gain.connect(ctx.destination);
                                          osc.start(t0 + i * 0.14);
                                          osc.stop(t0 + i * 0.14 + 0.46);
                                        });
                                      }
                                    } catch {}
                                    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
                                      try { new Notification(`Tasker · ${m.full_name}`, { body: subtitle }); } catch {}
                                    }
                                    await api("POST", `/companies/${co.id}/members/${m.id}/notify-test`, {}).catch(() => {});
                                  }}
                                  className="grid h-7 w-7 place-items-center rounded-lg text-ink-3 hover:bg-lilac/40 hover:text-lilac-ink"
                                >
                                  <BellRing size={14} />
                                </button>
                                {m.id !== me.id && (
                                  <button
                                    type="button"
                                    aria-label="Sil"
                                    onClick={async () => {
                                      try {
                                        await api("DELETE", `/companies/${co.id}/members/${m.id}`);
                                        await loadAll(co.id);
                                      } catch (err) {
                                        showErr(err);
                                      }
                                    }}
                                    className="grid h-7 w-7 place-items-center rounded-lg text-ink-3 hover:bg-rose/30 hover:text-rose-ink"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="truncate text-[12px] text-ink-3">{m.role.toUpperCase()} · {brName} · {m.phone}</div>
                          <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-ink/[0.07]">
                            <div className="bg-lilac-deep" style={{ width: `${((mOpen.length - mLate) / maxLoad) * 100}%` }} />
                            <div className="bg-rose-deep" style={{ width: `${(mLate / maxLoad) * 100}%` }} />
                          </div>
                          <div className="mt-1 text-[12px] text-ink-3 tabular">
                            {mOpen.length} {L.openTasks.toLowerCase()}{mLate ? <span className="font-semibold text-rose-ink"> · {mLate} {L.late.toLowerCase()}</span> : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {view === "ai" && <LeylaSettings companyId={co.id} myPhone={me.phone} lang={lang} />}
          </div>
        </div>
      </main>

      {notifPerm === "default" && (
        <div className="fixed bottom-20 left-1/2 z-[64] flex w-[min(92vw,420px)] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-line-strong bg-sheet px-4 py-3 shadow-xl md:bottom-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <BellRing size={18} className="shrink-0 text-rose-deep" />
            <span className="truncate text-[13px] font-semibold text-ink">Canlı bildirişlər üçün icazə verin</span>
          </div>
          <button
            type="button"
            onClick={async () => {
              if ("Notification" in window) {
                const res = await Notification.requestPermission().catch(() => "denied");
                setNotifPerm(res);
              }
            }}
            className="shrink-0 rounded-xl bg-rose-deep px-3.5 py-1.5 text-[12.5px] font-bold text-white transition hover:opacity-90"
          >
            İcazə ver
          </button>
        </div>
      )}
      {activeAlarm && (
        <div className="fixed left-1/2 top-4 z-[65] flex w-[min(94vw,430px)] -translate-x-1/2 items-center gap-3.5 rounded-[24px] border border-white/15 bg-[#1e1d26]/96 px-4 py-3.5 text-white shadow-[0_20px_50px_-12px_rgba(0,0,0,0.55)]">
          {/* Structured Coral Check-Circle App Icon */}
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] bg-gradient-to-br from-[#ff9a93] to-[#f46b68] text-white shadow-sm">
            <span className="grid h-7 w-7 place-items-center rounded-full border-2 border-white/90">
              <Check size={15} strokeWidth={3} />
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-white/60">
                {activeAlarm.nagging ? <span className="rounded bg-rose-deep px-1.5 py-0.5 text-[9.5px] text-white">İSRARLI</span> : null}
                TIME SENSITIVE
              </span>
              <span className="text-[11px] font-medium text-white/45">indi</span>
            </div>
            <div className="truncate font-display text-[15px] font-bold leading-snug text-white">
              {activeAlarm.task.title}
            </div>
            <div className="mt-0.5 text-[12.5px] leading-snug text-white/80 tabular">
              {activeAlarm.subtitle}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              {[
                [5, "+5 dəq"],
                [15, "+15 dəq"],
                [60, "+1 saat"],
              ].map(([mins, lbl]) => (
                <button
                  key={mins}
                  type="button"
                  onClick={async () => {
                    const t = activeAlarm.task;
                    const snoozed = new Date(Date.now() + Number(mins) * 60e3).toISOString();
                    await api("PATCH", `/tasks/${t.id}`, { due_at: snoozed }).catch(() => {});
                    await api("POST", "/reminders", {
                      task_id: t.id,
                      note: `${t.title} · Təxirə salındı (${lbl})`,
                      remind_at: snoozed,
                    }).catch(() => {});
                    setActiveAlarm(null);
                    if (co) await loadAll(co.id);
                  }}
                  className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-white/85 transition hover:bg-white/20 hover:text-white"
                >
                  {lbl}
                </button>
              ))}
              <button
                type="button"
                onClick={async () => {
                  await advanceTask(activeAlarm.task, "done");
                  setActiveAlarm(null);
                }}
                className="text-[#ff9a93] hover:text-white"
              >
                {L.complete}
              </button>
              <button
                type="button"
                onClick={() => setActiveAlarm(null)}
                className="ml-auto text-white/50 hover:text-white"
              >
                {L.close}
              </button>
            </div>
          </div>
        </div>
      )}
      {toastErr && (
        <div className="fixed left-1/2 top-4 z-[60] -translate-x-1/2 rounded-2xl border border-rose bg-rose px-4 py-2.5 text-[13px] font-semibold text-rose-ink shadow-lg">
          {toastErr}
        </div>
      )}
      {/* Floating Circular-Flag Language Switcher above Desktop Mic FAB */}
      <LanguageFab lang={lang} onChange={changeLang} placement="floating" />

      {/* Desktop Bottom-right AI Assistant FAB */}
      <button
        type="button"
        onClick={() => setVoiceOpen(true)}
        aria-label="Tasker AI"
        className="fixed right-5 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 hidden h-14 w-14 touch-manipulation select-none place-items-center rounded-full border border-line-strong bg-[#ffffff] text-[#23212b] shadow-[0_12px_28px_rgba(35,33,43,0.18)] transition hover:-translate-y-0.5 active:scale-95 md:grid"
      >
        <Sparkles size={23} />
      </button>

      {/* Native Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-sheet/96 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="mx-auto grid max-w-[460px] grid-cols-5 items-center">
          {(["board", "day"] as ViewId[]).map((vid) => {
            const n = NAV.find((x) => x.id === vid)!;
            const active = view === vid;
            return (
              <button
                key={vid}
                type="button"
                onClick={() => switchView(vid)}
                className={`relative flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[10.5px] font-semibold transition active:scale-95 ${
                  active ? "text-lilac-deep" : "text-ink-3"
                }`}
              >
                <span className="relative grid place-items-center">
                  {n.icon}
                  {n.count ? (
                    <span className="absolute -right-2.5 -top-1.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-peach-deep px-1 text-[9px] font-bold text-white tabular">
                      {n.count}
                    </span>
                  ) : null}
                </span>
                <span className="max-w-[68px] truncate">{n.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setVoiceOpen(true)}
            aria-label="Tasker AI"
            className="mx-auto -mt-5 grid h-13 w-13 touch-manipulation select-none place-items-center rounded-full border border-line-strong bg-[#ffffff] text-[#23212b] shadow-[0_10px_24px_rgba(35,33,43,0.2)] ring-4 ring-sheet transition active:scale-95"
          >
            <Sparkles size={21} />
          </button>
          {(["alarms", "team"] as ViewId[]).map((vid) => {
            const n = NAV.find((x) => x.id === vid)!;
            if (n.ownerOnly && co.role !== "owner") {
              return <span key={vid} />;
            }
            const active = view === vid;
            return (
              <button
                key={vid}
                type="button"
                onClick={() => switchView(vid)}
                className={`relative flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[10.5px] font-semibold transition active:scale-95 ${
                  active ? "text-lilac-deep" : "text-ink-3"
                }`}
              >
                <span className="relative grid place-items-center">
                  {n.icon}
                  {n.count ? (
                    <span className="absolute -right-2.5 -top-1.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-peach-deep px-1 text-[9px] font-bold text-white tabular">
                      {n.count}
                    </span>
                  ) : null}
                </span>
                <span className="max-w-[68px] truncate">{n.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <LeylaVoiceModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        members={members}
        meId={me.id}
        lang={lang}
        onCreated={() => { if (co) loadAll(co.id); }}
      />

      <Modal
        open={profileOpen}
        onOpenChange={setProfileOpen}
        title={L.editProfile}
        maxWidthClass="max-w-[440px]"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const updated = await api<ApiUser>("PATCH", "/me", {
              full_name: profName.trim() || me.full_name,
              language: profLang,
            });
            setMe(updated);
            changeLang((profLang as LangCode) || "az");
            setMyPfp(profPfp);
            if (profPfp) localStorage.setItem(`jarwis_pfp_${me.id}`, profPfp);
            else localStorage.removeItem(`jarwis_pfp_${me.id}`);
            setProfileOpen(false);
            if (co) await loadAll(co.id);
          }}
          className="flex flex-col gap-4"
        >
              <div className="flex items-center gap-3.5 rounded-2xl border border-line bg-canvas/70 p-3.5">
                {profPfp ? (
                  <img src={profPfp} alt={profName || me.full_name} className="h-14 w-14 shrink-0 rounded-full border-2 border-white object-cover shadow-sm" />
                ) : (
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-lilac font-display text-[20px] font-bold text-lilac-ink">
                    {(profName || me.full_name).slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-display text-[16px] font-bold text-ink">{profName || me.full_name}</span>
                    <span className="shrink-0 rounded-full bg-lilac px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lilac-ink">
                      {co.role}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[12.5px] text-ink-3 tabular">{me.phone} · {co.name}</div>
                </div>
              </div>

              <div>
                <div className="mb-2 text-[11.5px] font-bold uppercase tracking-wider text-ink-3">{L.avatarPack}</div>
                <div className="grid grid-cols-4 gap-2.5">
                  {AVATAR_PACK.map((av) => {
                    const on = profPfp === av.src;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setProfPfp(on ? "" : av.src)}
                        className={`relative grid aspect-square place-items-center rounded-2xl border transition ${
                          on ? "border-lilac-deep bg-lilac/35 ring-2 ring-lilac-deep/50" : "border-line bg-white hover:bg-canvas"
                        }`}
                      >
                        <img src={av.src} alt={av.label} className="h-11 w-11 rounded-full object-cover" />
                        {on && (
                          <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-lilac-deep text-white">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                {L.fullName}
                <input
                  required
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[14.5px] font-semibold text-ink outline-none focus:border-lilac-deep"
                />
              </label>

              <div className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                <div className="mb-1.5">{L.language}</div>
                <SelectMenu
                  value={profLang}
                  onChange={setProfLang}
                  options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                />
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-line bg-canvas/60 px-3.5 py-2.5">
                <span className="text-[12.5px] font-semibold text-ink-2">
                  {theme === "dark" ? L.darkMode : L.lightMode}
                </span>
                <ThemeToggle theme={theme} onToggle={toggleTheme} lightLabel={L.lightMode} darkLabel={L.darkMode} />
              </div>

              <div className="mt-1 flex items-center justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => { setProfileOpen(false); setToken(""); setMe(null); setCo(null); }}
                  className="mr-auto inline-flex items-center gap-1.5 rounded-xl border border-rose/60 bg-rose/25 px-3 py-2 text-[12.5px] font-semibold text-rose-ink hover:bg-rose/40"
                >
                  <LogOut size={14} />
                  {L.logout}
                </button>
                <button type="button" onClick={() => setProfileOpen(false)} className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold text-ink-2">
                  {L.close}
                </button>
                <button type="submit" className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white">
                  {L.save}
                </button>
              </div>
        </form>
      </Modal>
      {/* Quick Add Member / Branch Modal */}
      <QuickTaskModal
        open={Boolean(quickCreateStatus)}
        defaultStatus={quickCreateStatus || "todo"}
        projectId={defaultProjectId || tasks[0]?.project_id || ""}
        members={members}
        meId={me.id}
        tasks={tasks}
        onClose={() => setQuickCreateStatus(null)}
        onCreated={async () => {
          if (co) await loadAll(co.id);
        }}
      />
      <TaskDetailModal
        task={editTask}
        members={members}
        meId={me.id}
        canManageAssignees={co.role !== "employee"}
        onClose={() => setEditTask(null)}
        onChanged={async () => {
          if (co) await loadAll(co.id);
        }}
      />
      <CommandPaletteModal
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        tasks={tasks}
        isOwner={co.role === "owner"}
        theme={theme}
        focusRun={focusRun}
        onNavigate={switchView}
        onSelectTask={(t) => setEditTask(t)}
        onNewTask={() => setQuickCreateStatus("todo")}
        onOpenVoice={() => setVoiceOpen(true)}
        onToggleFocus={() => setFocusRun((r) => !r)}
        onToggleTheme={toggleTheme}
        onExportCsv={exportCsv}
      />
      <Modal
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        title={L.shortcuts}
        maxWidthClass="max-w-[380px]"
      >
        <div className="flex flex-col gap-2 text-[13.5px]">
          {[
            ["N", "Yeni tapşırıq və alarm"],
            ["⌘K / Ctrl+K", "Əmr paneli (Command Palette)"],
            ["V", L.voiceTitle],
            ["T", `${L.darkMode} / ${L.lightMode}`],
            ["?", L.shortcuts],
            ["Esc", L.close],
          ].map(([k, desc]) => (
            <div key={k} className="flex items-center justify-between rounded-xl border border-line bg-canvas/60 px-3 py-2">
              <span className="text-ink-2">{desc}</span>
              <kbd className="rounded-lg border border-line-strong bg-white px-2 py-0.5 text-[11.5px] font-bold text-ink">{k}</kbd>
            </div>
          ))}
        </div>
      </Modal>
      <Modal
        open={Boolean(addMode)}
        onOpenChange={(o) => { if (!o) setAddMode(null); }}
        title={addMode === "branch" ? "Yeni komanda" : "Yeni işçi"}
        maxWidthClass="max-w-[400px]"
      >
        <form onSubmit={submitQuickAdd} className="flex flex-col gap-3">
              <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                {addMode === "branch" ? "Komanda adı" : L.fullName}
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={addMode === "branch" ? "Mərkəz komanda" : "Rəşad Əliyev"}
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2 text-[14px] font-normal normal-case tracking-normal text-ink outline-none focus:border-lilac-deep"
                />
              </label>
              {addMode === "member" && (
                <>
                  <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                    Telefon
                    <input
                      required
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="+994501234567"
                      className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2 text-[14px] font-normal normal-case tracking-normal text-ink outline-none focus:border-lilac-deep"
                    />
                  </label>
                  <div className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                    <div className="mb-1.5">Rol</div>
                    <SelectMenu
                      value={newRole}
                      onChange={(v) => setNewRole(v as "employee" | "manager" | "owner")}
                      options={[
                        { value: "employee", label: "İşçi" },
                        ...(co.role === "owner"
                          ? [
                              { value: "manager", label: "Menecer" },
                              { value: "owner", label: "Admin / Sahib" },
                            ]
                          : []),
                      ]}
                    />
                  </div>
                  <div className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                    <div className="mb-1.5">Komanda</div>
                    <SelectMenu
                      value={newBranchId}
                      onChange={setNewBranchId}
                      options={[{ value: "", label: "—" }, ...branches.map((b) => ({ value: b.id, label: b.name }))]}
                    />
                  </div>
                </>
              )}
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setAddMode(null)} className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold">
                  Ləğv et
                </button>
                <button type="submit" className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white">
                  Əlavə et
                </button>
              </div>
        </form>
      </Modal>
    </div>
  );
}
