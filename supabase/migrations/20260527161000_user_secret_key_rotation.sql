-- Enforce key-versioned encrypted BYOK envelopes for future writes.
--
-- NOT VALID preserves existing rows so they can be rewrapped online with the
-- backend key-rotation helper before validating the constraint.

alter table public.user_secrets
  drop constraint if exists user_secrets_ciphertext_key_id_check;

alter table public.user_secrets
  add constraint user_secrets_ciphertext_key_id_check
  check (
    jsonb_typeof(ciphertext) = 'object'
    and ciphertext ? 'key_id'
    and length(ciphertext->>'key_id') between 1 and 80
  ) not valid;

create index if not exists idx_user_secrets_ciphertext_key_id
  on public.user_secrets ((ciphertext->>'key_id'));
