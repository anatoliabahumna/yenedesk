-- Backend database role and narrow helper functions for RLS-aware server access.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'yenedesk_api') then
    create role yenedesk_api nologin;
  end if;
end $$;

create schema if not exists private;

grant usage on schema public to yenedesk_api;
grant usage on schema private to yenedesk_api;
grant select, insert, update, delete on all tables in schema public to yenedesk_api;
grant usage, select, update on all sequences in schema public to yenedesk_api;
alter default privileges in schema public grant select, insert, update, delete on tables to yenedesk_api;
alter default privileges in schema public grant usage, select, update on sequences to yenedesk_api;

drop policy if exists "user_secrets backend owned rows" on public.user_secrets;
create policy "user_secrets backend owned rows" on public.user_secrets
  for all
  using (current_user = 'yenedesk_api' and owner_id = (select auth.uid()))
  with check (current_user = 'yenedesk_api' and owner_id = (select auth.uid()));

create or replace function private.consume_telegram_bind_code(
  p_code_hash text,
  p_telegram_user_id text,
  p_chat_id text,
  p_username text,
  p_first_name text,
  p_last_name text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid;
begin
  update public.telegram_bind_codes
     set consumed_at = now()
   where code_hash = p_code_hash
     and consumed_at is null
     and expires_at > now()
   returning owner_id into v_owner_id;

  if v_owner_id is null then
    return null;
  end if;

  insert into public.telegram_bindings (
    owner_id,
    telegram_user_id,
    chat_id,
    username,
    first_name,
    last_name
  )
  values (
    v_owner_id,
    p_telegram_user_id,
    p_chat_id,
    p_username,
    p_first_name,
    p_last_name
  )
  on conflict (chat_id) do update set
    owner_id = excluded.owner_id,
    telegram_user_id = excluded.telegram_user_id,
    username = excluded.username,
    first_name = excluded.first_name,
    last_name = excluded.last_name;

  return v_owner_id;
end;
$$;

drop function if exists private.get_telegram_secret_by_chat_id(text);

create or replace function private.get_telegram_binding_owner_by_chat_id(
  p_chat_id text,
  p_telegram_user_id text default null
)
returns table(owner_id uuid)
language sql
security definer
set search_path = public, pg_temp
as $$
  select b.owner_id
    from public.telegram_bindings b
   where b.chat_id = p_chat_id
     and (p_telegram_user_id is null or b.telegram_user_id = p_telegram_user_id)
   limit 1
$$;

create or replace function private.get_telegram_callback_ingestion(
  p_ingestion_id bigint,
  p_chat_id text
)
returns setof public.message_ingestions
language sql
security definer
set search_path = public, pg_temp
as $$
  select i.*
    from public.message_ingestions i
    join public.telegram_bindings b
      on b.owner_id = i.owner_id
     and b.chat_id = p_chat_id
   where i.id = p_ingestion_id
     and i.provider = 'telegram'
     and i.provider_chat_id = p_chat_id
   limit 1
$$;

revoke all on function private.consume_telegram_bind_code(text, text, text, text, text, text) from public;
revoke all on function private.get_telegram_binding_owner_by_chat_id(text, text) from public;
revoke all on function private.get_telegram_callback_ingestion(bigint, text) from public;

grant execute on function private.consume_telegram_bind_code(text, text, text, text, text, text) to yenedesk_api;
grant execute on function private.get_telegram_binding_owner_by_chat_id(text, text) to yenedesk_api;
grant execute on function private.get_telegram_callback_ingestion(bigint, text) to yenedesk_api;
