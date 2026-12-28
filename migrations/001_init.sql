create table if not exists allowlist (
  email text primary key,
  name text,
  organization text,
  role text not null check (role in ('viewer', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists otp_codes (
  id text primary key,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists otp_codes_email_idx on otp_codes (email, created_at desc);

create table if not exists sessions (
  id text primary key,
  token_hash text not null unique,
  email text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists sessions_email_idx on sessions (email);

create table if not exists audit_log (
  id text primary key,
  email text,
  action text not null,
  detail text,
  ip text,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_created_idx on audit_log (created_at desc);

create table if not exists rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count integer not null
);

create table if not exists app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

insert into allowlist (email, name, organization, role)
values
  ('ricardo@amado.com.pt', 'Ricardo Amado', null, 'admin'),
  ('ricardo.amado@tyurama.com', 'Ricardo Amado', null, 'admin'),
  ('yury@tyurama.com', null, null, 'viewer')
on conflict (email) do nothing;
