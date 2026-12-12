begin;

drop trigger if exists ai_reserve_project_version on public.ai_updates;
drop function if exists ai_internal.reserve_project_version();

-- Keep the column readable by older clients while removing the obsolete schedule.
update public.ai_projects
set next_version_at = null
where next_version_at is not null;

commit;
