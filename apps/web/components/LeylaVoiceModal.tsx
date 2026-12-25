"use client";

import { Emoji, EmojiText } from "@/components/ui/Emoji";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Bell, Calendar, Check, ChevronLeft, ChevronRight, Clock, History, Image as ImageIcon, ListChecks, Loader2, Mic, Square, SquarePen, Users, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ApiMember } from "@/lib/api";
import { isNative } from "@/lib/native";
import { buildSpeechGrammar, cleanSpokenTranscript, mendHeard, MIC, otherHearings, pickBestAlternative, readBase64 } from "@/lib/voice";
import { tChat } from "@/lib/chat";
import { remindersOf, shiftReminders, type Reminder } from "@/lib/reminders";
import { dayText } from "@/lib/when";
import { ui } from "@/lib/ui";
import { ChangeCard } from "@/components/ChangeCard";
import { CopilotOrb } from "@/components/hero/CopilotOrb";
import { VoiceRoom } from "@/components/VoiceRoom";
import { ChatHistory, type Chat } from "@/components/ChatHistory";
import { OverdueCard } from "@/components/OverdueCard";
import { needsPick, PlanCard } from "@/components/PlanCard";
import { ProgramCard } from "@/components/Programs";
import { ReminderCard } from "@/components/ReminderCard";
import { ReminderAdder, ReminderList } from "@/components/Reminders";
import { shrinkPhoto } from "@/lib/photo";
import { setVoiceReply, speak, stopSpeaking, unlockSpeech, voiceReplyOn } from "@/lib/speech";

const LANGS = [
  { code: "az", bcp: "az-AZ", label: "AZ" },
  { code: "tr", bcp: "tr-TR", label: "TR" },
  { code: "ru", bcp: "ru-RU", label: "RU" },
  { code: "en", bcp: "en-US", label: "EN" },
  { code: "de", bcp: "de-DE", label: "DE" },
  { code: "fr", bcp: "fr-FR", label: "FR" },
];

type VoiceMode = "idle" | "listening" | "transcribing";

type Props = {
  open: boolean;
  /** a first message to start from, put into the box but not sent */
  starter?: string;
  /** opened to speak: listens at once */
  talk?: boolean;
  onClose: () => void;
  members: ApiMember[];
  meId: string;
  lang?: string;
  onCreated: () => void;
  onShowTask: (id: string) => void;
};

function pickAudioMime() {
  if (typeof window === "undefined" || !window.MediaRecorder?.isTypeSupported) return "";
  for (const m of ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
}

function detectIOS() {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function detectMobile() {
  if (typeof navigator === "undefined") return false;
  return /Android|iP(hone|ad|od)|Mobile/i.test(navigator.userAgent) || detectIOS();
}

export function LeylaVoiceModal({ open, starter = "", talk = false, onClose, members, meId, lang: appLang = "az", onCreated, onShowTask }: Props) {
  const C = tChat(appLang);
  const initialLangIdx = Math.max(0, LANGS.findIndex((l) => l.code === appLang));
  const [langIdx, setLangIdx] = useState(initialLangIdx);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("idle");
  const [micReady, setMicReady] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [planningPhase, setPlanningPhase] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState<any>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [rems, setRems] = useState<Reminder[]>([]);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [remindAt, setRemindAt] = useState("");
  const [durationMin, setDurationMin] = useState<number>(30);
  const [priority, setPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [subtasksText, setSubtasksText] = useState("");
  const [scanImg, setScanImg] = useState<{ mime: string; data: string; name: string } | null>(null);
  const [voiceReply, setVoiceReplyState] = useState(true);
  const [voiceChat, setVoiceChat] = useState(false);   // speaking and listening: only when asked for
  const [speakingId, setSpeakingId] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const chatRef = useRef<string | null>(null);   // the conversation on the screen; null until its first message is sent
  const visitRef = useRef(0);
  const lockRef = useRef(false);   // two quick taps: the second comes before the button is drawn as disabled
  const openRef = useRef(open);
  openRef.current = open;
  const goRef = useRef(false);   // send what was said as soon as it has been heard a second time
  const [said, setSaid] = useState("");   // her last words in the room
  const freshRef = useRef(new Set<string>());   // answers that came just now: they appear line by line
  const myName = (members.find((m) => m.id === meId)?.full_name || "").trim().split(/\s+/)[0];
  const chatEndRef = useRef<HTMLDivElement>(null);
  const lastAskRef = useRef<HTMLElement>(null);
  const lastAskId = messages.findLast((m) => m.sender === "user")?.id;
  const thinking = busy && !accepting;

  const orbRef = useRef<HTMLButtonElement>(null);
  const liveRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);
  const mediaRef = useRef<{ recorder?: MediaRecorder; stream?: MediaStream; timer?: number }>({});
  const rafRef = useRef(0);
  const pulseRef = useRef(0);
  const animGenRef = useRef(0);
  const audioRef = useRef<{ ctx?: AudioContext; stream?: MediaStream }>({});
  const serverSttRef = useRef(false);
  const wantListenRef = useRef(false);
  const committedTextRef = useRef("");
  const textRef = useRef(text);
  textRef.current = text;
  // speech: what else was heard, the recording that runs beside the browser's own recognition, and the last one that failed
  const partsRef = useRef<string[][]>([]);
  const heardRef = useRef<string[] | null>(null);   // set: the text in the box was spoken
  const backupRef = useRef<{ recorder: MediaRecorder; chunks: Blob[] } | null>(null);
  const mendRef = useRef(0);
  const sttRef = useRef<{ server: boolean; hint: string | null } | null>(null);
  const [mending, setMending] = useState(false);
  const [asHeard, setAsHeard] = useState("");       // the text before it was mended
  const [failed, setFailed] = useState<{ audio: string; mime: string } | null>(null);

  const listening = voiceMode === "listening";
  const transcribing = voiceMode === "transcribing";

  const stopAnim = useCallback(() => {
    animGenRef.current += 1;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (audioRef.current.ctx) {
      audioRef.current.ctx.close().catch(() => {});
    }
    if (audioRef.current.stream) {
      audioRef.current.stream.getTracks().forEach((t) => t.stop());
    }
    audioRef.current = {};
    if (orbRef.current) {
      orbRef.current.style.borderRadius = "";
      orbRef.current.style.transform = "";
    }
  }, []);

  /** ends the recording beside the recognition; its audio, or null */
  const endBackup = useCallback(async (keep: boolean): Promise<Blob | null> => {
    const b = backupRef.current;
    backupRef.current = null;
    if (!b) return null;
    const over = new Promise<void>((res) => { b.recorder.onstop = () => res(); });
    if (b.recorder.state !== "inactive") { try { b.recorder.stop(); } catch {} } else b.recorder.onstop?.(new Event("stop"));
    await over;
    b.recorder.stream.getTracks().forEach((t) => t.stop());
    return keep && b.chunks.length ? new Blob(b.chunks, { type: b.recorder.mimeType || "audio/webm" }) : null;
  }, []);

  const stopAllCapture = useCallback(() => {
    wantListenRef.current = false;
    void endBackup(false);
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      try { rec.abort?.(); } catch {}
      try { rec.stop?.(); } catch {}
    }
    if (mediaRef.current.timer) {
      window.clearTimeout(mediaRef.current.timer);
      mediaRef.current.timer = undefined;
    }
    if (mediaRef.current.recorder && mediaRef.current.recorder.state !== "inactive") {
      try { mediaRef.current.recorder.stop(); } catch {}
    } else if (mediaRef.current.stream) {
      mediaRef.current.stream.getTracks().forEach((t) => t.stop());
      mediaRef.current.stream = undefined;
    }
    stopAnim();
    setVoiceMode((m) => (m === "listening" ? "idle" : m));
  }, [stopAnim, endBackup]);

  useEffect(() => {
    const idx = LANGS.findIndex((l) => l.code === appLang);
    if (idx >= 0) setLangIdx(idx);
  }, [appLang]);

  useEffect(() => setVoiceReplyState(voiceReplyOn()), []);

  async function say(id: string, body: string) {
    if (!body.trim() || !openRef.current) return;
    setSaid(body.replace(/\s+/g, " ").trim());
    setSpeakingId(id);
    try {
      await speak(body, appLang);
    } catch (e: any) {
      if (openRef.current) setErr(e?.name === "NotAllowedError" ? C.blocked : e?.message || C.noVoice);
    } finally {
      setSpeakingId((cur) => (cur === id ? "" : cur));
    }
    listenAgain();
  }

  /** In the room nobody presses buttons: after an answer it is the user's turn again. */
  function listenAgain() {
    const visit = visitRef.current;
    window.setTimeout(() => { if (visit === visitRef.current && openRef.current && !document.hidden) roomRef.current.listen(); }, 250);
  }
  const YES = /^(hə|bəli|əlavə et|təsdiq( et| edirəm)?|razıyam|oldu|evet|tamam|ekle|onayla|olur|yes|yeah|ok|okay|add( it)?|confirm|да|добавь|хорошо|подтверждаю|ja|hinzufügen|bestätigen|oui|ajoute|d.accord|confirme)$/iu;
  const NO = /^(yox|ləğv et|lazım deyil|hayır|iptal( et)?|vazgeç|gerek yok|no|cancel|нет|отмена|отмени|nein|abbrechen|non|annule)$/iu;
  /** What was just said goes off: an answer to the card on the table, or a message. */
  async function sendSpoken() {
    const words = textRef.current.trim(), short = words.replace(/[.,!?…]+/g, "").trim(), cards = pendingCards.filter((m) => !needsPick(m.proposal));
    if (!words || busy || lockRef.current) return;
    if (!cards.length || !(YES.test(short) || NO.test(short))) return void prepare();
    stopAllCapture();
    forgetVoice();
    setText("");
    if (YES.test(short)) await acceptCards(cards); else await Promise.all(cards.map(discardCard));
    const done = ui(YES.test(short) ? "Hazırdır, əlavə etdim. Başqa nə lazımdır?" : "Yaxşı, ləğv etdim. Başqa nə lazımdır?");
    if (voiceReply) void say("room", done); else { setSaid(done); listenAgain(); }
  }
  /** The user has stopped speaking. With a hearing on the server the words wait for it, otherwise they go at once. */
  function hush() {
    if (sttRef.current?.server) { goRef.current = true; toggleVoice(); } else void sendSpoken();
  }
  const roomRef = useRef({ listen: () => {}, send: () => {}, hush: () => {} });
  roomRef.current = { listen: () => { if (voiceChat && !draft && !busy && voiceMode === "idle" && !text.trim()) toggleVoice(); }, send: () => void sendSpoken(), hush };
  useEffect(() => {
    if (!voiceChat || !listening || draft) return;
    const id = window.setTimeout(() => (text.trim() ? roomRef.current.hush() : stopAllCapture()), text.trim() ? 1600 : 45_000);
    return () => window.clearTimeout(id);
  }, [text, listening, voiceChat, draft, stopAllCapture]);
  useEffect(() => {
    if (!goRef.current || voiceMode !== "idle" || mending) return;
    goRef.current = false;
    if (voiceChat) roomRef.current.send();
  }, [voiceMode, mending, voiceChat]);

  function openVoice() {
    setVoiceChat(true);
    setSaid("");
    liveRef.current?.blur();
    unlockSpeech();   // still inside the tap: her voice may play later
    toggleVoice();
  }
  function closeVoice() {
    setVoiceChat(false);
    goRef.current = false;
    stopSpeaking();
    stopAllCapture();
    if (!detectMobile()) liveRef.current?.focus();
  }

  function toggleVoiceReply() {
    const on = !voiceReply;
    setVoiceReplyState(on);
    setVoiceReply(on);
    if (!on) stopSpeaking();
  }

  useEffect(() => {
    if (!open) {
      stopSpeaking();
      stopAllCapture();
      setErr("");
      setMicReady(false);
      setVoiceChat(false);
      serverSttRef.current = false;
      return;
    }
    api<{ server: boolean; hint: string | null }>("GET", "/transcribe/status").then((s) => { sttRef.current = s; }).catch(() => {});
    switchChat(null);   // every opening is a new conversation; the earlier ones are in the history
    if (starter) setText(starter);
    const onVis = () => {
      if (document.hidden) stopAllCapture();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      stopAllCapture();
    };
  }, [open, stopAllCapture]);

  useEffect(() => { if (open && talk) openVoice(); }, [open, talk]);   // eslint-disable-line react-hooks/exhaustive-deps

  /** Leaves this conversation for a new one, or for an earlier one. Answers still on their way belong to the one that was left. */
  function switchChat(id: string | null) {
    visitRef.current += 1;
    chatRef.current = id;
    stopSpeaking();
    stopAllCapture();
    setMessages([]);
    setDraft(null);
    setAlertsOpen(false);
    setHistoryOpen(false);
    forgetVoice();
    setText("");
    setScanImg(null);
    setErr("");
    lockRef.current = false;
    setBusy(false);
    setAccepting(false);
  }

  function forgetVoice() {
    mendRef.current += 1;
    partsRef.current = [];
    heardRef.current = null;
    setMending(false);
    setAsHeard("");
    setFailed(null);
  }

  /** The spoken text is in the box; now it is mended, unless the user changes or sends it first. */
  async function mend(spoken: string, more: Promise<string> | null = null) {
    if (!spoken.trim() && !more) return;
    const mine = ++mendRef.current;
    setAsHeard("");
    setMending(true);
    try {
      const other = more ? await Promise.race([more.catch(() => ""), new Promise<string>((res) => window.setTimeout(() => res(""), 12_000))]) : "";
      if (mine !== mendRef.current) return;
      heardRef.current = [spoken, ...(other ? [other] : []), ...(heardRef.current || [])].filter(Boolean).slice(0, 5);
      const better = await mendHeard(heardRef.current, appLang);
      if (mine !== mendRef.current || textRef.current.trim() !== spoken.trim() || !better || better === spoken) return;
      setText(better);
      setAsHeard(spoken);
    } finally {
      if (mine === mendRef.current) setMending(false);
    }
  }

  const written = async (audio: string, mime: string) => cleanSpokenTranscript((await api<{ text: string }>("POST", "/transcribe", { audio, mime, lang: LANGS[langIdx].code })).text || "", members);

  /** A recording → text in the box. When it fails the recording is kept, so nothing has to be said twice. */
  async function sendRecording(audio: string, mime: string) {
    const visit = visitRef.current;
    setErr("");
    setFailed(null);
    setVoiceMode("transcribing");
    try {
      const said = await written(audio, mime);
      if (visit !== visitRef.current) return;
      const next = [textRef.current.trim(), said].filter(Boolean).join(" ");
      heardRef.current ||= [];
      setText(next);
      textRef.current = next;
      void mend(next);
    } catch (e: any) {
      if (visit !== visitRef.current) return;
      setErr(e?.message || C.sttFailed);
      setFailed({ audio, mime });
    } finally {
      setVoiceMode("idle");
    }
  }

  async function openChat(chat: Chat) {
    if (chat.id === chatRef.current) return setHistoryOpen(false);
    switchChat(chat.id);
    const visit = visitRef.current;
    setBusy(true);
    setAccepting(true);   // busy without "thinking…"
    try {
      const all = await api<any[]>("GET", `/messages?chat_id=${encodeURIComponent(chat.id)}`);
      if (visit === visitRef.current) setMessages(all.filter((m) => m.kind !== "system" || m.proposal));
    } catch (e: any) {
      if (visit === visitRef.current) setErr(e?.message || C.error);
    } finally {
      if (visit === visitRef.current) { setBusy(false); setAccepting(false); }
    }
  }

  useEffect(() => {
    // a plan can be longer than the screen: show it from the question down, not from its last card
    const target = !thinking && messages.at(-1)?.proposal_state === "pending" ? lastAskRef.current : chatEndRef.current;
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [messages.length, thinking, open]);

  useEffect(() => {
    const el = liveRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextH = Math.min(el.scrollHeight, 140);
    el.style.height = `${nextH}px`;
    el.style.overflowY = el.scrollHeight > 140 ? "auto" : "hidden";
    if (el.scrollHeight > 140) el.scrollTop = el.scrollHeight;
  }, [text, open]);

  async function startAnim(existingStream: MediaStream | null, useAnalyser: boolean) {
    stopAnim();
    const myGen = animGenRef.current;
    let analyser: AnalyserNode | null = null;
    if (useAnalyser && typeof navigator !== "undefined") {
      try {
        const stream = existingStream || (await navigator.mediaDevices?.getUserMedia(MIC));
        if (myGen !== animGenRef.current) {
          if (!existingStream && stream) stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (stream) {
          const AC = window.AudioContext || (window as any).webkitAudioContext;
          if (AC) {
            const ctx = new AC();
            if (ctx.state === "suspended") await ctx.resume().catch(() => {});
            analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            ctx.createMediaStreamSource(stream).connect(analyser);
            audioRef.current = { ctx, stream: existingStream ? undefined : stream };
          } else if (!existingStream) {
            audioRef.current = { stream };
          }
        }
      } catch {}
    }
    if (myGen !== animGenRef.current) return;
    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const tick = () => {
      if (myGen !== animGenRef.current) return;
      let amp = 0.08 + pulseRef.current * 0.45;
      pulseRef.current *= 0.9;
      if (analyser && bins) {
        analyser.getByteFrequencyData(bins);
        let sum = 0;
        for (let i = 0; i < 24; i++) sum += bins[i];
        amp = Math.max(amp, Math.min(1, sum / (24 * 170)));
      }
      if (orbRef.current) {
        document.documentElement.style.setProperty("--level", amp.toFixed(2));
        orbRef.current.style.transform = `scale(${(1 + amp * 0.1).toFixed(3)})`;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  async function startRecorderFallback() {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setErr(C.noSpeechApi);
      return;
    }
    if (sttRef.current && !sttRef.current.server) {   // say so before recording, not after
      setErr(ui(sttRef.current.hint || "") || C.sttFailed);
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(MIC);
    } catch {
      setErr(C.micDenied);
      return;
    }
    const chunks: Blob[] = [];
    const mimeOpt = pickAudioMime();
    const recorder = mimeOpt ? new MediaRecorder(stream, { mimeType: mimeOpt, audioBitsPerSecond: 64_000 }) : new MediaRecorder(stream);
    mediaRef.current = { recorder, stream };

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = async () => {
      if (mediaRef.current.timer) window.clearTimeout(mediaRef.current.timer);
      stream.getTracks().forEach((t) => t.stop());
      mediaRef.current = {};
      stopAnim();
      if (!chunks.length) {
        setVoiceMode("idle");
        setErr(C.emptyAudio);
        return;
      }
      const mime = recorder.mimeType || mimeOpt || (detectIOS() ? "audio/mp4" : "audio/webm");
      try {
        await sendRecording(await readBase64(new Blob(chunks, { type: mime })), mime);
      } catch {
        setVoiceMode("idle");
        setErr(C.audioUnread);
      }
    };

    recorder.start();
    setVoiceMode("listening");
    startAnim(stream, true);
    mediaRef.current.timer = window.setTimeout(() => {
      if (mediaRef.current.recorder?.state !== "inactive") {
        try { mediaRef.current.recorder?.stop(); } catch {}
      }
    }, 120_000);
  }

  async function handleAudioFile(file: File | undefined) {
    if (!file || transcribing) return;
    stopAllCapture();
    try {
      await sendRecording(await readBase64(file), file.type || (detectIOS() ? "audio/mp4" : "audio/webm"));
    } catch {
      setErr(C.audioUnread);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function toggleVoice(langOverride?: string) {
    if (transcribing) return;
    if (listening) {
      const rec = recRef.current;
      if (!rec) return stopAllCapture();
      // let the recogniser finish the last words instead of cutting them off
      wantListenRef.current = false;
      setVoiceMode("transcribing");
      try { rec.stop(); } catch {}
      window.setTimeout(() => { if (recRef.current === rec) rec.onend?.(); }, 1800);
      return;
    }
    setErr("");
    setFailed(null);
    setAsHeard("");
    mendRef.current += 1;
    setMending(false);
    stopSpeaking(); // the mic must not hear Leyla's own voice
    if (typeof window !== "undefined" && !window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      setErr(C.httpsOnly);
      return;
    }
    const isIOS = detectIOS();
    const isMobile = detectMobile();
    const SR = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
    if (!SR || serverSttRef.current) {
      startRecorderFallback();
      return;
    }

    const lang = langOverride || LANGS[langIdx].bcp;
    wantListenRef.current = true;
    committedTextRef.current = text.trim();
    const before = text.trim();
    let doneParts: string[][] = [];
    partsRef.current = [];
    // a computer can also record: the server's hearing helps to settle doubtful words (a phone gives the microphone to one at a time)
    if (!isMobile && !isNative() && sttRef.current?.server && window.MediaRecorder) {
      navigator.mediaDevices?.getUserMedia(MIC).then((stream) => {
        if (!wantListenRef.current || backupRef.current) return stream.getTracks().forEach((t) => t.stop());
        const mimeType = pickAudioMime(), chunks: Blob[] = [];
        const recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 64_000 });
        recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        recorder.start();
        backupRef.current = { recorder, chunks };
      }).catch(() => {});
    }
    /** listening is over: the text is there, and everything that was heard goes to be mended */
    const finish = (rec?: any) => {
      stopAnim();
      setVoiceMode("idle");
      const spoken = committedTextRef.current.trim();
      const sound: Promise<{ audio?: string; mime?: string }> | null = isNative() && sttRef.current?.server ? rec?.recording : null;
      const audio = sound ? sound.then(async (s) => (s.audio ? [before, await written(s.audio, s.mime || "audio/mp4")].filter(Boolean).join(" ") : "")) : endBackup(true).then(async (blob) => (blob && blob.size < 8e6 ? [before, await written(await readBase64(blob), blob.type)].filter(Boolean).join(" ") : ""));
      audio.catch(() => {});
      if (spoken === before) return;
      heardRef.current = otherHearings(partsRef.current, before);
      void mend(spoken, audio);
    };

    let noSpeechCount = 0;

    const startSession = (sessionLang: string) => {
      if (!wantListenRef.current) return;
      const base = committedTextRef.current ? committedTextRef.current + " " : "";
      let sessionFinal = "";
      let sessionInterim = "";
      let sessionParts: string[][] = [];
      const rec = new SR();
      rec.lang = sessionLang;
      rec.interimResults = true;
      rec.continuous = !isMobile || isNative();
      rec.words = members.map((m) => m.full_name);   // only the phone app reads it
      rec.maxAlternatives = 5;
      buildSpeechGrammar(rec, members);

      rec.onstart = () => {
        if (recRef.current !== rec) return;
        setMicReady(true);
      };

      rec.onaudiostart = () => {
        if (recRef.current !== rec) return;
        setMicReady(true);
      };

      rec.onresult = (e: any) => {
        if (recRef.current !== rec) return;
        noSpeechCount = 0;
        let finalPart = "";
        let interimPart = "";
        sessionParts = [];
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          const chunk = pickBestAlternative(r, members);
          if (!chunk) continue;
          sessionParts.push([...new Set([chunk, ...Array.from({ length: r.length }, (_, k) => String(r[k]?.transcript || "").trim())])].filter(Boolean));
          if (r.isFinal) finalPart += (finalPart ? " " : "") + cleanSpokenTranscript(chunk, members);
          else interimPart += (interimPart ? " " : "") + cleanSpokenTranscript(chunk, members);
        }
        partsRef.current = [...doneParts, ...sessionParts];
        sessionFinal = finalPart;
        sessionInterim = interimPart;
        pulseRef.current = 1;
        const combined = [base.trim(), finalPart, interimPart].filter(Boolean).join(" ");
        setText(combined);
      };

      rec.onerror = (e: any) => {
        if (recRef.current !== rec) return;
        if (e.error === "no-speech" && wantListenRef.current) {
          noSpeechCount += 1;
          // Keep recRef intact so onend restarts smoothly; switch az-AZ -> tr-TR if WebKit stalls
          if (isIOS && !isNative() && noSpeechCount >= 2 && sessionLang === "az-AZ") {   // elsewhere a pause is only a pause
            noSpeechCount = 0;
            try { rec.abort?.(); } catch {}
            recRef.current = null;
            return startSession("tr-TR");
          }
          return;
        }
        recRef.current = null;
        if (e.error === "aborted") {
          stopAnim();
          setVoiceMode("idle");
          return;
        }
        if (e.error === "language-not-supported" && sessionLang === "az-AZ") {
          return startSession("tr-TR");
        }
        wantListenRef.current = false;
        const kept = [committedTextRef.current, sessionFinal || sessionInterim].filter(Boolean).join(" ").trim();
        if (kept) { setText(kept); textRef.current = kept; }
        stopAnim();
        setVoiceMode("idle");
        if ((isMobile || sttRef.current?.server) && ["network", "service-not-allowed", "language-not-supported"].includes(e.error) && typeof MediaRecorder !== "undefined") {
          void endBackup(false);
          serverSttRef.current = true;
          return startRecorderFallback();
        }
        void endBackup(false);
        setErr(
          e.error === "not-allowed"
            ? C.micDenied
            : e.error === "no-speech"
              ? C.noSpeech
              : e.error === "network"
                ? C.sttNetwork
                : C.sttError + e.error
        );
      };

      rec.onend = () => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        const tail = cleanSpokenTranscript([sessionFinal, sessionInterim].filter(Boolean).join(" "), members);
        if (tail) {
          committedTextRef.current = [committedTextRef.current, tail].filter(Boolean).join(" ");
          setText(committedTextRef.current);
          textRef.current = committedTextRef.current;
          doneParts = partsRef.current;
        }
        if (wantListenRef.current) {
          window.setTimeout(() => {
            if (wantListenRef.current) startSession(sessionLang);
          }, 90);
          return;
        }
        finish(rec);
      };

      recRef.current = rec;
      setMicReady(false);
      setVoiceMode("listening");
      try {
        rec.start();
      } catch {
        recRef.current = null;
        wantListenRef.current = false;
        setMicReady(false);
        setVoiceMode("idle");
        setErr(C.micFailed);
        return;
      }
    };

    startSession(lang);
  }

  const toBakuInput = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(new Date(iso).getTime() + 4 * 3600e3);
    return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 16);
  };

  async function handleScanImage(file: File | undefined) {
    if (!file) return;
    setErr("");
    try {
      setScanImg({ ...(await shrinkPhoto(file)), name: file.name || "scan.jpg" });
      if (!text.trim()) setText(C.imagePrompt);
    } catch (e: any) {
      setErr(e?.message || C.imageUnread);
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  }

  function openEditorFor(card: any) {
    setDraft(card);
    setStep(1);
    setAlertsOpen(false);
    setTitle(card.proposal.title || text.trim());
    setNotes(card.proposal.description || "");
    setSelected(new Set(card.proposal.assignee_ids?.length ? card.proposal.assignee_ids : [meId]));
    setRemindAt(toBakuInput(card.proposal.due_at || card.proposal.remind_at || new Date(Date.now() + 3600e3).toISOString()));
    setRems(remindersOf(card.proposal));
    setDurationMin(card.proposal.duration_min || 30);
    setPriority(card.proposal.priority === "urgent" ? "urgent" : card.proposal.priority === "high" ? "high" : "normal");
    setSubtasksText(Array.isArray(card.proposal.subtasks) ? card.proposal.subtasks.join("\n") : "");
  }

  async function prepare() {
    if ((!text.trim() && !scanImg) || busy || lockRef.current) return;
    lockRef.current = true;
    stopAllCapture();
    const aloud = voiceChat && voiceReply;
    if (aloud) unlockSpeech();
    const sentPrompt = text.trim() || C.imagePrompt;
    const sentImg = scanImg;
    // the planner is told that the words were spoken, and what else they may have been
    const heard = heardRef.current || partsRef.current.length || listening ? [...new Set([...(heardRef.current || []), asHeard, ...otherHearings(partsRef.current)])].filter((t) => t && t !== sentPrompt).slice(0, 4) : null;
    forgetVoice();
    setText("");
    setScanImg(null);
    setBusy(true);
    setErr("");
    setPlanningPhase(false);
    const tempId = "temp-" + Date.now(), visit = visitRef.current;
    setMessages((prev) => [...prev, { id: tempId, sender: "user", body: sentPrompt, created_at: new Date().toISOString() }]);
    const phaseTimer = window.setTimeout(() => setPlanningPhase(true), 4000);
    try {
      const returned = await api<any[]>("POST", "/messages", {
        body: sentPrompt,
        voice: Boolean(heard),
        ...(heard ? { heard } : {}),
        lang: appLang,
        chat_id: chatRef.current || "new",
        ...(sentImg ? { image: { mime: sentImg.mime, data: sentImg.data } } : {}),
      });
      if (visit !== visitRef.current) return;
      chatRef.current = returned[0]?.chat_id || null;
      returned.forEach((m) => freshRef.current.add(m.id));
      const replaced = new Set(returned.flatMap((m) => m.proposal?.replaces || []));
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId).map((m) => (replaced.has(m.id) ? { ...m, proposal_state: "rejected" } : m)),
        ...returned,
      ]);
      const aiError = returned.find((m) => m.proposal?.ai_error)?.proposal.ai_error;
      if (aiError) setErr(aiError);
      const replies = returned.filter((m) => m.sender === "ai" && m.body);
      // Leyla's own words say it all; the card texts are read only when there are none (no AI)
      const spoken = replies.some((m) => !m.proposal) ? replies.filter((m) => !m.proposal) : replies;
      if (spoken.length && aloud && voiceReplyOn()) void say(spoken[0].id, spoken.map((m) => m.body).join("\n"));
      else if (voiceChat) { setSaid(spoken.map((m) => m.body).join(" ")); listenAgain(); }
    } catch (e: any) {
      if (visit !== visitRef.current) return;
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      if (!textRef.current.trim()) setText(sentPrompt);   // not over something typed in the meantime
      setScanImg((cur) => cur || sentImg);
      setErr(e?.message || C.error);
    } finally {
      window.clearTimeout(phaseTimer);
      if (visit === visitRef.current) { lockRef.current = false; setBusy(false); }
    }
  }

  const patchCard = (id: string, patch: any) => setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, proposal: { ...m.proposal, ...patch } } : m)));

  /** The task gets another time: its reminders keep their distance to it. */
  function changeDue(next: string) {
    const from = new Date(remindAt + ":00+04:00"), to = new Date(next + ":00+04:00");
    if (!Number.isNaN(+from) && !Number.isNaN(+to)) setRems((list) => shiftReminders(list, from.toISOString(), to.toISOString()));
    setRemindAt(next);
  }

  function pickPerson(cardId: string, name: string, id: string) {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== cardId) return m;
        const p = m.proposal;
        const others = (p.assignee_ids || []).filter((x: string) => !p.ambiguous.find((a: any) => a.name === name)?.ids.includes(x));
        return {
          ...m,
          proposal: {
            ...p,
            assignee_ids: [...others, id],
            ambiguous: p.ambiguous.map((a: any) => (a.name === name ? { ...a, picked: id } : a)),
          },
        };
      }),
    );
  }

  async function acceptCard(card: any, asTask = false) {
    const p = card.proposal || {};
    if (p.kind === "program") {
      const { title, description, icon, start_day, end_day, weekdays, start_time, end_time, step_min } = p;
      await api("POST", `/messages/${card.id}/confirm`, { title, description, icon, start_day, end_day, weekdays, start_time, end_time, step_min, lang: appLang });
      setMessages((prev) => prev.map((m) => (m.id === card.id ? { ...m, proposal_state: "confirmed" } : m)));
      return;
    }
    const assignee_ids = p.assignee_ids?.length ? p.assignee_ids : [meId];
    const ping = p.kind === "reminder" && !asTask;
    const body = ping || asTask
      ? { title: p.title, assignee_ids, reminders: remindersOf(p), ...(asTask && { as: "task" }) }
      : {
          title: p.title || card.body || C.task,
          description: p.description || undefined,
          assignee_ids,
          due_at: p.due_at || p.remind_at || null,
          reminders: remindersOf(p), // only the ones on the card: a deadline is not a reminder
          duration_min: p.all_day ? null : p.duration_min || 30,
          priority: p.priority || "normal",
          subtasks: Array.isArray(p.subtasks) ? p.subtasks : [],
        };
    const r = await api<any>("POST", `/messages/${card.id}/confirm`, { ...body, lang: appLang });
    const saved = asTask ? { kind: undefined, due_at: r.task?.due_at, task_id: r.task?.id } : ping ? { reminders: r.reminders } : { due_at: r.task?.due_at || p.due_at || p.remind_at || null, task_id: r.task?.id };
    setMessages((prev) => prev.map((m) => (m.id === card.id ? { ...m, proposal_state: "confirmed", proposal: { ...p, ...saved } } : m)));
  }

  async function acceptCards(cards: any[], asTask = false) {
    if (!cards.length || lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setAccepting(true);
    setErr("");
    let saved = 0;
    try {
      for (const card of cards) {
        await acceptCard(card, asTask);
        saved += 1;
      }
    } catch (e: any) {
      setErr(e?.message || C.saveError);
    } finally {
      if (saved) onCreated();
      lockRef.current = false;
      setBusy(false);
      setAccepting(false);
    }
  }
  const quickAcceptCard = (card: any) => acceptCards([card]);

  async function applyChange(card: any, choice: { ids: string[]; scope?: string }) {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setAccepting(true);   // saving is not thinking
    setErr("");
    try {
      await api("POST", `/messages/${card.id}/confirm`, { ...choice, lang: appLang });
      setMessages((prev) => prev.map((m) => (m.id === card.id ? { ...m, proposal_state: "confirmed", proposal: { ...m.proposal, items: m.proposal.items.filter((x: any) => choice.ids.includes(x.id)) } } : m)));
      onCreated();
    } catch (e: any) {
      setErr(e?.message || C.saveError);
    } finally {
      lockRef.current = false;
      setBusy(false);
      setAccepting(false);
    }
  }

  const pendingCards = messages.filter((m) => m.proposal && m.proposal_state === "pending" && m.proposal.kind !== "edit" && m.proposal.kind !== "replan");
  // a card that still asks "which one?" waits for the answer
  const acceptAllPending = () => acceptCards(pendingCards.filter((m) => !needsPick(m.proposal)));

  async function discardCard(card: any) {
    setErr("");
    try {
      await api("POST", `/messages/${card.id}/reject`);
      setMessages((prev) => prev.map((m) => (m.id === card.id ? { ...m, proposal_state: "rejected" } : m)));
    } catch (e: any) {
      setErr(e?.message || C.saveError);
    }
  }

  async function confirm() {
    if (!draft || !title.trim() || !selected.size || lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setErr("");
    try {
      const dueDate = remindAt ? new Date(remindAt + ":00+04:00") : null;
      const p = draft.proposal;
      const due_at = dueDate && !isNaN(dueDate.getTime()) ? dueDate.toISOString() : null;
      const subtasks = subtasksText.split("\n").map((s) => s.trim()).filter(Boolean);
      // a new time makes an all-day task one with an hour
      const all_day = Boolean(p.all_day && due_at && +new Date(due_at) === +new Date(p.due_at));
      const r = await api<any>("POST", `/messages/${draft.id}/confirm`, {
        all_day,
        title: title.trim(),
        description: notes.trim() || undefined,
        assignee_ids: [...selected],
        due_at,
        reminders: rems,
        duration_min: durationMin,
        priority,
        subtasks,
        lang: appLang,
      });
      setMessages((prev) => prev.map((m) =>
        m.id === draft.id
          ? { ...m, proposal_state: "confirmed", proposal: { ...p, all_day, task_id: r.task?.id, title: title.trim(), description: notes.trim() || p.description, assignee_ids: [...selected], due_at, reminders: rems, duration_min: durationMin, priority, subtasks } }
          : m,
      ));
      setDraft(null);
      setAlertsOpen(false);
      onCreated();
    } catch (e: any) {
      setErr(e?.message || C.saveError);
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  async function cancelDraft() {
    setDraft(null);
    setAlertsOpen(false);
  }

  /** a message or its card */
  const drawMessage = (m: any) => {
    const isMine = m.sender === "user";
    const isProposal = Boolean(m.proposal && m.proposal.kind !== "edit" && m.proposal.kind !== "replan");
    if (isProposal && m.proposal.kind === "program") {
      return <ProgramCard key={m.id} card={m} lang={appLang} busy={busy} onAccept={() => quickAcceptCard(m)} onChange={(patch) => patchCard(m.id, patch)} onDiscard={() => discardCard(m)} />;
    }
    if (isProposal && m.proposal.kind === "reminder") {
      return (
        <ReminderCard
          key={m.id}
          card={m}
          members={members}
          lang={appLang}
          busy={busy}
          waiting={needsPick(m.proposal)}
          onAccept={() => quickAcceptCard(m)}
          onMakeTask={() => acceptCards([m], true)}
          onChange={(patch) => patchCard(m.id, patch)}
          onDiscard={() => discardCard(m)}
          onPick={(name, id) => pickPerson(m.id, name, id)}
        />
      );
    }
    if (isProposal) {
      return (
        <PlanCard
          key={m.id}
          card={m}
          members={members}
          lang={appLang}
          busy={busy}
          onAccept={() => quickAcceptCard(m)}
          onEdit={() => openEditorFor(m)}
          onDiscard={() => discardCard(m)}
          onPick={(name, id) => pickPerson(m.id, name, id)}
          meId={meId}
          onShow={onShowTask}
          onReminders={(reminders) => patchCard(m.id, { reminders })}
        />
      );
    }
    return (
      <section
        key={m.id}
        ref={m.id === lastAskId ? lastAskRef : undefined}
        className={`flex shrink-0 scroll-mt-1 flex-col ${isMine ? "items-end" : "items-start"}`}
      >
          {/* the assistant has just said it in its own words */}
          {!(m.proposal?.kind === "edit" && m.proposal.source === "ai") && (
          <div className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${isMine ? "chat-ask max-w-[85%] rounded-[24px] rounded-tr-lg bg-lilac/55 px-4 py-3 text-[16px] leading-snug text-ink" : `max-w-full text-[16px] leading-[1.65] text-ink ${freshRef.current.has(m.id) ? "chat-reveal" : ""}`}`}>
            <EmojiText text={m.body || ""} size={20} />
          </div>
          )}
          {m.proposal?.kind === "edit" && <ChangeCard card={m} members={members} lang={appLang} busy={busy} onApply={(choice) => applyChange(m, choice)} onDiscard={() => discardCard(m)} onShow={onShowTask} />}
          {m.proposal?.kind === "replan" && <OverdueCard card={m} lang={appLang} onItems={(items) => { patchCard(m.id, { items }); onCreated(); }} onError={setErr} />}
          {voiceChat && !isMine && m.proposal?.kind !== "edit" && (
            <button
              type="button"
              onClick={() => {
                if (speakingId === m.id) return stopSpeaking();
                setErr("");
                unlockSpeech();
                void say(m.id, m.body || "");
              }}
              aria-label={speakingId === m.id ? C.stop : C.play}
              className="mt-0.5 grid h-8 w-8 place-items-center rounded-full bg-transparent text-ink-3 transition hover:text-ink"
            >
              {speakingId === m.id ? <Square size={12} fill="currentColor" /> : <Volume2 size={15} />}
            </button>
          )}
      </section>
    );
  };

  const turnCards = messages.slice(messages.findLastIndex((m) => m.sender === "user") + 1).filter((m) => m.proposal && m.proposal_state !== "rejected");
  const lastAsk = messages.findLast((m) => m.sender === "user")?.body || "";

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          stopAllCapture();
          onClose();
        }
      }}
    >
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="dim fixed inset-0 z-50"
              />
            </Dialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 flex justify-end">
              <Dialog.Content asChild forceMount>
                <motion.div
                  initial={{ x: "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "100%" }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  style={{ willChange: "transform" }}
                  className="pointer-events-auto relative flex h-[100dvh] w-full flex-col overflow-hidden bg-sheet text-ink shadow-[-20px_0_50px_rgba(0,0,0,0.2)] outline-none sm:max-w-[540px]"
                >
                  <AnimatePresence>
                    {voiceChat && !draft && (
                      <VoiceRoom
                        mood={listening ? "listening" : thinking || transcribing || mending ? "thinking" : speakingId ? "speaking" : "idle"}
                        status={transcribing || mending ? ui("Səs mətnə çevrilir…") : listening ? (micReady ? C.listening : C.micOpening) : thinking ? C.thinking : speakingId ? ui("Toxunun və sözünü kəsin") : ui("Danışmaq üçün toxunun")}
                        caption={text.trim() || (thinking ? lastAsk : said)}
                        mine={Boolean(text.trim()) || thinking}
                        error={err}
                        sound={voiceReply}
                        waiting={transcribing || busy}
                        mainLabel={listening ? C.stop : speakingId ? ui("Sözünü kəs") : C.mic}
                        mainRef={orbRef}
                        onMain={() => (speakingId ? stopSpeaking() : listening && text.trim() ? hush() : toggleVoice())}
                        onSound={toggleVoiceReply}
                        onType={closeVoice}
                        onLeave={() => { closeVoice(); if (talk) onClose(); }}
                      >
                        {turnCards.length ? turnCards.map(drawMessage) : null}
                      </VoiceRoom>
                    )}
                  </AnimatePresence>
                  {/* Seamless Top Bar (no harsh divider line) */}
                  <div className="flex shrink-0 items-center justify-between gap-1 px-3 py-2.5 sm:gap-2 sm:px-6 sm:py-4 relative">
                    <div className="flex items-center gap-2.5">
                      {(historyOpen || draft) && <button
                        type="button"
                        onClick={() => {
                          if (historyOpen) setHistoryOpen(false);
                          else if (step === 2) setStep(1);
                          else cancelDraft();
                        }}
                        aria-label={C.back}
                        className="grid h-9 w-9 max-sm:h-11 max-sm:w-11 place-items-center rounded-full bg-transparent text-ink-2 transition hover:bg-ink/[0.06] hover:text-ink"
                      >
                        <ChevronLeft size={20} />
                      </button>}
                      <Dialog.Title className="font-display text-[17px] font-semibold tracking-[-0.02em] text-ink max-sm:pointer-events-none max-sm:absolute max-sm:inset-x-28 max-sm:text-center">
                        {historyOpen ? ui("Söhbətlər") : draft ? C.planTitle : "Tasker AI"}
                      </Dialog.Title>
                      <Dialog.Description className="sr-only">Tasker AI Planner</Dialog.Description>
                    </div>
                    {!draft && (
                      <div className="ml-auto flex items-center gap-1">
                        {(historyOpen || messages.length > 0) && (
                          <button type="button" onClick={() => switchChat(null)} aria-label={ui("Yeni söhbət")} title={ui("Yeni söhbət")} className="grid h-9 w-9 max-sm:h-11 max-sm:w-11 place-items-center rounded-full text-ink-2 transition hover:bg-ink/[0.06] hover:text-ink">
                            <SquarePen size={18} />
                          </button>
                        )}
                        <button type="button" onClick={() => { stopAllCapture(); setHistoryOpen((o) => !o); }} aria-pressed={historyOpen} aria-label={ui("Əvvəlki söhbətlər")} title={ui("Əvvəlki söhbətlər")} className={`grid h-9 w-9 max-sm:h-11 max-sm:w-11 place-items-center rounded-full transition hover:bg-ink/[0.06] max-sm:absolute max-sm:left-3 ${historyOpen ? "text-lilac-deep max-sm:hidden" : "text-ink-2 hover:text-ink"}`}>
                          <History size={19} />
                        </button>
                      </div>
                    )}
                    <Dialog.Close asChild>
                      <button
                        type="button"
                        aria-label={C.close}
                        className="grid h-9 w-9 max-sm:h-11 max-sm:w-11 place-items-center rounded-full bg-transparent text-ink-2 transition hover:bg-ink/[0.06] hover:text-ink"
                      >
                        <X size={19} />
                      </button>
                    </Dialog.Close>
                  </div>

                  {/* Spacious Full-Height Canvas */}
                  <div className="chat-foot soft-scroll flex min-h-0 w-full flex-1 flex-col overflow-y-auto px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-7 sm:pb-6 sm:pt-2">
        {historyOpen ? (
          <ChatHistory lang={appLang} current={chatRef.current} onOpen={openChat} />
        ) : !draft ? (
          <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
            <div role="log" aria-live="polite" aria-label={ui("Söhbət")} className="chat-list soft-scroll -mx-4 min-h-0 flex-1 px-4 overflow-y-auto overscroll-contain">
              <div className="flex flex-col gap-5 pb-6 pt-4">
              {messages.length === 0 && !chatRef.current ? (
                <div className="chat-hello flex flex-col items-start px-1 pt-[clamp(0.5rem,9vh,6rem)] sm:pt-[clamp(1.5rem,14vh,8rem)]">
                  <CopilotOrb size={64} mode="idle" />
                  <h2 className="mt-5 font-display text-[34px] font-semibold leading-[1.12] tracking-[-0.035em]">
                    {myName && <span className="chat-name block">{ui("Salam")}, {myName}</span>}
                    <span className="block text-ink-3">{C.question}</span>
                  </h2>
                  <div className="mt-7 flex flex-col items-start gap-2.5">
                    {[
                      { icon: <Calendar size={18} />, title: C.s3t, action: () => { setText(C.s3p); liveRef.current?.focus(); } },
                      { icon: <Bell size={18} />, title: C.s4t, action: () => { setText(C.s4p); liveRef.current?.focus(); } },
                      { icon: <ListChecks size={18} />, title: C.s1t, action: () => { setText(C.s1p); liveRef.current?.focus(); } },
                      { icon: <ImageIcon size={18} />, title: C.s2t, action: () => imageInputRef.current?.click() },
                    ].map((s) => (
                      <button key={s.title} type="button" onClick={s.action} className="inline-flex h-12 items-center gap-3 rounded-full bg-ink/[0.045] px-5 text-[15px] font-medium text-ink transition hover:bg-ink/[0.08] active:scale-[0.98] [&_svg]:text-lilac-deep">
                        {s.icon}{s.title}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map(drawMessage)
              )}

              {thinking && (
                <div role="status" className="flex items-center gap-2.5 py-1 text-[16px] font-medium">
                  <CopilotOrb size={30} mode="thinking" />
                  <span className="chat-shimmer">{planningPhase ? C.planning : C.thinking}</span>
                </div>
              )}

              {pendingCards.length > 1 && (!busy || accepting) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={acceptAllPending}
                  className="self-start inline-flex items-center gap-1.5 rounded-full border border-lilac-deep/45 bg-lilac/40 px-4 py-1.5 text-[12.5px] font-semibold text-lilac-ink transition hover:bg-lilac"
                >
                  <Check size={14} /> {C.acceptAll} ({pendingCards.length})
                </button>
              )}
              <div ref={chatEndRef} />
              </div>
            </div>

            {/* Bottom-anchored Suggestions + Pill Composer */}
            <div className="relative isolate shrink-0 flex flex-col gap-3">
              {scanImg && (
                <div className="flex items-center justify-between rounded-xl border border-lilac-deep/40 bg-lilac/25 px-3 py-2 text-[12px] font-semibold text-lilac-ink">
                  <span className="flex min-w-0 items-center gap-2">
                    <img src={`data:${scanImg.mime};base64,${scanImg.data}`} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> <span className="truncate">{scanImg.name}</span>
                  </span>
                  <button type="button" onClick={() => setScanImg(null)} className="text-[11px] underline">
                    {C.remove}
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <div className={`flex items-end gap-1.5 p-1.5 max-sm:flex-wrap max-sm:rounded-[28px] sm:rounded-[24px] border border-line-strong bg-white shadow-[0_10px_34px_-16px_rgba(35,33,43,.32)] transition-colors focus-within:border-lilac-deep`}>
                  <button
                    type="button"
                    disabled={transcribing || listening}
                    onClick={() => imageInputRef.current?.click()}
                    aria-label={C.scan}
                    title={C.scan}
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-2 transition hover:bg-ink/[0.05] hover:text-ink disabled:opacity-45`}
                  >
                    <ImageIcon size={19} />
                  </button>
                  <textarea
                    ref={liveRef}
                    rows={1}
                    autoFocus={!detectMobile()}   // on a phone the keyboard waits for a tap
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      setAsHeard("");
                      if (!e.target.value.trim()) forgetVoice();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (text.trim() || scanImg)) {
                        e.preventDefault();
                        prepare();
                      }
                    }}
                    placeholder={C.placeholder}
                    className={`min-h-10 min-w-0 flex-1 resize-none overflow-hidden border-0 bg-transparent py-2.5 leading-snug text-ink outline-none placeholder:text-ink-3 max-sm:order-first max-sm:basis-full max-sm:px-3 text-[16px] sm:text-[15px]`}
                  />
                  <button type="button" onClick={openVoice} aria-label={ui("Səslə danış")} title={ui("Səslə danış")} className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition max-sm:ml-auto ${text.trim() || scanImg ? "text-ink-2 hover:bg-ink/[0.05]" : "text-ink-2 hover:bg-ink/[0.05] hover:text-ink max-sm:bg-lilac-deep max-sm:text-white"}`}>
                      <Mic size={19} />
                    </button>
                  <button
                    type="button"
                    disabled={busy || transcribing || (!text.trim() && !scanImg)}
                    onClick={prepare}
                    aria-label={C.send}
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lilac-deep text-white transition hover:opacity-90 disabled:bg-ink/10 disabled:text-ink-3 ${!text.trim() && !scanImg ? "max-sm:hidden" : ""}`}
                  >
                    <ArrowUp size={19} strokeWidth={2.5} />
                  </button>
                </div>
                {(mending || transcribing || asHeard) && (
                  <p role="status" className="flex items-center gap-2 px-1 text-[12.5px] text-ink-2">
                    {asHeard && !mending ? (
                      <>
                        {ui("Eşidilən sözlər düzəldildi")}
                        <button type="button" onClick={() => { setText(asHeard); setAsHeard(""); }} className="font-semibold text-lilac-ink hover:underline">{ui("Geri al")}</button>
                      </>
                    ) : (
                      <><Loader2 size={13} className="animate-spin" />{ui("Səs mətnə çevrilir…")}</>
                    )}
                  </p>
                )}
                {err && (
                  <p role="alert" className="px-1 text-[12.5px] font-semibold text-rose-ink">
                    {err}
                    {failed && !transcribing && <button type="button" onClick={() => sendRecording(failed.audio, failed.mime)} className="ml-2 underline">{ui("Yenidən cəhd et")}</button>}
                  </p>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                capture
                hidden
                onChange={(e) => handleAudioFile(e.target.files?.[0])}
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => handleScanImage(e.target.files?.[0])}
              />
            </div>
          </div>
        ) : (
          (() => {
            const pad = (n: number) => String(n).padStart(2, "0");
            const baseDate = remindAt ? remindAt.slice(0, 10) : (() => {
              const b = new Date(Date.now() + 4 * 3600e3);
              return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
            })();
            const [hh, mm] = (remindAt ? remindAt.slice(11, 16) : "10:00").split(":").map(Number);
            const curMin = (Number.isFinite(hh) ? hh : 10) * 60 + (Number.isFinite(mm) ? mm : 0);
            const fmtM = (m: number) => {
              const w = ((m % 1440) + 1440) % 1440;
              return `${pad(Math.floor(w / 60))}:${pad(w % 60)}`;
            };
            const setMinutes = (m: number) => {
              const w = ((m % 1440) + 1440) % 1440;
              changeDue(`${baseDate}T${fmtM(w)}`);
            };
            const rangeText = `${fmtM(curMin)}–${fmtM(curMin + durationMin)}`;
            const durText =
              durationMin < 60
                ? `${durationMin} ${C.min}`
                : durationMin % 60
                  ? `${Math.floor(durationMin / 60)} ${C.hour} ${durationMin % 60} ${C.min}`
                  : `${durationMin / 60} ${C.hour}`;

            const todayKey = (() => {
              const b = new Date(Date.now() + 4 * 3600e3);
              return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
            })();
            const tomorrowKey = (() => {
              const b = new Date(Date.now() + 4 * 3600e3 + 864e5);
              return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
            })();

            return (
              <div className="flex flex-col gap-4">
                {/* what is being planned */}
                <div className="flex items-center gap-3.5 rounded-2xl border border-lilac-deep/30 bg-lilac/40 p-4">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-sheet">
                    {draft.proposal?.icon ? <Emoji e={draft.proposal.icon} size={26} /> : <ListChecks size={20} className="text-lilac-deep" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium text-ink-2 tabular">
                      {rangeText} ({durText})
                    </div>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={C.taskName}
                      aria-label={C.taskName}
                      className="mt-0.5 w-full border-0 border-b border-line-strong bg-transparent pb-1 font-display text-[18px] font-semibold text-ink outline-none placeholder:text-ink-3 focus:border-lilac-deep"
                    />
                  </div>
                </div>

                {step === 1 ? (
                  <>
                    {/* Date Row */}
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-canvas/65 px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Calendar size={16} className="text-lilac-deep" />
                        <input
                          type="date"
                          value={baseDate}
                          onChange={(e) => { if (e.target.value) changeDue(`${e.target.value}T${fmtM(curMin)}`); }}
                          className="bg-transparent text-[13.5px] font-semibold text-ink outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => changeDue(`${todayKey}T${fmtM(curMin)}`)}
                          className={`rounded-lg px-2 py-1 text-[12.5px] font-medium ${
                            baseDate === todayKey ? "bg-lilac-deep text-white" : "text-ink-3 hover:text-ink"
                          }`}
                        >
                          {C.today}
                        </button>
                        <button
                          type="button"
                          onClick={() => changeDue(`${tomorrowKey}T${fmtM(curMin)}`)}
                          className={`rounded-lg px-2 py-1 text-[12.5px] font-medium ${
                            baseDate === tomorrowKey ? "bg-lilac-deep text-white" : "text-ink-3 hover:text-ink"
                          }`}
                        >
                          {C.tomorrow}
                        </button>
                      </div>
                    </div>

                    {/* Structured 15-min Time Wheel */}
                    <div>
                      <div className="mb-2 flex items-center justify-between px-1">
                        <span className="text-[15px] font-semibold text-ink">{C.time}</span>
                        <span className="text-[12.5px] text-ink-3">{C.timeStep}</span>
                      </div>
                      <div
                        className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-canvas/65 py-3 select-none"
                      >
                        <button
                          type="button"
                          onClick={() => setMinutes(curMin - 30)}
                          className="text-[12px] font-medium text-ink-3/50 tabular hover:text-ink-2"
                        >
                          {fmtM(curMin - 30)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMinutes(curMin - 15)}
                          className="text-[13.5px] font-semibold text-ink-3 tabular hover:text-ink"
                        >
                          {fmtM(curMin - 15)}
                        </button>
                        <div className="my-1 flex items-center gap-3 rounded-full bg-lilac-deep px-6 py-2 font-display text-[15px] font-semibold text-white shadow-sm tabular">
                          <button type="button" onClick={() => setMinutes(curMin - 15)} aria-label="-15m" className="opacity-75 hover:opacity-100">−</button>
                          <span>{rangeText}</span>
                          <button type="button" onClick={() => setMinutes(curMin + 15)} aria-label="+15m" className="opacity-75 hover:opacity-100">+</button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setMinutes(curMin + 15)}
                          className="text-[13.5px] font-semibold text-ink-3 tabular hover:text-ink"
                        >
                          {fmtM(curMin + 15)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMinutes(curMin + 30)}
                          className="text-[12px] font-medium text-ink-3/50 tabular hover:text-ink-2"
                        >
                          {fmtM(curMin + 30)}
                        </button>
                      </div>
                    </div>

                    {/* Structured Duration Segmented Bar */}
                    <div>
                      <div className="mb-2 px-1 text-[15px] font-semibold text-ink">{C.duration}</div>
                      <div className="grid grid-cols-6 gap-1 rounded-full border border-line bg-canvas/75 p-1">
                        {[
                          { m: 15, l: "15" },
                          { m: 30, l: "30" },
                          { m: 45, l: "45" },
                          { m: 60, l: "1:00" },
                          { m: 90, l: "1:30" },
                          { m: 120, l: "2:00" },
                        ].map((d) => (
                          <button
                            key={d.m}
                            type="button"
                            onClick={() => setDurationMin(d.m)}
                            className={`rounded-full py-2 text-[12.5px] font-semibold tabular transition ${
                              durationMin === d.m
                                ? "bg-lilac-deep text-white shadow-xs"
                                : "text-ink-2 hover:text-ink"
                            }`}
                          >
                            {d.l}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!title.trim()}
                      onClick={() => setStep(2)}
                      className="mt-1 h-12 w-full rounded-full bg-lilac-deep font-display text-[15px] font-semibold text-white shadow-sm transition hover:opacity-92 disabled:opacity-40"
                    >
                      {C.next}
                    </button>
                  </>
                ) : (
                  <>
                    {/* Step 2: Grouped Structured Summary Card */}
                    <div className="divide-y divide-line rounded-2xl border border-line bg-canvas/65">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-canvas"
                      >
                        <span className="flex items-center gap-2.5 text-[13.5px] font-semibold text-ink">
                          <Calendar size={16} className="text-lilac-deep" /> {dayText(new Date(`${baseDate}T12:00:00+04:00`), appLang)}
                        </span>
                        <span className="flex items-center gap-1 text-[12.5px] font-medium text-ink-3">
                          <ChevronRight size={14} />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-canvas"
                      >
                        <span className="flex items-center gap-2.5 text-[13.5px] font-semibold text-ink tabular">
                          <Clock size={16} className="text-lilac-deep" /> {rangeText}
                        </span>
                        <span className="flex items-center gap-1 text-[12.5px] font-medium text-ink-3">
                          {durText} <ChevronRight size={14} />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAlertsOpen((o) => !o)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-canvas"
                      >
                        <span className="flex items-center gap-2.5 text-[13.5px] font-semibold text-ink">
                          <Bell size={16} className="text-lilac-deep" /> {ui("Xatırlatmalar")}
                        </span>
                        <span className="flex items-center gap-1 text-[12.5px] font-medium text-ink-3">
                          {rems.length || ui("Yoxdur")} <ChevronRight size={14} className={`transition-transform ${alertsOpen ? "rotate-90" : ""}`} />
                        </span>
                      </button>
                      {alertsOpen && (
                        <div className="flex flex-col gap-3 bg-lilac/20 px-4 py-3">
                          {rems.length > 0 && (
                            <ReminderList
                              list={rems}
                              repeats={Boolean(draft.proposal?.repeat && draft.proposal.kind !== "reminder")}
                              dueIso={remindAt ? new Date(remindAt + ":00+04:00").toISOString() : null}
                              lang={appLang}
                              nameOf={(id) => members.find((m) => m.id === id)?.full_name || ""}
                              everyone={selected.size === 1 && selected.has(meId) ? [] : [...new Set([...selected, ...(draft.proposal?.only_them ? [] : [meId])])]}
                              onRemove={(i) => setRems(rems.filter((_, k) => k !== i))}
                            />
                          )}
                          {rems.length < 10 && (
                            <ReminderAdder
                              dueIso={remindAt ? new Date(remindAt + ":00+04:00").toISOString() : null}
                              people={members.filter((m) => selected.has(m.id) || m.id === meId).map((m) => ({ id: m.id, name: m.full_name }))}
                              taken={rems.map((r) => r.remind_at)}
                              onAdd={(r) => setRems([...rems, draft.proposal?.only_them && !r.user_ids ? { ...r, user_ids: [...new Set([...selected, meId])] } : r])}
                            />
                          )}
                        </div>
                      )}
                      <div className="flex items-center justify-between px-4 py-2.5">
                        <span className="text-[13px] font-semibold text-ink">{C.priority}</span>
                        <div className="flex gap-1">
                          {([["normal", C.normal], ["high", C.high], ["urgent", C.urgent]] as const).map(([v, l]) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => setPriority(v)}
                              className={`rounded-full px-2.5 py-1 text-[12.5px] font-medium transition ${
                                priority === v ? "bg-lilac-deep text-white" : "text-ink-3 hover:text-ink"
                              }`}
                            >
                              {l}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Participants */}
                    <div className="rounded-2xl border border-line bg-canvas/65 p-3.5">
                      <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-ink-2">
                        <Users size={14} className="text-ink-3" /> {C.people}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {members.map((m) => {
                          const on = selected.has(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                const next = new Set(selected);
                                if (on) next.delete(m.id);
                                else next.add(m.id);
                                setSelected(next);
                              }}
                              className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition ${
                                on ? "border-lilac-deep bg-lilac-deep text-white" : "border-line-strong bg-white text-ink hover:bg-canvas"
                              }`}
                            >
                              {m.full_name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Subtasks + Notes */}
                    <div className="divide-y divide-line rounded-2xl border border-line bg-canvas/65">
                      <textarea
                        rows={2}
                        value={subtasksText}
                        onChange={(e) => setSubtasksText(e.target.value)}
                        placeholder={C.subtasks}
                        className="w-full resize-none bg-transparent px-4 py-2.5 text-[13px] text-ink outline-none placeholder:text-ink-3"
                      />
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={C.notes}
                        className="w-full resize-none bg-transparent px-4 py-2.5 text-[13px] text-ink outline-none placeholder:text-ink-3"
                      />
                    </div>

                    {err && <div className="text-[12.5px] font-semibold text-rose-ink">{err}</div>}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={cancelDraft}
                        className="h-12 rounded-full border border-line bg-white px-5 text-[13.5px] font-semibold text-ink-2 hover:text-ink"
                      >
                        {C.cancel}
                      </button>
                      <button
                        type="button"
                        disabled={busy || !title.trim() || !selected.size}
                        onClick={confirm}
                        className="h-12 flex-1 rounded-full bg-lilac-deep font-display text-[15px] font-semibold text-white shadow-sm transition hover:opacity-92 disabled:opacity-45"
                      >
                        {busy ? C.creating : C.create}
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })()
        )}
                  </div>
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
