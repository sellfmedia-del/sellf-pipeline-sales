create schema if not exists pipeline_private;
revoke all on schema pipeline_private from public;
grant usage on schema pipeline_private to authenticated;

create function pipeline_private.is_read_only()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users
    where id = (select auth.uid())
      and raw_app_meta_data -> 'pipeline_read_only' = 'true'::jsonb
  );
$$;
revoke all on function pipeline_private.is_read_only() from public;
grant execute on function pipeline_private.is_read_only() to authenticated;

-- CRM tables were shared across sessions. Preserve reads and signed-in editor
-- access, and require an editor session for writes through the public API.
do $$
declare
  crm_table text;
begin
  foreach crm_table in array array['spaces', 'columns', 'leads'] loop
    execute format('alter table public.%I enable row level security', crm_table);
    execute format(
      'create policy "Pipeline shared reads" on public.%I
        for select to anon, authenticated using (true)', crm_table
    );
    execute format(
      'create policy "Pipeline editor access" on public.%I
        for all to authenticated
        using (not (select pipeline_private.is_read_only()))
        with check (not (select pipeline_private.is_read_only()))', crm_table
    );
  end loop;
end
$$;

-- Keep the preview ownership rules and exclude viewers from its write paths.
do $$
declare
  preview_table text;
begin
  foreach preview_table in array array['pipeline_offer_preview_leads', 'pipeline_offer_preview_versions'] loop
    execute format(
      'create policy "Pipeline viewer cannot insert" on public.%I
        as restrictive for insert to authenticated
        with check (not (select pipeline_private.is_read_only()))', preview_table
    );
    execute format(
      'create policy "Pipeline viewer cannot update" on public.%I
        as restrictive for update to authenticated
        using (not (select pipeline_private.is_read_only()))
        with check (not (select pipeline_private.is_read_only()))', preview_table
    );
    execute format(
      'create policy "Pipeline viewer cannot delete" on public.%I
        as restrictive for delete to authenticated
        using (not (select pipeline_private.is_read_only()))', preview_table
    );
  end loop;
end
$$;
