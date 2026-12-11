-- Per-company AI provider settings (owner edits them in the app)
create table if not exists ai_settings (
  company_id uuid primary key references companies on delete cascade,
  provider text not null default 'anthropic' check (provider in ('anthropic','openai')),
  base_url text,
  api_key text,             -- plaintext for now, see TECHNICAL_DEBT.md
  model text,
  updated_by uuid references profiles,
  updated_at timestamptz not null default now()
);
