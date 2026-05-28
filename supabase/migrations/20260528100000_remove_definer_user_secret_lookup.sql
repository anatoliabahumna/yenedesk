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

revoke all on function private.get_telegram_binding_owner_by_chat_id(text, text) from public;
grant execute on function private.get_telegram_binding_owner_by_chat_id(text, text) to yenedesk_api;
