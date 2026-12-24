"use client";

import { PhoneField } from "@/components/ui/PhoneField";
import { ui } from "@/lib/ui";
import { Eye, EyeOff, MessageCircle, Mic, Bot } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { tMemory } from "@/lib/memory";

const ANTHROPIC_URL = "https://api.anthropic.com";
const normUrl = (u: string) => u.trim().replace(/\/+$/, "").toLowerCase();
// the same model can be listed as "claude-opus-5-6", "anthropic/claude-opus-5.6" or with a date at the end
const modelKey = (m: string) => (m.split("/").pop() || "").toLowerCase().replace(/-20\d{6}$/, "").replace(/[^a-z0-9]/g, "");

type Props = { companyId: string; myPhone?: string; lang?: string };

export function LeylaSettings({ companyId, myPhone, lang = "az" }: Props) {
  const L = tMemory(lang).settings;
  const [tab, setTab] = useState<"llm" | "stt" | "wa">("llm");

  // AI settings
  const [provider, setProvider] = useState("anthropic");
  const [baseUrl, setBaseUrl] = useState("https://api.anthropic.com");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState("claude-haiku-5-5");
  const [aiInfo, setAiInfo] = useState<any>(null);
  const [effort, setEffort] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [aiMsg, setAiMsg] = useState("");
  const [listUrl, setListUrl] = useState(ANTHROPIC_URL); // the address once it is fully entered, not on every keystroke
  const [listing, setListing] = useState(false);
  const [listErr, setListErr] = useState("");
  const [typeModel, setTypeModel] = useState(false);

  // WhatsApp
  const [wa, setWa] = useState<any>(null);
  const [waPhone, setWaPhone] = useState(myPhone || "");
  const [waMsg, setWaMsg] = useState("");

  async function loadAi() {
    const r = await api<any>("GET", `/companies/${companyId}/ai`).catch(() => null);
    if (!r) return;
    setAiInfo(r);
    setProvider(r.provider || "anthropic");
    setBaseUrl(r.base_url || ANTHROPIC_URL);
    setListUrl(r.base_url || ANTHROPIC_URL);
    setModel(r.model || "claude-haiku-5-5");
    setEffort(r.effort || "");
  }

  async function loadWa() {
    const s = await api<any>("GET", "/whatsapp/status").catch(() => null);
    if (s) setWa(s);
  }

  useEffect(() => {
    loadAi();
    loadWa();
  }, [companyId]);

  useEffect(() => {
    if (tab !== "wa") return;   // also while it says disconnected: right after the scan WhatsApp drops the line once and comes back
    const id = setInterval(loadWa, 2500);
    return () => clearInterval(id);
  }, [tab]);

  // As soon as there is a key, fetch the models it can use. The saved key is only sent to the address it was saved for.
  useEffect(() => {
    const key = apiKey.trim();
    const savedKey = !key && aiInfo?.has_key && normUrl(listUrl) === normUrl(aiInfo.base_url || ANTHROPIC_URL);
    setModels([]);
    setListErr("");
    if (key.length < 8 && !savedKey) {
      setListing(false);
      return;
    }
    let stale = false;
    setListing(true);
    const timer = setTimeout(async () => {
      try {
        const r = await api<any>("POST", `/companies/${companyId}/ai/models`, { provider, base_url: listUrl, api_key: key || undefined, lang });
        if (stale) return;
        const list: string[] = r.models || [];
        setModels(list);
        setTypeModel(false);
        setListErr(r.ok ? (list.length ? "" : L.modelsEmpty) : r.error || "");
        setModel((cur) => (list.includes(cur) ? cur : list.find((m) => modelKey(m) === modelKey(cur)) || cur));
      } catch (e: any) {
        if (!stale) setListErr(e.message || "");
      } finally {
        if (!stale) setListing(false);
      }
    }, 600);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [apiKey, listUrl, provider, aiInfo, companyId, lang]);

  async function saveAi() {
    setAiMsg(L.saving);
    try {
      await api("PUT", `/companies/${companyId}/ai`, { provider, base_url: baseUrl, api_key: apiKey || undefined, model, effort });
      setAiMsg(L.saved);
      loadAi();
    } catch (e: any) {
      setAiMsg(e.message);
    }
  }

  async function testAi() {
    setAiMsg(L.checking);
    try {
      const r = await api<any>("POST", `/companies/${companyId}/ai/test`, { provider, base_url: baseUrl, api_key: apiKey || undefined, model, effort, lang });
      setAiMsg(r.ok ? `${L.works} (${r.ms} ms)` : r.error || "");
      // a wrong model name fails the test, so ask for the list separately: it shows what this key can use
      const list = r.models?.length ? r.models : (await api<any>("POST", `/companies/${companyId}/ai/models`, { provider, base_url: baseUrl, api_key: apiKey || undefined }).catch(() => null))?.models;
      if (list?.length) setModels(list);
    } catch (e: any) {
      setAiMsg(e.message || ui("Xəta baş verdi"));
    }
  }

  return (
    <div>
      <div className="mb-4 grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
        {[
          { id: "llm" as const, label: L.tabAi, icon: <Bot size={14} /> },
          { id: "stt" as const, label: L.tabStt, icon: <Mic size={14} /> },
          { id: "wa" as const, label: L.tabWa, icon: <MessageCircle size={14} /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 py-2 text-[12px] font-semibold transition sm:px-3.5 sm:text-[13.5px] ${
              tab === t.id ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
            }`}
          >
            {t.icon}
            <span className="truncate">{t.label}</span>
          </button>
        ))}
      </div>

      {tab === "llm" && (
        <div className="clay rounded-2xl bg-white p-5">
          <h3 className="font-display text-[17px] font-semibold text-ink">{L.aiTitle}</h3>
          <p className="mt-1 text-[13px] text-ink-3">
            {aiInfo?.active === "company" ? `${L.aiActive} · ${aiInfo.model || ""}` : L.aiRules}
          </p>
          <div className="mt-4 grid gap-3.5">
            <div className="flex flex-wrap gap-2">
              {[
                { p: "anthropic", u: "https://openapi.octotech.az", m: "claude-opus-5-6", l: "Octotech", e: "high" },
                { p: "anthropic", u: "https://api.anthropic.com", m: "claude-haiku-5-5", l: "Anthropic" },
                { p: "openai", u: "https://api.openai.com/v1", m: "gpt-4o-mini", l: "OpenAI" },
                { p: "openai", u: "https://api.groq.com/openai/v1", m: "llama-3.3-70b-versatile", l: "Groq" },
                { p: "openai", u: "https://openrouter.ai/api/v1", m: "anthropic/claude-3.5-haiku", l: "OpenRouter" },
              ].map((x) => {
                const normBase = baseUrl.replace(/\/+$/, "").toLowerCase();
                const normU = x.u.replace(/\/+$/, "").toLowerCase();
                const active = normBase === normU || (x.l === "Anthropic" && provider === "anthropic" && !normBase.includes("groq") && !normBase.includes("openrouter") && !normBase.includes("openai") && !normBase.includes("octotech")) || (x.l === "OpenAI" && provider === "openai" && !normBase.includes("groq") && !normBase.includes("openrouter") && !normBase.includes("octotech"));
                return (
                  <button
                    key={x.l}
                    type="button"
                    onClick={() => { setProvider(x.p); setBaseUrl(x.u); setListUrl(x.u); setModel(x.m); setEffort(x.e || ""); setTypeModel(false); }}
                    className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-semibold transition ${
                      active
                        ? "border-lilac-deep bg-lilac text-lilac-ink ring-1 ring-lilac-deep/40"
                        : "border-line-strong bg-white text-ink-2 hover:bg-line hover:text-ink"
                    }`}
                  >
                    {x.l}
                  </button>
                );
              })}
            </div>
            <label className="block text-[12.5px] font-medium text-ink-3">
              {L.apiKey}
              <div className="relative mt-1.5">
                <input
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={aiInfo?.has_key ? `(${aiInfo.key_masked})` : "sk-…"}
                  className="w-full rounded-xl border border-line-strong bg-white py-2 pl-3 pr-10 text-[13.5px] font-normal text-ink outline-none focus:border-lilac-deep focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                  className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-ink-3 hover:bg-line hover:text-ink"
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-[12.5px] font-medium text-ink-3">
                {L.baseUrl}
                <input
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  onBlur={() => setListUrl(baseUrl.trim())}
                  placeholder="https://api.anthropic.com"
                  className="mt-1.5 w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[13.5px] font-normal text-ink outline-none focus:border-lilac-deep focus:bg-white"
                />
              </label>
              <label className="block text-[12.5px] font-medium text-ink-3">
                {L.model}
                {models.length > 0 && !typeModel ? (
                  <select
                    value={model}
                    onChange={(e) => (e.target.value === "__other__" ? setTypeModel(true) : setModel(e.target.value))}
                    className="mt-1.5 w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[13.5px] font-normal text-ink outline-none focus:border-lilac-deep"
                  >
                    {!models.includes(model) && <option value={model}>{model ? `${model} (${L.modelMissing})` : "—"}</option>}
                    {models.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                    <option value={"__other__"}>{L.modelOther}</option>
                  </select>
                ) : (
                  <input
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="claude-haiku-5-5"
                    className="mt-1.5 w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[13.5px] font-normal text-ink outline-none focus:border-lilac-deep focus:bg-white"
                  />
                )}
                <span className={`mt-1 block text-[11.5px] font-medium ${listErr && !listing ? "text-rose-ink" : "text-ink-3"}`} aria-live="polite">
                  {listing ? L.modelsLoading : listErr || (models.length ? "" : L.modelsHint)}
                </span>
              </label>
            </div>
            <div>
              <div className="text-[12.5px] font-medium text-ink-3">{L.effort}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {["", "low", "medium", "high", "xhigh", "max"].map((v) => (
                  <button
                    key={v || "default"}
                    type="button"
                    aria-pressed={effort === v}
                    onClick={() => setEffort(v)}
                    className={`rounded-lg border px-2.5 py-1 text-[12px] font-medium transition ${effort === v ? "border-lilac-deep bg-lilac text-lilac-ink" : "border-line-strong bg-white text-ink-2 hover:text-ink"}`}
                  >
                    {v || L.effortDefault}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <span className="mr-auto text-[12.5px] font-medium text-ink-2">{aiMsg}</span>
              <button type="button" onClick={testAi} className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold text-ink-2">
                {L.test}
              </button>
              <button type="button" onClick={saveAi} className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white">
                {L.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "stt" && (
        <div className="clay rounded-2xl bg-white p-5">
          <h3 className="font-display text-[17px] font-semibold text-ink">{L.sttTitle}</h3>
          <p className="mt-1 text-[13.5px] text-ink-2">{L.sttDesc}</p>
        </div>
      )}

      {tab === "wa" && (
        <div className="clay rounded-2xl bg-white p-5">
          <h3 className="font-display text-[17px] font-semibold text-ink">{L.waTitle}</h3>
          <p className="mt-1 text-[13px] text-ink-2">
            {L.status}: <b>{wa?.status === "connected" ? `${L.connected} (${wa.phone || ""})` : wa?.status === "qr" ? L.waitingQr : L.disconnected}</b>
          </p>
          {wa?.status === "qr" && wa.qr_data_url && (
            <div className="my-4 flex flex-col items-center rounded-2xl bg-canvas p-4">
              <img src={wa.qr_data_url} alt="WhatsApp QR" className="h-52 w-52 rounded-xl border border-line bg-white p-2" />
              <p className="mt-2 text-[12.5px] text-ink-3">{L.qrHint}</p>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {wa?.status !== "connected" && (
              <button
                type="button"
                onClick={async () => {
                  setWaMsg("QR…");
                  try { await api("POST", "/whatsapp/connect"); setTimeout(loadWa, 1000); }
                  catch (e: any) { setWaMsg(e.message || ui("Xəta baş verdi")); }
                }}
                className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white"
              >
                {L.connect}
              </button>
            )}
            {wa?.status !== "disconnected" && (
              <button
                type="button"
                onClick={async () => { await api("POST", "/whatsapp/disconnect"); setWaMsg(L.disconnected); loadWa(); }}
                className="rounded-xl border border-line-strong bg-white px-4 py-2 text-[13px] font-semibold text-ink hover:bg-canvas"
              >
                {L.disconnect}
              </button>
            )}
          </div>
          {wa?.status === "connected" && (
            <div className="mt-4">
              <label className="mb-1.5 block text-[12.5px] font-medium text-ink-3">{L.testPhone}</label>
              <div className="flex flex-wrap gap-2">
                <PhoneField label={L.testPhone} value={waPhone} onChange={setWaPhone} className="min-w-[220px] flex-1" />
                <button
                  type="button"
                  onClick={async () => {
                    setWaMsg("…");
                    try { await api("POST", "/whatsapp/test", { phone: waPhone }); setWaMsg(L.saved); }
                    catch (e: any) { setWaMsg(e.message); }
                  }}
                  className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold text-ink"
                >
                  {L.sendTest}
                </button>
              </div>
            </div>
          )}
          {waMsg && <p className="mt-2 text-[12.5px] font-medium text-ink-2">{waMsg}</p>}
        </div>
      )}
    </div>
  );
}
