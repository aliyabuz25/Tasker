-- Login codes survive API restarts (were kept in memory)
create table if not exists otp_codes (
  phone text primary key,
  code text not null,
  expires_at timestamptz not null,
  attempts int not null default 0
);
