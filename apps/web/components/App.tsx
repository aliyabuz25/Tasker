"use client";

import { InviteDialog, InviteWelcome, useInviteToken } from "@/components/InviteScreens";
import { UpdateNotice } from "@/components/UpdateNotice";
import { dateText, fold, setUiLang, ui, uiMonth } from "@/lib/ui";
import { io, type Socket } from "socket.io-client";
import { barStyle, isNative, listenToPhone, nativeToken, saveWidget, scheduleReminders, siteOrigin } from "@/lib/native";
import {
  BarChart3,
  BellRing,
  CalendarRange,
  Check,
  Inbox,
  KanbanSquare,
  LayoutGrid,
  LogOut,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  MessageCircle,
  ChartGantt,
  Trash2,
  UserPlus,
  Target,
  Users,
  X,
} from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { CommandPaletteModal } from "@/components/CommandPaletteModal";
import { LeylaSettings } from "@/components/LeylaSettings";
import { needsWhatsApp, WhatsAppStep } from "@/components/WhatsAppStep";
import { LeylaVoiceModal } from "@/components/LeylaVoiceModal";
import { QuickTaskModal } from "@/components/QuickTaskModal";
import { TaskDetailModal } from "@/components/TaskDetailModal";
import { FocusTimer } from "@/components/FocusTimer";
import { useFocusTimer } from "@/lib/focus";
import { addDays, colorOf, dayKey, dueText, foldSeries, isLate, isOpen, mondayOf } from "@/lib/tasks";
import { AlarmCenter, tellAlarms } from "@/components/AlarmCenter";
import { PushCard } from "@/components/PushCard";
import { samplePrompt } from "@/components/TourDemo";
import { Tour } from "@/components/Tour";
import { PushGate } from "@/components/PushGate";
import { disablePush } from "@/lib/push";
import { AuthField, AuthShell, AuthStep } from "@/components/AuthScreen";
import { JoinRequests } from "@/components/JoinRequests";
import { NoCompany, SignIn } from "@/components/SignIn";
import { PhoneField } from "@/components/ui/PhoneField";
import { Modal } from "@/components/ui/Modal";
import { SelectMenu } from "@/components/ui/SelectMenu";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Backdrop, Sidebar } from "@/components/Sidebar";
import { BounceText } from "@/components/motion";
import { BlobTabs } from "@/components/ui/BlobTabs";
import { InkButton, Segmented, Switch } from "@/components/ui/Controls";
import { OnlineDot, PeopleStack } from "@/components/ui/Stats";
import { Board } from "@/components/views/Board";
import { Timeline } from "@/components/views/Timeline";
import { Celebrate, type Finished } from "@/components/Celebrate";
import { forgetTranslations, setTranslate, translateOn, useTranslated } from "@/lib/translate";
import { AlarmsHub } from "@/components/views/AlarmsHub";
import { ProgramsView } from "@/components/views/ProgramsView";
import { AnalyticsView } from "@/components/views/AnalyticsView";
import { EisenhowerMatrix } from "@/components/views/EisenhowerMatrix";
import { SmartInbox } from "@/components/views/SmartInbox";
import { StructuredTimeline } from "@/components/views/StructuredTimeline";
import { TONE, type BoardFilter, type ColumnId, type Task as KanboTask, type Tone } from "@/lib/data";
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

type ViewId = "board" | "timeline" | "inbox" | "day" | "alarms" | "matrix" | "analytics" | "programs" | "team" | "ai";

const fmtDate = (iso: string | null) => {
  if (!iso) return ui("Tarixsiz");
  const d = new Date(new Date(iso).getTime() + 4 * 3600e3);
  return `${d.getUTCDate()} ${uiMonth(d)}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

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


const TEAM_TONES: Tone[] = ["mint", "sky", "lilac", "butter", "rose"];

export default function App() {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<ApiUser | null>(null);
  const [co, setCo] = useState<ApiCompany | null>(null);
  const [branches, setBranches] = useState<ApiBranch[]>([]);
  const [members, setMembers] = useState<ApiMember[]>([]);
  const [tasks, setTasks] = useState<ApiTask[]>([]);
  const [toastErr, setToastErr] = useState("");
  const [finished, setFinished] = useState<Finished | null>(null);
  useEffect(() => { if (!finished) return; const h = setTimeout(() => setFinished(null), 6000); return () => clearTimeout(h); }, [finished]);
  const [notice, setNotice] = useState<{ title: string; body: string } | null>(null);
  const [removing, setRemoving] = useState<ApiMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [inviting, setInviting] = useState<ApiMember | null>(null);
  const inviteToken = useInviteToken();
  const loadRef = useRef<() => void>(() => {});
  const [defaultProjectId, setDefaultProjectId] = useState("");
  const [quickCreateStatus, setQuickCreateStatus] = useState<ApiTask["status"] | null>(null);
  const [programTick, setProgramTick] = useState(0);
  const [online, setOnline] = useState<Set<string> | null>(null);   // null: no live connection, so nobody can tell
  const socketRef = useRef<Socket | null>(null);
  const [remindersCount, setRemindersCount] = useState(0);

  const [view, setView] = useState<ViewId>("board");
  const [branchFilter, setBranchFilter] = useState<string | null>(null);
  const [boardFilter, setBoardFilter] = useState<BoardFilter>("All");
  const [hops, setHops] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [lang, setLang] = useState<LangCode>("az");
  setUiLang(lang);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const focusTimer = useFocusTimer();
  /** the day (and hour) a new task is made for, when it is added from the plan */
  const [quickWhen, setQuickWhen] = useState("");

  useEffect(() => {
    setLang(getSavedLang("az"));
  }, []);

  // the browser needs this for correct capital letters (i → İ) and for reading aloud
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const changeLang = useCallback((code: LangCode) => {
    setLang(code);
    saveLang(code);
    if (getToken()) api("PATCH", "/me", { language: code }).catch(() => {});   // reminders on WhatsApp come in this language
  }, []);

  useEffect(() => {
    try {
      if (localStorage.getItem("jarwis_theme") === "dark") setTheme("dark");
    } catch {}
  }, []);
  // sign-in and registration are always light; the chosen theme belongs to the app itself
  useEffect(() => {
    if (ready) document.documentElement.dataset.theme = me ? theme : "light";
  }, [ready, me, theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      if (getToken()) document.documentElement.dataset.theme = next;   // at once, inside the reveal animation
      try { localStorage.setItem("jarwis_theme", next); } catch {}
      return next;
    });
  }, []);

  // Auth / Setup / Company states
  const [needsSetup, setNeedsSetup] = useState(false);
  const [talk, setTalk] = useState(false);   // the chat opens listening
  const [starter, setStarter] = useState("");   // already in the box when the chat opens
  const [touring, setTouring] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const [waStep, setWaStep] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [authErr, setAuthErr] = useState("");
  const [joinTick, setJoinTick] = useState(0);   // somebody asked to join: read the list again

  // Add member / branch quick modal
  const [addMode, setAddMode] = useState<null | "member" | "branch">(null);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState<"employee" | "manager" | "owner">("employee");
  const [newBranchId, setNewBranchId] = useState("");

  // Edit / Delete task modal
  const [editTask, setEditTask] = useState<ApiTask | null>(null);

  // Profile edit + PFP pack modal
  const [moreOpen, setMoreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profName, setProfName] = useState("");
  const [profLang, setProfLang] = useState("az");
  const [profPfp, setProfPfp] = useState("");
  const [profTr, setProfTr] = useState(true);
  const [myPfp, setMyPfp] = useState("");

  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const showErr = useCallback((e: any) => {
    setToastErr(e?.message || ui("Xəta baş verdi"));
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
    setRemindersCount(Array.isArray(rems) ? new Set(rems.map((r) => r.series || r.id)).size : 0);
    if (Array.isArray(rems)) scheduleReminders(rems, { done: ui("Tamamlandı"), later: ui("10 dəq sonra"), ping: ui("Xatırlatma"), more: ui("Növbəti xatırlatmalar üçün Tasker-i açın") }).catch(() => {});
    saveWidget({ tasks: t.filter((x) => ["todo", "in_progress", "review"].includes(x.status)).map((x) => ({ id: x.id, title: x.title, icon: x.icon, due_at: x.due_at, all_day: x.all_day, urgent: x.priority === "urgent" })),
      done: t.filter((x) => x.status === "done" && x.completed_at).map((x) => x.completed_at).slice(-200),
      // names for the calendar in the widget: the phone's own language may be another one
      months: Array.from({ length: 12 }, (_, i) => dateText({ month: "long" }, new Date(2026, i, 15))),
      week: Array.from({ length: 7 }, (_, i) => dateText({ weekday: "short" }, new Date(2026, 5, 1 + i))),
      text: { today: ui("Bu gün"), none: ui("Bu gündə iş yoxdur"), late: ui("Gecikir"), next: ui("Növbəti"), free: ui("Bu gün iş qalmayıb"), ask: ui("Tasker AI-yə yaz"), speak: ui("Danış"), all_day: ui("Bütün gün"), sign_in: ui("Tasker-i açıb daxil olun") } });
    if (Array.isArray(pr) && pr[0]?.id) setDefaultProjectId(pr[0].id);
    else if (t[0]?.project_id) setDefaultProjectId(t[0].project_id);
  }, []);

  const boot = useCallback(async () => {
    try {
      const st = await api<{ needs_setup: boolean; skip?: boolean }>("GET", "/auth/setup-status").catch(() => ({ needs_setup: false, skip: false }));
      setNeedsSetup(Boolean(st.needs_setup));
      setCanSkip(Boolean(st.skip));
    } catch {}
    if (!getToken()) { const kept = await nativeToken(); if (kept) setToken(kept); }
    if (!getToken()) {
      setReady(true);
      return;
    }
    try {
      const r = await api<{ guest: boolean; user: ApiUser; companies: ApiCompany[] }>("GET", "/me");
      const askWa = !r.guest && await needsWhatsApp(r.companies[0]?.role);
      setWaStep(askWa);
      setMe(r.user);
      // the choice on this device wins; a new device starts with the language of the profile
      const chosen = localStorage.getItem("jarwis_lang");
      if (!chosen && r.user.language) setLang(getSavedLang(r.user.language));
      else if (chosen && chosen !== r.user.language) api("PATCH", "/me", { language: chosen }).catch(() => {});
      const savedPfp = typeof window !== "undefined" ? localStorage.getItem(`jarwis_pfp_${r.user.id}`) || "" : "";
      setMyPfp(savedPfp);
      const c = r.companies[0] || null;
      setCo(c);
      if (c) await loadAll(c.id);
      if (c && !r.user.tour_seen) { setView("board"); setTouring(true); }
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
    const token = getToken();
    if (!token) return;
    const base = siteOrigin();
    const socket = io(base, {
      auth: { token },
      transports: ["websocket", "polling"],
    });
    socket.on("alarm", (a) => {
      tellAlarms("ring", a);
      setTimeout(() => loadRef.current(), 1500);   // it is delivered now: update the counter and the lists
    });
    socket.on("alarm-off", (x) => tellAlarms("off", x));
    const here = () => { if (socket.connected) socket.emit("here", !document.hidden); };
    socket.on("connect", () => {
      tellAlarms("sync");   // what rang while there was no connection
      here();
      socket.emit("online");
    });
    socket.on("disconnect", () => setOnline(null));
    socket.on("online", (ids: string[]) => setOnline(new Set(ids)));
    socket.on("presence", (p: { id: string; online: boolean }) => setOnline((s) => {
      if (!s || s.has(p.id) === p.online) return s;
      const next = new Set(s);
      if (p.online) next.add(p.id); else next.delete(p.id);
      return next;
    }));
    document.addEventListener("visibilitychange", here);
    socketRef.current = socket;
    // someone gave me a task: show it at once, without a page refresh
    socket.on("assigned", (n: { title?: string; body?: string }) => {
      setNotice({ title: n?.title || "", body: n?.body || "" });
      loadRef.current();
      if ("Notification" in window && Notification.permission === "granted" && document.hidden) {
        try {
          new Notification(n?.title || "Tasker", { body: n?.body });
        } catch {}
      }
    });
    socket.on("programs", (n: { title?: string; by?: string }) => {
      if (n?.title) setNotice({ title: `${ui("Yeni proqram")}: ${n.title}`, body: n.by || "" });
      setProgramTick((x) => x + 1);
      loadRef.current();   // the alarms of a changed program are other ones now
    });
    socket.on("join", (n: { full_name?: string }) => {
      setNotice({ title: ui("Qoşulma müraciəti"), body: n?.full_name || "" });
      setJoinTick((x) => x + 1);
    });
    return () => {
      document.removeEventListener("visibilitychange", here);
      socketRef.current = null;
      socket.disconnect();
      setOnline(null);
    };
  }, [me]);
  const memberIds = members.map((m) => m.id).join();
  useEffect(() => { if (socketRef.current?.connected) socketRef.current.emit("online"); }, [memberIds]);
  const onlineCount = online && members.length > 1 ? members.filter((m) => online.has(m.id)).length : 0;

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

  useEffect(() => { barStyle(theme === "dark"); }, [theme]);
  // the phone app: links from widgets, the back button, buttons on a reminder
  const phoneRef = useRef({ link: (_: string, __: string) => {} });
  phoneRef.current.link = (what, id) => {
    if (what === "voice" || what === "chat") { setTalk(what === "voice"); setVoiceOpen(true); }
    else if (what === "new") setQuickCreateStatus("todo");
    else if (what === "day" || what === "alarms" || what === "board") switchView(what);
    else if (what === "task") { const t = tasks.find((x) => x.id === id); if (t) setEditTask(t); }
  };
  const signedInId = me?.id;
  useEffect(() => {
    if (!signedInId || !isNative()) return;
    return listenToPhone({
      onLink: (what, id) => phoneRef.current.link(what, id),
      onBack: () => { if (!document.querySelector("[role=dialog]")) return false; document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return true; },
      onReturn: () => loadRef.current(),
      onRing: (action, ring, taskId) => {
        const again = (left: number): Promise<unknown> => api("POST", `/reminders/${ring}/answer`, action === "later" ? { action: "snooze", minutes: 10 } : { action: action === "done" ? "done" : "ok" })
          .catch((e) => (left ? new Promise((r) => setTimeout(r, 2000)).then(() => again(left - 1)) : showErr(e)));   // the server marks it as rung a moment later
        void again(4).then(() => loadRef.current());
        if (action === "tap" && taskId) phoneRef.current.link("task", taskId);
      },
    });
  }, [signedInId, showErr]);

  const switchView = (v: ViewId) => {
    setView(v);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    window.scrollTo(0, 0);
  };

  async function signedIn(owner: boolean) {
    if (owner) {
      changeLang(lang);   // the app opens in the language of the sign-up screen
      setWaStep(true);
    }
    await boot();
  }
  const signOut = async () => { await disablePush().catch(() => {}); forgetTranslations(); setToken(""); setMe(null); setCo(null); };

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

  async function setStatus(id: string, status: string) {
    const was = tasks.find((t) => t.id === id);
    try {
      await api("PATCH", `/tasks/${id}`, { status });
      if (status === "done" && was && was.status !== "done") setFinished({ key: Date.now(), id, title: inMine(was.title), from: was.status });
      if (co) await loadAll(co.id);
    } catch (err) {
      showErr(err);
    }
  }
  const advanceTask = (t: ApiTask, nextStatus: string) => setStatus(t.id, nextStatus);

  async function submitQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!co || saving) return;
    setSaving(true);
    let added: ApiMember | null = null;
    try {
      if (addMode === "branch") {
        await api("POST", `/companies/${co.id}/branches`, { name: newName });
      } else if (addMode === "member") {
        added = await api<ApiMember>("POST", `/companies/${co.id}/members`, {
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
      setNewBranchId("");
      setToastErr("");
      if (added && added.id !== me?.id) setInviting(added);
      await loadAll(co.id);
    } catch (err) {
      showErr(err);
    } finally {
      setSaving(false);
    }
  }

  loadRef.current = () => {
    if (co) loadAll(co.id).catch(() => {});
  };

  const byOnline = useMemo(() => [...members].sort((a, b) => Number(online?.has(b.id) || 0) - Number(online?.has(a.id) || 0)), [members, online]);
  const memberBranchMap = useMemo(() => new Map(members.map((m) => [m.id, m.branch_id])), [members]);

  // the lists show what people wrote in the reader's language; the edit window gets the task as it was written
  const inMine = useTranslated(tasks.map((t) => t.title), lang);
  const shownTasks = useMemo(() => tasks.map((t) => { const title = inMine(t.title); return title === t.title ? t : { ...t, title }; }), [tasks, inMine]);
  const openTask = (id: string) => { const t = tasks.find((x) => x.id === id); if (t) setEditTask(t); };

  const find = useDeferredValue(search);   // the field stays quick, the lists follow
  // the chosen team's work: every number on the page is counted from it
  const teamTasks = useMemo(
    () => shownTasks.filter((t) => t.status !== "cancelled" && (!branchFilter || t.assignees.some((a) => memberBranchMap.get(a.user_id) === branchFilter))),
    [shownTasks, branchFilter, memberBranchMap],
  );
  // the lists also follow the search; the numbers do not
  const filteredTasks = useMemo(() => {
    const q = fold(find.trim());
    if (!q) return teamTasks;
    const written = new Map(tasks.map((t) => [t.id, t.title]));
    return teamTasks.filter((t) => fold(t.title).includes(q) || fold(written.get(t.id) || "").includes(q));
  }, [tasks, teamTasks, find]);

  // a repeating task is one line everywhere but in the day plan
  const foldedTasks = useMemo(() => foldSeries(filteredTasks), [filteredTasks]);
  const teamFolded = useMemo(() => foldSeries(teamTasks), [teamTasks]);

  const visibleBoardTasks = useMemo(() => {
    return foldedTasks.filter((t) => {
      if (boardFilter === "Mine" && me) return t.assignees.some((a) => a.user_id === me.id);
      if ((boardFilter as string) === "Urgent") return t.priority === "urgent";
      return true;
    });
  }, [foldedTasks, boardFilter, me]);

  const kanboTasks = useMemo<KanboTask[]>(() => {
    const statusToCol: Record<string, ColumnId> = { todo: "backlog", in_progress: "progress", review: "review", done: "done" };
    return visibleBoardTasks.map((t) => ({
      id: t.id,
      key: `TSK-${t.no}`,
      column: statusToCol[t.status] || "backlog",
      title: t.title,
      tags: [],
      priority: t.priority === "urgent" ? "urgent" : t.priority === "high" ? "high" : undefined,
      icon: t.icon || undefined,
      color: t.color ? colorOf(t) : undefined,
      repeats: Boolean(t.rule),
      due: dueText(t),
      dueTone: isLate(t) ? "late" : t.due_at && dayKey(t.due_at) === dayKey() ? "today" : undefined,
      labels: branches.filter((b) => t.assignees.some((a) => memberBranchMap.get(a.user_id) === b.id)).slice(0, 2).map((b) => ({ text: b.name, tone: TEAM_TONES[branches.indexOf(b) % TEAM_TONES.length] })),
      assignees: [],
      people: t.assignees.map((a) => a.name),
      comments: t.comment_count || 0,
      attachments: 0,
      checklist: [t.sub_done || 0, t.sub_total || 0] as [number, number],
      estimate: t.duration_min ? ui(`${t.duration_min} dəq`) : undefined,
    }));
  }, [visibleBoardTasks, lang, branches, memberBranchMap]);

  const hop = (id: string, status?: string) => {
    const t = tasks.find((x) => x.id === id);
    if (!t || !status || t.status === status) return;
    setHops((h) => ({ ...h, [id]: (h[id] || 0) + 1 }));
    setStatus(id, status);
  };
  const handleKanboDrop = (id: string, col: ColumnId) => hop(id, { backlog: "todo", progress: "in_progress", review: "review", done: "done" }[col]);
  const handleKanboAdvance = (id: string) => hop(id, ({ todo: "in_progress", in_progress: "review", review: "done", done: "todo" } as Record<string, string>)[tasks.find((x) => x.id === id)?.status || ""]);

  const doneCount = teamFolded.filter((t) => t.status === "done").length;
  const openCount = teamFolded.length - doneCount;
  const lateCount = teamFolded.filter((t) => t.due_at && t.status !== "done" && new Date(t.due_at) < new Date()).length;

  if (!ready) return null;

  // Cardless Full-Screen Login / First-run Admin Setup screen
  if (inviteToken) return <InviteWelcome token={inviteToken} currentName={me?.full_name} />;

  if (!me) return <SignIn lang={lang} onLang={changeLang} needsSetup={needsSetup} canSkip={canSkip} onIn={signedIn} />;

  if (!co && !needsSetup) return <NoCompany lang={lang} onLang={changeLang} me={me} onLeave={signOut} />;

  // Company setup screen
  if (!co) {
    return (
      <AuthShell lang={lang} onLang={changeLang}>
        <AuthStep title={ui("Şirkətinizin adı nədir?")} error={authErr} action={ui("Yarat")} ready={Boolean(companyName.trim())} onSubmit={createCompany}>
          <AuthField label={ui("Şirkət adı")} autoFocus autoComplete="organization" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
        </AuthStep>
      </AuthShell>
    );
  }

  if (waStep) return <WhatsAppStep lang={lang} onLang={changeLang} onDone={() => setWaStep(false)} />;

  const L = tMemory(lang);

  const exportCsv = () => {
    const rows = [
      ["Title", ui("Status"), "Priority", "Due", "Assignees"],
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

  const inboxCount = teamFolded.filter((t) => t.status !== "done" && (!t.due_at || new Date(t.due_at) < new Date())).length;

  const ALL_NAV: { id: ViewId; label: string; icon: React.ReactNode; count?: number; ownerOnly?: boolean }[] = [
    { id: "board", label: L.board, icon: <KanbanSquare size={16} />, count: openCount },
    { id: "timeline", label: ui("Zaman xətti"), icon: <ChartGantt size={16} /> },
    { id: "day", label: L.day, icon: <CalendarRange size={16} /> },
    { id: "alarms", label: L.alarms, icon: <BellRing size={16} />, count: remindersCount || undefined },
    { id: "programs", label: ui("Proqramlar"), icon: <Target size={16} /> },
    { id: "inbox", label: L.inbox, icon: <Inbox size={16} />, count: inboxCount || undefined },
    { id: "matrix", label: L.matrix, icon: <LayoutGrid size={16} /> },
    { id: "analytics", label: L.analytics, icon: <BarChart3 size={16} /> },
    { id: "team", label: L.team, icon: <Users size={16} /> },
    { id: "ai", label: L.ai, icon: <Settings size={16} />, ownerOnly: true },
  ];
  const NAV = ALL_NAV.filter((n) => !n.ownerOnly || co.role === "owner");
  const pageWidth = ["board", "timeline", "matrix", "team", "analytics"].includes(view) ? "max-w-[1600px]" : "max-w-[900px]";
  const openProfile = () => {
    setProfName(me.full_name);
    setProfLang(lang);
    setProfPfp(myPfp);
    setProfTr(translateOn());
    setProfileOpen(true);
  };

  const today = dayKey(), monday = mondayOf(today);
  const tally = (list: ApiTask[]) => ({ done: list.filter((t) => t.status === "done").length, total: list.length });
  const alive = shownTasks.filter((t) => t.status !== "cancelled");
  const mineToday = tally(alive.filter((t) => t.due_at && dayKey(t.due_at) === today && t.assignees.some((a) => a.user_id === me.id)));
  const week = tally(teamTasks.filter((t) => t.due_at && dayKey(t.due_at) >= monday && dayKey(t.due_at) <= addDays(monday, 6)));
  const nextTasks = teamFolded.filter((t) => isOpen(t) && t.due_at && !isLate(t)).sort((a, b) => +new Date(a.due_at!) - +new Date(b.due_at!)).slice(0, 3);
  const everything = foldSeries(alive);
  const teams = [
    { id: null as string | null, name: L.allBranches, tone: "peach" as Tone, ...tally(everything) },
    ...branches.map((b, i) => ({ id: b.id as string | null, name: b.name, tone: TEAM_TONES[i % TEAM_TONES.length], ...tally(everything.filter((t) => t.assignees.some((a) => memberBranchMap.get(a.user_id) === b.id))) })),
  ];
  const team = teams.find((b) => b.id === branchFilter) || teams[0];
  const TABS: ViewId[] = ["board", "timeline", "day", "alarms", "team", "inbox"];
  const here = NAV.find((n) => n.id === view)!;
  // on a tab the title says whose work this is; the other pages have no tab, so there it is the page's own name
  const title = TABS.includes(view) ? (branchFilter ? team.name : co.name) : here.label;
  const canInvite = co.role !== "employee";
  const roleName = ui(co.role === "owner" ? "Admin / Sahib" : co.role === "manager" ? "Menecer" : "İşçi");
  const pickTeam = (id: string | null) => setBranchFilter(id);
  const searchFor = (v: string) => { setSearch(v); if (view !== "board") switchView("board"); };
  const photo = (size: string) => (
    <span className={`grid ${size} place-items-center overflow-hidden rounded-full bg-peach text-[13px] font-bold text-peach-ink ring-2 ring-white`}>
      {myPfp ? <img src={myPfp} alt="" className="h-full w-full object-cover" /> : me.full_name.slice(0, 1).toUpperCase()}
    </span>
  );

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-canvas text-ink md:h-screen md:flex-row md:overflow-hidden">
      <Backdrop />
      <Sidebar
        company={co.name}
        search={search}
        onSearch={searchFor}
        searchRef={searchRef}
        searchLabel={L.search}
        closeLabel={L.close}
        onCommand={() => setCmdOpen(true)}
        links={[
          { id: "chat", label: "Tasker AI", icon: <MessageCircle size={16} />, on: false, go: () => setVoiceOpen(true) },
          ...NAV.filter((n) => !TABS.includes(n.id)).map((n) => ({ id: n.id, label: n.label, icon: n.icon, count: n.count, on: view === n.id, go: () => switchView(n.id) })),
        ]}
        teamsLabel={L.branches}
        teams={teams}
        team={branchFilter}
        onTeam={pickTeam}
        onAddTeam={canInvite ? () => setAddMode("branch") : undefined}
        addTeamLabel={L.addBranch}
        today={mineToday}
        onToday={() => switchView("day")}
        me={{ name: me.full_name, role: roleName, photo: myPfp }}
        onProfile={openProfile}
        profileLabel={L.editProfile}
      />

      {/* Mobile: brand, search, profile and the teams */}
      <div className="relative z-10 px-4 pb-3 pt-3 md:hidden">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-[20px] font-bold tracking-[-0.02em]">Tasker</span>
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink-2">{co.name}</span>
          <button type="button" onClick={() => setMobileSearchOpen((o) => !o)} aria-label={L.search} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/60 text-ink-2">
            {mobileSearchOpen ? <X size={18} /> : <Search size={18} />}
          </button>
          <button type="button" onClick={openProfile} aria-label={L.editProfile} className="shrink-0">{photo("h-9 w-9")}</button>
        </div>
        {mobileSearchOpen && (
          <label className="mt-3 flex h-11 items-center gap-2 rounded-2xl border border-white/70 bg-white/80 px-3 text-[16px] text-ink-3">
            <Search size={15} />
            <input autoFocus value={search} onChange={(e) => searchFor(e.target.value)} placeholder={L.search} className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3" />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label={L.close} className="grid h-6 w-6 place-items-center rounded-lg text-ink-3">
                <X size={14} />
              </button>
            )}
          </label>
        )}
        {branches.length > 0 && (
          <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
            {teams.map((b) => (
              <button key={b.id || "all"} type="button" onClick={() => pickTeam(b.id)} aria-pressed={b.id === branchFilter} className={`flex h-9 shrink-0 items-center gap-2 rounded-full px-3 text-[13px] font-semibold ${b.id === branchFilter ? "clay bg-white text-ink" : "bg-white/50 text-ink-2"}`}>
                <span className={`h-2.5 w-2.5 rounded-full ${TONE[b.tone].dot}`} />
                {b.name}
                <span className="font-medium text-ink-3 tabular">{Math.round((b.done / Math.max(1, b.total)) * 100)}%</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <main className="relative z-10 flex min-w-0 flex-1 flex-col md:h-full md:py-3 md:pr-3">
        <div className="sheet flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[28px] border border-white/90 md:rounded-[30px]">
          <PushGate wait={touring || voiceOpen} />
          {/* whose work this is, and how it stands */}
          <header className="flex items-center gap-4 px-4 pt-4 md:px-7 md:pt-[18px]">
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <span className={`grid h-[46px] w-[46px] shrink-0 -rotate-6 place-items-center rounded-[16px] border-2 border-ink text-ink shadow-[3px_3px_0_var(--color-ink)] md:h-[50px] md:w-[50px] [&_svg]:h-5 [&_svg]:w-5 ${TONE[team.tone].chip}`}>
                {here.icon}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-x-1.5 whitespace-nowrap text-[12.5px] font-medium text-ink-3">
                  <span className="hidden font-semibold text-ink-2 sm:inline">{dateText({ weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Baku" }, new Date())}</span>
                  <span className="font-semibold text-ink-2 sm:hidden">{ui(`${openCount} açıq`)}</span>
                  {onlineCount > 0 && (
                    <button type="button" onClick={() => switchView("team")} className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-mint px-2 py-px text-[11px] font-semibold text-mint-ink tabular">
                      <OnlineDot size={6} />{ui(`${onlineCount} onlayn`)}
                    </button>
                  )}
                  {lateCount > 0 && <span className="ml-1 rounded-full bg-rose px-2 py-px text-[11px] font-semibold text-rose-ink">{ui(`${lateCount} gecikir`)}</span>}
                </div>
                <h1 className="mt-1 truncate font-display text-[26px] font-bold leading-[1.15] tracking-[-0.025em] md:hidden">{here.label}</h1>
                <BounceText key={title} text={title} className="mt-1 hidden truncate font-display text-[31px] font-bold leading-[1.1] tracking-[-0.025em] md:block" />
              </div>
            </div>

            <div className="hidden shrink-0 items-center gap-2.5 md:flex">
              <button type="button" onClick={() => switchView("team")} aria-label={L.team} className="hidden lg:block">
                <PeopleStack names={byOnline.map((m) => m.full_name)} online={byOnline.map((m) => Boolean(online?.has(m.id)))} max={5} size={32} />
              </button>
              {canInvite && (
                <span data-tour="invite">
                  <InkButton onClick={() => setAddMode("member")}>
                    <UserPlus size={15} strokeWidth={2.4} />
                    {ui("Dəvət et")}
                  </InkButton>
                </span>
              )}
            </div>
          </header>

          {/* tabs, and what the open one can be narrowed to */}
          <div className={`mt-2 items-end gap-3 border-b border-line px-4 md:flex md:px-7 ${view === "board" ? "flex pb-2 md:pb-0" : "hidden"}`}>
            <div className="no-scrollbar -mx-1 hidden min-w-0 flex-1 overflow-x-auto px-1 pb-[3px] md:block">
              <BlobTabs
                label={ui("Bölmələr")}
                tabs={TABS.map((id) => { const n = NAV.find((x) => x.id === id)!; return { id, label: n.label, icon: n.icon, badge: id === "inbox" ? n.count : undefined }; })}
                value={view}
                onChange={switchView}
                introDelay={0.2}
              />
            </div>
            {view === "board" && (
              <div className="shrink-0 md:pb-1.5">
                <Segmented label={L.board} options={["All", "Mine", "Urgent"] as BoardFilter[]} names={{ All: L.all, Mine: L.mine, Urgent: L.urgent } as Partial<Record<BoardFilter, string>>} value={boardFilter} onChange={setBoardFilter} />
              </div>
            )}
            <div data-tour="new" className="hidden shrink-0 pb-1.5 md:block">
              <InkButton onClick={() => setQuickCreateStatus("todo")}>
                <Plus size={15} strokeWidth={2.6} />
                <span className="sr-only xl:not-sr-only">{L.newTask}</span>
              </InkButton>
            </div>
          </div>

          {/* Body */}
          <div ref={bodyRef} className="flex-1 overflow-y-auto px-4 pt-4 pb-28 md:px-7 md:pb-8">
            <div className={`mx-auto ${pageWidth}`}>
            {view === "board" && (
              <Board
                tasks={kanboTasks}
                hops={hops}
                lang={lang}
                onAdvance={handleKanboAdvance}
                onDropTask={handleKanboDrop}
                onSelectTask={(id) => {
                  const found = tasks.find((x) => x.id === id);
                  if (found) setEditTask(found);
                }}
                onAddTask={(col) => setQuickCreateStatus(({ backlog: "todo", progress: "in_progress", review: "review", done: "done" } as Record<ColumnId, ApiTask["status"]>)[col])}
                facts={{ week, next: nextTasks.map((t) => ({ id: t.id, title: t.title, when: dueText(t), icon: t.icon })) }}
                onOpenChat={() => setVoiceOpen(true)}
                onPlan={() => switchView("day")}
              />
            )}

            {view === "timeline" && (
              <Timeline
                tasks={foldedTasks}
                members={members}
                onSelectTask={(t) => openTask(t.id)}
                onShiftDays={async (t, days) => {
                  try {
                    await api("PATCH", `/tasks/${t.id}`, { due_at: new Date(+new Date(t.due_at!) + days * 864e5).toISOString() });
                    if (co) await loadAll(co.id);
                  } catch (err) { showErr(err); }
                }}
              />
            )}

            {view === "inbox" && (
              <SmartInbox
                tasks={foldedTasks}
                members={members}
                meId={me.id}
                projectId={defaultProjectId || tasks[0]?.project_id || ""}
                onSelectTask={(t) => openTask(t.id)}
                onRefresh={async () => {
                  if (co) await loadAll(co.id);
                }}
              />
            )}

            {view === "programs" && (
              <ProgramsView companyId={co.id} meId={me.id} tick={programTick} onChanged={() => loadRef.current()} />
            )}

            {view === "alarms" && (
              <AlarmsHub
                tasks={foldedTasks}
                members={members}
                meId={me.id}
                onSelectTask={(t) => openTask(t.id)}
                onRefresh={async () => {
                  if (co) await loadAll(co.id);
                }}
              />
            )}

            {view === "matrix" && (
              <EisenhowerMatrix
                tasks={foldedTasks}
                onSelectTask={(t) => openTask(t.id)}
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
                tasks={foldedTasks}
                members={members}
                branches={branches}
                onExportCsv={exportCsv}
              />
            )}

            {view === "day" && (
              <div className="flex flex-col gap-6">
                <StructuredTimeline
                  tasks={filteredTasks}
                  meId={me.id}
                  energyLimit={me.energy_limit ?? null}
                  onEnergyLimit={async (energy_limit) => {
                    try { setMe(await api<ApiUser>("PATCH", "/me", { energy_limit })); } catch (err) { showErr(err); }
                  }}
                  onSelectTask={(t) => openTask(t.id)}
                  onToggleDone={(t) => advanceTask(t, t.status === "done" ? "todo" : "done")}
                  onAddTask={(day, time) => { setQuickWhen(`${day}T${time || ""}`); setQuickCreateStatus("todo"); }}
                  onMove={async (t, to) => {
                    try {
                      await api("PATCH", `/tasks/${t.id}`, to);
                      if (co) await loadAll(co.id);
                    } catch (err) { showErr(err); }
                  }}
                  onShift={async (ids, minutes) => {
                    try {
                      await api("POST", "/tasks/shift", { ids, minutes });
                      if (co) await loadAll(co.id);
                    } catch (err) { showErr(err); }
                  }}
                  onCopyDay={async (ids, day) => {
                    try {
                      await api("POST", "/tasks/copy", { ids, days: [day] });
                      if (co) await loadAll(co.id);
                    } catch (err) { showErr(err); }
                  }}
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
                />

                <FocusTimer timer={focusTimer} title={L.focusTimer} tasks={foldedTasks.filter((t) => t.assignees.some((a) => a.user_id === me.id))} onDone={(t) => advanceTask(t, "done")} />
              </div>
            )}

            {view === "team" && (
              <div className="flex flex-col gap-4">
                {canInvite && <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAddMode("member")}
                    className="md:hidden inline-flex h-10 items-center gap-1.5 rounded-[14px] bg-ink px-3.5 text-[13px] font-semibold text-white"
                  >
                    <UserPlus size={15} /> {L.addMember}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddMode("branch")}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[14px] border border-line bg-white px-3.5 text-[13px] font-semibold text-ink hover:bg-canvas"
                  >
                    <Plus size={15} /> {L.addBranch}
                  </button>
                </div>}

                {co.role === "owner" && (
                  <JoinRequests companyId={co.id} branches={branches} tick={joinTick} onError={showErr} onJoined={(m, told) => {
                    loadAll(co.id).catch(showErr);
                    // no message could be sent, so the owner passes the sign-in link on
                    if (told) setNotice({ title: m.full_name, body: ui("Komandaya əlavə olundu, WhatsApp ilə xəbər verildi.") });
                    else setInviting(m);
                  }} />
                )}

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 md:gap-4">
                  {members.map((m) => {
                    const mOpen = everything.filter((t) => t.status !== "done" && t.assignees.some((a) => a.user_id === m.id));
                    const mLate = mOpen.filter((t) => t.due_at && new Date(t.due_at) < new Date()).length;
                    const maxLoad = Math.max(4, ...members.map((x) => everything.filter((t) => t.status !== "done" && t.assignees.some((a) => a.user_id === x.id)).length));
                    const brName = branches.find((b) => b.id === m.branch_id)?.name || ui("Komandasız");
                    return (
                      <div key={m.id} className="clay flex min-w-0 flex-col gap-3 rounded-[24px] border border-white bg-white p-4">
                        <div className="flex items-center gap-3">
                          <PeopleStack names={[m.full_name]} online={[Boolean(online?.has(m.id))]} max={1} size={42} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-display text-[16px] font-semibold text-ink">{m.full_name}</div>
                            <div className="truncate text-[12.5px] text-ink-3 tabular">{[ui(m.role === "owner" ? "Admin / Sahib" : m.role === "manager" ? "Menecer" : "İşçi"), m.phone].filter(Boolean).join(", ")}</div>
                            {online && <div className={`mt-0.5 text-[12px] font-semibold ${online.has(m.id) ? "text-mint-ink" : "text-ink-3"}`}>{ui(online.has(m.id) ? "Onlayn" : "Oflayn")}</div>}
                          </div>
                          {m.branch_id && branches.some((b) => b.id === m.branch_id) && (
                            <span className={`max-w-[110px] shrink-0 truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[TEAM_TONES[branches.findIndex((b) => b.id === m.branch_id) % TEAM_TONES.length]].chip}`}>{brName}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 text-[12.5px] font-medium text-ink-2 tabular">
                          <span aria-hidden="true" className="flex h-2 flex-1 overflow-hidden rounded-full bg-ink/[0.07]">
                            <span className="bg-lilac-deep" style={{ width: `${((mOpen.length - mLate) / maxLoad) * 100}%` }} />
                            <span className="bg-rose-deep" style={{ width: `${(mLate / maxLoad) * 100}%` }} />
                          </span>
                          <span>{ui(`${mOpen.length} açıq`)}{mLate ? <span className="text-rose-ink">, {ui(`${mLate} gecikir`)}</span> : null}</span>
                        </div>
                        <div className="-mb-1 -ml-2 mt-auto flex items-center justify-between">
                          {(co.role === "owner" || (co.role === "manager" && (m.role === "employee" || m.id === me.id))) && (
                            <button type="button" onClick={() => setInviting(m)} className="inline-flex h-9 items-center rounded-lg px-2 text-[13px] font-medium text-lilac-ink hover:bg-lilac/50">
                              {ui("Giriş linki")}
                            </button>
                          )}
                            {co.role === "owner" && (
                              <div className="ml-auto flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  title={ui("Test bildirişi göndər")}
                                  aria-label={ui("Test bildirişi göndər")}
                                  onClick={async () => {
                                    try {
                                      const r = await api("POST", `/companies/${co.id}/members/${m.id}/notify-test`, {});
                                      setNotice({ title: `${ui("Test bildirişi")}: ${m.full_name}`, body: `${ui("Bildiriş açıq cihazlar")}: ${r.devices} · WhatsApp: ${r.whatsapp_sent ? "✓" : "✗"}` });
                                    } catch (e) { showErr(e); }
                                  }}
                                  className="grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-lilac/40 hover:text-lilac-ink"
                                >
                                  <BellRing size={14} />
                                </button>
                                {m.id !== me.id && (
                                  <button
                                    type="button"
                                    aria-label={ui("Sil")}
                                    onClick={() => setRemoving(m)}
                                    className="grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-rose/30 hover:text-rose-ink"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            )}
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
        </div>
      </main>

      {touring && <Tour first={!me.tour_seen} canInvite={canInvite} isOwner={co.role === "owner"} onClose={() => {
        setTouring(false);
        if (!me.tour_seen) { setMe({ ...me, tour_seen: 1 }); api("PATCH", "/me", { tour_seen: true }).catch(() => {}); }
      }} onTry={() => { setStarter(samplePrompt()); setVoiceOpen(true); }} />}
      {!touring && <PushCard floating />}
      <AlarmCenter tasks={tasks} meId={me.id} onOpenTask={setEditTask} onChanged={() => loadRef.current()} onError={showErr} />
      <Celebrate done={finished} onUndo={(d) => { setFinished(null); setStatus(d.id, d.from); }} />
      {toastErr && (
        <div role="alert" className="fixed left-1/2 top-4 z-[90] -translate-x-1/2 rounded-2xl border border-rose bg-rose px-4 py-2.5 text-[13px] font-semibold text-rose-ink shadow-lg">
          {toastErr}
        </div>
      )}
      <UpdateNotice />
      {notice && (
        <div role="status" className="fixed left-1/2 top-4 z-[66] flex w-[min(92vw,420px)] -translate-x-1/2 items-start gap-3 rounded-2xl border border-line-strong bg-sheet px-4 py-3 shadow-xl">
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold text-ink">{notice.title}</div>
            <div className="mt-0.5 line-clamp-6 whitespace-pre-line text-[12.5px] text-ink-2">{notice.body}</div>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="shrink-0 rounded-xl bg-ink px-3 py-1.5 text-[12.5px] font-semibold text-white transition hover:opacity-90">
            {ui("Oldu")}
          </button>
        </div>
      )}
      <InviteDialog member={inviting} own={inviting?.id === me.id} companyId={co.id} onClose={() => setInviting(null)} />
      <Modal open={Boolean(removing)} onOpenChange={(o) => !o && setRemoving(null)} title={removing ? `${removing.full_name}: ${ui("komandadan çıxarılsın?")}` : ""}>
        <p className="text-[13.5px] leading-relaxed text-ink-2">{ui("Bu adam tətbiqdə şirkətin işlərini daha görməyəcək və xatırlatma almayacaq. Ona verilmiş tapşırıqlar silinmir.")}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setRemoving(null)} className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold">
            {ui("Ləğv et")}
          </button>
          <button
            type="button"
            onClick={async () => {
              const m = removing;
              setRemoving(null);
              if (!m || !co) return;
              try {
                await api("DELETE", `/companies/${co.id}/members/${m.id}`);
                await loadAll(co.id);
              } catch (err) {
                showErr(err);
              }
            }}
            className="rounded-xl bg-rose-deep px-4 py-2 text-[13px] font-semibold text-white"
          >
            {ui("Çıxar")}
          </button>
        </div>
      </Modal>
      {/* Native Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 rounded-t-[24px] border-t border-line bg-sheet shadow-[0_-12px_30px_-18px_rgba(70,40,120,.4)] px-2 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="mx-auto grid max-w-[460px] grid-cols-5">
          {([
            ...(["board", "day"] as ViewId[]).map((id) => ({ ...NAV.find((x) => x.id === id)!, on: view === id, go: () => switchView(id) })),
            { id: "chat", label: "Tasker AI", icon: <MessageCircle size={16} />, count: 0, on: false, go: () => setVoiceOpen(true) },
            { ...NAV.find((x) => x.id === "alarms")!, on: view === "alarms", go: () => switchView("alarms") },
            { id: "more", label: ui("Daha çox"), icon: <MoreHorizontal size={16} />, count: inboxCount, on: moreOpen || !["board", "day", "alarms"].includes(view), go: () => setMoreOpen(true) },
          ]).map((n) => (
            <button
              key={n.id}
              type="button"
              data-tour={`tab-${n.id}`}
              onClick={n.go}
              aria-current={n.on ? "page" : undefined}
              className={`flex h-[52px] touch-manipulation flex-col items-center justify-center gap-1 rounded-xl text-[11px] ${
                n.on ? "font-semibold text-lilac-deep" : n.id === "chat" ? "font-semibold text-ink" : "font-medium text-ink-3"
              }`}
            >
              <span className={`relative grid place-items-center [&_svg]:h-5 [&_svg]:w-5 ${n.id === "chat" ? "text-lilac-deep" : ""}`}>
                {n.icon}
                {n.id === "more" && n.count ? <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-rose-deep ring-2 ring-sheet" /> : null}
              </span>
              <span className="max-w-full truncate">{n.label}</span>
            </button>
          ))}
        </div>
      </nav>

      <Modal open={moreOpen} onOpenChange={setMoreOpen} title={ui("Daha çox")}>
        <div className="-mx-2 flex flex-col">
          {NAV.filter((n) => !["board", "day", "alarms"].includes(n.id)).map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => { switchView(n.id); setMoreOpen(false); }}
              className={`flex h-12 items-center gap-3 rounded-xl px-3 text-[15px] font-medium ${view === n.id ? "bg-canvas text-ink" : "text-ink-2"}`}
            >
              <span className={view === n.id ? "text-lilac-deep" : "text-ink-3"}>{n.icon}</span>
              {n.label}
              {n.count ? <span className="ml-auto text-[13px] text-ink-3 tabular">{n.count}</span> : null}
            </button>
          ))}
          {branches.length > 0 && (
            <div className="mt-3 border-t border-line px-3 pt-4">
              <div className="mb-2 text-[13px] text-ink-3">{L.branches}</div>
              <div className="flex flex-wrap gap-2">
                {[{ id: null as string | null, name: L.allBranches }, ...branches].map((b) => (
                  <button
                    key={b.id || "all"}
                    type="button"
                    onClick={() => { setBranchFilter(b.id); setMoreOpen(false); }}
                    className={`h-9 rounded-xl px-3 text-[13px] font-medium ${branchFilter === b.id ? "bg-ink text-white" : "bg-canvas text-ink-2"}`}
                  >
                    {b.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <LeylaVoiceModal
        open={voiceOpen}
        starter={starter}
        talk={talk}
        onClose={() => { setVoiceOpen(false); setStarter(""); setTalk(false); }}
        members={members}
        meId={me.id}
        lang={lang}
        onCreated={() => { if (co) loadAll(co.id); }}
        onShowTask={(id) => {
          const found = tasks.find((t) => t.id === id);
          if (found) { setVoiceOpen(false); setEditTask(found); }
        }}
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
            setTranslate(profTr);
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
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-lilac font-display text-[20px] font-semibold text-lilac-ink">
                    {(profName || me.full_name).slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-display text-[15px] font-semibold text-ink">{profName || me.full_name}</span>
                    <span className="shrink-0 rounded-full bg-lilac px-2 py-0.5 text-[12.5px] font-medium text-lilac-ink">
                      {ui(co.role === "owner" ? "Admin / Sahib" : co.role === "manager" ? "Menecer" : "İşçi")}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[12.5px] text-ink-3 tabular">{[me.phone, co.name].filter(Boolean).join(" · ")}</div>
                </div>
              </div>

              <div>
                <div className="mb-2 text-[12.5px] font-medium text-ink-3">{L.avatarPack}</div>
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

              <label className="block text-[12.5px] font-medium text-ink-3">
                {L.fullName}
                <input
                  required
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[14.5px] font-semibold text-ink outline-none focus:border-lilac-deep"
                />
              </label>

              <div className="block text-[12.5px] font-medium text-ink-3">
                <div className="mb-1.5">{L.language}</div>
                <SelectMenu
                  value={profLang}
                  onChange={setProfLang}
                  options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                />
              </div>

              <div>
                <Switch checked={profTr} onChange={setProfTr} label={ui("Tapşırıqları mənim dilimə çevir")} />
                <p className="mt-1 px-1.5 text-[12.5px] leading-snug text-ink-2">{ui("Başqa dildə yazılmış adlar və qeydlər sizin dilinizdə görünür. Əsli dəyişmir.")}</p>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-line bg-canvas/60 px-3.5 py-2.5">
                <span className="text-[12.5px] font-semibold text-ink-2">
                  {theme === "dark" ? L.darkMode : L.lightMode}
                </span>
                <ThemeToggle theme={theme} onToggle={toggleTheme} lightLabel={L.lightMode} darkLabel={L.darkMode} />
              </div>

              <button type="button" onClick={() => { setProfileOpen(false); switchView("board"); setTimeout(() => setTouring(true), 350); }} className="self-start text-[13px] font-medium text-lilac-ink hover:underline">{ui("Tanıtımı yenidən göstər")}</button>

              <div className="mt-1 flex items-center justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => { setProfileOpen(false); signOut(); }}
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
        when={quickWhen}
        onClose={() => { setQuickCreateStatus(null); setQuickWhen(""); }}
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
        tasks={shownTasks}
        isOwner={co.role === "owner"}
        theme={theme}
        focusRun={focusTimer.running}
        onNavigate={switchView}
        onSelectTask={(t) => openTask(t.id)}
        onNewTask={() => setQuickCreateStatus("todo")}
        onOpenVoice={() => setVoiceOpen(true)}
        onToggleFocus={focusTimer.toggle}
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
            ["N", ui("Yeni tapşırıq və alarm")],
            ["⌘K / Ctrl+K", ui("Əmr paneli (Command Palette)")],
            ["V", L.voiceTitle],
            ["T", `${L.darkMode} / ${L.lightMode}`],
            ["?", L.shortcuts],
            ["Esc", L.close],
          ].map(([k, desc]) => (
            <div key={k} className="flex items-center justify-between rounded-xl border border-line bg-canvas/60 px-3 py-2">
              <span className="text-ink-2">{desc}</span>
              <kbd className="rounded-lg border border-line-strong bg-white px-2 py-0.5 text-[12.5px] font-medium text-ink">{k}</kbd>
            </div>
          ))}
        </div>
      </Modal>
      <Modal
        open={Boolean(addMode)}
        onOpenChange={(o) => { if (!o) setAddMode(null); }}
        title={addMode === "branch" ? ui("Yeni komanda") : ui("Yeni işçi")}
        maxWidthClass="max-w-[400px]"
      >
        <form onSubmit={submitQuickAdd} className="flex flex-col gap-3">
              <label className="block text-[12.5px] font-medium text-ink-3">
                {addMode === "branch" ? ui("Komanda adı") : L.fullName}
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={addMode === "branch" ? ui("Mərkəz komanda") : "Rəşad Əliyev"}
                  className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2 text-[14px] font-normal text-ink outline-none focus:border-lilac-deep"
                />
              </label>
              {addMode === "member" && (
                <>
                  <div className="block text-[12.5px] font-medium text-ink-3">
                    <div className="mb-1.5">{ui("Telefon")}</div>
                    <PhoneField label={ui("Telefon")} required value={newPhone} onChange={setNewPhone} />
                  </div>
                  <div className="block text-[12.5px] font-medium text-ink-3">
                    <div className="mb-1.5">{ui("Rol")}</div>
                    <SelectMenu
                      value={newRole}
                      onChange={(v) => setNewRole(v as "employee" | "manager" | "owner")}
                      options={[
                        { value: "employee", label: ui("İşçi") },
                        ...(co.role === "owner"
                          ? [
                              { value: "manager", label: ui("Menecer") },
                              { value: "owner", label: ui("Admin / Sahib") },
                            ]
                          : []),
                      ]}
                    />
                  </div>
                  <div className="block text-[12.5px] font-medium text-ink-3">
                    <div className="mb-1.5">{ui("Komanda")}</div>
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
                  {ui("Ləğv et")}
                </button>
                <button type="submit" disabled={saving} className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">
                  {ui("Əlavə et")}
                </button>
              </div>
        </form>
      </Modal>
    </div>
  );
}
