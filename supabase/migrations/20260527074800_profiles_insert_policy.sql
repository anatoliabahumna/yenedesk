drop policy if exists "profiles are self insertable" on public.profiles;

create policy "profiles are self insertable"
  on public.profiles
  for insert
  with check (id = (select auth.uid()));
