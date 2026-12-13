-- MediDay v2: household sync, web-push subscriptions, recognize rate limit.
-- Access model: SERVER-ONLY. The Node API connects as amplify_admin (via
-- @aws-amplifygen3/db-js), which bypasses RLS; the server checks the
-- household pairing code itself on every request. No grants or policies for
-- anon/authenticated, so the publishable key / Data API can read nothing.
-- RLS is enabled explicitly so access never depends on a platform default.

create table public.households (
  code       text primary key,
  state      jsonb not null default '{}'::jsonb,
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.push_subs (
  id         bigint generated always as identity primary key,
  code       text not null references public.households (code) on delete cascade,
  endpoint   text not null unique,
  sub        jsonb not null,
  tz         text not null default 'UTC',
  last_sent  jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index push_subs_code_idx on public.push_subs (code);

create table public.recognize_log (
  id      bigint generated always as identity,
  ip_hash text not null,
  day     date not null,
  count   integer not null default 0,
  primary key (ip_hash, day)
);

create index recognize_log_day_idx on public.recognize_log (day);

alter table public.households enable row level security;
alter table public.push_subs enable row level security;
alter table public.recognize_log enable row level security;

-- Deliberately no policies and no grants to anon/authenticated:
-- only the server (amplify_admin, RLS-bypassing) touches these tables.
revoke all on public.households from anon, authenticated;
revoke all on public.push_subs from anon, authenticated;
revoke all on public.recognize_log from anon, authenticated;
