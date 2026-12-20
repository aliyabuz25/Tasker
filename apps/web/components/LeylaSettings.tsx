"use client";

import { Eye, EyeOff, MessageCircle, Mic, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Props = { companyId: string; myPhone?: string; lang?: string };

const SET_I18N: Record<string, {
  tabAi: string; tabStt: string; tabWa: string;
  aiTitle: string; aiRules: string; aiActive: string;
  apiKey: string; baseUrl: string; model: string;
  test: string; save: string; saving: string; saved: string; checking: string;
  sttTitle: string; sttDesc: string;
  waTitle: string; status: string; connected: string; waitingQr: string; disconnected: string;
  qrHint: string; connect: string; disconnect: string; testPhone: string; sendTest: string;
}> = {
  az: {
    tabAi: "Süni intellekt", tabStt: "Səs → mətn", tabWa: "WhatsApp",
    aiTitle: "Süni intellekt bağlantısı", aiRules: "Qaydalarla işləyir (istəsəniz API açarı əlavə edin)", aiActive: "Aktivdir",
    apiKey: "API Açarı", baseUrl: "API Ünvanı", model: "Model adı",
    test: "Yoxla", save: "Yadda saxla", saving: "Saxlanır…", saved: "Yadda saxlanıldı.", checking: "Yoxlanır…",
    sttTitle: "Səs → mətn", sttDesc: "Brauzer səsi (iPhone Safari & Desktop Chrome) aktivdir. Sağ altdakı mikrofon düyməsindən birbaşa səsli xatırlatma yarada bilərsiniz.",
    waTitle: "WhatsApp Bildirişləri", status: "Status", connected: "Qoşulub", waitingQr: "QR gözləyir", disconnected: "Bağlıdır",
    qrHint: "WhatsApp → Bağlı Cihazlar → Cihaz bağla ilə QR kodu oxudun.", connect: "WhatsApp qoş", disconnect: "Ayır", testPhone: "Test nömrəsi", sendTest: "Test göndər",
  },
  tr: {
    tabAi: "Yapay zeka", tabStt: "Ses → metin", tabWa: "WhatsApp",
    aiTitle: "Yapay zeka bağlantısı", aiRules: "Kurallarla çalışıyor (isterseniz API anahtarı ekleyin)", aiActive: "Aktif",
    apiKey: "API Anahtarı", baseUrl: "API Adresi", model: "Model adı",
    test: "Test et", save: "Kaydet", saving: "Kaydediliyor…", saved: "Kaydedildi.", checking: "Kontrol ediliyor…",
    sttTitle: "Ses → metin", sttDesc: "Tarayıcı sesi (iPhone Safari & Desktop Chrome) aktiftir. Sağ alttaki mikrofon düğmesinden doğrudan sesli hatırlatma oluşturabilirsiniz.",
    waTitle: "WhatsApp Bildirimleri", status: "Durum", connected: "Bağlı", waitingQr: "QR bekleniyor", disconnected: "Bağlı değil",
    qrHint: "WhatsApp → Bağlı Cihazlar → Cihaz bağla ile QR kodu okutun.", connect: "WhatsApp bağla", disconnect: "Ayır", testPhone: "Test numarası", sendTest: "Test gönder",
  },
  en: {
    tabAi: "AI Assistant", tabStt: "Voice → text", tabWa: "WhatsApp",
    aiTitle: "AI Connection", aiRules: "Running on rules (add an API key if desired)", aiActive: "Active",
    apiKey: "API Key", baseUrl: "API Base URL", model: "Model name",
    test: "Test", save: "Save", saving: "Saving…", saved: "Saved.", checking: "Testing…",
    sttTitle: "Voice → text", sttDesc: "Browser speech recognition (iPhone Safari & Desktop Chrome) is active. Use the microphone button in the bottom-right to create voice reminders.",
    waTitle: "WhatsApp Notifications", status: "Status", connected: "Connected", waitingQr: "Waiting for QR", disconnected: "Disconnected",
    qrHint: "Scan with WhatsApp → Linked Devices → Link a Device.", connect: "Connect WhatsApp", disconnect: "Disconnect", testPhone: "Test phone number", sendTest: "Send test",
  },
  ru: {
    tabAi: "ИИ", tabStt: "Голос → текст", tabWa: "WhatsApp",
    aiTitle: "Подключение ИИ", aiRules: "Работает по правилам (можно добавить API-ключ)", aiActive: "Активно",
    apiKey: "API-ключ", baseUrl: "URL API", model: "Модель",
    test: "Проверить", save: "Сохранить", saving: "Сохранение…", saved: "Сохранено.", checking: "Проверка…",
    sttTitle: "Голос → текст", sttDesc: "Распознавание речи (iPhone Safari и Desktop Chrome) активно. Нажмите кнопку микрофона справа внизу для создания голосовой задачи.",
    waTitle: "Уведомления WhatsApp", status: "Статус", connected: "Подключено", waitingQr: "Ожидание QR", disconnected: "Отключено",
    qrHint: "WhatsApp → Связанные устройства → Привязка устройства.", connect: "Подключить", disconnect: "Отключить", testPhone: "Номер для теста", sendTest: "Отправить тест",
  },
};

export function LeylaSettings({ companyId, myPhone, lang = "az" }: Props) {
  const L = SET_I18N[lang] || SET_I18N.az;
  const [tab, setTab] = useState<"llm" | "stt" | "wa">("llm");

  // AI settings
  const [provider, setProvider] = useState("anthropic");
  const [baseUrl, setBaseUrl] = useState("https://api.anthropic.com");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState("claude-3-5-haiku-latest");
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
    setModel(r.model || "claude-3-5-haiku-latest");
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
    setAiMsg(L.saving);
    try {
      await api("PUT", `/companies/${companyId}/ai`, { provider, base_url: baseUrl, api_key: apiKey || undefined, model });
      setApiKey("");
      setAiMsg(L.saved);
      loadAi();
    } catch (e: any) {
      setAiMsg(e.message);
    }
  }

  async function testAi() {
    setAiMsg(L.checking);
    try {
      const r = await api<any>("POST", `/companies/${companyId}/ai/test`, { provider, base_url: baseUrl, api_key: apiKey || undefined, model });
      setAiMsg(r.ok ? `İşləyir (${r.ms} ms)` : r.error || "Xəta");
    } catch (e: any) {
      setAiMsg(e.message || "Xəta baş verdi");
    }
  }

  return (
    <div className="max-w-[740px]">
      <div className="mb-4 grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
        {[
          { id: "llm" as const, label: L.tabAi, icon: <Sparkles size={14} /> },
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
        <div className="clay rounded-[24px] bg-white p-5">
          <h3 className="font-display text-[17px] font-bold text-ink">{L.aiTitle}</h3>
          <p className="mt-1 text-[13px] text-ink-3">
            {aiInfo?.active === "company" ? `${L.aiActive} · ${aiInfo.model || ""}` : L.aiRules}
          </p>
          <div className="mt-4 grid gap-3.5">
            <div className="flex flex-wrap gap-2">
              {[
                { p: "anthropic", u: "https://api.anthropic.com", m: "claude-3-5-haiku-latest", l: "Anthropic" },
                { p: "openai", u: "https://api.openai.com/v1", m: "gpt-4o-mini", l: "OpenAI" },
                { p: "openai", u: "https://api.groq.com/openai/v1", m: "llama-3.3-70b-versatile", l: "Groq" },
                { p: "openai", u: "https://openrouter.ai/api/v1", m: "anthropic/claude-3.5-haiku", l: "OpenRouter" },
              ].map((x) => {
                const normBase = baseUrl.replace(/\/+$/, "").toLowerCase();
                const normU = x.u.replace(/\/+$/, "").toLowerCase();
                const active = normBase === normU || (x.l === "Anthropic" && provider === "anthropic" && !normBase.includes("groq") && !normBase.includes("openrouter") && !normBase.includes("openai")) || (x.l === "OpenAI" && provider === "openai" && !normBase.includes("groq") && !normBase.includes("openrouter"));
                return (
                  <button
                    key={x.l}
                    type="button"
                    onClick={() => { setProvider(x.p); setBaseUrl(x.u); setModel(x.m); }}
                    className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-semibold transition ${
                      active
                        ? "border-lilac-deep bg-lilac text-lilac-ink ring-1 ring-lilac-deep/40"
                        : "border-line-strong bg-canvas text-ink-2 hover:bg-line hover:text-ink"
                    }`}
                  >
                    {x.l}
                  </button>
                );
              })}
            </div>
            <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
              {L.apiKey}
              <div className="relative mt-1.5">
                <input
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={aiInfo?.has_key ? `(${aiInfo.key_masked})` : "sk-…"}
                  className="w-full rounded-xl border border-line bg-canvas py-2 pl-3 pr-10 text-[13.5px] font-normal normal-case tracking-normal text-ink outline-none focus:border-lilac-deep focus:bg-white"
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
              <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                {L.baseUrl}
                <input
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://api.anthropic.com"
                  className="mt-1.5 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-[13.5px] font-normal normal-case tracking-normal text-ink outline-none focus:border-lilac-deep focus:bg-white"
                />
              </label>
              <label className="block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
                {L.model}
                <input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="claude-3-5-haiku-latest"
                  className="mt-1.5 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-[13.5px] font-normal normal-case tracking-normal text-ink outline-none focus:border-lilac-deep focus:bg-white"
                />
              </label>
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
        <div className="clay rounded-[24px] bg-white p-5">
          <h3 className="font-display text-[17px] font-bold text-ink">{L.sttTitle}</h3>
          <p className="mt-1 text-[13.5px] text-ink-2">{L.sttDesc}</p>
        </div>
      )}

      {tab === "wa" && (
        <div className="clay rounded-[24px] bg-white p-5">
          <h3 className="font-display text-[17px] font-bold text-ink">{L.waTitle}</h3>
          <p className="mt-1 text-[13px] text-ink-2">
            {L.status}: <b>{wa?.status === "connected" ? `${L.connected} (${wa.phone || ""})` : wa?.status === "qr" ? L.waitingQr : L.disconnected}</b>
          </p>
          {wa?.status === "qr" && wa.qr_data_url && (
            <div className="my-4 flex flex-col items-center rounded-2xl bg-canvas p-4">
              <img src={wa.qr_data_url} alt="WhatsApp QR" className="h-52 w-52 rounded-xl border border-line bg-white p-2" />
              <p className="mt-2 text-[12px] text-ink-3">{L.qrHint}</p>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {wa?.status !== "connected" && (
              <button
                type="button"
                onClick={async () => {
                  setWaMsg("QR…");
                  try { await api("POST", "/whatsapp/connect"); setTimeout(loadWa, 1000); }
                  catch (e: any) { setWaMsg(e.message || "Xəta baş verdi"); }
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
              <label className="mb-1.5 block text-[11.5px] font-bold uppercase tracking-wider text-ink-3">{L.testPhone}</label>
              <div className="flex flex-wrap gap-2">
                <input
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="+994501234567"
                  className="min-w-[160px] flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-[13.5px]"
                />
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
