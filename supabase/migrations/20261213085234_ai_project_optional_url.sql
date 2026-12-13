set local lock_timeout = '4s';
alter table public.ai_projects alter column url drop not null;
