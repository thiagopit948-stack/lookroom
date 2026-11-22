-- The validated buckets use a new namespace because files in the original buckets
-- could have been uploaded directly by clients before this migration.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('look-media-validated', 'look-media-validated', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('profile-media-validated', 'profile-media-validated', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets set public = false where id in ('look-media', 'profile-media');

drop policy if exists lookroom_media_select_authorized on storage.objects;
drop policy if exists lookroom_media_insert_own_folder on storage.objects;
drop policy if exists lookroom_media_delete_own_folder on storage.objects;

-- Restrictive so another permissive Storage policy cannot open these buckets.
create policy lookroom_media_server_only on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id not in ('look-media', 'profile-media', 'look-media-validated', 'profile-media-validated'))
  with check (bucket_id not in ('look-media', 'profile-media', 'look-media-validated', 'profile-media-validated'));

revoke execute on function public.create_look_post(text, jsonb, text[]) from public, anon, authenticated, service_role;
revoke execute on function public.update_look_post(uuid, text, text[]) from public, anon, authenticated, service_role;
revoke delete on public.posts from authenticated;

alter table public.post_images
  add column is_server_validated boolean not null default false;

create function private.assert_social_media_actor(p_actor_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = p_actor_id and not p.is_suspended
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false)
  for share of p;

  if not found then
    raise exception 'Active confirmed account required.' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function private.assert_social_media_actor(uuid) from public, anon, authenticated, service_role;

create function private.replace_look_tags(p_post_id uuid, p_tags text[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_slug text;
  v_tag_id uuid;
begin
  if pg_catalog.cardinality(p_tags) > 8 then
    raise exception 'Maximum of 8 tags allowed per look.' using errcode = '23514';
  end if;

  delete from public.post_tags where post_id = p_post_id;

  for v_slug in
    select distinct pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(raw), '^#+', '')) as slug
    from pg_catalog.unnest(p_tags) as input(raw)
    order by slug
  loop
    if coalesce(v_slug, '') = '' then
      continue;
    end if;

    insert into public.tags (slug, display_label) values (v_slug, v_slug)
    on conflict (slug) do update set slug = excluded.slug
    returning id into v_tag_id;

    insert into public.post_tags (post_id, tag_id) values (p_post_id, v_tag_id);
  end loop;
end;
$$;

revoke execute on function private.replace_look_tags(uuid, text[]) from public, anon, authenticated, service_role;

create function public.create_validated_look_post(p_actor_id uuid, p_caption text, p_images jsonb, p_tags text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post_id uuid;
  v_item jsonb;
  v_order bigint;
  v_path text;
begin
  perform private.assert_social_media_actor(p_actor_id);

  if pg_catalog.jsonb_typeof(p_images) is distinct from 'array' then
    raise exception 'An array of images is required.' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_images) not between 1 and 4 then
    raise exception 'A look needs between 1 and 4 images.' using errcode = '23514';
  end if;

  insert into public.posts (author_id, caption)
  values (p_actor_id, pg_catalog.btrim(coalesce(p_caption, '')))
  returning id into v_post_id;

  for v_item, v_order in
    select value, ordinality from pg_catalog.jsonb_array_elements(p_images) with ordinality
  loop
    v_path := v_item ->> 'storagePath';
    if pg_catalog.split_part(v_path, '/', 1) is distinct from p_actor_id::text
      or not exists (
        select 1 from storage.objects o where o.bucket_id = 'look-media-validated' and o.name = v_path
      ) then
      raise exception 'Validated image for this author required.' using errcode = '42501';
    end if;

    insert into public.post_images (
      post_id, storage_path, mime_type, width, height, byte_size, sort_order, alt_text, is_server_validated
    )
    values (
      v_post_id, v_path, v_item ->> 'mimeType', (v_item ->> 'width')::integer,
      (v_item ->> 'height')::integer, (v_item ->> 'byteSize')::integer,
      (v_order - 1)::smallint, nullif(pg_catalog.btrim(v_item ->> 'altText'), ''), true
    );
  end loop;

  perform private.replace_look_tags(v_post_id, p_tags);
  return v_post_id;
end;
$$;

create function public.update_owned_look_post(p_actor_id uuid, p_post_id uuid, p_caption text, p_tags text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_social_media_actor(p_actor_id);

  update public.posts set caption = pg_catalog.btrim(coalesce(p_caption, ''))
  where id = p_post_id and author_id = p_actor_id and not is_hidden_by_moderation;
  if not found then
    raise exception 'Look unavailable for editing.' using errcode = '42501';
  end if;

  perform private.replace_look_tags(p_post_id, p_tags);
  return p_post_id;
end;
$$;

create function public.delete_owned_look_post(p_actor_id uuid, p_post_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paths text[];
begin
  perform private.assert_social_media_actor(p_actor_id);

  perform 1 from public.posts where id = p_post_id and author_id = p_actor_id for update;
  if not found then
    raise exception 'Look unavailable for deletion.' using errcode = '42501';
  end if;

  select coalesce(pg_catalog.array_agg(i.storage_path), array[]::text[]) into v_paths
  from public.post_images i where i.post_id = p_post_id;

  delete from public.posts where id = p_post_id and author_id = p_actor_id;
  return v_paths;
end;
$$;

revoke execute on function public.create_validated_look_post(uuid, text, jsonb, text[]) from public, anon, authenticated;
revoke execute on function public.update_owned_look_post(uuid, uuid, text, text[]) from public, anon, authenticated;
revoke execute on function public.delete_owned_look_post(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_validated_look_post(uuid, text, jsonb, text[]) to service_role;
grant execute on function public.update_owned_look_post(uuid, uuid, text, text[]) to service_role;
grant execute on function public.delete_owned_look_post(uuid, uuid) to service_role;
