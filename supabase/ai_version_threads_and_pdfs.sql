-- Per-version discussion threads and named PDF references.
alter table public.ai_comments add column if not exists update_id uuid references public.ai_updates(id) on delete cascade;
create index if not exists ai_comments_update_idx on public.ai_comments(update_id, created_at);
create table if not exists public.ai_update_pdfs (
  id uuid primary key default gen_random_uuid(),
  update_id uuid not null references public.ai_updates(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  url text not null,
  created_at timestamptz not null default now(),
  author_id uuid references auth.users(id) on delete set null
);
alter table public.ai_update_pdfs enable row level security;
grant select on public.ai_update_pdfs to anon, authenticated;
grant insert, update, delete on public.ai_update_pdfs to authenticated;
create policy ai_read_update_pdfs on public.ai_update_pdfs for select to anon, authenticated using (true);
create policy ai_manage_update_pdfs on public.ai_update_pdfs for all to authenticated using (
  exists (select 1 from public.ai_updates u join public.ai_projects p on p.id = u.project_id
    where u.id = ai_update_pdfs.update_id and (p.author_id = auth.uid() or exists (select 1 from public.ai_members m where m.user_id = auth.uid() and m.role = 'admin')))
) with check (exists (select 1 from public.ai_updates u join public.ai_projects p on p.id = u.project_id
  where u.id = ai_update_pdfs.update_id and (p.author_id = auth.uid() or exists (select 1 from public.ai_members m where m.user_id = auth.uid() and m.role = 'admin'))));
grant update (update_id) on public.ai_comments to anon, authenticated;
grant insert (project_id, update_id, parent_id, body) on public.ai_comments to authenticated;
