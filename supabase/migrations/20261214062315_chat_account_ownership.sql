create or replace function ai_chat_private.manage_own_comment(p_comment uuid,p_secret uuid,p_body text,p_delete boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.ai_comments c
  set body=case when p_delete then c.body else btrim(p_body) end,
      deleted_at=case when p_delete then now() else null end
  where c.id=p_comment and c.deleted_at is null and (c.author_id = auth.uid() or (c.author_id is null and exists (
    select 1 from ai_chat_private.comment_ownership o where o.comment_id=c.id
    and o.secret_hash=sha256(convert_to(p_secret::text,'UTF8'))
  )));
  return found;
end $$;
