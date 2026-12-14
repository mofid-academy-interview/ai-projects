set local lock_timeout = '4s';

alter table ai_chat_private.comment_attachments
  drop constraint comment_attachments_bytes_check,
  add constraint comment_attachments_bytes_check check (octet_length(bytes) between 1 and 5242880);

create or replace function ai_chat_private.post_attachment(p_project uuid,p_parent uuid,p_name text,p_body text,p_filename text,p_mime text,p_file text)
returns setof public.ai_comments language plpgsql security definer set search_path = '' as $$
declare
  payload bytea;
  message public.ai_comments;
begin
  if p_file is null or length(p_file)>6990508 or btrim(coalesce(p_filename,''))='' or length(p_filename)>150
    or p_mime is null or p_mime not in ('image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','application/zip',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation') then
    raise exception 'Invalid attachment';
  end if;
  payload := decode(p_file,'base64');
  if octet_length(payload) not between 1 and 5242880 then raise exception 'Invalid attachment size'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project::text,105));
  if (select count(*) from public.ai_comments where project_id=p_project and attachment_name is not null
      and created_at>now()-interval '1 minute')>=6 then raise exception 'Attachment rate limit'; end if;
  insert into public.ai_comments(project_id,parent_id,author_id,author_name,body,attachment_name)
    values(p_project,p_parent,auth.uid(),btrim(p_name),coalesce(nullif(btrim(p_body),''),'پیوست فایل'),p_filename)
    returning * into message;
  insert into ai_chat_private.comment_attachments values(message.id,p_mime,payload);
  return next message;
end $$;
notify pgrst, 'reload schema';
