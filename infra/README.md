# Running on your desktop
1. `cp .env.example .env` and fill in the values:
   - `DB_PASSWORD`, `JWT_SECRET`, `AI_KEY_SECRET`: use long random values (`openssl rand -hex 32`). The API does not start with the sample `change-me…` values.
   - A new `JWT_SECRET` signs everybody out. After a new `AI_KEY_SECRET`, enter the AI key again in the settings.
   - `ANTHROPIC_API_KEY`, `LEYLA_MODEL`: optional server-wide fallback. The usual way is the app's **AI ayarları** page (per company).
   - `DEV_SHOW_OTP=1` shows the login code in the app (no SMS sender yet). Set `0` before giving workers access.
2. `docker compose up -d --build`. The API and web app run on `127.0.0.1:3000`, Postgres on `127.0.0.1:5434`.
3. Tunnel: `cloudflared tunnel --url http://localhost:3000` for a quick test, or a named tunnel with your own domain (the URL stays fixed).

First start: open the site on a computer, make the admin account and scan the WhatsApp QR. Do it right after the deploy: until then the first visitor can become the admin.

Locked out (no code arrives because WhatsApp is not linked), on the server:
- `docker exec leyla-api node src/owner-link.js` makes a one-time link for the owner.
- `docker exec leyla-api node src/owner-link.js +905321234567 "Ad Soyad"` adds this number as an owner and makes its link.

Start over with an empty system (users, tasks, chats and AI settings go; the WhatsApp link stays):
1. Set `RESET_TOKEN` (`openssl rand -hex 32`) on the server and redeploy. Without it, only the token whose SHA-256 is in `RESET_SHA256` (`apps/api/src/server.js`) works; empty that constant to close the address.
2. `curl -X POST -H "x-reset-token: $RESET_TOKEN" https://your-site/auth/reset`. The same token works every time; each reset keeps the old database as `/data/backup-….sqlite`.
3. Create the admin account right away, then remove `RESET_TOKEN`.

Notes:
- The api service reads secrets only through `env_file: .env`. A key exported in your shell is not passed in. Keep it that way.
- Migrations run automatically only on an empty volume. Apply new ones by hand (see the root README).
- `host.docker.internal` is mapped for a local Ollama. The host firewall must allow the docker bridge to reach port 11434.

Back up the database regularly: `docker compose exec db pg_dump -U leyla leyla > backup.sql`
