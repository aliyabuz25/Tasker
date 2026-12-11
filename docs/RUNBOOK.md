# Runbook (desktop install)
- **Start / update:** `cd infra && env -u ANTHROPIC_API_KEY docker compose up -d --build`
- **Health:** `curl -s localhost:3000/health`, then `docker compose ps` and `docker compose logs --tail 100 api`
- **Backup:** `docker compose exec db pg_dump -U leyla leyla > backup-$(date +%F).sql`
- **Restore:** stop the api, then `docker compose exec -T db psql -U leyla -d leyla < backup.sql`
- **Rollback the code:** go back to the previous source copy (or git commit), then rebuild `api`. Migrations are additive, so the old code still runs on the new schema.
- **Login code not arriving:** with `DEV_SHOW_OTP=1` it is shown in the app. Otherwise there is no SMS sender yet.
- **AI drafts say "AI alınmadı":** open AI ayarları → Yoxla. The message explains the cause (401 key, 402 add-on, 403 IP, 404 URL, 429 limit). Chat keeps working with rules meanwhile.
- **Reminders not delivered:** check the api logs for `reminder worker`. The DB must be reachable.
