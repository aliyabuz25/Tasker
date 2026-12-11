# Leyla — Structured-dən öyrənərək təkmilləşdirmə planı + backlog

## Context
Leyla = "çat → AI tapşırıq" planlayıcısı (Fastify + Postgres + tək `index.html`, docker :3000, az/tr/en/ru). Hədəf: Structured (gündəlik timeline planner) kimi güclü gündəlik planlama təcrübəsi + Leyla-nın komanda üstünlükləri (rollar, assignee, handoff, filiallar). Bu plan REA ilə web.structured.app müşahidəsi və help.structured.app məqalələri əsasında hazırlanıb; təsdiqdən sonra `docs/BACKLOG.md` və `docs/STRUCTURED_RESEARCH.md` yaradılacaq.

## Structured haqqında tapıntılar (kanıt səviyyəsi ilə)

**REA müşahidəsi (observed, Evidence `ev_7f942d21…8a7e`, controlled-replay, Chromium 153):**
- `web.structured.app/timeline/day` → giriş olmadan `/auth/login`-ə yönləndirir. Daxili UI və cloud API **müşahidə olunmayıb** (credentials daxil edilmədi).
- Stack: Next.js (Turbopack, RSC prefetch) Vercel-də; PWA (`manifest.webmanifest`, `logo192.png`); Sentry tunnel (`/monitoring`); ConfigCat feature flag (config_v6.json); Stripe web ödənişi; Material Icons Rounded; 79 sorğu (51 script).
- Məhdudiyyət: 1 event capture büdcəsi səbəbindən düşüb; autentifikasiyalı API forması naməlum (Unknown).

**Help center / rəsmi mənbələr (documented):**
- Timeline: gün / həftə / multi-day / ay görünüşü; boş vaxt boşluqları; Inbox (tarixsiz tapşırıq; böyük ekranda split-pane; qısayol `I`); drag&drop (inbox↔timeline, günə at, alt-tapşırıq sırala); Duplicate Day; bulk-edit.
- Tapşırıq: ikon, rəng, default 15 dəq müddət + preset, detallı vaxt seçici, alt-tapşırıq + qeyd, "smart subtasks", title-da təbii dil ("14:00 1 saat"), alert-lər.
- Recurring (Pro): daily/weekly(gün seçimi)/monthly, interval, start/end; redaktə: *bu* / *bütün gələcək* / *hamısı*. Məhdudiyyət: saatlıq yox, "ayın son cümə axşamı" yox.
- Replan (Pro): keçmiş bitməmişləri 4 hərəkətlə (inbox / yenidən planla / sil / tamamla) swipe ilə; axşam/səhər prompt + bildiriş; 3+ dəfə təxirə salınca nişan; təkrarlananlar default xaric.
- Structured AI: mətn / səs / sənəd skan / foto yükləmə; max 2000 simvol; cari gün-saatı bilir; mövcud tapşırıqları oxuyur (icazə ilə); nəticə **preview kartları** → Accept All / Edit / Discard / Regenerate; yarat + redaktə + sil; çoxlu maddə → alt-tapşırıq; limit: gecəyə keçən tapşırıq yox.
- MCP server (`mcp.structured.app/mcp`, OAuth + email OTP): schedule oxu, create/update/complete/delete, recurring. Roadmap: axtarış, inbox sort/filter/folder, deadline inbox-da, routines, habit statistikası, focus timer, 2-way sync.
- Free/Pro bölgüsü (qiymət modeli üçün istinad): recurring, calendar import, Replan, AI, custom notifications Pro.

## Gap analizi (Leyla vs Structured)
| Sahə | Leyla indi | Boşluq |
|---|---|---|
| AI → tapşırıq | Çat → 1 draft kartı → confirm; rule parser fallback | Bir mesajdan çoxlu tapşırıq, Accept All/Discard/Regenerate, AI ilə redaktə/sil, açıq tarix, alt-tapşırıq, şəkil |
| Səs | Yalnız sxemdə (`kind=voice`, `audio_path`) | STT, transkripti yoxlayıb göndər axını |
| Bildiriş | Çatda ⏰ mesajı (30 s poll) | Web push + PWA, Telegram bot, replan prompt |
| Timeline | Gün planı (sadə) | Ikon/rəng/müddət/alt-tapşırıq/qeyd sahələri, boş vaxt, drag&drop, həftə/ay |
| Inbox | Yoxdur (tarixsiz tapşırıq üçün) | Inbox + split-pane + qısayol |
| Recurring | Yoxdur | Qayda modeli + instance detach, bu/gələcək/hamısı |
| Replan | Yoxdur | 4-hərəkət axını + prompt |
| Komanda | Güclü (rollar, assignee, handoff, filial) | Filial tapşırıqda yox, işçi bütün şirkət tapşırıqlarını görür |
| Təhlükəsizlik | Plaintext AI key, SSRF riski, `Math.random` OTP, RLS yox, SMS yox | Fazа 0 |
| Test/ops | 1 E2E + smoke; CI yox; git yox | Unit test parse.js, CI, git |
| Agent inteqrasiyası | Yoxdur | Leyla MCP server (Structured MCP kimi) |

## Fazalar (tövsiyə olunan ardıcıllıq)
- **F0 — Təməl və təhlükəsizlik (blocker):** `git init`, `crypto.randomInt` OTP, real OTP kanalı (Telegram/SMS) + `DEV_SHOW_OTP=0`, AI key şifrələmə, SSRF allowlist, işçi görünüşünü məhdudlaşdır, `parse.js` unit testləri, sadə CI.
- **F1 — Səs + Push (mövcud PLAN.md "Next"):** transkripti göstər → redaktə → Generate; PWA manifest + service worker + web push (VAPID, `push_subscriptions`), reminder worker-dən push.
- **F2 — AI paritet:** çoxlu tapşırıq preview siyahısı, Accept All/Edit/Discard/Regenerate, AI ilə redaktə/sil ("hamısını 1 saat sürüşdür"), açıq tarix/nisbi vaxt, siyahıdan alt-tapşırıq, mövcud tapşırıq kontekstı (icazə), 2000 simvol limit, şəkil/skan (vision).
- **F3 — Timeline UX:** tapşırıq sahələri (ikon, rəng, duration, alt-tapşırıq, qeyd) migrasiyası; boş vaxt göstərişi; drag&drop; həftə/multi-day/ay; Inbox split-pane + qısayol; Duplicate Day; bulk-edit.
- **F4 — Recurring + Replan:** `recurrence` qaydası (daily/weekly/monthly, interval, start/end), bu/gələcək/hamısı redaktəsi; Replan (4 hərəkət, axşam push prompt, 3+ təxirə nişan).
- **F5 — Komanda fərqləndiriciləri:** tapşırığa filial + lövhə filtri, rol əsaslı görünüş, handoff UX, hesabatlar, Telegram/WhatsApp bot, Leyla MCP server.
- **F6 — Cila:** axtarış, inbox sort/filter, focus timer, energiya/vərdiş statistikası, observability, feature flag, backup/CI genişləndirmə.

## Backlog (prioritet: M=Must, S=Should, C=Could; ölçü: S/M/L)
| ID | Maddə | Faza | Pri | Ölçü | Mənbə |
|---|---|---|---|---|---|
| L-001 | `git init` + `.gitignore` + ilk commit | F0 | M | S | CONTRIBUTING |
| L-002 | OTP `crypto.randomInt` | F0 | M | S | TECH_DEBT |
| L-003 | OTP çatdırılması (Telegram/SMS/WhatsApp), `DEV_SHOW_OTP=0` | F0 | M | M | server.js:46 |
| L-004 | AI açarını şifrələ (at-rest) | F0 | M | M | TECH_DEBT |
| L-005 | AI `base_url` SSRF allowlist/blok | F0 | M | S | TECH_DEBT |
| L-006 | İşçi yalnız öz/filial tapşırıqlarını görsün | F0 | M | M | TECH_DEBT |
| L-007 | `parse.js` unit testləri (az/tr/en/ru) | F0 | S | M | explore |
| L-008 | CI (test + lint) | F0 | S | M | explore |
| L-009 | RLS-i işə sal və ya membership testləri | F0 | S | L | TECH_DEBT |
| L-010 | Səs yazma (MediaRecorder) + STT route | F1 | M | L | PLAN |
| L-011 | Transkript preview → redaktə → Generate axını | F1 | M | S | Structured AI |
| L-012 | PWA manifest + service worker | F1 | M | M | PLAN / Structured Web |
| L-013 | `push_subscriptions` + VAPID + worker hook | F1 | M | L | PLAN |
| L-014 | Gönderilmiş xatırlatmalar gün planında görünsün | F1 | S | S | TECH_DEBT |
| L-020 | Bir mesajdan çoxlu tapşırıq | F2 | M | M | Structured AI |
| L-021 | Preview siyahısı: Accept All / Edit / Discard / Regenerate | F2 | M | M | Structured AI |
| L-022 | AI ilə redaktə/sil (toplu sürüşdürmə, rəng, silmə) | F2 | M | L | Structured AI / MCP |
| L-023 | Açıq tarix + nisbi vaxt parser (rule + AI) | F2 | M | M | TECH_DEBT |
| L-024 | Siyahıdan alt-tapşırıq + qeyd çıxarma | F2 | S | M | Structured AI |
| L-025 | Mövcud tapşırıq konteksti (icazəli) + konflikt xəbərdarlığı | F2 | S | M | Structured AI |
| L-026 | Foto/skan → tapşırıq (vision) | F2 | C | L | Structured AI |
| L-027 | Real AI provayder ilə uğurlu çağırışın yoxlanması | F2 | M | S | README |
| L-030 | Tapşırıq sahələri: ikon, rəng, duration, alt-tapşırıq, qeyd | F3 | M | L | Structured |
| L-031 | Timeline-da boş vaxt boşluqları | F3 | S | M | Structured |
| L-032 | Drag&drop (vaxt, gün, inbox↔timeline) | F3 | M | L | Structured |
| L-033 | Həftə / multi-day / ay görünüşü | F3 | S | L | Structured |
| L-034 | Inbox (tarixsiz tapşırıq) + split-pane + qısayol | F3 | M | M | Structured |
| L-035 | Duplicate Day | F3 | C | S | Structured |
| L-036 | Bulk-edit | F3 | C | M | Structured Web |
| L-037 | Başlıqda təbii dil ("14:00 1 saat") | F3 | C | M | Structured |
| L-040 | Recurring qayda modeli (daily/weekly/monthly, interval, start/end) | F4 | M | L | Structured |
| L-041 | Bu / gələcək / hamısı redaktəsi (detach) | F4 | M | M | Structured |
| L-042 | Replan: 4 hərəkət axını | F4 | S | L | Structured |
| L-043 | Replan prompt (axşam/səhər push) + 3+ təxirə nişanı | F4 | S | M | Structured |
| L-050 | Tapşırığa filial + lövhə filtri | F5 | M | M | TECH_DEBT |
| L-051 | Rol əsaslı görünüşlər | F5 | S | M | PLAN |
| L-052 | Telegram bot (çat + bildiriş) | F5 | S | L | PLAN |
| L-053 | Leyla MCP server (OAuth, oxu/yarat/yenilə/tamamla/sil) | F5 | C | L | Structured MCP |
| L-054 | Hesabatlar (KPI export) | F5 | C | M | PLAN |
| L-055 | WhatsApp Business | F5 | C | L | PLAN |
| L-060 | Tapşırıq axtarışı | F6 | S | M | Structured roadmap |
| L-061 | Inbox sort/filter/deadline | F6 | C | M | Structured roadmap |
| L-062 | Focus timer | F6 | C | M | Structured roadmap |
| L-063 | Vərdiş/tamamlanma statistikası | F6 | C | M | Structured roadmap |
| L-064 | Error monitorinq + feature flag | F6 | C | M | REA müşahidəsi |

## Açıq suallar / risklər
- Autentifikasiyalı Structured UI/API **müşahidə olunmayıb**; daha dərin REA üçün istifadəçi brauzer panelində özü giriş etməlidir (parol daxil etməyəcəyəm). Bu, plan üçün mütləq deyil.
- Structured AI, MCP, Replan, recurring Pro funksiyalarıdır — Leyla-da qiymət/rol bölgüsü ayrıca qərar tələb edir.
- `AGENTS.md` qaydaları: UI mətni azərbaycanca, kiçik stack (build addımı/framework əsassız yox), hər UI dəyişikliyindən sonra real brauzerdə desktop + 390px yoxla, `TECHNICAL_DEBT.md` və `CHANGELOG.md` yenilə.

## Təsdiqdən sonra icra (yalnız sənəd işləri)
1. `docs/STRUCTURED_RESEARCH.md` — yuxarıdakı tapıntılar + mənbə URL-ləri + Evidence ID.
2. `docs/BACKLOG.md` — backlog cədvəli (maddə başına qəbul meyarı: məs. L-021: "3 maddəlik mesaj → 3 kart; Discard biri; Accept All hamısını yaradır; chat.mjs-ə test əlavə").
3. `docs/PLAN.md`-də "Next" bölməsini F0–F6 ilə əvəz et və BACKLOG-a keçid ver; `CHANGELOG.md`-yə qeyd.
4. Kod işləri maddə-maddə ayrıca təsdiqlə başlayır (F0 → F1 …).

## Yoxlama
- Sənədlər: hər backlog maddəsinin ID-si unikal, mənbəsi və fazası var; PLAN.md ↔ BACKLOG.md uyğun.
- Sonrakı kod maddələri: `apps/api/test/chat.mjs` (17 yoxlama) yaşıl qalmalı + yeni testlər; UI üçün real brauzer yoxlaması.
