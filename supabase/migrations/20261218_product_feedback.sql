-- IntelKit: Product Feedback table
-- Migration: 20261218_product_feedback.sql
-- Idempotent migration.

create extension if not exists pgcrypto;

create table if not exists public.product_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  category text not null default 'General Feedback',
  rating integer check (rating between 1 and 5),
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_feedback_user_created
  on public.product_feedback(user_id, created_at desc);

alter table public.product_feedback enable row level security;

drop policy if exists "Users can insert own feedback" on public.product_feedback;
create policy "Users can insert own feedback" on public.product_feedback
  for insert with check (auth.uid() is not null and auth.uid() = user_id);

drop policy if exists "Users can view own feedback" on public.product_feedback;
create policy "Users can view own feedback" on public.product_feedback
  for select using (auth.uid() is not null and auth.uid() = user_id);

grant select, insert on public.product_feedback to authenticated;
grant all on public.product_feedback to service_role;
