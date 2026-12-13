set local lock_timeout = '4s';

alter table public.ai_updates add column updated_at timestamptz not null default now();

grant update (title, body, url, version, announced_at, pdf_path) on public.ai_updates to authenticated;

create policy ai_edit_authored_updates on public.ai_updates for update to authenticated
  using (
    ai_project_private.can_manage(project_id)
    and (author_id = (select auth.uid()) or (select ai_project_private.is_admin()))
  )
  with check (
    ai_project_private.can_manage(project_id)
    and (author_id = (select auth.uid()) or (select ai_project_private.is_admin()))
  );

create function ai_project_private.stamp_version_edit()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

revoke all on function ai_project_private.stamp_version_edit() from public, anon, authenticated;

create trigger ai_updates_stamp_edit before update on public.ai_updates
  for each row execute function ai_project_private.stamp_version_edit();

notify pgrst, 'reload schema';
