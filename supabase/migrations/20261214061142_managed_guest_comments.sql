alter table public.ai_comments add column update_id uuid references public.ai_updates(id) on delete set null;
create table ai_chat_private.comment_ownership (
  comment_id uuid primary key references public.ai_comments(id) on delete cascade,
  secret_hash bytea not null
);
create function ai_chat_private.post_managed_comment(p_project uuid,p_parent uuid,p_update uuid,p_name text,p_body text,p_secret uuid,p_kind text,p_mime text,p_data text,p_filename text)
returns setof public.ai_comments language plpgsql security definer set search_path='' as $$
declare message public.ai_comments;
begin
  if p_secret is null or (p_update is not null and (p_parent is not null or not exists (
    select 1 from public.ai_updates where id=p_update and project_id=p_project
  ))) then raise exception 'Invalid reply target'; end if;
  if p_kind='attachment' then
    select * into message from ai_chat_private.post_attachment(p_project,p_parent,p_name,p_body,p_filename,p_mime,p_data);
  elsif p_kind='voice' then
    select * into message from ai_chat_private.post_voice(p_project,p_parent,p_name,p_body,p_mime,p_data);
  elsif p_kind='text' then
    insert into public.ai_comments(project_id,parent_id,author_id,author_name,body)
    values(p_project,p_parent,auth.uid(),btrim(p_name),btrim(p_body)) returning * into message;
  else raise exception 'Invalid message type'; end if;
  if p_update is not null then
    update public.ai_comments set update_id=p_update where id=message.id returning * into message;
  end if;
  insert into ai_chat_private.comment_ownership values(message.id,sha256(convert_to(p_secret::text,'UTF8')));
  return next message;
end $$;
create function ai_chat_private.manage_own_comment(p_comment uuid,p_secret uuid,p_body text,p_delete boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.ai_comments c
  set body=case when p_delete then c.body else btrim(p_body) end,
      deleted_at=case when p_delete then now() else null end
  where c.id=p_comment and c.deleted_at is null and exists (
    select 1 from ai_chat_private.comment_ownership o where o.comment_id=c.id
    and o.secret_hash=sha256(convert_to(p_secret::text,'UTF8'))
  );
  return found;
end $$;
create function public.ai_post_managed_comment(p_project uuid,p_parent uuid,p_update uuid,p_name text,p_body text,p_secret uuid,p_kind text,p_mime text,p_data text,p_filename text)
returns setof public.ai_comments language sql set search_path='' as $$
  select * from ai_chat_private.post_managed_comment(p_project,p_parent,p_update,p_name,p_body,p_secret,p_kind,p_mime,p_data,p_filename)
$$;
create function public.ai_manage_own_comment(p_comment uuid,p_secret uuid,p_body text,p_delete boolean)
returns boolean language sql set search_path='' as $$
  select ai_chat_private.manage_own_comment(p_comment,p_secret,p_body,p_delete)
$$;
revoke all on function ai_chat_private.post_managed_comment(uuid,uuid,uuid,text,text,uuid,text,text,text,text),
  ai_chat_private.manage_own_comment(uuid,uuid,text,boolean),public.ai_post_managed_comment(uuid,uuid,uuid,text,text,uuid,text,text,text,text),
  public.ai_manage_own_comment(uuid,uuid,text,boolean) from public;
grant execute on function ai_chat_private.post_managed_comment(uuid,uuid,uuid,text,text,uuid,text,text,text,text),
  ai_chat_private.manage_own_comment(uuid,uuid,text,boolean),public.ai_post_managed_comment(uuid,uuid,uuid,text,text,uuid,text,text,text,text),
  public.ai_manage_own_comment(uuid,uuid,text,boolean) to anon,authenticated;
notify pgrst, 'reload schema';
