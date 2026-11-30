-- Structural acceptance checks for a clean, local ConduiPRO database.
-- Safe to run after: supabase db reset --no-seed
-- This test deliberately does not require production accounts or production data.

do $$
declare
  v_phases integer;
  v_modules integer;
  v_lessons integer;
  v_bucket_private boolean;
  v_table text;
begin
  if to_regclass('public.platform_admins') is null then
    raise exception 'Platform admin table is missing';
  end if;

  if to_regclass('public.instructor_student_assignments') is not null then
    raise exception 'Legacy instructor assignment table must not exist in V1';
  end if;

  if to_regclass('public.conduipro_bootstrap_guard') is not null then
    raise exception 'Retired one-time bootstrap guard must not exist';
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'student_practical_progress'
      and column_name in ('instructor_user_id', 'instructor_name')
  ) then
    raise exception 'Practical scheduling must not depend on instructor accounts or trainer identity';
  end if;

  select count(*) into v_phases
  from public.curriculum_phases
  where school_id is null and is_active;

  select count(*) into v_modules
  from public.curriculum_modules m
  join public.curriculum_phases p on p.id = m.phase_id
  where p.school_id is null and m.is_active;

  select count(*) into v_lessons
  from public.practical_lessons l
  join public.curriculum_phases p on p.id = l.phase_id
  where p.school_id is null and l.is_active;

  if v_phases <> 4 or v_modules <> 12 or v_lessons <> 15 then
    raise exception 'Global curriculum mismatch: phases %, modules %, lessons %',
      v_phases, v_modules, v_lessons;
  end if;

  foreach v_table in array array[
    'schools','profiles','platform_admins','school_members','students',
    'student_module_progress','student_practical_progress','course_requests',
    'student_documents','student_licenses','student_contracts','invoices','payments'
  ] loop
    if not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = v_table
        and c.relrowsecurity
    ) then
      raise exception 'Row-level security is not enabled on public.%', v_table;
    end if;
  end loop;

  select (not public) into v_bucket_private
  from storage.buckets
  where id = 'student-documents';

  if v_bucket_private is distinct from true then
    raise exception 'student-documents storage bucket must exist and remain private';
  end if;
end;
$$;

select
  'PASS' as result,
  'Fresh migrations, owner/student V1 model, curriculum, RLS and private document storage verified.' as details;
