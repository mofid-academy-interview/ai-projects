drop policy if exists ai_manage_update_pdfs on public.ai_update_pdfs;
create policy ai_manage_update_pdfs on public.ai_update_pdfs for all to authenticated
using (
  exists (
    select 1 from public.ai_updates u join public.ai_projects p on p.id = u.project_id
    where u.id = ai_update_pdfs.update_id and (
      p.author_id = auth.uid()
      or exists (select 1 from public.ai_members m where m.user_id = auth.uid() and m.role = 'admin')
      or exists (select 1 from public.ai_project_editors e where e.project_id = p.id and e.user_id = auth.uid())
    )
  )
)
with check (
  exists (
    select 1 from public.ai_updates u join public.ai_projects p on p.id = u.project_id
    where u.id = ai_update_pdfs.update_id and (
      p.author_id = auth.uid()
      or exists (select 1 from public.ai_members m where m.user_id = auth.uid() and m.role = 'admin')
      or exists (select 1 from public.ai_project_editors e where e.project_id = p.id and e.user_id = auth.uid())
    )
  )
);