create schema ai_chat_private;
alter table public.ai_comments add column has_voice boolean not null default false;

create table ai_chat_private.comment_voice (
  comment_id uuid primary key references public.ai_comments(id) on delete cascade,
  mime text not null check (mime in ('audio/webm','audio/mp4','audio/ogg')),
  audio bytea not null check (octet_length(audio) between 12 and 393216)
);
create table ai_chat_private.comment_reactions (
  comment_id uuid not null references public.ai_comments(id) on delete cascade,
  actor text not null,
  emoji text not null check (emoji in ('👍','❤️','😂','🎉','😮','🙏')),
  primary key(comment_id, actor)
);

create function ai_chat_private.post_voice(p_project uuid,p_parent uuid,p_name text,p_body text,p_mime text,p_audio text)
returns setof public.ai_comments language plpgsql security definer set search_path = '' as $$
declare
  bytes bytea;
  message public.ai_comments;
begin
  if p_audio is null or length(p_audio)>524288 or p_mime not in ('audio/webm','audio/mp4','audio/ogg') then
    raise exception 'Invalid voice payload';
  end if;
  bytes := decode(p_audio,'base64');
  if not coalesce(case p_mime
    when 'audio/webm' then substring(bytes from 1 for 4)=decode('1a45dfa3','hex')
    when 'audio/mp4' then substring(bytes from 5 for 4)=decode('66747970','hex')
    when 'audio/ogg' then substring(bytes from 1 for 4)=decode('4f676753','hex') end,false)
    or octet_length(bytes) not between 12 and 393216 then raise exception 'Invalid voice file'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project::text,104));
  if (select count(*) from public.ai_comments where project_id=p_project and has_voice and created_at>now()-interval '1 minute')>=12 then
    raise exception 'Voice rate limit';
  end if;
  insert into public.ai_comments(project_id,parent_id,author_id,author_name,body,has_voice)
    values(p_project,p_parent,auth.uid(),btrim(p_name),coalesce(nullif(btrim(p_body),''),'پیام صوتی'),true)
    returning * into message;
  insert into ai_chat_private.comment_voice values(message.id,p_mime,bytes);
  return next message;
end $$;

create function ai_chat_private.get_voice(p_comment uuid)
returns table(mime text,audio text) language sql stable security definer set search_path = '' as $$
  select v.mime, replace(encode(v.audio,'base64'),chr(10),'')
  from ai_chat_private.comment_voice v join public.ai_comments c on c.id=v.comment_id
  where c.id=p_comment and c.deleted_at is null
$$;

create function ai_chat_private.get_reactions(p_project uuid,p_device uuid)
returns table(comment_id uuid,emoji text,total bigint,mine boolean) language sql stable security definer set search_path = '' as $$
  select r.comment_id,r.emoji,count(*),bool_or(r.actor=coalesce('user:' || auth.uid()::text,'device:' || p_device::text))
  from ai_chat_private.comment_reactions r join public.ai_comments c on c.id=r.comment_id
  where c.project_id=p_project and c.deleted_at is null
  group by r.comment_id,r.emoji
$$;

create function ai_chat_private.set_reaction(p_comment uuid,p_device uuid,p_emoji text)
returns void language plpgsql security definer set search_path = '' as $$
declare actor_id text := coalesce('user:' || auth.uid()::text,'device:' || p_device::text);
begin
  if actor_id is null or p_emoji is null or p_emoji not in ('👍','❤️','😂','🎉','😮','🙏')
    or not exists(select 1 from public.ai_comments where id=p_comment and deleted_at is null) then
    raise exception 'Invalid reaction';
  end if;
  if not exists(select 1 from ai_chat_private.comment_reactions where comment_id=p_comment and actor=actor_id)
     and (select count(*) from ai_chat_private.comment_reactions where comment_id=p_comment)>=1000 then
    raise exception 'Reaction limit';
  end if;
  if not exists(select 1 from ai_chat_private.comment_reactions where comment_id=p_comment and actor=actor_id and emoji=p_emoji) then
    insert into ai_chat_private.comment_reactions values(p_comment,actor_id,p_emoji)
      on conflict (comment_id,actor) do update set emoji=excluded.emoji;
  else
    delete from ai_chat_private.comment_reactions where comment_id=p_comment and actor=actor_id and emoji=p_emoji;
  end if;
end $$;

create function public.ai_post_voice(p_project uuid,p_parent uuid,p_name text,p_body text,p_mime text,p_audio text)
returns setof public.ai_comments language sql set search_path = '' as $$
  select * from ai_chat_private.post_voice(p_project,p_parent,p_name,p_body,p_mime,p_audio)
$$;
create function public.ai_get_voice(p_comment uuid)
returns table(mime text,audio text) language sql stable set search_path = '' as $$
  select * from ai_chat_private.get_voice(p_comment)
$$;
create function public.ai_get_reactions(p_project uuid,p_device uuid)
returns table(comment_id uuid,emoji text,total bigint,mine boolean) language sql stable set search_path = '' as $$
  select * from ai_chat_private.get_reactions(p_project,p_device)
$$;
create function public.ai_set_reaction(p_comment uuid,p_device uuid,p_emoji text)
returns void language sql set search_path = '' as $$
  select ai_chat_private.set_reaction(p_comment,p_device,p_emoji)
$$;

revoke all on function ai_chat_private.post_voice(uuid,uuid,text,text,text,text), ai_chat_private.get_voice(uuid),
  ai_chat_private.get_reactions(uuid,uuid), ai_chat_private.set_reaction(uuid,uuid,text),
  public.ai_post_voice(uuid,uuid,text,text,text,text), public.ai_get_voice(uuid),
  public.ai_get_reactions(uuid,uuid), public.ai_set_reaction(uuid,uuid,text) from public;
grant usage on schema ai_chat_private to anon, authenticated;
grant execute on function ai_chat_private.post_voice(uuid,uuid,text,text,text,text), ai_chat_private.get_voice(uuid),
  ai_chat_private.get_reactions(uuid,uuid), ai_chat_private.set_reaction(uuid,uuid,text),
  public.ai_post_voice(uuid,uuid,text,text,text,text), public.ai_get_voice(uuid),
  public.ai_get_reactions(uuid,uuid), public.ai_set_reaction(uuid,uuid,text) to anon, authenticated;
notify pgrst, 'reload schema';
