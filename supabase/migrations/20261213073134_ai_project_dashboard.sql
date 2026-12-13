create schema ai_project_private;
revoke all on schema ai_project_private from public;
grant usage on schema ai_project_private to authenticated;

create table public.ai_project_editors (
  project_id uuid not null references public.ai_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 100),
  primary key (project_id, user_id)
);

create index ai_project_editors_user_idx on public.ai_project_editors (user_id);
alter table public.ai_project_editors enable row level security;
revoke all on public.ai_project_editors from public, anon, authenticated;
grant select, delete on public.ai_project_editors to authenticated;

create function ai_project_private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ai_members
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

create function ai_project_private.can_manage(target_project uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and (
    ai_project_private.is_admin()
    or exists (
      select 1 from public.ai_projects
      where id = target_project and author_id = (select auth.uid())
    )
    or exists (
      select 1 from public.ai_project_editors
      where project_id = target_project and user_id = (select auth.uid())
    )
  );
$$;

revoke all on function ai_project_private.is_admin(), ai_project_private.can_manage(uuid) from public;
grant execute on function ai_project_private.is_admin(), ai_project_private.can_manage(uuid) to authenticated;

create policy ai_read_project_editors on public.ai_project_editors for select
  to authenticated using (user_id = (select auth.uid()) or (select ai_project_private.is_admin()));
create policy ai_admin_revoke_project_editor on public.ai_project_editors for delete
  to authenticated using ((select ai_project_private.is_admin()));

alter table public.ai_projects
  add column guide_path text,
  add constraint ai_project_guide_path_check check (
    guide_path is null or (
      split_part(guide_path, '/', 1) = id::text
      and guide_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$'
    )
  );

grant update (title, description, url, guide_path) on public.ai_projects to authenticated;
create policy ai_edit_managed_projects on public.ai_projects for update to authenticated
  using (ai_project_private.can_manage(id))
  with check (ai_project_private.can_manage(id));

alter table public.ai_updates add column announced_at timestamptz;
grant insert (announced_at) on public.ai_updates to authenticated;
alter policy ai_owners_write_updates on public.ai_updates
  with check (author_id = (select auth.uid()) and ai_project_private.can_manage(project_id));

alter table public.ai_comments
  add column deleted_at timestamptz,
  add column reply_role text,
  add constraint ai_comments_reply_role_check check (
    reply_role is null or (parent_id is not null and reply_role in ('admin', 'project_team'))
  );

alter policy ai_read_comments on public.ai_comments using (deleted_at is null);

create function ai_project_private.mark_staff_reply()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.parent_id is not null and new.author_id = (select auth.uid()) then
    if ai_project_private.is_admin() then
      new.reply_role := 'admin';
    elsif ai_project_private.can_manage(new.project_id) then
      new.reply_role := 'project_team';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function ai_project_private.mark_staff_reply() from public;
create trigger ai_mark_staff_reply
  before insert on public.ai_comments
  for each row execute function ai_project_private.mark_staff_reply();

create function ai_project_private.remove_comment(target_comment uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not ai_project_private.is_admin() then
    raise insufficient_privilege using message = 'ai_admin_required';
  end if;

  update public.ai_comments
    set deleted_at = now()
    where id = target_comment and deleted_at is null;
  return found;
end;
$$;

create function ai_project_private.assign_editor(target_project uuid, account_email text, editor_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  editor_id uuid;
begin
  if not ai_project_private.is_admin() then
    raise insufficient_privilege using message = 'ai_admin_required';
  end if;

  begin
    select id into strict editor_id
      from auth.users
      where lower(email) = lower(btrim(account_email)) and email_confirmed_at is not null;
  exception
    when no_data_found then
      raise exception using message = 'ai_editor_not_found';
    when too_many_rows then
      raise exception using message = 'ai_editor_ambiguous';
  end;

  insert into public.ai_project_editors (project_id, user_id, display_name)
    values (target_project, editor_id, btrim(editor_name))
    on conflict (project_id, user_id) do update set display_name = excluded.display_name;
end;
$$;

create function public.ai_remove_project_comment(p_comment_id uuid)
returns boolean language sql set search_path = ''
as $$ select ai_project_private.remove_comment(p_comment_id); $$;

create function public.ai_assign_project_editor(p_project_id uuid, p_email text, p_name text)
returns void language sql set search_path = ''
as $$ select ai_project_private.assign_editor(p_project_id, p_email, p_name); $$;

revoke all on function ai_project_private.remove_comment(uuid), ai_project_private.assign_editor(uuid, text, text),
  public.ai_remove_project_comment(uuid), public.ai_assign_project_editor(uuid, text, text) from public, anon, authenticated;
grant execute on function ai_project_private.remove_comment(uuid), ai_project_private.assign_editor(uuid, text, text),
  public.ai_remove_project_comment(uuid), public.ai_assign_project_editor(uuid, text, text) to authenticated;

insert into storage.buckets (id, name, public, allowed_mime_types)
  values ('ai-project-guides', 'ai-project-guides', true, array['application/pdf']);

create function ai_project_private.can_manage_guide(object_path text)
returns boolean language sql stable set search_path = ''
as $$
  select case
    when object_path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$'
    then ai_project_private.can_manage(split_part(object_path, '/', 1)::uuid)
    else false
  end;
$$;

revoke all on function ai_project_private.can_manage_guide(text) from public;
grant execute on function ai_project_private.can_manage_guide(text) to authenticated;

create policy ai_project_guides_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'ai-project-guides' and ai_project_private.can_manage_guide(name));
create policy ai_project_guides_list on storage.objects for select to authenticated
  using (bucket_id = 'ai-project-guides' and ai_project_private.can_manage_guide(name));
create policy ai_project_guides_cleanup on storage.objects for delete to authenticated
  using (
    bucket_id = 'ai-project-guides' and ai_project_private.can_manage_guide(name)
    and not exists (select 1 from public.ai_projects where guide_path = storage.objects.name)
  );

notify pgrst, 'reload schema';
