# ADR 0001: Login codes and AI settings are stored in the database
Date: 2026-12-07 · Status: accepted

## Context
- Login codes were kept in API memory. Every restart or rebuild made pending codes invalid ("invalid code").
- The AI model and key were only in `infra/.env`. The owner could not choose a provider or model without editing files on the server.

## Decision
1. Codes go into `otp_codes(phone, code, expires_at, attempts)`: 10-minute expiry, 5 attempts.
2. AI configuration is stored per company in `ai_settings`.
   - It is edited only by the owner through **AI ayarları**.
   - It supports two wire formats: Anthropic Messages, and OpenAI-compatible chat completions (covers OpenAI, OpenRouter, Groq, Ollama, GhostCLI).
   - Priority: company settings, then the env key, then the rule parser.

## Consequences
- Codes survive restarts. Each company can use its own provider and pay for it.
- The key is stored in plaintext for now (debt: encrypt at rest).
- The server calls owner-supplied URLs (debt: allowlist before going public).
- The rule parser stays as a fallback, so chat never depends on the AI provider being up.
