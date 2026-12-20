"use client";

import { MessageCircle, Mic, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Props = { companyId: string; myPhone?: string };

export function LeylaSettings({ companyId, myPhone }: Props) {
  const [tab, setTab] = useState<"llm" | "stt" | "wa">("llm");

  // AI settings
  const [provider, setProvider] = useState("anthropic");
  const [baseUrl, setBaseUrl] = useState("https://api.anthropic.com");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("claude-haiku-5-5");
  const [aiInfo, setAiInfo] = useState<any>(null);
  const [aiMsg, setAiMsg] = useState("");

  // WhatsApp
  const [wa, setWa] = useState<any>(null);
  const [waPhone, setWaPhone] = useState(myPhone || "");
  const [waMsg, setWaMsg] = useState("");

  async function loadAi() {
    const r = await api<any>("GET", `/companies/${companyId}/ai`).catch(() => null);
    if (!r) return;
    setAiInfo(r);
    setProvider(r.provider || "anthropic");
    setBaseUrl(r.base_url || "https://api.anthropic.com");
    setModel(r.model || "claude-haiku-5-5");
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
    if (tab !== "wa" || wa?.status !== "qr") return;
    const id = setInterval(loadWa, 2500);
    return () => clearInterval(id);
  }, [tab, wa?.status]);

  async function saveAi() {
    setAiMsg("Saxlanır…");
    try {
      await api("PUT", `/companies/${companyId}/ai`, { provider, base_url: baseUrl, api_key: apiKey || undefined, model });
      setApiKey("");
      setAiMsg("Yadda saxlanıldı.");
      loadAi();
    } catch (e: any) {
      setAiMsg(e.message);
    }
  }

  async function testAi() {
    setAiMsg("Yoxlanır…");
    try {
      const r = await api<any>("POST", `/companies/${companyId}/ai/test`, { provider, base_url: baseUrl, api_key: apiKey || undefined, model });
      setAiMsg(r.ok ? `İşləyir (${r.ms} ms)` : r.error || "Xəta");
    } catch (e: any) {
      setAiMsg(e.message || "Xəta baş verdi");
    }
  }

  return (
    <div className="max-w-[740px]">
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { id: "llm" as const, label: "Süni intellekt", icon: <Sparkles size={15} /> },
          { id: "stt" as const, label: "Səs → mətn", icon: <Mic size={15} /> },
          { id: "wa" as const, label: "WhatsApp", icon: <MessageCircle size={15} /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13.5px] font-semibold transition ${
              tab === t.id ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:text-ink"
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {tab === "llm" && (
        <div className="clay rounded-[24px] bg-white p-5">
          <h3 className="font-display text-[17px] font-bold text-ink">Süni intellekt bağlantısı</h3>
          <p className="mt-1 text-[13px] text-ink-3">
            {aiInfo?.active === "company" ? `Aktivdir · ${aiInfo.model || ""}` : "Qaydalarla işləyir (istəsəniz API açarı əlavə edin)"}
          </p>
          <div className="mt-4 grid gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { p: "anthropic", u: "https://api.anthropic.com", m: "claude-haiku-5-5", l: "Anthropic" },
                { p: "openai", u: "https://api.openai.com/v1", m: "gpt-4o-mini", l: "OpenAI" },
                { p: "openai", u: "https://api.groq.com/openai/v1", m: "llama-3.3-70b-versatile", l: "Groq" },
                { p: "openai", u: "https://openrouter.ai/api/v1", m: "anthropic/claude-3.5-haiku", l: "OpenRouter" },
              ].map((x) => (
                <button
                  key={x.l}
                  type="button"
                  onClick={() => { setProvider(x.p); setBaseUrl(x.u); setModel(x.m); }}
                  className="rounded-xl border border-line bg-canvas px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-line"
                >
                  {x.l}
                </button>
              ))}
            </div>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={aiInfo?.has_key ? `Saxlanıb (${aiInfo.key_masked})` : "API açarını yapışdırın"}
              className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-[13.5px] text-ink outline-none focus:border-lilac-deep focus:bg-white"
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.anthropic.com"
                className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-[13.5px] text-ink outline-none focus:border-lilac-deep focus:bg-white"
              />
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Model adı"
                className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-[13.5px] text-ink outline-none focus:border-lilac-deep focus:bg-white"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <span className="mr-auto text-[12.5px] font-medium text-ink-2">{aiMsg}</span>
              <button type="button" onClick={testAi} className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold text-ink-2">
                Yoxla
              </button>
              <button type="button" onClick={saveAi} className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white">
                Yadda saxla
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "stt" && (
        <div className="clay rounded-[24px] bg-white p-5">
          <h3 className="font-display text-[17px] font-bold text-ink">Səs → mətn</h3>
          <p className="mt-1 text-[13.5px] text-ink-2">
            Brauzer səsi (iPhone Safari & Desktop Chrome) aktivdir. Sağ alttakı mikrofon düyməsindən birbaşa səsli xatırlatma yarada bilərsiniz.
          </p>
        </div>
      )}

      {tab === "wa" && (
        <div className="clay rounded-[24px] bg-white p-5">
          <h3 className="font-display text-[17px] font-bold text-ink">WhatsApp Bildirişləri (Baileys)</h3>
          <p className="mt-1 text-[13px] text-ink-2">
            Status: <b>{wa?.status === "connected" ? `Qoşulub (${wa.phone || ""})` : wa?.status === "qr" ? "QR gözləyir" : "Bağlıdır"}</b>
          </p>
          {wa?.status === "qr" && wa.qr_data_url && (
            <div className="my-4 flex flex-col items-center rounded-2xl bg-canvas p-4">
              <img src={wa.qr_data_url} alt="WhatsApp QR" className="h-52 w-52 rounded-xl border border-line bg-white p-2" />
              <p className="mt-2 text-[12px] text-ink-3">WhatsApp → Bağlı Cihazlar → Cihaz bağla ilə QR kodu oxudun.</p>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {wa?.status !== "connected" && (
              <button
                type="button"
                onClick={async () => {
                  setWaMsg("QR hazırlanır…");
                  try { await api("POST", "/whatsapp/connect"); setTimeout(loadWa, 1000); }
                  catch (e: any) { setWaMsg(e.message || "Xəta baş verdi"); }
                }}
                className="rounded-xl bg-ink px-4 py-2 text-[13px] font-semibold text-white"
              >
                WhatsApp qoş
              </button>
            )}
            {wa?.status !== "disconnected" && (
              <button
                type="button"
                onClick={async () => { await api("POST", "/whatsapp/disconnect"); setWaMsg("Ayrıldı."); loadWa(); }}
                className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold text-ink-2"
              >
                Ayır
              </button>
            )}
          </div>
          {wa?.status === "connected" && (
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="+994501234567"
                className="min-w-[160px] flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-[13.5px]"
              />
              <button
                type="button"
                onClick={async () => {
                  setWaMsg("Göndərilir…");
                  try { await api("POST", "/whatsapp/test", { phone: waPhone }); setWaMsg("Test mesajı göndərildi."); }
                  catch (e: any) { setWaMsg(e.message); }
                }}
                className="rounded-xl border border-line bg-white px-4 py-2 text-[13px] font-semibold text-ink"
              >
                Test göndər
              </button>
            </div>
          )}
          {waMsg && <p className="mt-2 text-[12.5px] font-medium text-ink-2">{waMsg}</p>}
        </div>
      )}
    </div>
  );
}
