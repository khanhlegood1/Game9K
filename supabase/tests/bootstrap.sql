-- Minimal Supabase Auth-compatible objects for migration/pgTAP CI.
-- This is an isolated test database bootstrap, not a production migration.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
 id uuid primary key default gen_random_uuid(),
 raw_user_meta_data jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid; $$;

create schema extensions;
create extension if not exists pgcrypto;
