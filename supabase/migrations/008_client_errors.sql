-- SkillTrack 008: a place to record website errors, shown to admins in Settings → Health.
-- Safe to re-run. Deletes no data.

-- ---------- Website errors (written by the site, read by admins in Settings → Health) ----------
create table if not exists public.client_errors (
  id         bigint generated always as identity primary key,
  user_id    text default public.current_uid(),
  message    text not null check (char_length(message) <= 500),
  detail     text check (char_length(detail) <= 4000),
  page       text check (char_length(page) <= 300),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists client_errors_created_idx on public.client_errors (created_at desc);
alter table public.client_errors enable row level security;
drop policy if exists client_errors_insert on public.client_errors;
drop policy if exists client_errors_read on public.client_errors;
drop policy if exists client_errors_delete on public.client_errors;
create policy client_errors_insert on public.client_errors for insert to authenticated
  with check (user_id = public.current_uid());
create policy client_errors_read on public.client_errors for select to authenticated using (public.is_admin());
create policy client_errors_delete on public.client_errors for delete to authenticated using (public.is_admin());
grant insert, select, delete on public.client_errors to authenticated;
