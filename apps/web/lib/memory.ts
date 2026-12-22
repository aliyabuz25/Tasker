export type LangCode = "az" | "tr" | "en" | "ru" | "de" | "fr";

export type LangMeta = {
  code: LangCode;
  label: string;
  short: string;
};

export const LANGUAGES: LangMeta[] = [
  { code: "az", label: "Azərbaycan", short: "AZ" },
  { code: "tr", label: "Türkçe", short: "TR" },
  { code: "en", label: "English", short: "EN" },
  { code: "ru", label: "Русский", short: "RU" },
  { code: "de", label: "Deutsch", short: "DE" },
  { code: "fr", label: "Français", short: "FR" },
];

export type Dict = {
  board: string;
  inbox: string;
  day: string;
  alarms: string;
  matrix: string;
  analytics: string;
  team: string;
  ai: string;
  newTask: string;
  branches: string;
  allBranches: string;
  search: string;
  done: string;
  late: string;
  all: string;
  mine: string;
  urgent: string;
  editProfile: string;
  voiceReady: string;
  voiceTitle: string;
  addMember: string;
  addBranch: string;
  openTasks: string;
  avatarPack: string;
  fullName: string;
  language: string;
  close: string;
  save: string;
  logout: string;
  darkMode: string;
  lightMode: string;
  exportCsv: string;
  focusTimer: string;
  start: string;
  pause: string;
  reset: string;
  shortcuts: string;
  complete: string;
  undo: string;
  cols: { backlog: string; progress: string; review: string; done: string };
  addTask: string;
  fanOut: string;
  stack: string;
  overdue: string;
  copilotPlaceholder: string;
  settings: {
    tabAi: string;
    tabStt: string;
    tabWa: string;
    aiTitle: string;
    aiRules: string;
    aiActive: string;
    apiKey: string;
    baseUrl: string;
    model: string;
    effort: string;
    effortDefault: string;
    modelsLoading: string;
    modelsHint: string;
    modelsEmpty: string;
    modelOther: string;
    modelMissing: string;
    works: string;
    test: string;
    save: string;
    saving: string;
    saved: string;
    checking: string;
    sttTitle: string;
    sttDesc: string;
    waTitle: string;
    status: string;
    connected: string;
    waitingQr: string;
    disconnected: string;
    qrHint: string;
    connect: string;
    disconnect: string;
    testPhone: string;
    sendTest: string;
  };
};

export const MEMORY_DICT: Record<LangCode, Dict> = {
  az: {
    board: "Lövhə", inbox: "Gələnlər", day: "Gün planı", alarms: "Alarmlar", matrix: "Matris", analytics: "Analitika", team: "Komanda", ai: "Ayarlar", newTask: "Yeni tapşırıq",
    branches: "Komandalar", allBranches: "Bütün komandalar", search: "Tapşırıq axtar…",
    done: "Tamamlandı", late: "Gecikir", all: "Hamısı", mine: "Mənim", urgent: "Təcili",
    editProfile: "Profili redaktə et", voiceReady: "Səsli xatırlatma üçün hazırdır", voiceTitle: "Səsli asistan",
    addMember: "İşçi əlavə et", addBranch: "Komanda əlavə et", openTasks: "Açıq tapşırıq",
    avatarPack: "Avatar paketi seçin", fullName: "Ad Soyad", language: "Dil", close: "Bağla", save: "Yadda saxla", logout: "Çıxış",
    darkMode: "Tünd rejim", lightMode: "İşıqlı rejim",
    exportCsv: "CSV ixrac et", focusTimer: "Fokus taymeri", start: "Başla", pause: "Fasilə", reset: "Sıfırla",
    shortcuts: "Qısayollar", complete: "Tamamla", undo: "Geri al",
    cols: { backlog: "Gözləyir", progress: "İcrada", review: "Yoxlamada", done: "Bitib" },
    addTask: "Tapşırıq", fanOut: "Aç", stack: "Yığ", overdue: "Gecikir",
    copilotPlaceholder: "Kimə, nə, nə vaxt…",
    settings: {
      tabAi: "Süni intellekt", tabStt: "Səs → mətn", tabWa: "WhatsApp",
      aiTitle: "Süni intellekt bağlantısı", aiRules: "Qaydalarla işləyir (istəsəniz API açarı əlavə edin)", aiActive: "Aktivdir",
      apiKey: "API Açarı", baseUrl: "API Ünvanı", model: "Model adı",
      effort: "Düşünmə səviyyəsi", effortDefault: "Standart",
      modelsLoading: "Modellər yüklənir…", modelsHint: "Açarı daxil edin, modellər siyahıda görünəcək.", modelsEmpty: "Açar qəbul olundu, amma provayder model siyahısı vermədi. Model adını əl ilə yazın.", modelOther: "Başqa ad yaz…", modelMissing: "siyahıda yoxdur", works: "İşləyir",
      test: "Yoxla", save: "Yadda saxla", saving: "Saxlanır…", saved: "Yadda saxlanıldı.", checking: "Yoxlanır…",
      sttTitle: "Səs → mətn", sttDesc: "Brauzer səsi (iPhone Safari & Desktop Chrome) aktivdir. Mikrofon düyməsindən birbaşa səsli xatırlatma yarada bilərsiniz.",
      waTitle: "WhatsApp Bildirişləri", status: "Status", connected: "Qoşulub", waitingQr: "QR gözləyir", disconnected: "Bağlıdır",
      qrHint: "WhatsApp → Bağlı Cihazlar → Cihaz bağla ilə QR kodu oxudun.", connect: "WhatsApp qoş", disconnect: "Ayır", testPhone: "Test nömrəsi", sendTest: "Test göndər",
    },
  },
  tr: {
    board: "Pano", inbox: "Gelen Kutusu", day: "Gün Planı", alarms: "Alarmlar", matrix: "Matris", analytics: "Analitik", team: "Ekip", ai: "Ayarlar", newTask: "Yeni görev",
    branches: "Takımlar", allBranches: "Tüm takımlar", search: "Görev ara…",
    done: "Tamamlandı", late: "Geciken", all: "Tümü", mine: "Benim", urgent: "Acil",
    editProfile: "Profili düzenle", voiceReady: "Sesli hatırlatma için hazır", voiceTitle: "Sesli asistan",
    addMember: "Üye ekle", addBranch: "Takım ekle", openTasks: "Açık görev",
    avatarPack: "Avatar paketi seçin", fullName: "Ad Soyad", language: "Dil", close: "Kapat", save: "Kaydet", logout: "Çıkış",
    darkMode: "Koyu mod", lightMode: "Açık mod",
    exportCsv: "CSV dışa aktar", focusTimer: "Odak sayacı", start: "Başlat", pause: "Duraklat", reset: "Sıfırla",
    shortcuts: "Kısayollar", complete: "Tamamla", undo: "Geri al",
    cols: { backlog: "Bekliyor", progress: "Devam ediyor", review: "İncelemede", done: "Bitti" },
    addTask: "Görev", fanOut: "Aç", stack: "Topla", overdue: "Gecikmiş",
    copilotPlaceholder: "Kime, ne, ne zaman…",
    settings: {
      tabAi: "Yapay zeka", tabStt: "Ses → metin", tabWa: "WhatsApp",
      aiTitle: "Yapay zeka bağlantısı", aiRules: "Kurallarla çalışıyor (isterseniz API anahtarı ekleyin)", aiActive: "Aktif",
      apiKey: "API Anahtarı", baseUrl: "API Adresi", model: "Model adı",
      effort: "Düşünme seviyesi", effortDefault: "Varsayılan",
      modelsLoading: "Modeller yükleniyor…", modelsHint: "Anahtarı girin, modeller listede görünecek.", modelsEmpty: "Anahtar kabul edildi ama sağlayıcı model listesi vermedi. Model adını elle yazın.", modelOther: "Başka ad yaz…", modelMissing: "listede yok", works: "Çalışıyor",
      test: "Test et", save: "Kaydet", saving: "Kaydediliyor…", saved: "Kaydedildi.", checking: "Kontrol ediliyor…",
      sttTitle: "Ses → metin", sttDesc: "Tarayıcı sesi (iPhone Safari & Desktop Chrome) aktiftir. Mikrofon düğmesinden doğrudan sesli hatırlatma oluşturabilirsiniz.",
      waTitle: "WhatsApp Bildirimleri", status: "Durum", connected: "Bağlı", waitingQr: "QR bekleniyor", disconnected: "Bağlı değil",
      qrHint: "WhatsApp → Bağlı Cihazlar → Cihaz bağla ile QR kodu okutun.", connect: "WhatsApp bağla", disconnect: "Ayır", testPhone: "Test numarası", sendTest: "Test gönder",
    },
  },
  en: {
    board: "Board", inbox: "Inbox", day: "Day Plan", alarms: "Alarms", matrix: "Matrix", analytics: "Analytics", team: "Team", ai: "Settings", newTask: "New task",
    branches: "Teams", allBranches: "All teams", search: "Search tasks…",
    done: "Completed", late: "Overdue", all: "All", mine: "Mine", urgent: "Urgent",
    editProfile: "Edit profile", voiceReady: "Ready for voice reminders", voiceTitle: "Voice assistant",
    addMember: "Add member", addBranch: "Add team", openTasks: "Open tasks",
    avatarPack: "Choose avatar", fullName: "Full name", language: "Language", close: "Close", save: "Save", logout: "Sign out",
    darkMode: "Dark mode", lightMode: "Light mode",
    exportCsv: "Export CSV", focusTimer: "Focus timer", start: "Start", pause: "Pause", reset: "Reset",
    shortcuts: "Shortcuts", complete: "Complete", undo: "Undo",
    cols: { backlog: "Backlog", progress: "In progress", review: "Review", done: "Done" },
    addTask: "Add task", fanOut: "Fan out", stack: "Stack", overdue: "Overdue",
    copilotPlaceholder: "Who, what, when…",
    settings: {
      tabAi: "AI Assistant", tabStt: "Voice → text", tabWa: "WhatsApp",
      aiTitle: "AI Connection", aiRules: "Running on rules (add an API key if desired)", aiActive: "Active",
      apiKey: "API Key", baseUrl: "API Base URL", model: "Model name",
      effort: "Thinking effort", effortDefault: "Default",
      modelsLoading: "Loading models…", modelsHint: "Enter the key to see the models in a list.", modelsEmpty: "The key was accepted, but the provider returned no models. Type the model name.", modelOther: "Type another name…", modelMissing: "not in the list", works: "Works",
      test: "Test", save: "Save", saving: "Saving…", saved: "Saved.", checking: "Testing…",
      sttTitle: "Voice → text", sttDesc: "Browser speech recognition (iPhone Safari & Desktop Chrome) is active. Use the microphone button to create voice reminders.",
      waTitle: "WhatsApp Notifications", status: "Status", connected: "Connected", waitingQr: "Waiting for QR", disconnected: "Disconnected",
      qrHint: "Scan with WhatsApp → Linked Devices → Link a Device.", connect: "Connect WhatsApp", disconnect: "Disconnect", testPhone: "Test phone number", sendTest: "Send test",
    },
  },
  ru: {
    board: "Доска", inbox: "Входящие", day: "План дня", alarms: "Будильники", matrix: "Матрица", analytics: "Аналитика", team: "Команда", ai: "Настройки", newTask: "Новая задача",
    branches: "Команды", allBranches: "Все команды", search: "Поиск задач…",
    done: "Готово", late: "Просрочено", all: "Все", mine: "Мои", urgent: "Срочно",
    editProfile: "Редактировать профиль", voiceReady: "Готов к голосовым задачам", voiceTitle: "Голосовой ассистент",
    addMember: "Добавить участника", addBranch: "Добавить команду", openTasks: "Открытые задачи",
    avatarPack: "Выберите аватар", fullName: "Имя и фамилия", language: "Язык", close: "Закрыть", save: "Сохранить", logout: "Выход",
    darkMode: "Тёмная тема", lightMode: "Светлая тема",
    exportCsv: "Экспорт CSV", focusTimer: "Таймер фокуса", start: "Старт", pause: "Пауза", reset: "Сброс",
    shortcuts: "Клавиши", complete: "Готово", undo: "Вернуть",
    cols: { backlog: "Ожидает", progress: "В работе", review: "На проверке", done: "Готово" },
    addTask: "Задача", fanOut: "Раскрыть", stack: "Свернуть", overdue: "Просрочено",
    copilotPlaceholder: "Кому, что, когда…",
    settings: {
      tabAi: "ИИ", tabStt: "Голос → текст", tabWa: "WhatsApp",
      aiTitle: "Подключение ИИ", aiRules: "Работает по правилам (можно добавить API-ключ)", aiActive: "Активно",
      apiKey: "API-ключ", baseUrl: "URL API", model: "Модель",
      effort: "Глубина размышления", effortDefault: "По умолчанию",
      modelsLoading: "Загружаю модели…", modelsHint: "Введите ключ, и модели появятся в списке.", modelsEmpty: "Ключ принят, но провайдер не вернул список моделей. Введите имя модели вручную.", modelOther: "Ввести другое имя…", modelMissing: "нет в списке", works: "Работает",
      test: "Проверить", save: "Сохранить", saving: "Сохранение…", saved: "Сохранено.", checking: "Проверка…",
      sttTitle: "Голос → текст", sttDesc: "Распознавание речи (iPhone Safari и Desktop Chrome) активно. Нажмите кнопку микрофона для создания голосовой задачи.",
      waTitle: "Уведомления WhatsApp", status: "Статус", connected: "Подключено", waitingQr: "Ожидание QR", disconnected: "Отключено",
      qrHint: "WhatsApp → Связанные устройства → Привязка устройства.", connect: "Подключить", disconnect: "Отключить", testPhone: "Номер для теста", sendTest: "Отправить тест",
    },
  },
  de: {
    board: "Board", inbox: "Eingang", day: "Tagesplan", alarms: "Alarme", matrix: "Matrix", analytics: "Analytik", team: "Team", ai: "Einstellungen", newTask: "Neue Aufgabe",
    branches: "Teams", allBranches: "Alle Teams", search: "Aufgaben suchen…",
    done: "Erledigt", late: "Überfällig", all: "Alle", mine: "Meine", urgent: "Dringend",
    editProfile: "Profil bearbeiten", voiceReady: "Bereit für Spracherinnerungen", voiceTitle: "Sprachassistent",
    addMember: "Mitglied hinzufügen", addBranch: "Team hinzufügen", openTasks: "Offene Aufgaben",
    avatarPack: "Avatar wählen", fullName: "Vollständiger Name", language: "Sprache", close: "Schließen", save: "Speichern", logout: "Abmelden",
    darkMode: "Dunkelmodus", lightMode: "Hellmodus",
    exportCsv: "CSV exportieren", focusTimer: "Fokus-Timer", start: "Start", pause: "Pause", reset: "Reset",
    shortcuts: "Tastenkürzel", complete: "Fertig", undo: "Zurück",
    cols: { backlog: "Offen", progress: "In Arbeit", review: "Prüfung", done: "Erledigt" },
    addTask: "Aufgabe", fanOut: "Öffnen", stack: "Stapeln", overdue: "Überfällig",
    copilotPlaceholder: "Wer, was, wann…",
    settings: {
      tabAi: "KI-Assistent", tabStt: "Sprache → Text", tabWa: "WhatsApp",
      aiTitle: "KI-Verbindung", aiRules: "Läuft regelbasiert (API-Schlüssel optional)", aiActive: "Aktiv",
      apiKey: "API-Schlüssel", baseUrl: "API-URL", model: "Modellname",
      effort: "Denktiefe", effortDefault: "Standard",
      modelsLoading: "Modelle werden geladen…", modelsHint: "Schlüssel eingeben, dann erscheinen die Modelle in der Liste.", modelsEmpty: "Der Schlüssel wurde akzeptiert, aber der Anbieter liefert keine Modellliste. Modellnamen eingeben.", modelOther: "Anderen Namen eingeben…", modelMissing: "nicht in der Liste", works: "Funktioniert",
      test: "Testen", save: "Speichern", saving: "Speichert…", saved: "Gespeichert.", checking: "Prüft…",
      sttTitle: "Sprache → Text", sttDesc: "Browser-Spracherkennung (iPhone Safari & Desktop Chrome) ist aktiv.",
      waTitle: "WhatsApp-Benachrichtigungen", status: "Status", connected: "Verbunden", waitingQr: "Wartet auf QR", disconnected: "Getrennt",
      qrHint: "WhatsApp → Verknüpfte Geräte → Gerät verknüpfen.", connect: "Verbinden", disconnect: "Trennen", testPhone: "Testnummer", sendTest: "Test senden",
    },
  },
  fr: {
    board: "Tableau", inbox: "Boîte", day: "Plan du jour", alarms: "Alarmes", matrix: "Matrice", analytics: "Analytique", team: "Équipe", ai: "Paramètres", newTask: "Nouvelle tâche",
    branches: "Équipes", allBranches: "Toutes les équipes", search: "Rechercher…",
    done: "Terminé", late: "En retard", all: "Tous", mine: "Les miens", urgent: "Urgent",
    editProfile: "Modifier le profil", voiceReady: "Prêt pour les rappels vocaux", voiceTitle: "Assistant vocal",
    addMember: "Ajouter un membre", addBranch: "Ajouter une équipe", openTasks: "Tâches ouvertes",
    avatarPack: "Choisir un avatar", fullName: "Nom complet", language: "Langue", close: "Fermer", save: "Enregistrer", logout: "Déconnexion",
    darkMode: "Mode sombre", lightMode: "Mode clair",
    exportCsv: "Exporter CSV", focusTimer: "Minuteur focus", start: "Démarrer", pause: "Pause", reset: "Réinitialiser",
    shortcuts: "Raccourcis", complete: "Terminer", undo: "Annuler",
    cols: { backlog: "En attente", progress: "En cours", review: "En revue", done: "Terminé" },
    addTask: "Tâche", fanOut: "Déplier", stack: "Empiler", overdue: "En retard",
    copilotPlaceholder: "Qui, quoi, quand…",
    settings: {
      tabAi: "IA", tabStt: "Voix → texte", tabWa: "WhatsApp",
      aiTitle: "Connexion IA", aiRules: "Mode règles actif (clé API optionnelle)", aiActive: "Actif",
      apiKey: "Clé API", baseUrl: "URL API", model: "Modèle",
      effort: "Niveau de réflexion", effortDefault: "Par défaut",
      modelsLoading: "Chargement des modèles…", modelsHint: "Saisissez la clé pour afficher la liste des modèles.", modelsEmpty: "La clé est acceptée, mais le fournisseur ne renvoie aucun modèle. Saisissez le nom du modèle.", modelOther: "Saisir un autre nom…", modelMissing: "absent de la liste", works: "Fonctionne",
      test: "Tester", save: "Enregistrer", saving: "Enregistrement…", saved: "Enregistré.", checking: "Test en cours…",
      sttTitle: "Voix → texte", sttDesc: "La reconnaissance vocale du navigateur (iPhone Safari & Desktop Chrome) est active.",
      waTitle: "Notifications WhatsApp", status: "Statut", connected: "Connecté", waitingQr: "QR en attente", disconnected: "Déconnecté",
      qrHint: "WhatsApp → Appareils connectés → Connecter un appareil.", connect: "Connecter", disconnect: "Déconnecter", testPhone: "Numéro de test", sendTest: "Envoyer un test",
    },
  },
};

export function getSavedLang(fallback = "az"): LangCode {
  if (typeof window !== "undefined") {
    const saved = localStorage.getItem("jarwis_lang") as LangCode | null;
    if (saved && saved in MEMORY_DICT) return saved;
  }
  return (fallback in MEMORY_DICT ? fallback : "az") as LangCode;
}

export function saveLang(code: LangCode) {
  if (typeof window !== "undefined") {
    try { localStorage.setItem("jarwis_lang", code); } catch {}
  }
}

export function tMemory(lang: string): Dict {
  return MEMORY_DICT[(lang as LangCode)] || MEMORY_DICT.az;
}
