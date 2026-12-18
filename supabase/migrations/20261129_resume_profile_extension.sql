-- Resume Profile Extension Migration
-- Adds structured profile fields and JSONB sections extracted from resumes
-- Non-breaking: preserves existing full_name, education, skills, interests

alter table public.profiles
  add column if not exists headline text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists location text not null default '',
  add column if not exists linkedin_url text not null default '',
  add column if not exists github_url text not null default '',
  add column if not exists portfolio_url text not null default '',
  add column if not exists education_details jsonb not null default '[]'::jsonb,
  add column if not exists skills_breakdown jsonb not null default '{}'::jsonb,
  add column if not exists projects jsonb not null default '[]'::jsonb,
  add column if not exists experience jsonb not null default '[]'::jsonb,
  add column if not exists certifications jsonb not null default '[]'::jsonb,
  add column if not exists achievements jsonb not null default '[]'::jsonb;

create or replace function pg_temp.to_jsonb_array(val text)
returns jsonb
language plpgsql
as $$
declare
  parsed jsonb;
begin
  if val is null or btrim(val) = '' then
    return '[]'::jsonb;
  end if;
  begin
    parsed := val::jsonb;
    if jsonb_typeof(parsed) = 'array' then
      return parsed;
    end if;
    return jsonb_build_array(parsed);
  exception when others then
    return jsonb_build_array(val);
  end;
end;
$$;

create or replace function pg_temp.to_jsonb_object(val text)
returns jsonb
language plpgsql
as $$
declare
  parsed jsonb;
begin
  if val is null or btrim(val) = '' then
    return '{}'::jsonb;
  end if;
  begin
    parsed := val::jsonb;
    if jsonb_typeof(parsed) = 'object' then
      return parsed;
    end if;
    return jsonb_build_object('other', jsonb_build_array(parsed));
  exception when others then
    return jsonb_build_object('other', jsonb_build_array(val));
  end;
end;
$$;

-- Safely convert any pre-existing text columns to jsonb
do $$
declare
  col_name text;
  col_type text;
begin
  foreach col_name in array array['education_details', 'projects', 'experience', 'certifications', 'achievements'] loop
    select data_type
      into col_type
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'profiles'
       and column_name = col_name;

    if col_type in ('text', 'character varying') then
      execute format('alter table public.profiles alter column %I drop default', col_name);
      execute format('alter table public.profiles alter column %I type jsonb using pg_temp.to_jsonb_array(%I)', col_name, col_name);
      execute format('update public.profiles set %I = ''[]''::jsonb where %I is null', col_name, col_name);
      execute format('alter table public.profiles alter column %I set not null', col_name);
      execute format('alter table public.profiles alter column %I set default ''[]''::jsonb', col_name);
    end if;
  end loop;

  select data_type
    into col_type
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'profiles'
     and column_name = 'skills_breakdown';

  if col_type in ('text', 'character varying') then
    alter table public.profiles alter column skills_breakdown drop default;
    alter table public.profiles alter column skills_breakdown type jsonb using pg_temp.to_jsonb_object(skills_breakdown);
    update public.profiles set skills_breakdown = '{}'::jsonb where skills_breakdown is null;
    alter table public.profiles alter column skills_breakdown set not null;
    alter table public.profiles alter column skills_breakdown set default '{}'::jsonb;
  end if;
end $$;

-- Helpful GIN indexes (only created when the column is jsonb)
do $$
declare
  idx record;
  col_type text;
begin
  for idx in
    select * from (values
      ('profiles_skills_breakdown_gin', 'skills_breakdown'),
      ('profiles_projects_gin', 'projects'),
      ('profiles_experience_gin', 'experience')
    ) as t(index_name, col_name)
  loop
    select data_type
      into col_type
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'profiles'
       and column_name = idx.col_name;

    if col_type = 'jsonb' then
      execute format('create index if not exists %I on public.profiles using gin (%I)', idx.index_name, idx.col_name);
    end if;
  end loop;
end $$;
