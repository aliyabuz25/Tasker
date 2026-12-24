"use client";

import { Camera, CheckCircle2, X } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { shrinkPhoto } from "@/lib/photo";
import { ui } from "@/lib/ui";
import { whenText } from "@/lib/when";

export type Proof = { id: string; user_id: string; full_name: string; note: string | null; photo: number; created_at: string };
type Photo = { mime: string; data: string };
const src = (p: Photo) => `data:${p.mime};base64,${p.data}`;

function ProofPhoto({ taskId, id }: { taskId: string; id: string }) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [err, setErr] = useState("");
  if (photo) return <img src={src(photo)} alt={ui("Foto sübut")} className="mt-1.5 max-h-80 rounded-xl" />;
  return (
    <button type="button" onClick={() => api<Photo>("GET", `/tasks/${taskId}/proofs/${id}`).then(setPhoto, (e) => setErr(e.message))} className="mt-1 inline-flex min-h-8 items-center gap-1.5 text-[12.5px] font-medium text-lilac-ink hover:opacity-75">
      <Camera size={14} aria-hidden="true" /> {err || ui("Şəkli göstər")}
    </button>
  );
}

/** Finish the task and tell whoever gave it; a few words and a photo go along when they are needed. */
export function ProofBox({ taskId, done, giver, proofs, onDone }: { taskId: string; done: boolean; giver: string; proofs: Proof[]; onDone: () => void | Promise<void> }) {
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function send() {
    setBusy(true);
    setErr("");
    try {
      await api("POST", `/tasks/${taskId}/complete`, { note: note.trim() || null, image: photo });
      setNote("");
      setPhoto(null);
      await onDone();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const empty = !note.trim() && !photo;
  return (
    <section aria-label={ui("Tamamlama və sübut")} className="flex flex-col gap-2.5 rounded-2xl border border-line-strong p-3">
      <div>
        <div className="text-[13px] font-medium text-ink">{done ? ui("Sübut") : ui("İşi bitirdiniz?")}</div>
        {giver && !done && <p className="text-[12.5px] text-ink-3">{ui("Tapşırığı verənə xəbər gedəcək")}: {giver}</p>}
      </div>
      {proofs.map((p) => (
        <div key={p.id} className="text-[13px] leading-snug text-ink">
          <div className="text-[12.5px] text-ink-3 tabular">{p.full_name} · {whenText(p.created_at)}</div>
          {p.note && <div className="whitespace-pre-line [overflow-wrap:anywhere]">{p.note}</div>}
          {Boolean(p.photo) && <ProofPhoto taskId={taskId} id={p.id} />}
        </div>
      ))}
      <textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} aria-label={ui("Sübut üçün qeyd")} placeholder={ui("İstəyə bağlı qeyd: nə edildi, harada qaldı")} className="w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[13.5px] text-ink outline-none focus:border-lilac-deep" />
      {photo && (
        <div className="relative self-start">
          <img src={src(photo)} alt={ui("Foto sübut")} className="max-h-40 rounded-xl" />
          <button type="button" onClick={() => setPhoto(null)} aria-label={ui("Şəkli sil")} className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white"><X size={14} /></button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-line-strong px-3 text-[13px] font-medium text-ink-2 focus-within:border-lilac-deep hover:text-ink">
          <Camera size={15} aria-hidden="true" /> {photo ? ui("Başqa şəkil") : ui("Şəkil əlavə et")}
          <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setErr(""); try { setPhoto(await shrinkPhoto(f)); } catch (x) { setErr((x as Error).message); } }} />
        </label>
        <button type="button" disabled={busy || (done && empty)} onClick={send} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40">
          <CheckCircle2 size={15} aria-hidden="true" /> {done ? ui("Sübutu göndər") : empty ? ui("Tamamla və xəbər ver") : ui("Sübutla tamamla")}
        </button>
      </div>
      {err && <p role="alert" className="text-[12.5px] font-semibold text-rose-ink">{err}</p>}
    </section>
  );
}
