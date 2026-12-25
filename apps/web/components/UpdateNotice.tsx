"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { isNative } from "@/lib/native";
import { ui } from "@/lib/ui";

const scripts = (doc: Document) =>
  [...doc.querySelectorAll("script[src*='/_next/']")].map((s) => new URL(s.getAttribute("src")!, location.origin).pathname);

/** A tab left open keeps running the old app after an update. This compares its files with the server's and offers a refresh. */
export function UpdateNotice() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || isNative()) return;
    const running = new Set(scripts(document));
    let last = 0;
    const check = async () => {
      if (document.hidden || Date.now() - last < 10_000) return;
      last = Date.now();
      const html = await fetch("/", { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
      const served = html ? scripts(new DOMParser().parseFromString(html, "text/html")) : [];
      if (!served.length || served.every((s) => running.has(s))) return;
      // nothing open and nothing being typed: refresh by itself
      const busy = document.querySelector("[role=dialog]") || [...document.querySelectorAll("input, textarea")].some((e) => (e as HTMLInputElement).value);
      if (busy) setReady(true);
      else location.reload();
    };
    const id = window.setInterval(check, 60_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (!ready) return null;
  return (
    <div role="status" className="pointer-events-auto fixed left-1/2 top-3 z-[70] flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full border border-line-strong bg-card py-1.5 pl-4 pr-1.5 text-[13px] font-semibold text-ink shadow-lg">
      {ui("Yeni versiya hazırdır")}
      <button type="button" onClick={() => location.reload()} className="inline-flex items-center gap-1.5 rounded-full bg-lilac-deep px-3 py-1.5 text-white transition hover:opacity-90">
        <RefreshCw size={13} /> {ui("Yenilə")}
      </button>
    </div>
  );
}
