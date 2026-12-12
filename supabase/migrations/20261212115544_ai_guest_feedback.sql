alter table public.ai_comments
  alter column author_id drop not null;

grant insert (project_id, parent_id, author_name, body)
  on table public.ai_comments to anon;

create policy ai_guests_write_comments
  on public.ai_comments
  for insert
  to anon
  with check (author_id is null);
