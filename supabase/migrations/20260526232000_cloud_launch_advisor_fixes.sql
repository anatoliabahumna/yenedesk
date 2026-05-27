-- Advisor fixes for the public cloud launch schema.

create index if not exists idx_ai_messages_conversation_id on public.ai_messages (conversation_id);
create index if not exists idx_ai_messages_ingestion_id on public.ai_messages (ingestion_id);
create index if not exists idx_finance_budgets_category_id on public.finance_budgets (category_id);
create index if not exists idx_finance_import_batches_owner_id on public.finance_import_batches (owner_id);
create index if not exists idx_finance_recurring_category_id on public.finance_recurring (category_id);
create index if not exists idx_finance_transactions_category_id on public.finance_transactions (category_id);
create index if not exists idx_finance_transactions_import_batch_id on public.finance_transactions (import_batch_id);
create index if not exists idx_meal_plans_recipe_id on public.meal_plans (recipe_id);
create index if not exists idx_meal_recipes_owner_id on public.meal_recipes (owner_id);
create index if not exists idx_note_revisions_note_id on public.note_revisions (note_id);
create index if not exists idx_note_tags_note_id on public.note_tags (note_id);
create index if not exists idx_notes_vec_meta_owner_id on public.notes_vec_meta (owner_id);
create index if not exists idx_tasks_parent_task_id on public.tasks (parent_task_id);
create index if not exists idx_telegram_bind_codes_owner_id on public.telegram_bind_codes (owner_id);

drop policy if exists "profiles are self visible" on public.profiles;
drop policy if exists "profiles are self updatable" on public.profiles;
drop policy if exists "user_settings owned rows" on public.user_settings;
drop policy if exists "user_secrets are never exposed through client RLS" on public.user_secrets;
drop policy if exists "notes owned rows" on public.notes;
drop policy if exists "note_tags owned rows" on public.note_tags;
drop policy if exists "note_revisions owned rows" on public.note_revisions;
drop policy if exists "notes_vec_meta owned rows" on public.notes_vec_meta;
drop policy if exists "tasks owned rows" on public.tasks;
drop policy if exists "ai_calls owned rows" on public.ai_calls;
drop policy if exists "ai_conversations owned rows" on public.ai_conversations;
drop policy if exists "ai_messages owned rows" on public.ai_messages;
drop policy if exists "message_ingestions owned rows" on public.message_ingestions;
drop policy if exists "finance_categories owned rows" on public.finance_categories;
drop policy if exists "finance_import_batches owned rows" on public.finance_import_batches;
drop policy if exists "finance_transactions owned rows" on public.finance_transactions;
drop policy if exists "finance_budgets owned rows" on public.finance_budgets;
drop policy if exists "finance_recurring owned rows" on public.finance_recurring;
drop policy if exists "fitness_workouts owned rows" on public.fitness_workouts;
drop policy if exists "meal_recipes owned rows" on public.meal_recipes;
drop policy if exists "meal_plans owned rows" on public.meal_plans;
drop policy if exists "telegram_bindings owned rows" on public.telegram_bindings;
drop policy if exists "telegram_bind_codes owned rows" on public.telegram_bind_codes;
drop policy if exists "app_settings are server managed" on public.app_settings;
drop policy if exists "scheduler_runs are server managed" on public.scheduler_runs;

create policy "profiles are self visible" on public.profiles
  for select using (id = (select auth.uid()));
create policy "profiles are self updatable" on public.profiles
  for update using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "user_settings owned rows" on public.user_settings
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "user_secrets are never exposed through client RLS" on public.user_secrets
  for all using (false) with check (false);
create policy "notes owned rows" on public.notes
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "note_tags owned rows" on public.note_tags
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "note_revisions owned rows" on public.note_revisions
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "notes_vec_meta owned rows" on public.notes_vec_meta
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "tasks owned rows" on public.tasks
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "ai_calls owned rows" on public.ai_calls
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "ai_conversations owned rows" on public.ai_conversations
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "ai_messages owned rows" on public.ai_messages
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "message_ingestions owned rows" on public.message_ingestions
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "finance_categories owned rows" on public.finance_categories
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "finance_import_batches owned rows" on public.finance_import_batches
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "finance_transactions owned rows" on public.finance_transactions
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "finance_budgets owned rows" on public.finance_budgets
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "finance_recurring owned rows" on public.finance_recurring
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "fitness_workouts owned rows" on public.fitness_workouts
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "meal_recipes owned rows" on public.meal_recipes
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "meal_plans owned rows" on public.meal_plans
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "telegram_bindings owned rows" on public.telegram_bindings
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "telegram_bind_codes owned rows" on public.telegram_bind_codes
  for all using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "app_settings are server managed" on public.app_settings
  for all using (false) with check (false);
create policy "scheduler_runs are server managed" on public.scheduler_runs
  for all using (false) with check (false);
