alter table public.ai_comments add column attachment_name text;
create table ai_chat_private.comment_attachments (
  comment_id uuid primary key references public.ai_comments(id) on delete cascade,
  mime text not null,
  bytes bytea not null check (octet_length(bytes) between 1 and 2097152)
);
create function ai_chat_private.post_attachment(p_project uuid,p_parent uuid,p_name text,p_body text,p_filename text,p_mime text,p_file text)
returns setof public.ai_comments language plpgsql security definer set search_path = '' as $$
declare
  payload bytea;
  message public.ai_comments;
begin
  if p_file is null or length(p_file)>2796204 or btrim(coalesce(p_filename,''))='' or length(p_filename)>150
    or p_mime is null or p_mime not in ('image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','application/zip',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation') then
    raise exception 'Invalid attachment';
  end if;
  payload := decode(p_file,'base64');
  if octet_length(payload) not between 1 and 2097152 then raise exception 'Invalid attachment size'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project::text,105));
  if (select count(*) from public.ai_comments where project_id=p_project and attachment_name is not null
      and created_at>now()-interval '1 minute')>=6 then raise exception 'Attachment rate limit'; end if;
  insert into public.ai_comments(project_id,parent_id,author_id,author_name,body,attachment_name)
    values(p_project,p_parent,auth.uid(),btrim(p_name),coalesce(nullif(btrim(p_body),''),'پیوست فایل'),p_filename)
    returning * into message;
  insert into ai_chat_private.comment_attachments values(message.id,p_mime,payload);
  return next message;
end $$;
create function ai_chat_private.get_attachment(p_comment uuid)
returns table(mime text, payload text) language sql stable security definer set search_path = '' as $$
  select a.mime,replace(encode(a.bytes,'base64'),chr(10),'')
  from ai_chat_private.comment_attachments a join public.ai_comments c on c.id=a.comment_id
  where c.id=p_comment and c.deleted_at is null
$$;
create function public.ai_post_attachment(p_project uuid,p_parent uuid,p_name text,p_body text,p_filename text,p_mime text,p_file text)
returns setof public.ai_comments language sql set search_path = '' as $$
  select * from ai_chat_private.post_attachment(p_project,p_parent,p_name,p_body,p_filename,p_mime,p_file)
$$;
create function public.ai_get_attachment(p_comment uuid)
returns table(mime text,payload text) language sql stable set search_path = '' as $$
  select * from ai_chat_private.get_attachment(p_comment)
$$;
revoke all on function ai_chat_private.post_attachment(uuid,uuid,text,text,text,text,text), ai_chat_private.get_attachment(uuid),
  public.ai_post_attachment(uuid,uuid,text,text,text,text,text), public.ai_get_attachment(uuid) from public;
grant execute on function ai_chat_private.post_attachment(uuid,uuid,text,text,text,text,text), ai_chat_private.get_attachment(uuid),
  public.ai_post_attachment(uuid,uuid,text,text,text,text,text), public.ai_get_attachment(uuid) to anon, authenticated;
notify pgrst, 'reload schema';
