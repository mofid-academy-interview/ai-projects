begin;

-- Match the verified GitHub account ID for the academy's linked administrator.
create function ai_internal.grant_academy_github_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ai_members (user_id, role)
  values (new.user_id, 'admin')
  on conflict (user_id) do update set role = excluded.role;
  return new;
end;
$$;

revoke all on function ai_internal.grant_academy_github_admin()
from public, anon, authenticated;

create trigger ai_grant_academy_github_admin
after insert on auth.identities
for each row
when (new.provider = 'github' and new.provider_id = '325988408')
execute function ai_internal.grant_academy_github_admin();

insert into public.ai_members (user_id, role)
select user_id, 'admin'
from auth.identities
where provider = 'github' and provider_id = '325988408'
on conflict (user_id) do update set role = excluded.role;

commit;
