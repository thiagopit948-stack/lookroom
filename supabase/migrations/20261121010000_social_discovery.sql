-- Read-only discovery. Audience checks precede ordering/limit, including for staff.
create function public.discover_looks(term text, tag text, look_id uuid, before_time timestamptz,
  before_id uuid, page_size integer)
returns table(id uuid, author_id uuid, caption text, created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select p.id,p.author_id,p.caption,p.created_at from public.posts p
  where (select private.social_actor_active()) and not p.is_hidden_by_moderation
    and private.social_audience(p.author_id)
    and length(term)<=80 and (term='' or strpos(lower(p.caption),lower(term))>0)
    and (look_id is null or p.id=look_id)
    and (tag is null or exists (select from public.post_tags pt join public.tags t on t.id=pt.tag_id
      where pt.post_id=p.id and t.slug=tag))
    and ((before_time is null and before_id is null) or (before_time is not null and before_id is not null and (p.created_at,p.id)<(before_time,before_id)))
  order by p.created_at desc,p.id desc limit least(25,greatest(0,page_size))
$$;

create function public.discover_tags(term text, after_slug text, page_size integer)
returns table(slug text) language sql stable security definer set search_path='' as $$
  select t.slug from public.tags t
  where (select private.social_actor_active()) and length(term) between 1 and 80
    and t.slug>after_slug and strpos(t.slug,lower(term))>0
    and exists(select from public.post_tags pt join public.posts p on p.id=pt.post_id
      where pt.tag_id=t.id and not p.is_hidden_by_moderation and private.social_audience(p.author_id))
  order by t.slug limit least(25,greatest(0,page_size))
$$;
revoke all on function public.discover_looks(text,text,uuid,timestamptz,uuid,integer),
  public.discover_tags(text,text,integer) from public,anon,authenticated;
grant execute on function public.discover_looks(text,text,uuid,timestamptz,uuid,integer),
  public.discover_tags(text,text,integer) to authenticated;

-- Suppress orphan/private-only labels in direct catalogue reads, too.
-- Existing post_tags RLS gates the relationship; there is no policy cycle.
alter policy tags_select_all on public.tags to anon using (
  exists(select from public.post_tags pt join public.posts p on p.id=pt.post_id
    where pt.tag_id=tags.id and not p.is_hidden_by_moderation)
);

-- Only a boolean for an actual tag in the caller's social audience.
create function private.discovery_tag_visible(tag_id_to_check uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.social_actor_active() and exists(
    select from public.post_tags pt join public.posts p on p.id=pt.post_id
    where pt.tag_id=tag_id_to_check and not p.is_hidden_by_moderation
      and private.social_audience(p.author_id))
$$;
revoke all on function private.discovery_tag_visible(uuid) from public,anon,authenticated;
grant execute on function private.discovery_tag_visible(uuid) to authenticated;
create policy tags_select_social on public.tags for select to authenticated
  using (private.discovery_tag_visible(id));
