-- P0 public-cloud launch hardening:
-- - yenedesk_api is the production LOGIN role used by DATABASE_URL.
-- - related IDs are tenant-scoped at the database layer.
-- - ingestion confirmation has an applying state for single-use claims.
-- - readiness can prove two-owner RLS isolation without auth.users fixtures.

alter role yenedesk_api
  with login
  nosuperuser
  nocreatedb
  nocreaterole
  nobypassrls;

alter table public.message_ingestions
  drop constraint if exists message_ingestions_status_check;
alter table public.message_ingestions
  add constraint message_ingestions_status_check
  check (status in ('pending', 'applying', 'confirmed', 'cancelled', 'applied', 'failed', 'expired'));

do $$
begin
  if exists (
    select 1
      from public.note_tags child
      left join public.notes parent
        on parent.id = child.note_id
       and parent.owner_id = child.owner_id
     where parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: note_tags has orphaned or cross-owner note_id values';
  end if;

  if exists (
    select 1
      from public.note_revisions child
      left join public.notes parent
        on parent.id = child.note_id
       and parent.owner_id = child.owner_id
     where parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: note_revisions has orphaned or cross-owner note_id values';
  end if;

  if exists (
    select 1
      from public.notes_vec_meta child
      left join public.notes parent
        on parent.id = child.note_id
       and parent.owner_id = child.owner_id
     where parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: notes_vec_meta has orphaned or cross-owner note_id values';
  end if;

  if exists (
    select 1
      from public.tasks child
      left join public.tasks parent
        on parent.id = child.parent_task_id
       and parent.owner_id = child.owner_id
     where child.parent_task_id is not null
       and parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: tasks has orphaned or cross-owner parent_task_id values';
  end if;

  if exists (
    select 1
      from public.ai_messages child
      left join public.ai_conversations parent
        on parent.id = child.conversation_id
       and parent.owner_id = child.owner_id
     where parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: ai_messages has orphaned or cross-owner conversation_id values';
  end if;

  if exists (
    select 1
      from public.ai_messages child
      left join public.message_ingestions parent
        on parent.id = child.ingestion_id
       and parent.owner_id = child.owner_id
     where child.ingestion_id is not null
       and parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: ai_messages has orphaned or cross-owner ingestion_id values';
  end if;

  if exists (
    select 1
      from public.finance_transactions child
      left join public.finance_categories parent
        on parent.id = child.category_id
       and parent.owner_id = child.owner_id
     where parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: finance_transactions has orphaned or cross-owner category_id values';
  end if;

  if exists (
    select 1
      from public.finance_transactions child
      left join public.finance_import_batches parent
        on parent.id = child.import_batch_id
       and parent.owner_id = child.owner_id
     where child.import_batch_id is not null
       and parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: finance_transactions has orphaned or cross-owner import_batch_id values';
  end if;

  if exists (
    select 1
      from public.finance_budgets child
      left join public.finance_categories parent
        on parent.id = child.category_id
       and parent.owner_id = child.owner_id
     where parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: finance_budgets has orphaned or cross-owner category_id values';
  end if;

  if exists (
    select 1
      from public.finance_recurring child
      left join public.finance_categories parent
        on parent.id = child.category_id
       and parent.owner_id = child.owner_id
     where parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: finance_recurring has orphaned or cross-owner category_id values';
  end if;

  if exists (
    select 1
      from public.meal_plans child
      left join public.meal_recipes parent
        on parent.id = child.recipe_id
       and parent.owner_id = child.owner_id
     where child.recipe_id is not null
       and parent.id is null
  ) then
    raise exception 'Cannot add tenant-scoped FK: meal_plans has orphaned or cross-owner recipe_id values';
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'notes_owner_id_id_key') then
    alter table public.notes add constraint notes_owner_id_id_key unique (owner_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tasks_owner_id_id_key') then
    alter table public.tasks add constraint tasks_owner_id_id_key unique (owner_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ai_conversations_owner_id_id_key') then
    alter table public.ai_conversations add constraint ai_conversations_owner_id_id_key unique (owner_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'message_ingestions_owner_id_id_key') then
    alter table public.message_ingestions add constraint message_ingestions_owner_id_id_key unique (owner_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'finance_categories_owner_id_id_key') then
    alter table public.finance_categories add constraint finance_categories_owner_id_id_key unique (owner_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'finance_import_batches_owner_id_id_key') then
    alter table public.finance_import_batches add constraint finance_import_batches_owner_id_id_key unique (owner_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meal_recipes_owner_id_id_key') then
    alter table public.meal_recipes add constraint meal_recipes_owner_id_id_key unique (owner_id, id);
  end if;
end $$;

alter table public.note_tags
  drop constraint if exists note_tags_note_id_fkey,
  drop constraint if exists note_tags_owner_note_fkey,
  add constraint note_tags_owner_note_fkey
    foreign key (owner_id, note_id)
    references public.notes(owner_id, id)
    on delete cascade;

alter table public.note_revisions
  drop constraint if exists note_revisions_note_id_fkey,
  drop constraint if exists note_revisions_owner_note_fkey,
  add constraint note_revisions_owner_note_fkey
    foreign key (owner_id, note_id)
    references public.notes(owner_id, id)
    on delete cascade;

alter table public.notes_vec_meta
  drop constraint if exists notes_vec_meta_note_id_fkey,
  drop constraint if exists notes_vec_meta_owner_note_fkey,
  add constraint notes_vec_meta_owner_note_fkey
    foreign key (owner_id, note_id)
    references public.notes(owner_id, id)
    on delete cascade;

alter table public.tasks
  drop constraint if exists tasks_parent_task_id_fkey,
  drop constraint if exists tasks_owner_parent_fkey,
  add constraint tasks_owner_parent_fkey
    foreign key (owner_id, parent_task_id)
    references public.tasks(owner_id, id)
    on delete set null (parent_task_id);

alter table public.ai_messages
  drop constraint if exists ai_messages_conversation_id_fkey,
  drop constraint if exists ai_messages_owner_conversation_fkey,
  add constraint ai_messages_owner_conversation_fkey
    foreign key (owner_id, conversation_id)
    references public.ai_conversations(owner_id, id)
    on delete cascade;

alter table public.ai_messages
  drop constraint if exists ai_messages_ingestion_id_fkey,
  drop constraint if exists ai_messages_owner_ingestion_fkey,
  add constraint ai_messages_owner_ingestion_fkey
    foreign key (owner_id, ingestion_id)
    references public.message_ingestions(owner_id, id)
    on delete set null (ingestion_id);

alter table public.finance_transactions
  drop constraint if exists finance_transactions_category_id_fkey,
  drop constraint if exists finance_transactions_owner_category_fkey,
  add constraint finance_transactions_owner_category_fkey
    foreign key (owner_id, category_id)
    references public.finance_categories(owner_id, id)
    on delete restrict;

alter table public.finance_transactions
  drop constraint if exists finance_transactions_import_batch_id_fkey,
  drop constraint if exists finance_transactions_owner_import_batch_fkey,
  add constraint finance_transactions_owner_import_batch_fkey
    foreign key (owner_id, import_batch_id)
    references public.finance_import_batches(owner_id, id)
    on delete set null (import_batch_id);

alter table public.finance_budgets
  drop constraint if exists finance_budgets_category_id_fkey,
  drop constraint if exists finance_budgets_owner_category_fkey,
  add constraint finance_budgets_owner_category_fkey
    foreign key (owner_id, category_id)
    references public.finance_categories(owner_id, id)
    on delete cascade;

alter table public.finance_recurring
  drop constraint if exists finance_recurring_category_id_fkey,
  drop constraint if exists finance_recurring_owner_category_fkey,
  add constraint finance_recurring_owner_category_fkey
    foreign key (owner_id, category_id)
    references public.finance_categories(owner_id, id)
    on delete restrict;

alter table public.meal_plans
  drop constraint if exists meal_plans_recipe_id_fkey,
  drop constraint if exists meal_plans_owner_recipe_fkey,
  add constraint meal_plans_owner_recipe_fkey
    foreign key (owner_id, recipe_id)
    references public.meal_recipes(owner_id, id)
    on delete set null (recipe_id);

create index if not exists idx_notes_vec_meta_owner_note
  on public.notes_vec_meta (owner_id, note_id);
create index if not exists idx_tasks_owner_parent
  on public.tasks (owner_id, parent_task_id)
  where parent_task_id is not null;
create index if not exists idx_ai_messages_owner_ingestion
  on public.ai_messages (owner_id, ingestion_id)
  where ingestion_id is not null;
create index if not exists idx_finance_transactions_owner_category
  on public.finance_transactions (owner_id, category_id);
create index if not exists idx_finance_transactions_owner_import_batch
  on public.finance_transactions (owner_id, import_batch_id)
  where import_batch_id is not null;
create index if not exists idx_finance_recurring_owner_category
  on public.finance_recurring (owner_id, category_id);
create index if not exists idx_meal_plans_owner_recipe
  on public.meal_plans (owner_id, recipe_id)
  where recipe_id is not null;

create table if not exists public.rls_readiness_probes (
  owner_id uuid not null,
  marker text not null,
  primary key (owner_id, marker)
);

insert into public.rls_readiness_probes (owner_id, marker)
values
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a'),
  ('00000000-0000-4000-8000-0000000000b2', 'owner-b')
on conflict do nothing;

alter table public.rls_readiness_probes enable row level security;

drop policy if exists "rls_readiness_probe owned rows" on public.rls_readiness_probes;
create policy "rls_readiness_probe owned rows" on public.rls_readiness_probes
  for select
  using (owner_id = (select auth.uid()));

grant select on public.rls_readiness_probes to yenedesk_api;
