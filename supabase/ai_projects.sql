begin;

create table public.ai_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.ai_projects (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid(),
  author_name text not null default left(coalesce(nullif((auth.jwt() -> 'user_metadata') ->> 'user_name', ''), 'کاربر'), 100),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null check (char_length(btrim(description)) between 1 and 3000),
  url text not null check (url ~ '^https?://[^[:space:]]+$' and char_length(url) <= 1000),
  created_at timestamptz not null default now()
);

create table public.ai_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ai_projects(id) on delete cascade,
  author_id uuid not null default auth.uid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 3000),
  url text check (url ~ '^https?://[^[:space:]]+$' and char_length(url) <= 1000),
  created_at timestamptz not null default now()
);

create table public.ai_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ai_projects(id) on delete cascade,
  parent_id uuid,
  author_id uuid not null default auth.uid(),
  author_name text not null default left(coalesce(nullif((auth.jwt() -> 'user_metadata') ->> 'user_name', ''), 'کاربر'), 100),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  unique (project_id, id),
  foreign key (project_id, parent_id)
    references public.ai_comments(project_id, id) on delete cascade
);

create index ai_projects_created_at_idx on public.ai_projects (created_at desc);
create index ai_updates_project_created_at_idx on public.ai_updates (project_id, created_at desc);
create index ai_comments_project_created_at_idx on public.ai_comments (project_id, created_at);
create index ai_comments_parent_idx on public.ai_comments (project_id, parent_id);

alter table public.ai_members enable row level security;
alter table public.ai_projects enable row level security;
alter table public.ai_updates enable row level security;
alter table public.ai_comments enable row level security;

revoke all on public.ai_members, public.ai_projects, public.ai_updates, public.ai_comments from public, anon, authenticated;
grant select on public.ai_projects, public.ai_updates, public.ai_comments to anon, authenticated;
grant select on public.ai_members to authenticated;
grant insert (title, description, url) on public.ai_projects to authenticated;
grant insert (project_id, title, body, url) on public.ai_updates to authenticated;
grant insert (project_id, parent_id, body) on public.ai_comments to authenticated;

create policy ai_read_own_membership on public.ai_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy ai_read_projects on public.ai_projects for select to anon, authenticated using (true);
create policy ai_read_updates on public.ai_updates for select to anon, authenticated using (true);
create policy ai_read_comments on public.ai_comments for select to anon, authenticated using (true);

create policy ai_members_create_projects on public.ai_projects for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.ai_members where user_id = (select auth.uid()))
  );

create policy ai_owners_write_updates on public.ai_updates for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.ai_members where user_id = (select auth.uid()))
    and exists (select 1 from public.ai_projects where id = project_id and author_id = (select auth.uid()))
  );

create policy ai_signed_in_write_comments on public.ai_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) = false
  );

commit;
