-- Separate speech-to-text settings per company (Groq / OpenAI / any OpenAI-compatible /audio/transcriptions).
-- The chat AI (e.g. GhostCLI, Anthropic format) often has no transcription endpoint.
alter table ai_settings add column if not exists stt_base_url text;
alter table ai_settings add column if not exists stt_api_key text;   -- encrypted like api_key ("enc:v1:…")
alter table ai_settings add column if not exists stt_model text;
