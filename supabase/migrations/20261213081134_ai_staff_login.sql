create table public.ai_staff_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  login_name text not null check (char_length(btrim(login_name)) between 1 and 100),
  login_key text not null unique check (char_length(login_key) between 1 and 100),
  must_change_password boolean not null default true,
  initial_password_fingerprint bytea,
  constraint ai_staff_password_setup_state check (
    must_change_password = (initial_password_fingerprint is not null)
  )
);

alter table public.ai_staff_accounts enable row level security;
revoke all on public.ai_staff_accounts from public, anon, authenticated;
grant select (user_id, login_name, must_change_password) on public.ai_staff_accounts to authenticated;
grant select on public.ai_staff_accounts to service_role;
grant usage on schema ai_project_private to service_role;

create function ai_project_private.password_ready()
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.ai_staff_accounts
    where user_id = (select auth.uid()) and must_change_password
  );
$$;

revoke all on function ai_project_private.password_ready() from public, anon;
grant execute on function ai_project_private.password_ready() to authenticated;

create or replace function ai_project_private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select ai_project_private.password_ready() and exists (
    select 1 from public.ai_members
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function ai_project_private.can_manage(target_project uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and ai_project_private.password_ready() and (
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

create policy ai_read_staff_accounts on public.ai_staff_accounts for select to authenticated
  using (user_id = (select auth.uid()) or (select ai_project_private.is_admin()));

alter policy ai_members_create_projects on public.ai_projects
  with check (
    author_id = (select auth.uid())
    and (select ai_project_private.password_ready())
    and exists (select 1 from public.ai_members where user_id = (select auth.uid()))
  );

create function ai_project_private.register_staff(p_login_name text, p_login_key text, p_email text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  account_id uuid;
  password_fingerprint bytea;
begin
  select id, extensions.digest(encrypted_password, 'sha256')
    into strict account_id, password_fingerprint
    from auth.users
    where email = p_email
      and email_confirmed_at is not null
      and coalesce(encrypted_password, '') <> ''
      and raw_app_meta_data ->> 'mofid_ai_login_key' = p_login_key;

  insert into public.ai_staff_accounts (user_id, login_name, login_key, initial_password_fingerprint)
    values (account_id, p_login_name, p_login_key, password_fingerprint)
    on conflict (user_id) do nothing;

  insert into public.ai_members (user_id, role)
    values (account_id, 'member')
    on conflict (user_id) do nothing;

  return account_id;
end;
$$;

create function public.ai_register_staff_account(p_login_name text, p_login_key text, p_email text)
returns uuid language sql set search_path = ''
as $$ select ai_project_private.register_staff(p_login_name, p_login_key, p_email); $$;

revoke all on function ai_project_private.register_staff(text,text,text),
  public.ai_register_staff_account(text,text,text) from public, anon, authenticated;
grant execute on function ai_project_private.register_staff(text,text,text),
  public.ai_register_staff_account(text,text,text) to service_role;

create function ai_project_private.finish_staff_password()
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.ai_staff_accounts staff
    set must_change_password = false, initial_password_fingerprint = null
    from auth.users account
    where staff.user_id = (select auth.uid())
      and account.id = staff.user_id
      and staff.must_change_password
      and coalesce(account.encrypted_password, '') <> ''
      and extensions.digest(account.encrypted_password, 'sha256') <> staff.initial_password_fingerprint;

  return exists (
    select 1 from public.ai_staff_accounts
    where user_id = (select auth.uid()) and not must_change_password
  );
end;
$$;

create function public.ai_finish_staff_password()
returns boolean language sql set search_path = ''
as $$ select ai_project_private.finish_staff_password(); $$;

create function ai_project_private.assign_staff_editor(target_project uuid, staff_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not ai_project_private.is_admin() then
    raise insufficient_privilege using message = 'ai_admin_required';
  end if;

  insert into public.ai_project_editors (project_id, user_id, display_name)
    select target_project, user_id, login_name from public.ai_staff_accounts where user_id = staff_id
    on conflict (project_id, user_id) do update set display_name = excluded.display_name;
  if not found then
    raise exception using message = 'ai_editor_not_found';
  end if;
end;
$$;

create function public.ai_assign_staff_editor(p_project_id uuid, p_staff_id uuid)
returns void language sql set search_path = ''
as $$ select ai_project_private.assign_staff_editor(p_project_id, p_staff_id); $$;

revoke all on function ai_project_private.finish_staff_password(), public.ai_finish_staff_password(),
  ai_project_private.assign_staff_editor(uuid,uuid), public.ai_assign_staff_editor(uuid,uuid) from public, anon, authenticated;
grant execute on function ai_project_private.finish_staff_password(), public.ai_finish_staff_password(),
  ai_project_private.assign_staff_editor(uuid,uuid), public.ai_assign_staff_editor(uuid,uuid) to authenticated;

notify pgrst, 'reload schema';
