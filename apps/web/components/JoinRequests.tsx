"use client";

import { useCallback, useEffect, useState } from "react";
import { SelectMenu } from "@/components/ui/SelectMenu";
import { api, type ApiBranch, type ApiMember } from "@/lib/api";
import { prettyPhone } from "@/lib/phone";
import { ui } from "@/lib/ui";

type Request = { id: string; full_name: string; phone: string; note: string | null; created_at: string };

/** For owners, on the team page: people who asked to join. Nothing is shown while there is nobody. */
export function JoinRequests({ companyId, branches, tick, onJoined, onError }: { companyId: string; branches: ApiBranch[]; tick: number; onJoined: (member: ApiMember, told: boolean) => void; onError: (e: unknown) => void }) {
  const [list, setList] = useState<Request[]>([]);
  const load = useCallback(() => api<Request[]>("GET", `/companies/${companyId}/join-requests`).then(setList).catch(() => {}), [companyId]);
  useEffect(() => { load(); }, [load, tick]);
  if (!list.length) return null;
  return (
    <section aria-label={ui("Qoşulma müraciətləri")} className="clay rounded-[24px] border border-white bg-white p-4">
      <h2 className="font-display text-[16px] font-semibold text-ink">{ui("Qoşulma müraciətləri")} <span className="text-ink-3 tabular">{list.length}</span></h2>
      <ul className="mt-1 divide-y divide-line">
        {list.map((r) => (
          <Item key={r.id} r={r} branches={branches} onAnswer={async (answer) => {
            try {
              const d = await api<{ member?: ApiMember; told?: boolean }>("POST", `/companies/${companyId}/join-requests/${r.id}`, answer);
              if (d.member) onJoined(d.member, Boolean(d.told));
            } catch (e) {
              onError(e);
            }
            await load();
          }} />
        ))}
      </ul>
    </section>
  );
}

function Item({ r, branches, onAnswer }: { r: Request; branches: ApiBranch[]; onAnswer: (a: { approve: boolean; role?: string; branch_id?: string | null }) => Promise<void> }) {
  const [role, setRole] = useState("employee");
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const answer = async (approve: boolean) => {
    setBusy(true);
    await onAnswer(approve ? { approve, role, branch_id: branch || null } : { approve });
    setBusy(false);
  };
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-[180px] flex-1">
        <div className="text-[14.5px] font-semibold text-ink [overflow-wrap:anywhere]">{r.full_name}</div>
        <div className="text-[12.5px] text-ink-3 tabular">{prettyPhone(r.phone)}</div>
        {r.note && <p className="mt-1 text-[13px] text-ink-2 [overflow-wrap:anywhere]">{r.note}</p>}
      </div>
      <SelectMenu className="w-[130px]" value={role} onChange={setRole} options={[{ value: "employee", label: ui("İşçi") }, { value: "manager", label: ui("Menecer") }]} />
      {branches.length > 0 && <SelectMenu className="w-[150px]" value={branch} onChange={setBranch} options={[{ value: "", label: ui("Komandasız") }, ...branches.map((b) => ({ value: b.id, label: b.name }))]} />}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => answer(false)} className="h-10 rounded-xl border border-line px-3.5 text-[13px] font-semibold text-ink disabled:opacity-50">{ui("Rədd et")}</button>
        <button type="button" disabled={busy} onClick={() => answer(true)} className="h-10 rounded-xl bg-ink px-3.5 text-[13px] font-semibold text-white disabled:opacity-50">{ui("Qəbul et")}</button>
      </div>
    </li>
  );
}
