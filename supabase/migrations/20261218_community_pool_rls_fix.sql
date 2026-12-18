-- IntelKit: Community Pool RLS & Permissions Fix
-- Migration: 20261218_community_pool_rls_fix.sql
-- Idempotent, non-breaking migration ensuring any authenticated user can submit
-- and view community opportunities and submissions safely.

-- ---------------------------------------------------------------------------
-- 1. Ensure Community Pool columns exist on public.opportunities
-- ---------------------------------------------------------------------------
alter table public.opportunities add column if not exists visibility_status text not null default 'approved';
alter table public.opportunities add column if not exists submitted_by text;
alter table public.opportunities add column if not exists submitted_by_name text;
alter table public.opportunities add column if not exists is_community boolean not null default false;

create index if not exists idx_opportunities_visibility on public.opportunities(visibility_status);
create index if not exists idx_opportunities_is_community on public.opportunities(is_community);
create index if not exists idx_opportunities_submitted_by on public.opportunities(submitted_by);

-- ---------------------------------------------------------------------------
-- 2. Refresh RLS policies on public.opportunities
-- ---------------------------------------------------------------------------
alter table public.opportunities enable row level security;

drop policy if exists "Public can read opportunities" on public.opportunities;
drop policy if exists "Public can read approved opportunities" on public.opportunities;
create policy "Public can read approved opportunities" on public.opportunities
  for select
  to anon, authenticated
  using (
    coalesce(visibility_status, 'approved') = 'approved'
    or (auth.uid() is not null and submitted_by = auth.uid()::text)
  );

drop policy if exists "Authenticated users can submit opportunities" on public.opportunities;
create policy "Authenticated users can submit opportunities" on public.opportunities
  for insert
  to authenticated
  with check (
    auth.uid() is not null
    and (submitted_by is null or submitted_by = auth.uid()::text)
  );

drop policy if exists "Users can update own submitted opportunities" on public.opportunities;
create policy "Users can update own submitted opportunities" on public.opportunities
  for update
  to authenticated
  using (
    auth.uid() is not null and submitted_by = auth.uid()::text
  )
  with check (
    auth.uid() is not null and submitted_by = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 3. Refresh RLS policies on public.opportunity_submissions
-- ---------------------------------------------------------------------------
alter table public.opportunity_submissions enable row level security;

drop policy if exists "Users view own or approved submissions" on public.opportunity_submissions;
create policy "Users view own or approved submissions" on public.opportunity_submissions
  for select
  to anon, authenticated
  using (
    (auth.uid() is not null and submitted_by = auth.uid())
    or submission_status = 'Approved'
  );

drop policy if exists "Authenticated users can create submissions" on public.opportunity_submissions;
create policy "Authenticated users can create submissions" on public.opportunity_submissions
  for insert
  to authenticated
  with check (
    auth.uid() is not null
    and (submitted_by is null or submitted_by = auth.uid())
  );

drop policy if exists "Users can update own pending submissions" on public.opportunity_submissions;
create policy "Users can update own pending submissions" on public.opportunity_submissions
  for update
  to authenticated
  using (
    auth.uid() is not null
    and submitted_by = auth.uid()
    and submission_status in ('Pending', 'Processing')
  )
  with check (
    auth.uid() is not null
    and submitted_by = auth.uid()
  );

drop policy if exists "Users can delete own pending submissions" on public.opportunity_submissions;
create policy "Users can delete own pending submissions" on public.opportunity_submissions
  for delete
  to authenticated
  using (
    auth.uid() is not null
    and submitted_by = auth.uid()
    and submission_status = 'Pending'
  );

-- ---------------------------------------------------------------------------
-- 4. Ensure schema and table grants for anon, authenticated, and service_role
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select on public.opportunities to anon, authenticated;
grant insert, update on public.opportunities to authenticated;
grant all on public.opportunities to service_role;

grant select on public.opportunity_submissions to anon;
grant select, insert, update, delete on public.opportunity_submissions to authenticated;
grant all on public.opportunity_submissions to service_role;
