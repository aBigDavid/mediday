-- MediDay v3: family missed-dose / refill alerts.
-- push_subs gains a role so the per-minute cron dispatch can tell the
-- patient's own dose-time reminders apart from family subscribers, who
-- instead receive missed-dose and low-stock alerts. locale picks the
-- alert language per subscriber ("zh" / "en"; null = household default).
-- Existing rows default to 'patient', preserving current behaviour.
-- Alert settings (grace period, quiet hours, ...) live in
-- households.state.settings (jsonb), so no column is needed for them.
-- Dedupe keys for missed/escalation/refill alerts reuse push_subs.last_sent.
--
-- Access model unchanged: server-only table, RLS already enabled on
-- push_subs, no grants/policies for anon/authenticated.

alter table public.push_subs
  add column if not exists role text not null default 'patient'
    check (role in ('patient', 'family')),
  add column if not exists locale text
    check (locale is null or locale in ('zh', 'en'));

create index if not exists push_subs_code_role_idx
  on public.push_subs (code, role);
