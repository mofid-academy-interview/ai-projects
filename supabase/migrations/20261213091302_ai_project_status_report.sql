set local lock_timeout = '4s';

alter table public.ai_projects
  add column status_report_path text,
  add constraint ai_project_status_report_path_check check (
    status_report_path is null or (
      split_part(status_report_path, '/', 1) = id::text
      and status_report_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$'
    )
  );

grant update (status_report_path) on public.ai_projects to authenticated;

alter policy ai_project_guides_cleanup on storage.objects
  using (
    bucket_id = 'ai-project-guides' and ai_project_private.can_manage_guide(name)
    and not exists (
      select 1 from public.ai_projects
      where guide_path = storage.objects.name or status_report_path = storage.objects.name
    )
  );

notify pgrst, 'reload schema';
