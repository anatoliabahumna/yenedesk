create table if not exists public.deleted_accounts (
  owner_id uuid primary key,
  deleted_at timestamptz not null default now()
);

alter table public.deleted_accounts enable row level security;

drop policy if exists "deleted_accounts backend owned rows" on public.deleted_accounts;
create policy "deleted_accounts backend owned rows" on public.deleted_accounts
  for all
  using (current_user = 'yenedesk_api' and owner_id = (select auth.uid()))
  with check (current_user = 'yenedesk_api' and owner_id = (select auth.uid()));

grant select, insert, update on public.deleted_accounts to yenedesk_api;
