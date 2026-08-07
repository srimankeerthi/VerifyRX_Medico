alter table public.medicines
  add column if not exists manufacturer text,
  add column if not exists batch_number text,
  add column if not exists expiry_date date,
  add column if not exists current_owner text,
  add column if not exists blockchain_hash text,
  add column if not exists blockchain_transaction_id text,
  add column if not exists blockchain_round bigint,
  add column if not exists blockchain_timestamp timestamptz;

create index if not exists idx_medicines_blockchain_transaction
  on public.medicines (blockchain_transaction_id)
  where blockchain_transaction_id is not null;

create table if not exists public.medicine_history (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references public.medicines(id) on delete cascade,
  event_type text not null check (event_type in ('registration', 'transfer', 'verification')),
  medicine_hash text,
  previous_owner text,
  new_owner text,
  role text,
  transaction_id text not null,
  round bigint not null,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_medicine_history_medicine
  on public.medicine_history (medicine_id, occurred_at asc);

alter table public.medicine_history enable row level security;

drop policy if exists "medicine_history_authenticated_select" on public.medicine_history;
create policy "medicine_history_authenticated_select"
  on public.medicine_history for select to authenticated using (true);