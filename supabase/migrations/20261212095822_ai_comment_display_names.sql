alter table public.ai_comments
  add constraint ai_comments_author_name_check
  check (char_length(author_name) <= 100 and author_name ~ '[^[:space:]]');

grant insert (author_name) on table public.ai_comments to authenticated;
