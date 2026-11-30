-- GAME9K initial application schema.
-- Apply with Supabase CLI after linking the intended Supabase project.
create extension if not exists pgcrypto;

create type public.app_role as enum ('player', 'developer', 'reviewer', 'admin');
create type public.game_status as enum ('draft', 'in_review', 'published', 'rejected', 'archived');
create type public.version_status as enum ('uploaded', 'scanning', 'preview_ready', 'in_review', 'approved', 'rejected', 'published', 'superseded', 'quarantined');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  locale text not null default 'vi',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null default 'player',
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  primary key (user_id, role)
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  slug text not null unique,
  title text not null,
  short_description text not null default '',
  description text not null default '',
  category text not null default 'general',
  age_rating text not null default 'all',
  learning_objectives jsonb not null default '[]'::jsonb,
  status public.game_status not null default 'draft',
  published_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint games_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint games_title_length check (char_length(title) between 1 and 100),
  constraint games_learning_objectives_array check (jsonb_typeof(learning_objectives) = 'array')
);

create table public.game_versions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete restrict,
  version_number integer not null check (version_number > 0),
  status public.version_status not null default 'uploaded',
  original_object_key text not null,
  inspected_object_key text,
  original_sha256 text,
  manifest jsonb not null default '{}'::jsonb,
  changelog text not null default '',
  submitted_at timestamptz,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (game_id, version_number),
  unique (id, game_id),
  constraint game_versions_sha256_format check (original_sha256 is null or original_sha256 ~ '^[a-f0-9]{64}$')
);

alter table public.games
  add constraint games_published_version_belongs_to_game
  foreign key (published_version_id, id)
  references public.game_versions(id, game_id)
  deferrable initially deferred;

create table public.review_decisions (
  id uuid primary key default gen_random_uuid(),
  game_version_id uuid not null references public.game_versions(id) on delete restrict,
  reviewer_id uuid references auth.users(id) on delete set null,
  gate text not null check (gate in ('technical', 'safety', 'learning_quality')),
  decision text not null check (decision in ('approved', 'rejected', 'changes_requested')),
  notes text not null default '',
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index games_owner_created_idx on public.games(owner_id, created_at desc);
create index games_public_discovery_idx on public.games(status, updated_at desc);
create index game_versions_game_created_idx on public.game_versions(game_id, created_at desc);
create index review_decisions_version_idx on public.review_decisions(game_version_id, created_at desc);

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger games_set_updated_at before update on public.games
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.games enable row level security;
alter table public.game_versions enable row level security;
alter table public.review_decisions enable row level security;

-- Profile: users can read/update their own public profile only.
create policy "profiles_select_own" on public.profiles
for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles
for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));

-- Role assignments are readable by their owner, never writable by clients.
create policy "user_roles_select_own" on public.user_roles
for select to authenticated using (user_id = (select auth.uid()));

-- Public visitors see only published catalogue records. Owners can manage their own games.
create policy "games_public_read_published" on public.games
for select to anon, authenticated using (status = 'published' and published_version_id is not null);
create policy "games_owner_read_all" on public.games
for select to authenticated using (owner_id = (select auth.uid()));
create policy "games_owner_insert_draft" on public.games
for insert to authenticated with check (owner_id = (select auth.uid()) and status = 'draft' and published_version_id is null);
create policy "games_owner_update_unpublished" on public.games
for update to authenticated using (owner_id = (select auth.uid()) and status in ('draft', 'rejected'))
with check (owner_id = (select auth.uid()) and status in ('draft', 'rejected') and published_version_id is null);

-- Versions are immutable from the client. Upload/scanning/review/release transitions
-- must be performed by trusted server/worker code using a service-role connection.
create policy "game_versions_owner_read" on public.game_versions
for select to authenticated using (
  exists (select 1 from public.games g where g.id = game_id and g.owner_id = (select auth.uid()))
);
create policy "game_versions_public_read_live" on public.game_versions
for select to anon, authenticated using (
  exists (select 1 from public.games g where g.published_version_id = id and g.status = 'published')
);

-- Review decisions are intentionally server-written and not client-writable/readable.
-- Add reviewer/admin read access through a trusted server endpoint after role checks.
