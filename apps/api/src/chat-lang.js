// Fixed chat lines in the languages of the app. The model writes its own replies; these are used around the cards and without AI.
export const CHAT_LANGS = { az: 'Azerbaijani', tr: 'Turkish', en: 'English', ru: 'Russian', de: 'German', fr: 'French' };
export const chatLang = l => (Object.hasOwn(CHAT_LANGS, l) ? l : 'az');

const T = {
  az: {
    programReady: 'Proqram hazırdır', programSet: t => `Proqram yaradıldı: “${t}”`,
    notReady: "Bunu hazırlaya bilmədim. Nə vaxt və nəyi istədiyinizi bir cümlə ilə yenidən yazın.",
    finished: n => `${n} tapşırığı tamamladı`, photo: "Foto sübut tətbiqdədir",
    ringLater: "10 dəq sonra", ringDone: "Tamamla", ringOk: "Oldu", noAnswer: (n, t) => `${n} xatırlatmaya cavab vermədi: “${t}”`,
    noLate: 'Gecikmiş tapşırıq yoxdur 🎉', late: n => `${n} tapşırığın vaxtı keçib. Hər biri üçün nə edək?`,
    ping: 'Xatırlatma', pingReady: 'Xatırlatma hazırdır', pingSet: (t, k) => `Xatırlatma quruldu: “${t}”${k && k !== t ? ` (tapşırıq: ${k})` : ''}`,
    assigned: by => `${by} sizə tapşırıq verdi`,
    noAi: "Hazırda süni intellekt qoşulmayıb, ona görə suallara cavab verə bilmirəm. İşi, vaxtı və kimin edəcəyini yazsanız, tapşırığı hazırlayaram.",
    aiDown: "Süni intellekt indi cavab vermədi. ",
    noVision: "Şəkli oxumaq üçün Ayarlarda şəkil oxuya bilən model qoşulmalıdır. İndilik siyahını mətn kimi yaza bilərsiniz.",
    badImage: "Şəkli oxuya bilmədim. ",
    errors: {"credit": "Provayder hesabında balans bitib. Balansı artırın və ya Ayarlarda başqa model seçin."},
    ready: 'Tapşırıq hazırdır', nth: (i, n) => `Tapşırıq ${i}/${n}`, confirm: 'Təsdiqləyin.', noDate: 'tarixsiz',
    lastPick: (n, f) => `${n}: son seçiminizi götürdüm (${f}), lazımsa kartda dəyişin.`, many: (n, k) => `${n} adlı ${k} nəfər var, kartda kimin olduğunu seçin.`,
    edit: (n, a, by) => `Dəyişiklik: ${n} tapşırıq ${{ shift: 'vaxtı dəyişəcək', update: 'yenilənəcək', cancel: 'silinəcək', complete: 'tamamlanmış sayılacaq' }[a]}${by}. Yoxlayıb təsdiqləyin.`,
    units: ['dəq', 'saat', 'gün'], needWhen: 'Hansı vaxta keçirim? Məsələn: "1 saat sürüşdür" və ya "sabaha keçir".', noMatch: 'Uyğun açıq tapşırıq tapmadım. Tapşırığın adını və ya kimin olduğunu yazın.',
    hello: 'Salam! Bu gün nəyi planlaşdıraq?', thanks: 'Buyurun! Başqa nə edək?',
    created: (t, k) => `Yaradıldı: “${t}”${k ? ` · ☑ ${k} addım` : ''}`, createdN: n => `${n} tapşırıq yaradıldı:`, done: (n, a) => `${n} tapşırıq ${{ shift: 'köçürüldü', update: 'yeniləndi', cancel: 'silindi', complete: 'tamamlandı' }[a]}`,
  },
  tr: {
    programReady: 'Program hazır', programSet: t => `Program oluşturuldu: “${t}”`,
    notReady: "Bunu hazırlayamadım. Neyi, ne zaman istediğinizi tek cümleyle yeniden yazar mısınız?",
    finished: n => `${n} görevi tamamladı`, photo: "Fotoğraflı kanıt uygulamada",
    ringLater: "10 dk sonra", ringDone: "Tamamla", ringOk: "Tamam", noAnswer: (n, t) => `${n} hatırlatmaya yanıt vermedi: “${t}”`,
    noLate: 'Geciken görev yok.', late: n => `${n} görevin zamanı geçti. Her biri için ne yapalım?`,
    ping: 'Hatırlatma', pingReady: 'Hatırlatma hazır', pingSet: (t, k) => `Hatırlatma kuruldu: “${t}”${k && k !== t ? ` (görev: ${k})` : ''}`,
    assigned: by => `${by} size görev verdi`,
    noAi: "Şu an yapay zekâ bağlı değil, bu yüzden sorulara cevap veremiyorum. İşi, zamanı ve kimin yapacağını yazarsanız görevi hazırlarım.",
    aiDown: "Yapay zekâ şu an cevap vermedi. ",
    noVision: "Görseli okumam için Ayarlar’da görsel okuyabilen bir model bağlı olmalı. Şimdilik listeyi metin olarak yazabilirsiniz.",
    badImage: "Görseli okuyamadım. ",
    errors: {"credit": "Sağlayıcı hesabındaki bakiye bitmiş. Bakiye yükleyin ya da Ayarlar’dan başka bir model seçin.", "timeout": "Sağlayıcı zamanında cevap vermedi. Biraz sonra tekrar deneyin ya da daha hızlı bir model seçin.", "connect": "Sunucuya bağlanılamadı. API adresini kontrol edin.", "key": "API anahtarı yanlış ya da iptal edilmiş. Anahtarı kontrol edin.", "forbidden": "Erişim reddedildi (403). Anahtarın yetkilerini ve IP iznini kontrol edin.", "notFound": "Model ya da adres bulunamadı. Listeden başka bir model seçin.", "limit": "Kullanım sınırı doldu. Biraz sonra tekrar deneyin.", "model": "Bu model bu anahtarla çalışmıyor. Başka bir model seçin.", "server": "Sağlayıcı tarafında bir hata var. Biraz sonra tekrar deneyin.", "blocked": "Bu adres kullanılamaz: iç ağa ait ya da geçersiz.", "other": "Beklenmeyen bir cevap geldi. Tekrar deneyin ya da başka bir model seçin."},
    ready: 'Görev hazır', nth: (i, n) => `Görev ${i}/${n}`, confirm: 'Onaylayın.', noDate: 'tarihsiz',
    lastPick: (n, f) => `${n}: son seçiminizi aldım (${f}), gerekirse kartta değiştirin.`, many: (n, k) => `${n} adında ${k} kişi var, kartta hangisi olduğunu seçin.`,
    edit: (n, a, by) => `Değişiklik: ${n} görev${{ shift: 'in zamanı değişecek', update: ' güncellenecek', cancel: ' silinecek', complete: ' tamamlanmış sayılacak' }[a]}${by}. Kontrol edip onaylayın.`,
    units: ['dk', 'saat', 'gün'], needWhen: 'Ne zamana alayım? Örneğin: "1 saat ertele" ya da "yarına al".', noMatch: 'Uygun açık görev bulamadım. Görevin adını ya da kime ait olduğunu yazın.',
    hello: 'Merhaba! Bugün neyi planlayalım?', thanks: 'Rica ederim! Başka ne yapalım?',
    created: (t, k) => `Oluşturuldu: “${t}”${k ? ` · ☑ ${k} adım` : ''}`, createdN: n => `${n} görev oluşturuldu:`, done: (n, a) => `${n} görev ${{ shift: 'taşındı', update: 'güncellendi', cancel: 'silindi', complete: 'tamamlandı' }[a]}`,
  },
  en: {
    programReady: 'Program ready', programSet: t => `Program created: “${t}”`,
    notReady: "I could not prepare that. Please write what you want and when in one sentence.",
    finished: n => `${n} finished a task`, photo: "Photo proof is in the app",
    ringLater: "In 10 min", ringDone: "Complete", ringOk: "Got it", noAnswer: (n, t) => `${n} did not answer the reminder: “${t}”`,
    noLate: 'Nothing is overdue.', late: n => `${n} overdue: what shall we do with each?`,
    ping: 'Reminder', pingReady: 'Reminder ready', pingSet: (t, k) => `Reminder set: “${t}”${k && k !== t ? ` (task: ${k})` : ''}`,
    assigned: by => `${by} gave you a task`,
    noAi: "No AI is connected right now, so I cannot answer questions. Tell me the job, the time and who does it, and I will draft the task.",
    aiDown: "The AI did not answer just now. ",
    noVision: "To read pictures I need a model that supports images in Settings. For now you can type the list.",
    badImage: "I could not read the picture. ",
    errors: {"credit": "The provider account has run out of credit. Top it up or pick another model in Settings.", "timeout": "The provider did not answer in time. Try again shortly or pick a faster model.", "connect": "Could not reach the server. Check the API address.", "key": "The API key is wrong or revoked. Check the key.", "forbidden": "Access denied (403). Check the key permissions and allowed IPs.", "notFound": "Model or address not found. Pick another model from the list.", "limit": "The usage limit is reached. Try again shortly.", "model": "This model does not work with this key. Pick another model.", "server": "The provider has a problem. Try again shortly.", "blocked": "This address cannot be used: it is internal or invalid.", "other": "Unexpected answer. Try again or pick another model."},
    ready: 'Task ready', nth: (i, n) => `Task ${i}/${n}`, confirm: 'Please confirm.', noDate: 'no date',
    lastPick: (n, f) => `${n}: I took your last choice (${f}); change it on the card if needed.`, many: (n, k) => `There are ${k} people called ${n}; pick the right one on the card.`,
    edit: (n, a, by) => `Change: ${n} task${n === 1 ? '' : 's'} will be ${{ shift: 'moved', update: 'updated', cancel: 'deleted', complete: 'marked done' }[a]}${by}. Please check and confirm.`,
    units: ['min', 'h', 'd'], needWhen: 'When should I move it to? For example: "push by 1 hour" or "move to tomorrow".', noMatch: 'I could not find a matching open task. Tell me its name or whose it is.',
    hello: 'Hi! What shall we plan today?', thanks: 'You are welcome! What else shall we do?',
    created: (t, k) => `Created: “${t}”${k ? ` · ☑ ${k} steps` : ''}`, createdN: n => `${n} tasks created:`, done: (n, a) => `${n} task${n === 1 ? '' : 's'} ${{ shift: 'moved', update: 'updated', cancel: 'deleted', complete: 'completed' }[a]}`,
  },
  ru: {
    programReady: 'Программа готова', programSet: t => `Программа создана: “${t}”`,
    notReady: "Не получилось это подготовить. Напишите одной фразой, что и когда нужно.",
    finished: n => `${n}: задача выполнена`, photo: "Фото-подтверждение в приложении",
    ringLater: "Через 10 мин", ringDone: "Готово", ringOk: "Понятно", noAnswer: (n, t) => `${n} не отвечает на напоминание: «${t}»`,
    noLate: 'Просроченных задач нет.', late: n => `Просрочено задач: ${n}. Что сделать с каждой?`,
    ping: 'Напоминание', pingReady: 'Напоминание готово', pingSet: (t, k) => `Напоминание создано: “${t}”${k && k !== t ? ` (задача: ${k})` : ''}`,
    assigned: by => `Вам дали задачу: ${by}`,
    noAi: "Сейчас ИИ не подключён, поэтому я не могу отвечать на вопросы. Напишите дело, время и исполнителя, и я подготовлю задачу.",
    aiDown: "ИИ сейчас не ответил. ",
    noVision: "Чтобы читать изображения, подключите в настройках модель с поддержкой картинок. Пока можно написать список текстом.",
    badImage: "Не удалось прочитать изображение. ",
    errors: {"credit": "На счёте провайдера закончились средства. Пополните баланс или выберите другую модель.", "timeout": "Провайдер не ответил вовремя. Попробуйте позже или выберите более быструю модель.", "connect": "Не удалось подключиться к серверу. Проверьте адрес API.", "key": "Ключ API неверный или отозван. Проверьте ключ.", "forbidden": "Доступ запрещён (403). Проверьте права ключа и разрешённые IP.", "notFound": "Модель или адрес не найдены. Выберите другую модель.", "limit": "Лимит исчерпан. Попробуйте чуть позже.", "model": "Эта модель не работает с этим ключом. Выберите другую.", "server": "Ошибка на стороне провайдера. Попробуйте чуть позже.", "blocked": "Этот адрес нельзя использовать: он внутренний или неверный.", "other": "Неожиданный ответ. Попробуйте ещё раз или выберите другую модель."},
    ready: 'Задача готова', nth: (i, n) => `Задача ${i}/${n}`, confirm: 'Подтвердите, пожалуйста.', noDate: 'без даты',
    lastPick: (n, f) => `${n}: взяла ваш последний выбор (${f}), при необходимости измените в карточке.`, many: (n, k) => `Людей с именем ${n}: ${k}. Выберите нужного в карточке.`,
    edit: (n, a, by) => `Изменение, задач: ${n}. ${{ shift: 'Время будет перенесено', update: 'Будут изменены', cancel: 'Будут удалены', complete: 'Будут отмечены выполненными' }[a]}${by}. Проверьте и подтвердите.`,
    units: ['мин', 'ч', 'дн'], needWhen: 'На какое время перенести? Например: «на 1 час» или «на завтра».', noMatch: 'Не нашла подходящей открытой задачи. Напишите её название или чья она.',
    hello: 'Здравствуйте! Что сегодня планируем?', thanks: 'Пожалуйста! Что ещё сделаем?',
    created: (t, k) => `Создано: “${t}”${k ? ` · ☑ шагов: ${k}` : ''}`, createdN: n => `Создано задач: ${n}`, done: (n, a) => `${{ shift: 'Перенесено', update: 'Изменено', cancel: 'Удалено', complete: 'Выполнено' }[a]} задач: ${n}`,
  },
  de: {
    programReady: 'Programm bereit', programSet: t => `Programm erstellt: “${t}”`,
    notReady: "Das konnte ich nicht vorbereiten. Schreiben Sie bitte in einem Satz, was Sie wann möchten.",
    finished: n => `${n} hat eine Aufgabe erledigt`, photo: "Fotobeleg in der App",
    ringLater: "In 10 Min.", ringDone: "Erledigt", ringOk: "Verstanden", noAnswer: (n, t) => `${n} hat auf die Erinnerung nicht reagiert: „${t}“`,
    noLate: 'Nichts ist überfällig.', late: n => `${n} überfällig: Was machen wir jeweils?`,
    ping: 'Erinnerung', pingReady: 'Erinnerung bereit', pingSet: (t, k) => `Erinnerung gesetzt: “${t}”${k && k !== t ? ` (Aufgabe: ${k})` : ''}`,
    assigned: by => `${by} hat Ihnen eine Aufgabe gegeben`,
    noAi: "Zurzeit ist keine KI verbunden, daher kann ich keine Fragen beantworten. Nennen Sie Aufgabe, Zeit und Person, dann bereite ich sie vor.",
    aiDown: "Die KI hat gerade nicht geantwortet. ",
    noVision: "Zum Lesen von Bildern braucht es in den Einstellungen ein Modell mit Bildunterstützung. Sie können die Liste vorerst eintippen.",
    badImage: "Ich konnte das Bild nicht lesen. ",
    errors: {"credit": "Das Guthaben beim Anbieter ist aufgebraucht. Laden Sie es auf oder wählen Sie ein anderes Modell.", "timeout": "Der Anbieter hat nicht rechtzeitig geantwortet. Später erneut versuchen oder ein schnelleres Modell wählen.", "connect": "Server nicht erreichbar. Prüfen Sie die API-Adresse.", "key": "Der API-Schlüssel ist falsch oder gesperrt. Bitte prüfen.", "forbidden": "Zugriff verweigert (403). Prüfen Sie Rechte und erlaubte IPs.", "notFound": "Modell oder Adresse nicht gefunden. Wählen Sie ein anderes Modell.", "limit": "Das Nutzungslimit ist erreicht. Bitte später erneut versuchen.", "model": "Dieses Modell funktioniert mit diesem Schlüssel nicht. Wählen Sie ein anderes.", "server": "Fehler beim Anbieter. Bitte später erneut versuchen.", "blocked": "Diese Adresse ist intern oder ungültig.", "other": "Unerwartete Antwort. Erneut versuchen oder ein anderes Modell wählen."},
    ready: 'Aufgabe bereit', nth: (i, n) => `Aufgabe ${i}/${n}`, confirm: 'Bitte bestätigen.', noDate: 'ohne Datum',
    lastPick: (n, f) => `${n}: Ich habe Ihre letzte Auswahl übernommen (${f}); bei Bedarf auf der Karte ändern.`, many: (n, k) => `Es gibt ${k} Personen namens ${n}; bitte auf der Karte auswählen.`,
    edit: (n, a, by) => `Änderung: ${n} Aufgabe${n === 1 ? ' wird' : 'n werden'} ${{ shift: 'verschoben', update: 'geändert', cancel: 'gelöscht', complete: 'als erledigt markiert' }[a]}${by}. Bitte prüfen und bestätigen.`,
    units: ['Min.', 'Std.', 'Tg.'], needWhen: 'Auf wann soll ich verschieben? Zum Beispiel: „um 1 Stunde“ oder „auf morgen“.', noMatch: 'Ich habe keine passende offene Aufgabe gefunden. Nennen Sie den Titel oder die Person.',
    hello: 'Hallo! Was planen wir heute?', thanks: 'Gern! Was machen wir als Nächstes?',
    created: (t, k) => `Erstellt: “${t}”${k ? ` · ☑ ${k} Schritte` : ''}`, createdN: n => `${n} Aufgaben erstellt:`, done: (n, a) => `${n} Aufgabe${n === 1 ? '' : 'n'} ${{ shift: 'verschoben', update: 'geändert', cancel: 'gelöscht', complete: 'erledigt' }[a]}`,
  },
  fr: {
    programReady: 'Programme prêt', programSet: t => `Programme créé: “${t}”`,
    notReady: "Je n’ai pas pu préparer cela. Écrivez en une phrase ce que vous voulez et quand.",
    finished: n => `${n} a terminé une tâche`, photo: "Photo justificative dans l’app",
    ringLater: "Dans 10 min", ringDone: "Terminer", ringOk: "Compris", noAnswer: (n, t) => `${n} n’a pas répondu au rappel : « ${t} »`,
    noLate: 'Aucune tâche en retard.', late: n => `${n} en retard : que faisons-nous de chacune ?`,
    ping: 'Rappel', pingReady: 'Rappel prêt', pingSet: (t, k) => `Rappel programmé : “${t}”${k && k !== t ? ` (tâche : ${k})` : ''}`,
    assigned: by => `${by} vous a confié une tâche`,
    noAi: "Aucune IA n’est connectée pour le moment, je ne peux donc pas répondre aux questions. Indiquez la tâche, l’heure et la personne, et je la prépare.",
    aiDown: "L’IA n’a pas répondu à l’instant. ",
    noVision: "Pour lire les images, il faut un modèle compatible dans les Réglages. En attendant, écrivez la liste.",
    badImage: "Je n’ai pas pu lire l’image. ",
    errors: {"credit": "Le compte du fournisseur n’a plus de crédit. Rechargez-le ou choisissez un autre modèle.", "timeout": "Le fournisseur n’a pas répondu à temps. Réessayez ou choisissez un modèle plus rapide.", "connect": "Serveur injoignable. Vérifiez l’adresse de l’API.", "key": "La clé API est incorrecte ou révoquée. Vérifiez-la.", "forbidden": "Accès refusé (403). Vérifiez les droits de la clé et les IP autorisées.", "notFound": "Modèle ou adresse introuvable. Choisissez un autre modèle.", "limit": "La limite d’utilisation est atteinte. Réessayez bientôt.", "model": "Ce modèle ne fonctionne pas avec cette clé. Choisissez-en un autre.", "server": "Erreur chez le fournisseur. Réessayez bientôt.", "blocked": "Cette adresse est interne ou invalide.", "other": "Réponse inattendue. Réessayez ou choisissez un autre modèle."},
    ready: 'Tâche prête', nth: (i, n) => `Tâche ${i}/${n}`, confirm: 'Merci de confirmer.', noDate: 'sans date',
    lastPick: (n, f) => `${n} : j’ai repris votre dernier choix (${f}) ; modifiez-le sur la carte si besoin.`, many: (n, k) => `Il y a ${k} personnes nommées ${n} ; choisissez la bonne sur la carte.`,
    edit: (n, a, by) => `Modification : ${n} tâche${n === 1 ? ' sera' : 's seront'} ${{ shift: 'déplacée', update: 'modifiée', cancel: 'supprimée', complete: 'terminée' }[a]}${n === 1 ? '' : 's'}${by}. Vérifiez puis confirmez.`,
    units: ['min', 'h', 'j'], needWhen: 'À quel moment dois-je déplacer ? Par exemple : « d’une heure » ou « à demain ».', noMatch: 'Je n’ai trouvé aucune tâche ouverte correspondante. Donnez son nom ou la personne concernée.',
    hello: 'Bonjour ! Que planifions-nous aujourd’hui ?', thanks: 'Avec plaisir ! Que faisons-nous ensuite ?',
    created: (t, k) => `Créée : “${t}”${k ? ` · ☑ ${k} étapes` : ''}`, createdN: n => `${n} tâches créées :`, done: (n, a) => `${n} tâche${n === 1 ? '' : 's'} ${{ shift: 'déplacée', update: 'modifiée', cancel: 'supprimée', complete: 'terminée' }[a]}${n === 1 ? '' : 's'}`,
  },
};
export const chatText = lang => T[chatLang(lang)];
// "+1 saat", "-30 min"
export function shiftLabel(min, lang) {
  if (!min) return '';
  const [m, h, d] = chatText(lang).units;
  const v = min % 1440 === 0 ? `${min / 1440} ${d}` : min % 60 === 0 ? `${min / 60} ${h}` : `${min} ${m}`;
  return ` (${min > 0 ? '+' : ''}${v})`;
}

// "Hər həftə: B.e., Cü", "Every 2 weeks: Mon, until 31 Jan"
const RULE = {
  az: { all: 'bütün gün', day: ['Hər gün', n => `Hər ${n} gündən bir`], week: ['Hər həftə', n => `Hər ${n} həftədən bir`], month: ['Hər ay', n => `Hər ${n} aydan bir`], year: ['Hər il', n => `Hər ${n} ildən bir`], work: 'Hər iş günü', until: d => `${d} tarixinə qədər`, count: n => `${n} dəfə` },
  tr: { all: 'tüm gün', day: ['Her gün', n => `${n} günde bir`], week: ['Her hafta', n => `${n} haftada bir`], month: ['Her ay', n => `${n} ayda bir`], year: ['Her yıl', n => `${n} yılda bir`], work: 'Hafta içi her gün', until: d => `${d} tarihine kadar`, count: n => `${n} kez` },
  en: { all: 'all day', day: ['Every day', n => `Every ${n} days`], week: ['Every week', n => `Every ${n} weeks`], month: ['Every month', n => `Every ${n} months`], year: ['Every year', n => `Every ${n} years`], work: 'Every weekday', until: d => `until ${d}`, count: n => `${n} times` },
  ru: { all: 'весь день', day: ['Каждый день', n => `Раз в ${n} дн.`], week: ['Каждую неделю', n => `Раз в ${n} нед.`], month: ['Каждый месяц', n => `Раз в ${n} мес.`], year: ['Каждый год', n => `Раз в ${n} г.`], work: 'По будням', until: d => `до ${d}`, count: n => `${n} раз` },
  de: { all: 'ganztägig', day: ['Täglich', n => `Alle ${n} Tage`], week: ['Wöchentlich', n => `Alle ${n} Wochen`], month: ['Monatlich', n => `Alle ${n} Monate`], year: ['Jährlich', n => `Alle ${n} Jahre`], work: 'Werktags', until: d => `bis ${d}`, count: n => `${n}-mal` },
  fr: { all: 'toute la journée', day: ['Tous les jours', n => `Tous les ${n} jours`], week: ['Chaque semaine', n => `Toutes les ${n} semaines`], month: ['Chaque mois', n => `Tous les ${n} mois`], year: ['Chaque année', n => `Tous les ${n} ans`], work: 'En semaine', until: d => `jusqu’au ${d}`, count: n => `${n} fois` },
};
const WD_SHORT_AZ = ['B.', 'B.e.', 'Ç.a.', 'Ç.', 'C.a.', 'C.', 'Ş.'];
export const allDayText = lang => RULE[chatLang(lang)].all;
export function ruleText(r, lang = 'az') {
  const L = RULE[chatLang(lang)], days = r.weekdays || [];
  if (r.every === 'week' && (r.interval || 1) === 1 && days.join() === '1,2,3,4,5') return [L.work, r.until && L.until(r.until.split('-').reverse().join('.')), r.count && L.count(r.count)].filter(Boolean).join(', ');
  const head = r.interval > 1 ? L[r.every][1](r.interval) : L[r.every][0];
  const names = days.map(d => (lang === 'az' ? WD_SHORT_AZ[d] : new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + d)))));
  return [head + (names.length ? ` (${names.join(', ')})` : ''), r.until && L.until(r.until.split('-').reverse().join('.')), r.count && L.count(r.count)].filter(Boolean).join(', ');
}
