-- Apply as a single migration. Clients write only through actor-bound RPCs.
create table public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key(post_id,user_id)
);
create index post_likes_user_idx on public.post_likes(user_id);
alter table public.post_likes enable row level security;
alter table public.post_likes force row level security;
revoke all on public.post_likes from public,anon,authenticated;
revoke insert,update,delete on public.follows from public,anon,authenticated;
revoke update(status) on public.follows from public,anon,authenticated;

create function private.social_actor_active() returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_current_user_active() and private.is_verified_authenticated_user()
    and exists(select from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous,false))
$$;
revoke all on function private.social_actor_active() from public,anon,authenticated;

-- Social audience: operational moderator visibility never grants social access.
create function private.social_audience(subject uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.profiles p where p.id=subject and not p.is_suspended
    and not private.is_blocked_between(auth.uid(),p.id)
    and (auth.uid()=p.id or p.visibility='public' or exists(select from public.follows f
      where f.follower_id=auth.uid() and f.following_id=p.id and f.status='accepted')))
$$;
revoke all on function private.social_audience(uuid) from public,anon,authenticated;

-- SECURITY DEFINER avoids re-entering follows RLS. The caller cannot supply
-- a viewer or a status, or probe a relationship hidden from that viewer.
create function private.social_edge_visible(src uuid, dst uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.social_actor_active() and exists (
    select from public.follows f
    join public.profiles a on a.id=f.follower_id and not a.is_suspended
    join public.profiles b on b.id=f.following_id and not b.is_suspended
    where f.follower_id=src and f.following_id=dst
      and not private.is_blocked_between(src,dst)
      and (
        (f.status='pending' and auth.uid() in (src,dst))
        or (f.status='accepted' and not private.is_blocked_between(auth.uid(),src)
          and not private.is_blocked_between(auth.uid(),dst))
      )
  )
$$;
revoke all on function private.social_edge_visible(uuid,uuid) from public,anon,authenticated;
grant execute on function private.social_edge_visible(uuid,uuid) to authenticated;
alter policy follows_select_visible on public.follows
  using (private.social_edge_visible(follower_id,following_id));
create function public.social_profile_state(handle text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  target public.profiles;
  visible boolean;
  result jsonb;
begin
  if not private.social_actor_active() then return null; end if;
  select * into target from public.profiles where username=handle and not is_suspended;
  if not found or private.is_blocked_between(actor,target.id) then return null; end if;
  visible := private.social_audience(target.id);
  result := jsonb_build_object('username',target.username,'display_name',target.display_name,'visible',visible,'status',coalesce(
    (select status from public.follows where follower_id=actor and following_id=target.id),'none'));
  -- Totals count accepted rows independently of which identities a viewer can list.
  return result || jsonb_build_object(
    'followers',(select count(*) from public.follows where following_id=target.id and status='accepted'),
    'following',(select count(*) from public.follows where follower_id=target.id and status='accepted'),
    'requests',case when actor=target.id then (select coalesce(jsonb_agg(q.username order by q.created_at,q.username),'[]'::jsonb)
       from (select p.username,f.created_at from public.follows f join public.profiles p on p.id=f.follower_id
         where f.following_id=actor and f.status='pending' and not p.is_suspended and not private.is_blocked_between(actor,p.id)
         order by f.created_at,p.username limit 50) q) else '[]'::jsonb end);
end $$;

create function public.social_follow(handle text, action text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); target public.profiles;
begin
  if not private.social_actor_active() then
    raise exception 'Unavailable' using errcode='42501'; end if;
  select * into target from public.profiles where username=handle for share;
  if not found or target.is_suspended or actor=target.id or private.is_blocked_between(actor,target.id) then
    raise exception 'Unavailable' using errcode='42501'; end if;
  if action='follow' then
    insert into public.follows(follower_id,following_id,status) values(actor,target.id,
      case when target.visibility='public' then 'accepted' else 'pending' end) on conflict do nothing;
  elsif action='withdraw' then
    delete from public.follows where follower_id=actor and following_id=target.id;
  elsif action='accept' then
    update public.follows set status='accepted' where follower_id=target.id and following_id=actor and status='pending';
  elsif action='decline' then
    delete from public.follows where follower_id=target.id and following_id=actor and status='pending';
  else raise exception 'Invalid action' using errcode='22023'; end if;
end $$;

create function public.social_like_states(post_ids uuid[]) returns table(post_id uuid, total bigint, liked boolean)
language sql stable security definer set search_path='' as $$
  select p.id,count(l.user_id),coalesce(bool_or(l.user_id=auth.uid()),false)
  from public.posts p left join public.post_likes l on l.post_id=p.id
    and private.social_audience(l.user_id) and not private.is_blocked_between(l.user_id,p.author_id)
  where p.id=any(post_ids) and cardinality(post_ids)<=24 and not p.is_hidden_by_moderation
    and private.social_actor_active() and private.social_audience(p.author_id)
  group by p.id
$$;
create function public.social_set_like(target uuid, desired boolean) returns table(post_id uuid,total bigint,liked boolean)
language plpgsql security definer set search_path='' as $$
begin
  if desired is null or not private.social_actor_active() then
    raise exception 'Unavailable' using errcode='42501'; end if;
  perform 1 from public.posts p where p.id=target and not p.is_hidden_by_moderation
    and private.social_audience(p.author_id) for update;
  if not found then raise exception 'Unavailable' using errcode='42501'; end if;
  if desired then
    insert into public.post_likes values(target,auth.uid()) on conflict on constraint post_likes_pkey do nothing;
  else
    delete from public.post_likes l where l.post_id=target and l.user_id=auth.uid();
  end if;
  return query select * from public.social_like_states(array[target]);
end $$;
revoke all on function public.social_profile_state(text),public.social_follow(text,text),
  public.social_like_states(uuid[]),public.social_set_like(uuid,boolean) from public,anon,authenticated;
grant execute on function public.social_profile_state(text),public.social_follow(text,text),
  public.social_like_states(uuid[]),public.social_set_like(uuid,boolean) to authenticated;

-- Only directory fields cross the content boundary. A private profile row
-- and its protected media remain subject to their original access checks.
create function public.social_directory(term text, page_size integer, anchor text default null,
  direction text default null, after_handle text default '') returns table(username text,display_name text)
language sql stable security definer set search_path='' as $$
  select p.username,p.display_name from public.profiles p
  where private.social_actor_active() and not p.is_suspended
    and not private.is_blocked_between(auth.uid(),p.id)
    and p.username > after_handle and length(term)<=80
    and (strpos(lower(p.username),lower(term))>0 or strpos(lower(p.display_name),lower(term))>0)
    and ((anchor is null and direction is null and length(trim(term))>0)
      or exists(select from public.profiles owner join public.follows f on
        ((direction='followers' and f.following_id=owner.id and f.follower_id=p.id)
        or (direction='following' and f.follower_id=owner.id and f.following_id=p.id))
        where owner.username=anchor and f.status='accepted'
          and private.social_edge_visible(f.follower_id,f.following_id)))
  order by p.username limit least(24,greatest(0,coalesce(page_size,0)))
$$;
revoke all on function public.social_directory(text,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.social_directory(text,integer,text,text,text) to authenticated;
