begin;

alter table public.ai_members
  add column role text not null default 'member' check (role in ('member', 'admin'));
alter table public.ai_projects
  add column next_version_at timestamptz;
alter table public.ai_updates
  add column version text,
  add constraint ai_update_version_required
    check (version is not null and char_length(version) between 1 and 40 and btrim(version) = version) not valid;
create unique index ai_updates_project_version_idx
  on public.ai_updates (project_id, lower(version)) where version is not null;
grant insert (version) on public.ai_updates to authenticated;

drop policy ai_owners_write_updates on public.ai_updates;
create policy ai_owners_write_updates on public.ai_updates for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.ai_members as member
      join public.ai_projects as project on project.id = ai_updates.project_id
      where member.user_id = (select auth.uid())
        and (member.role = 'admin' or project.author_id = member.user_id)
    )
  );

create schema if not exists ai_internal;
revoke all on schema ai_internal from public, anon, authenticated;

create function ai_internal.reserve_project_version() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  published_at timestamptz := clock_timestamp();
begin
  update public.ai_projects
    set next_version_at = published_at + interval '336 hours'
    where id = new.project_id
      and (next_version_at is null or next_version_at <= published_at);
  if not found then
    raise exception 'ai_version_not_due' using errcode = 'P0001';
  end if;
  update public.ai_updates set created_at = published_at where id = new.id;
  return null;
end;
$$;

revoke all on function ai_internal.reserve_project_version() from public, anon, authenticated;
create trigger ai_reserve_project_version
  after insert on public.ai_updates
  for each row execute function ai_internal.reserve_project_version();

commit;
