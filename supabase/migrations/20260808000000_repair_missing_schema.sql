-- Safe repair migration for live VerifyRX project.
-- Compatible with existing public.medicines (supply-chain shape).
-- Does NOT recreate medicines or enable restrictive RLS on it.

create extension if not exists "pgcrypto";

-- Auth profile table used by AuthContext / signup callback
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  user_name text not null,
  email text unique not null,
  location text,
  created_at timestamptz default now() not null,
  auth_user_id uuid unique references auth.users (id) on delete cascade
);

alter table public.users add column if not exists auth_user_id uuid unique references auth.users (id) on delete cascade;

alter table public.users enable row level security;

drop policy if exists "Allow authenticated inserts for signup" on public.users;
create policy "Allow authenticated inserts for signup"
  on public.users for insert
  to authenticated
  with check (auth.uid() = auth_user_id);

drop policy if exists "Allow users to view their own profile" on public.users;
create policy "Allow users to view their own profile"
  on public.users for select
  to authenticated
  using (auth.uid() = auth_user_id);

-- Allow service role full access implicitly; anon reads via RPC/mock login.

-- Optional SMA profile table (non-breaking)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz default now() not null
);
alter table public.profiles enable row level security;
drop policy if exists "profiles_own" on public.profiles;
create policy "profiles_own" on public.profiles for all using (auth.uid() = id);

-- Soft columns for SMS / verification compatibility (keep existing data)
alter table public.medicines add column if not exists barcode text;
alter table public.medicines add column if not exists brand_name text;
alter table public.medicines add column if not exists name text;
alter table public.medicines add column if not exists qr_type text default 'text';
alter table public.medicines add column if not exists source_url text;
alter table public.medicines add column if not exists source_type text default 'direct';
alter table public.medicines add column if not exists authenticity_status text default 'unknown';
alter table public.medicines add column if not exists confidence_score int default 0;
alter table public.medicines add column if not exists dynamic_data jsonb default '{}'::jsonb;
alter table public.medicines add column if not exists canonical_fields jsonb default '{}'::jsonb;

-- Backfill brand/name from medicine_name when present
update public.medicines
set brand_name = coalesce(brand_name, medicine_name::text),
    name = coalesce(name, medicine_name::text)
where medicine_name is not null
  and (brand_name is null or name is null);

-- Scans / comparisons / rate limits (IF NOT EXISTS — skip if already present)
create table if not exists public.scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  medicine_id uuid references public.medicines (id) on delete cascade,
  barcode text,
  image_hash text,
  duplicate_count int default 0,
  created_at timestamptz default now() not null
);
create index if not exists idx_scans_user on public.scans (user_id, created_at desc);
create index if not exists idx_scans_barcode_recent on public.scans (barcode, created_at desc);

create table if not exists public.comparisons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  med1 text not null,
  med2 text not null,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz default now() not null
);

create table if not exists public.scan_rate_limits (
  id bigserial primary key,
  bucket text not null,
  window_minute timestamptz not null,
  count int not null default 0,
  unique (bucket, window_minute)
);

create table if not exists public.scan_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  medicine_id uuid references public.medicines (id) on delete cascade,
  qr_raw text,
  qr_type text not null default 'text',
  source_url text,
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.qr_verifications (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references public.medicines (id) on delete cascade,
  status text not null default 'unknown',
  confidence_score int not null default 0,
  suspicious_reasons jsonb default '[]'::jsonb,
  raw_payload jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.qr_intelligence_logs (
  id uuid primary key default gen_random_uuid(),
  qr_text text not null,
  qr_type text not null,
  source_url text,
  source_type text not null default 'direct',
  confidence_score int not null default 0,
  authenticity_status text not null default 'unknown',
  canonical_fields jsonb default '{}'::jsonb,
  key_values jsonb default '{}'::jsonb,
  sections jsonb default '{}'::jsonb,
  redirect_chain jsonb default '[]'::jsonb,
  raw_source_data jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_qr_intel_logs_created_at on public.qr_intelligence_logs(created_at desc);

alter table public.qr_intelligence_logs enable row level security;
drop policy if exists "qr_intel_logs_no_direct_access" on public.qr_intelligence_logs;
create policy "qr_intel_logs_no_direct_access"
  on public.qr_intelligence_logs for all using (false);

-- RPC used by LoginPage email lookup (idempotent)
create or replace function public.get_auth_user_by_email(email_to_check text)
returns table (
  id uuid,
  email varchar,
  user_metadata jsonb,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  return query
  select
    u.id,
    u.email::varchar,
    u.raw_user_meta_data::jsonb as user_metadata,
    u.created_at
  from auth.users u
  where lower(u.email) = lower(email_to_check);
end;
$$;

grant execute on function public.get_auth_user_by_email(text) to anon, authenticated;

-- Sync trigger public.users → auth metadata
create or replace function public.sync_user_to_auth_metadata()
returns trigger as $$
begin
  update auth.users
  set raw_user_meta_data =
    coalesce(raw_user_meta_data, '{}'::jsonb) ||
    jsonb_build_object(
      'user_name', new.user_name,
      'full_name', new.user_name,
      'display_name', new.user_name,
      'location', coalesce(new.location, '')
    )
  where id = new.auth_user_id;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_sync_user_to_auth_metadata on public.users;
create trigger trg_sync_user_to_auth_metadata
  after insert or update on public.users
  for each row execute function public.sync_user_to_auth_metadata();

-- Seed known app user profile (from existing auth.users)
insert into public.users (user_name, email, location, auth_user_id)
select
  coalesce(u.raw_user_meta_data->>'user_name', split_part(u.email, '@', 1)),
  u.email,
  coalesce(u.raw_user_meta_data->>'location', ''),
  u.id
from auth.users u
where u.email = 'keerthiispg@gmail.com'
on conflict (email) do update
set
  user_name = excluded.user_name,
  location = excluded.location,
  auth_user_id = excluded.auth_user_id;
