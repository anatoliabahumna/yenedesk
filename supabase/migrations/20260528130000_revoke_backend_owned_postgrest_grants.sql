revoke all privileges on table
  public.telegram_bindings,
  public.telegram_bind_codes,
  public.message_ingestions,
  public.ai_calls,
  public.ai_conversations,
  public.ai_messages,
  public.user_secrets,
  public.scheduler_runs,
  public.app_settings
from anon, authenticated;
