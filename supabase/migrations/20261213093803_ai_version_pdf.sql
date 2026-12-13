set local lock_timeout = '4s';

alter table public.ai_updates
  add column pdf_path text,
  add constraint ai_update_pdf_path_check check (
    pdf_path is null or (
      split_part(pdf_path, '/', 1) = project_id::text
      and pdf_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$'
    )
  );

grant insert (pdf_path) on public.ai_updates to authenticated;

create index ai_updates_pdf_path_idx on public.ai_updates (pdf_path) where pdf_path is not null;

alter policy ai_project_guides_cleanup on storage.objects
  using (
    bucket_id = 'ai-project-guides' and ai_project_private.can_manage_guide(name)
    and not exists (
      select 1 from public.ai_projects
      where guide_path = storage.objects.name or status_report_path = storage.objects.name
    )
    and not exists (select 1 from public.ai_updates where pdf_path = storage.objects.name)
  );

notify pgrst, 'reload schema';
