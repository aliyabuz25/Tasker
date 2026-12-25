"use client";

import { fold, ui } from "@/lib/ui";
import {
  BarChart3,
  BellRing,
  CalendarRange,
  CornerDownLeft,
  Download,
  Inbox,
  KanbanSquare,
  LayoutGrid,
  Moon,
  Plus,
  Search,
  Settings,
  MessageCircle,
  Sun,
  Timer,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ApiTask } from "@/lib/api";

export type CommandViewId = "board" | "inbox" | "day" | "alarms" | "matrix" | "analytics" | "programs" | "team" | "ai";

type Props = {
  open: boolean;
  onClose: () => void;
  tasks: ApiTask[];
  isOwner: boolean;
  theme: "light" | "dark";
  focusRun: boolean;
  onNavigate: (view: CommandViewId) => void;
  onSelectTask: (t: ApiTask) => void;
  onNewTask: () => void;
  onOpenVoice: () => void;
  onToggleFocus: () => void;
  onToggleTheme: () => void;
  onExportCsv: () => void;
};

type Item = {
  id: string;
  group: "actions" | "views" | "tasks";
  label: string;
  meta?: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
};

const GROUP_TITLE: Record<Item["group"], string> = {
  actions: "Sürətli əmrlər",
  views: "Bölmələr",
  tasks: "Tapşırıqlar",
};

const STATUS_LABEL: Record<string, string> = {
  todo: "Gözləmədə",
  in_progress: "İcrada",
  review: "Yoxlamada",
  done: "Tamamlandı",
};

export function CommandPaletteModal({
  open,
  onClose,
  tasks,
  isOwner,
  theme,
  focusRun,
  onNavigate,
  onSelectTask,
  onNewTask,
  onOpenVoice,
  onToggleFocus,
  onToggleTheme,
  onExportCsv,
}: Props) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIdx(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const q = fold(query.trim());
    const wrap = (fn: () => void) => () => {
      onClose();
      fn();
    };

    const actions: Item[] = [
      {
        id: "act-new",
        group: "actions",
        label: ui("Yeni tapşırıq və alarm"),
        meta: ui("NLP ilə sürətli əlavə et"),
        shortcut: "N",
        icon: <Plus size={15} />,
        run: wrap(onNewTask),
      },
      {
        id: "act-ai",
        group: "actions",
        label: ui("Tasker AI Çat"),
        meta: ui("Səsli və yazılı planlayıcı"),
        shortcut: "V",
        icon: <MessageCircle size={15} />,
        run: wrap(onOpenVoice),
      },
      {
        id: "act-focus",
        group: "actions",
        label: focusRun ? ui("Fokus taymerini dayandır") : ui("Fokus taymerini başlat"),
        meta: ui("25 dəqiqəlik sessiya"),
        icon: <Timer size={15} />,
        run: wrap(onToggleFocus),
      },
      {
        id: "act-theme",
        group: "actions",
        label: theme === "dark" ? ui("İşıqlı temaya keç") : ui("Tünd temaya keç"),
        meta: ui("Görünüşü dəyiş"),
        shortcut: "T",
        icon: theme === "dark" ? <Sun size={15} /> : <Moon size={15} />,
        run: wrap(onToggleTheme),
      },
      {
        id: "act-csv",
        group: "actions",
        label: ui("CSV ixrac et"),
        meta: ui("Bütün tapşırıqları yüklə"),
        icon: <Download size={15} />,
        run: wrap(onExportCsv),
      },
    ];

    const views: Item[] = [
      { id: "v-board", group: "views", label: ui("Lövhə"), meta: ui("Kanban idarəetməsi"), icon: <KanbanSquare size={15} />, run: wrap(() => onNavigate("board")) },
      { id: "v-inbox", group: "views", label: ui("Gələnlər"), meta: ui("Tarixsiz və gecikən işlər"), icon: <Inbox size={15} />, run: wrap(() => onNavigate("inbox")) },
      { id: "v-day", group: "views", label: ui("Gün planı"), meta: ui("Saatlıq bloklar və vərdişlər"), icon: <CalendarRange size={15} />, run: wrap(() => onNavigate("day")) },
      { id: "v-programs", group: "views", label: ui("Proqramlar"), meta: ui("Komandanın ortaq məqsədləri"), icon: <CalendarRange size={15} />, run: wrap(() => onNavigate("programs")) },
      { id: "v-alarms", group: "views", label: ui("Alarmlar"), meta: ui("Sürətli alarm və növbə"), icon: <BellRing size={15} />, run: wrap(() => onNavigate("alarms")) },
      { id: "v-matrix", group: "views", label: ui("Matris"), meta: ui("Təcili və Vacib"), icon: <LayoutGrid size={15} />, run: wrap(() => onNavigate("matrix")) },
      { id: "v-analytics", group: "views", label: ui("Analitika"), meta: ui("Göstəricilər və statistika"), icon: <BarChart3 size={15} />, run: wrap(() => onNavigate("analytics")) },
      { id: "v-team", group: "views", label: ui("Komanda"), meta: ui("Üzvlər və komandalar"), icon: <Users size={15} />, run: wrap(() => onNavigate("team")) },
      ...(isOwner
        ? [{ id: "v-ai", group: "views" as const, label: ui("Ayarlar"), meta: ui("AI, səs və WhatsApp"), icon: <Settings size={15} />, run: wrap(() => onNavigate("ai")) }]
        : []),
    ];

    const match = (it: Item) =>
      !q || fold(it.label).includes(q) || fold(it.meta || "").includes(q);

    const taskItems: Item[] = tasks
      .filter((t) => t.status !== "cancelled")
      .filter((t) => {
        if (!q) return true;
        const assignees = fold(t.assignees.map((a) => a.name).join(" "));
        return (
          fold(t.title).includes(q) ||
          fold(t.description || "").includes(q) ||
          assignees.includes(q)
        );
      })
      .slice(0, q ? 12 : 6)
      .map((t) => ({
        id: `task-${t.id}`,
        group: "tasks",
        label: t.title,
        meta: [ui(STATUS_LABEL[t.status] || t.status), t.assignees.map((a) => a.name).join(", ")].filter(Boolean).join(" · "),
        icon: <CornerDownLeft size={14} />,
        run: wrap(() => onSelectTask(t)),
      }));

    return [...actions.filter(match), ...views.filter(match), ...taskItems];
  }, [query, tasks, isOwner, theme, focusRun, onClose, onNavigate, onSelectTask, onNewTask, onOpenVoice, onToggleFocus, onToggleTheme, onExportCsv]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === "Enter") {
        const picked = items[activeIdx];
        if (picked) {
          e.preventDefault();
          picked.run();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, items, activeIdx, onClose]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-cmd-idx="${activeIdx}"]`);
    if (el && "scrollIntoView" in el) {
      (el as HTMLElement).scrollIntoView({ block: "nearest" });
    }
  }, [activeIdx]);

  if (!open) return null;

  const grouped: Array<{ group: Item["group"]; entries: Array<{ item: Item; idx: number }> }> = [];
  items.forEach((item, idx) => {
    const last = grouped[grouped.length - 1];
    if (last && last.group === item.group) last.entries.push({ item, idx });
    else grouped.push({ group: item.group, entries: [{ item, idx }] });
  });

  return (
    <div
      className="dim fixed inset-0 z-50 flex items-start justify-center px-4 pt-[10vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ui("Əmr paneli")}
        className="w-full max-w-[560px] overflow-hidden rounded-2xl border border-line bg-sheet shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-line bg-white px-4 py-3">
          <Search size={17} className="shrink-0 text-ink-3" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ui("Tapşırıq, bölmə və ya əmr axtar…")}
            className="min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-ink outline-none placeholder:text-ink-3"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={ui("Təmizlə")}
              className="grid h-6 w-6 place-items-center rounded-lg text-ink-3 hover:bg-canvas hover:text-ink"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="rounded-md border border-line bg-canvas px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-3">Esc</kbd>
        </div>

        <div ref={listRef} className="no-scrollbar max-h-[58vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13px] text-ink-3">
              {ui("Uyğun nəticə tapılmadı.")}
            </div>
          ) : (
            grouped.map((g) => (
              <div key={g.group} className="mb-2 last:mb-0">
                <div className="px-2.5 pb-1 pt-1.5 text-[12.5px] font-medium text-ink-3">
                  {ui(GROUP_TITLE[g.group])}
                </div>
                <div className="flex flex-col gap-0.5">
                  {g.entries.map(({ item, idx }) => {
                    const active = idx === activeIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-cmd-idx={idx}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={item.run}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition ${
                          active ? "bg-white text-ink shadow-xs ring-1 ring-line" : "text-ink-2 hover:bg-white/60"
                        }`}
                      >
                        <span
                          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                            active ? "bg-lilac/60 text-lilac-ink" : "bg-canvas text-ink-3"
                          }`}
                        >
                          {item.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13.5px] font-semibold text-ink">{item.label}</div>
                          {item.meta && <div className="truncate text-[12.5px] text-ink-3">{item.meta}</div>}
                        </div>
                        {item.shortcut && (
                          <kbd className="shrink-0 rounded-md border border-line bg-canvas px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-3">
                            {item.shortcut}
                          </kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line bg-white/70 px-4 py-2 text-[11px] font-medium text-ink-3">
          <span>{ui("↑↓ seç · Enter aç · Esc bağla")}</span>
          <span>⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
