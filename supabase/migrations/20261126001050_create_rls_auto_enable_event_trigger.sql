-- Recreate the public-table RLS safety event trigger in a fresh local database.
-- This function already exists on the hosted project, but was missing from the
-- repository migration history even though migration 202611260011 expects it.

create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  cmd record;
  table_name name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name = 'public' then
      begin
        select c.relname
          into table_name
        from pg_catalog.pg_class c
        where c.oid = cmd.objid;

        execute format(
          'alter table if exists %I.%I enable row level security',
          cmd.schema_name,
          table_name
        );

        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %: %',
            cmd.object_identity, sqlerrm;
      end;
    else
      raise log 'rls_auto_enable: skipped % in schema %',
        cmd.object_identity, cmd.schema_name;
    end if;
  end loop;
end;
$function$;

alter function public.rls_auto_enable() owner to postgres;
alter function public.rls_auto_enable() set search_path = pg_catalog;
revoke all on function public.rls_auto_enable()
  from public, anon, authenticated;

drop event trigger if exists ensure_rls;
create event trigger ensure_rls
  on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();
