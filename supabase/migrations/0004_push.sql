-- Web push subscriptions (L-013) and small server key/value store (VAPID keys)
create table if not exists push_subscriptions (
  id bigserial primary key,
  user_id uuid not null references profiles on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists push_subscriptions_user on push_subscriptions(user_id);
create table if not exists app_kv (k text primary key, v text not null);
