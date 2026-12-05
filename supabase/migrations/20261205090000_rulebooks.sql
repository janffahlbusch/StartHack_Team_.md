-- Versioned rulebooks for the Vaccine Navigator. Rule data only: never patient data.
-- The app reads the newest row for its schema version and checks sha256(content) before using it.
-- Publishing: scripts/rulebook_sql.mjs builds build/rulebook.json and generates a paste-able
-- INSERT for the Supabase SQL editor (dashboard). Rows are never updated in place; no service
-- role key is needed or used.

create table if not exists public.rulebooks (
  version        text primary key,
  schema_version integer     not null,
  sha256         text        not null check (sha256 ~ '^[0-9a-f]{64}$'),
  content        text        not null,          -- the exact text of rules/rulebook.json
  published_at   timestamptz not null default now(),
  published_by   text,
  notes          text
);

create index if not exists rulebooks_schema_published_idx
  on public.rulebooks (schema_version, published_at desc);

alter table public.rulebooks enable row level security;

drop policy if exists "rulebooks are readable by everyone" on public.rulebooks;
create policy "rulebooks are readable by everyone"
  on public.rulebooks for select
  to anon, authenticated
  using (true);

-- Read access for the app. This project does not grant table privileges to anon by default.
grant select on public.rulebooks to anon, authenticated;

-- No insert/update/delete policy or grant: only the service role (publish script) can write.
revoke insert, update, delete, truncate on public.rulebooks from anon, authenticated;
