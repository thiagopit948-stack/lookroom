-- Execute the complete file in one transaction under the established social RPC owner.
do $owner$
begin
  if current_user <> pg_catalog.pg_get_userbyid(
    (select proowner from pg_catalog.pg_proc where oid='public.discover_looks(text,text,uuid,timestamptz,uuid,integer)'::regprocedure)
  ) then raise exception 'Expected social discovery migration owner'; end if;
end
$owner$;

-- Social reads use the session identity even when the caller has staff privileges.
create function public.trending_looks(as_of timestamptz, before_score bigint, before_time timestamptz,
  before_id uuid, version text, page_size integer)
returns table(id uuid, author_id uuid, caption text, created_at timestamptz, score bigint, liked boolean, revision text)
language sql stable security definer set search_path='' as $$
  with ranked as materialized (
    select p.id,p.author_id,p.caption,p.created_at,count(l.user_id) as score,
      coalesce(bool_or(l.user_id=auth.uid()),false) as liked
    from public.posts p left join public.post_likes l on l.post_id=p.id
      and private.social_audience(l.user_id) and not private.is_blocked_between(l.user_id,p.author_id)
    where (select private.social_actor_active()) and not p.is_hidden_by_moderation
      and p.created_at between as_of-interval '7 days' and as_of and as_of <= now()+interval '1 minute'
      and private.social_audience(p.author_id)
    group by p.id
  ), signature as (
    select md5(string_agg(id::text || ':' || extract(epoch from created_at)::text || ':' || score::text,',' order by id)) as revision from ranked
  )
  select r.*,s.revision from ranked r cross join signature s
  where (before_id is null and before_time is null and before_score is null and version is null)
     or (before_id is not null and before_time is not null and before_score>=0 and s.revision=version and (r.score,r.created_at,r.id)<(before_score,before_time,before_id))
  order by score desc,created_at desc,id desc limit least(25,greatest(0,page_size))
$$;

create function public.trending_topics(as_of timestamptz, period_days integer, before_looks bigint,
  before_authors bigint, after_slug text, page_size integer, version text default null)
returns table(slug text, looks bigint, authors bigint, "position" bigint,revision text)
language sql stable security definer set search_path='' as $$
  with counts as (
    select t.slug,count(distinct p.id) as looks,count(distinct p.author_id) as authors
    from public.posts p join public.post_tags pt on pt.post_id=p.id join public.tags t on t.id=pt.tag_id
    where (select private.social_actor_active()) and period_days in (1,7,30)
      and as_of <= now()+interval '1 minute' and p.created_at between as_of-make_interval(days=>period_days) and as_of
      and not p.is_hidden_by_moderation and private.social_audience(p.author_id)
    group by t.slug
  ), ranked as (select c.*,row_number() over(order by looks desc,authors desc,slug) as position from counts c)
  , signature as (
    select md5(string_agg(slug || ':' || looks::text || ':' || authors::text,',' order by slug)) as revision from counts
  )
  select r.*,s.revision from ranked r cross join signature s
  where (after_slug is null and before_looks is null and before_authors is null and version is null) or
    (after_slug is not null and before_looks>=1 and before_authors between 1 and before_looks and s.revision=version
      and ((r.looks,r.authors)<(before_looks,before_authors)
        or ((r.looks,r.authors)=(before_looks,before_authors) and r.slug>after_slug)))
  order by looks desc,authors desc,slug limit least(25,greatest(0,page_size))
$$;

create function public.suggested_profiles(after_handle text,page_size integer)
returns table(username text,display_name text)
language sql stable security definer set search_path='' as $$
  select p.username,p.display_name from public.profiles p join auth.users u on u.id=p.id
  where (select private.social_actor_active()) and p.id<>(select auth.uid()) and not p.is_suspended
    and exists(select from public.user_safety_settings settings where settings.user_id=p.id)
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
    and not private.is_blocked_between(auth.uid(),p.id)
    and not exists(select from public.follows f where f.follower_id=auth.uid() and f.following_id=p.id)
    and p.username>after_handle
  order by p.username limit least(25,greatest(0,page_size))
$$;

revoke all on function public.trending_looks(timestamptz,bigint,timestamptz,uuid,text,integer),
  public.trending_topics(timestamptz,integer,bigint,bigint,text,integer,text),public.suggested_profiles(text,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.trending_looks(timestamptz,bigint,timestamptz,uuid,text,integer),
  public.trending_topics(timestamptz,integer,bigint,bigint,text,integer,text),public.suggested_profiles(text,integer)
  to authenticated;
