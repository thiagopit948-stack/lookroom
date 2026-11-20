-- ============================================================================
-- LookRoom 2.0 — Migração 0002 (Local): Núcleo Social (Perfis Públicos,
-- Seguidores/Privacidade, Bloqueio Bidirecional, Looks, Imagens, Tags e Storage)
-- ============================================================================
-- ATENÇÃO: Rascunho local da Fase 3 (Entrega 3.1). Nenhuma execução sem aprovação.
-- Não modifica o arquivo da Migração 0001 e não utiliza cláusulas DROP.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Hardening complementar de função nativa de template do Supabase (se existir)
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    execute 'revoke all on function public.rls_auto_enable() from public';
    if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
      execute 'revoke all on function public.rls_auto_enable() from anon';
    end if;
    if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
      execute 'revoke all on function public.rls_auto_enable() from authenticated';
    end if;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Grafo Base de Segurança Social (`user_blocks` e `follows`)
-- ----------------------------------------------------------------------------

-- 2.1 Bloqueios entre usuários (efeito bidirecional em todas as leituras e interações)
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),

  primary key (blocker_id, blocked_id),
  constraint user_blocks_no_self_block_chk check (blocker_id <> blocked_id)
);

create index if not exists user_blocks_blocked_id_idx
  on public.user_blocks (blocked_id, blocker_id);

-- 2.2 Relacionamento de seguidores com suporte a aprovação (`pending` p/ `followers_only`)
create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),

  primary key (follower_id, following_id),
  constraint follows_no_self_follow_chk check (follower_id <> following_id),
  constraint follows_status_chk check (status in ('pending', 'accepted'))
);

create index if not exists follows_following_status_idx
  on public.follows (following_id, status, created_at desc);

create index if not exists follows_follower_status_idx
  on public.follows (follower_id, status, created_at desc);

create trigger trg_follows_touch_updated_at
  before update on public.follows
  for each row
  execute function private.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Publicações de Looks, Imagens e Tags (`posts`, `post_images`, `tags`, `post_tags`)
-- ----------------------------------------------------------------------------

create table if not exists public.posts (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  caption text not null default '',
  is_hidden_by_moderation boolean not null default false,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),

  constraint posts_caption_len_chk check (pg_catalog.char_length(caption) <= 1000)
);

create index if not exists posts_feed_cursor_idx
  on public.posts (created_at desc, id desc)
  where is_hidden_by_moderation = false;

create index if not exists posts_author_cursor_idx
  on public.posts (author_id, created_at desc, id desc);

create trigger trg_posts_touch_updated_at
  before update on public.posts
  for each row
  execute function private.touch_updated_at();

create table if not exists public.post_images (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  width integer not null,
  height integer not null,
  byte_size integer not null,
  sort_order smallint not null,
  alt_text text,
  created_at timestamptz not null default pg_catalog.now(),

  constraint post_images_storage_path_unique unique (storage_path),
  constraint post_images_post_sort_unique unique (post_id, sort_order),
  constraint post_images_storage_path_format_chk check (
    storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
  ),
  constraint post_images_mime_type_chk check (
    mime_type in ('image/jpeg', 'image/png', 'image/webp')
  ),
  constraint post_images_dimensions_chk check (
    width between 64 and 4096
    and height between 64 and 4096
    and (width * height) <= 12000000
  ),
  constraint post_images_byte_size_chk check (
    byte_size between 1 and 5242880
  ),
  constraint post_images_sort_order_chk check (
    sort_order between 0 and 3
  ),
  constraint post_images_alt_text_len_chk check (
    alt_text is null or pg_catalog.char_length(alt_text) <= 200
  )
);

create table if not exists public.tags (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  slug text not null,
  display_label text not null,
  created_at timestamptz not null default pg_catalog.now(),

  constraint tags_slug_unique unique (slug),
  constraint tags_slug_format_chk check (slug ~ '^[a-z0-9_]{2,32}$'),
  constraint tags_display_label_len_chk check (
    pg_catalog.char_length(pg_catalog.btrim(display_label)) between 2 and 32
  )
);

create table if not exists public.post_tags (
  post_id uuid not null references public.posts(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),

  primary key (post_id, tag_id)
);

create index if not exists post_tags_tag_id_idx
  on public.post_tags (tag_id, post_id);

-- ----------------------------------------------------------------------------
-- 4. Funções Internas de Autorização Social e Integridade (`private`)
-- ----------------------------------------------------------------------------

-- 4.1 [SECURITY DEFINER] Impede que contas de adolescentes (`minor_protected_13_17`)
-- desativem a privacidade reforçada por padrão (`followers_only`) sem verificação formal.
create or replace function private.enforce_minor_profile_privacy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility = 'public' and old.visibility <> 'public' then
    if exists (
      select 1
      from public.user_safety_settings s
      where s.user_id = new.id
        and s.declared_age_tier = 'minor_protected_13_17'
        and s.age_verification_status <> 'verified_adult'
    ) then
      raise exception 'Minor protection policy: teenage accounts remain protected as followers_only by default.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function private.enforce_minor_profile_privacy() owner to postgres';
  end if;
  execute 'revoke all on function private.enforce_minor_profile_privacy() from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.enforce_minor_profile_privacy() from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function private.enforce_minor_profile_privacy() from authenticated';
  end if;
end $$;

create trigger trg_profiles_enforce_minor_privacy
  before update of visibility on public.profiles
  for each row
  execute function private.enforce_minor_profile_privacy();

-- 4.2 [SECURITY DEFINER] Verifica existência de bloqueio em qualquer direção entre A e B
create or replace function private.is_blocked_between(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_user_a is not null
    and p_user_b is not null
    and exists (
      select 1
      from public.user_blocks ub
      where (ub.blocker_id = p_user_a and ub.blocked_id = p_user_b)
         or (ub.blocker_id = p_user_b and ub.blocked_id = p_user_a)
    );
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function private.is_blocked_between(uuid, uuid) owner to postgres';
  end if;
  execute 'revoke all on function private.is_blocked_between(uuid, uuid) from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.is_blocked_between(uuid, uuid) from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function private.is_blocked_between(uuid, uuid) to authenticated';
  end if;
end $$;

-- 4.2 [SECURITY DEFINER] Determina se o visitante atual pode visualizar o perfil e os looks
-- de `p_author_id`, respeitando suspensão, bloqueio bidirecional e `followers_only`.
create or replace function private.can_view_author_content(p_author_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_viewer_id uuid;
  v_is_verified_viewer boolean;
  v_visibility text;
  v_is_suspended boolean;
begin
  if p_author_id is null then
    return false;
  end if;

  select p.visibility, p.is_suspended
    into v_visibility, v_is_suspended
    from public.profiles p
   where p.id = p_author_id;

  if not found then
    return false;
  end if;

  -- Equipe ativa de moderação/admin possui visibilidade operacional de auditoria
  if private.current_user_has_role('moderator') or private.current_user_has_role('admin') then
    return true;
  end if;

  v_is_verified_viewer := private.is_verified_authenticated_user();
  v_viewer_id := case when v_is_verified_viewer then (select auth.uid()) else null end;

  -- O próprio titular verificado pode enxergar seu perfil (mesmo se suspenso ou privado)
  if v_viewer_id is not null and v_viewer_id = p_author_id then
    return true;
  end if;

  -- Contas suspensas permanecem invisíveis para terceiros
  if v_is_suspended then
    return false;
  end if;

  -- Bloqueio bidirecional oculta mutuamente perfis e publicações
  if v_viewer_id is not null and private.is_blocked_between(v_viewer_id, p_author_id) then
    return false;
  end if;

  if v_visibility = 'public' then
    return true;
  end if;

  -- Para `followers_only`, exige seguidor autenticado com vínculo `accepted`
  if v_viewer_id is not null and exists (
    select 1
    from public.follows f
    where f.follower_id = v_viewer_id
      and f.following_id = p_author_id
      and f.status = 'accepted'
  ) then
    return true;
  end if;

  return false;
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function private.can_view_author_content(uuid) owner to postgres';
  end if;
  execute 'revoke all on function private.can_view_author_content(uuid) from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'grant usage on schema private to anon';
    execute 'grant execute on function private.can_view_author_content(uuid) to anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function private.can_view_author_content(uuid) to authenticated';
  end if;
end $$;

-- 4.3 [SECURITY DEFINER] Constraint Trigger garantindo no COMMIT que:
--   a) Todo post existente possua de 1 a 4 imagens em `public.post_images`;
--   b) Toda imagem em `post_images` pertença estritamente à pasta `<author_id>/...` do autor do post!
create or replace function private.assert_post_media_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post_id uuid;
  v_author_id uuid;
  v_img_count integer;
  v_foreign_path_count integer;
begin
  if tg_table_name = 'posts' then
    v_post_id := case when tg_op = 'DELETE' then old.id else new.id end;
  else
    v_post_id := case when tg_op = 'DELETE' then old.post_id else new.post_id end;
  end if;

  -- Se o post em si foi excluído na transação, cascata em post_images é legítima
  select p.author_id
    into v_author_id
    from public.posts p
   where p.id = v_post_id;

  if not found then
    return null;
  end if;

  select count(*),
         count(*) filter (
           where pg_catalog.split_part(pi.storage_path, '/', 1) <> v_author_id::text
         )
    into v_img_count, v_foreign_path_count
    from public.post_images pi
   where pi.post_id = v_post_id;

  if v_img_count < 1 or v_img_count > 4 then
    raise exception 'Integrity violation: each look post must contain between 1 and 4 images.'
      using errcode = '23514';
  end if;

  if v_foreign_path_count > 0 then
    raise exception 'Security violation: post image storage_path must belong to the post author.'
      using errcode = '42501';
  end if;

  return null;
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function private.assert_post_media_integrity() owner to postgres';
  end if;
  execute 'revoke all on function private.assert_post_media_integrity() from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.assert_post_media_integrity() from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function private.assert_post_media_integrity() from authenticated';
  end if;
end $$;

create constraint trigger trg_posts_require_valid_media
  after insert on public.posts
  deferrable initially deferred
  for each row
  execute function private.assert_post_media_integrity();

create constraint trigger trg_post_images_enforce_integrity
  after insert or delete or update on public.post_images
  deferrable initially deferred
  for each row
  execute function private.assert_post_media_integrity();

-- ----------------------------------------------------------------------------
-- 5. RPCs Transacionais Atômicas para Publicação e Edição de Looks
-- ----------------------------------------------------------------------------

create or replace function public.create_look_post(
  p_caption text,
  p_images jsonb,
  p_tags text[] default array[]::text[]
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_post_id uuid;
  v_clean_caption text;
  v_img_count integer;
  v_idx integer;
  v_item jsonb;
  v_storage_path text;
  v_mime_type text;
  v_width integer;
  v_height integer;
  v_byte_size integer;
  v_alt_text text;
  v_raw_tag text;
  v_slug text;
  v_tag_id uuid;
  v_tag_counter integer := 0;
begin
  if not private.is_current_user_active() then
    raise exception 'Active non-suspended account is required to publish looks.'
      using errcode = '42501';
  end if;

  v_user_id := (select auth.uid());
  v_clean_caption := pg_catalog.btrim(coalesce(p_caption, ''));

  if p_images is null or pg_catalog.jsonb_typeof(p_images) <> 'array' then
    raise exception 'Images payload must be a non-empty JSON array.'
      using errcode = '22023';
  end if;

  v_img_count := pg_catalog.jsonb_array_length(p_images);
  if v_img_count < 1 or v_img_count > 4 then
    raise exception 'A look post requires between 1 and 4 images.'
      using errcode = '23514';
  end if;

  insert into public.posts (author_id, caption)
  values (v_user_id, v_clean_caption)
  returning id into v_post_id;

  for v_idx in 0 .. (v_img_count - 1) loop
    v_item := p_images -> v_idx;
    v_storage_path := v_item ->> 'storagePath';
    v_mime_type := v_item ->> 'mimeType';
    v_width := (v_item ->> 'width')::integer;
    v_height := (v_item ->> 'height')::integer;
    v_byte_size := (v_item ->> 'byteSize')::integer;
    v_alt_text := nullif(pg_catalog.btrim(coalesce(v_item ->> 'altText', '')), '');

    if v_storage_path is null
       or pg_catalog.split_part(v_storage_path, '/', 1) <> v_user_id::text then
      raise exception 'Security violation: image path must belong to the authenticated author.'
        using errcode = '42501';
    end if;

    insert into public.post_images (
      post_id,
      storage_path,
      mime_type,
      width,
      height,
      byte_size,
      sort_order,
      alt_text
    ) values (
      v_post_id,
      v_storage_path,
      v_mime_type,
      v_width,
      v_height,
      v_byte_size,
      v_idx::smallint,
      v_alt_text
    );
  end loop;

  if p_tags is not null then
    foreach v_raw_tag in array p_tags loop
      v_slug := pg_catalog.lower(
        pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(v_raw_tag, '')), '^#+', '')
      );
      if v_slug = '' then
        continue;
      end if;

      v_tag_counter := v_tag_counter + 1;
      if v_tag_counter > 8 then
        raise exception 'Maximum of 8 tags allowed per look post.'
          using errcode = '23514';
      end if;

      insert into public.tags (slug, display_label)
      values (v_slug, v_slug)
      on conflict (slug) do update
        set slug = excluded.slug
      returning id into v_tag_id;

      insert into public.post_tags (post_id, tag_id)
      values (v_post_id, v_tag_id)
      on conflict do nothing;
    end loop;
  end if;

  return v_post_id;
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function public.create_look_post(text, jsonb, text[]) owner to postgres';
  end if;
  execute 'revoke all on function public.create_look_post(text, jsonb, text[]) from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.create_look_post(text, jsonb, text[]) from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.create_look_post(text, jsonb, text[]) to authenticated';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.create_look_post(text, jsonb, text[]) to service_role';
  end if;
end $$;

create or replace function public.update_look_post(
  p_post_id uuid,
  p_caption text,
  p_tags text[] default array[]::text[]
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_author_id uuid;
  v_is_hidden boolean;
  v_raw_tag text;
  v_slug text;
  v_tag_id uuid;
  v_tag_counter integer := 0;
begin
  if not private.is_current_user_active() then
    raise exception 'Active non-suspended account is required to edit looks.'
      using errcode = '42501';
  end if;

  v_user_id := (select auth.uid());

  select p.author_id, p.is_hidden_by_moderation
    into v_author_id, v_is_hidden
    from public.posts p
   where p.id = p_post_id
     for update;

  if not found then
    raise exception 'Look post not found.'
      using errcode = 'P0002';
  end if;

  if v_author_id <> v_user_id then
    raise exception 'Forbidden: cannot modify a look post owned by another user.'
      using errcode = '42501';
  end if;

  if v_is_hidden then
    raise exception 'Hidden posts under moderation cannot be edited.'
      using errcode = '42501';
  end if;

  update public.posts
     set caption = pg_catalog.btrim(coalesce(p_caption, ''))
   where id = p_post_id;

  delete from public.post_tags where post_id = p_post_id;

  if p_tags is not null then
    foreach v_raw_tag in array p_tags loop
      v_slug := pg_catalog.lower(
        pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(v_raw_tag, '')), '^#+', '')
      );
      if v_slug = '' then
        continue;
      end if;

      v_tag_counter := v_tag_counter + 1;
      if v_tag_counter > 8 then
        raise exception 'Maximum of 8 tags allowed per look post.'
          using errcode = '23514';
      end if;

      insert into public.tags (slug, display_label)
      values (v_slug, v_slug)
      on conflict (slug) do update
        set slug = excluded.slug
      returning id into v_tag_id;

      insert into public.post_tags (post_id, tag_id)
      values (p_post_id, v_tag_id)
      on conflict do nothing;
    end loop;
  end if;

  return p_post_id;
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function public.update_look_post(uuid, text, text[]) owner to postgres';
  end if;
  execute 'revoke all on function public.update_look_post(uuid, text, text[]) from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.update_look_post(uuid, text, text[]) from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.update_look_post(uuid, text, text[]) to authenticated';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.update_look_post(uuid, text, text[]) to service_role';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 6. Privilégios Mínimos de Tabela (GRANT / REVOKE explícitos)
-- ----------------------------------------------------------------------------
revoke all on public.user_blocks from public;
revoke all on public.follows from public;
revoke all on public.posts from public;
revoke all on public.post_images from public;
revoke all on public.tags from public;
revoke all on public.post_tags from public;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on public.user_blocks, public.follows, public.posts, public.post_images, public.tags, public.post_tags from anon';
    -- Visitantes anônimos: somente leitura filtrada por RLS dos looks públicos
    execute 'grant select on public.posts, public.post_images, public.tags, public.post_tags to anon';
  end if;

  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public.user_blocks, public.follows, public.posts, public.post_images, public.tags, public.post_tags from authenticated';

    -- Bloqueios: titular pode consultar, criar e remover seus próprios bloqueios
    execute 'grant select, insert, delete on public.user_blocks to authenticated';

    -- Seguidores: leitura, solicitação/seguir, aprovação pelo seguido (update status) e deixar de seguir (delete)
    execute 'grant select, insert, delete on public.follows to authenticated';
    execute 'grant update (status) on public.follows to authenticated';

    -- Looks: criação e edição ocorrem via RPCs atômicas; leitura e exclusão própria via tabela/RLS
    execute 'grant select, delete on public.posts to authenticated';
    execute 'grant select on public.post_images, public.tags, public.post_tags to authenticated';
  end if;

  if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on public.user_blocks, public.follows, public.posts, public.post_images, public.tags, public.post_tags to service_role';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 7. Row Level Security (RLS) — Negação por Padrão e Isolamento Bidirecional
-- ----------------------------------------------------------------------------
alter table public.user_blocks enable row level security;
alter table public.user_blocks force row level security;

alter table public.follows enable row level security;
alter table public.follows force row level security;

alter table public.posts enable row level security;
alter table public.posts force row level security;

alter table public.post_images enable row level security;
alter table public.post_images force row level security;

alter table public.tags enable row level security;
alter table public.tags force row level security;

alter table public.post_tags enable row level security;
alter table public.post_tags force row level security;

-- 7.1 Evolui `profiles_select_authenticated` (sem usar DROP) para respeitar
-- bloqueio bidirecional e permitir visualização de perfis `followers_only` por seguidores aceitos
alter policy profiles_select_authenticated
  on public.profiles
  using (
    (select private.can_view_author_content(id))
  );

-- 7.2 Políticas de `public.user_blocks`
create policy user_blocks_select_involved_or_staff
  on public.user_blocks
  for select
  to authenticated
  using (
    (
      (select private.is_verified_authenticated_user())
      and (
        (select auth.uid()) = blocker_id
        or (select auth.uid()) = blocked_id
      )
    )
    or (select private.current_user_has_role('moderator'))
    or (select private.current_user_has_role('admin'))
  );

create policy user_blocks_insert_own
  on public.user_blocks
  for insert
  to authenticated
  with check (
    (select private.is_current_user_active())
    and (select auth.uid()) = blocker_id
    and blocker_id <> blocked_id
  );

create policy user_blocks_delete_own
  on public.user_blocks
  for delete
  to authenticated
  using (
    (select private.is_current_user_active())
    and (select auth.uid()) = blocker_id
  );

-- 7.3 Políticas de `public.follows`
create policy follows_select_visible
  on public.follows
  for select
  to authenticated
  using (
    (
      (select private.is_verified_authenticated_user())
      and (
        (select auth.uid()) = follower_id
        or (select auth.uid()) = following_id
        or (
          status = 'accepted'
          and (select private.can_view_author_content(following_id))
          and not (select private.is_blocked_between((select auth.uid()), follower_id))
        )
      )
    )
    or (select private.current_user_has_role('moderator'))
    or (select private.current_user_has_role('admin'))
  );

create policy follows_insert_own
  on public.follows
  for insert
  to authenticated
  with check (
    (select private.is_current_user_active())
    and (select auth.uid()) = follower_id
    and follower_id <> following_id
    and not (select private.is_blocked_between(follower_id, following_id))
    and (
      -- Em perfis `followers_only`, o pedido entra obrigatoriamente como `pending`
      status = 'pending'
      or (
        status = 'accepted'
        and exists (
          select 1
          from public.profiles p
          where p.id = following_id
            and p.visibility = 'public'
            and p.is_suspended = false
        )
      )
    )
  );

create policy follows_update_target_approval
  on public.follows
  for update
  to authenticated
  using (
    (select private.is_current_user_active())
    and (select auth.uid()) = following_id
    and status = 'pending'
  )
  with check (
    (select private.is_current_user_active())
    and (select auth.uid()) = following_id
    and status = 'accepted'
    and not (select private.is_blocked_between(follower_id, following_id))
  );

create policy follows_delete_participant
  on public.follows
  for delete
  to authenticated
  using (
    (select private.is_current_user_active())
    and (
      (select auth.uid()) = follower_id
      or (select auth.uid()) = following_id
    )
  );

-- 7.4 Políticas de `public.posts`
create policy posts_select_anon
  on public.posts
  for select
  to anon
  using (
    is_hidden_by_moderation = false
    and (select private.can_view_author_content(author_id))
  );

create policy posts_select_authenticated
  on public.posts
  for select
  to authenticated
  using (
    (
      is_hidden_by_moderation = false
      and (select private.can_view_author_content(author_id))
    )
    or (
      (select private.is_verified_authenticated_user())
      and (select auth.uid()) = author_id
    )
    or (select private.current_user_has_role('moderator'))
    or (select private.current_user_has_role('admin'))
  );

create policy posts_delete_own
  on public.posts
  for delete
  to authenticated
  using (
    (select private.is_current_user_active())
    and (select auth.uid()) = author_id
  );

-- 7.5 Políticas de `public.post_images`
create policy post_images_select_anon
  on public.post_images
  for select
  to anon
  using (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.is_hidden_by_moderation = false
        and (select private.can_view_author_content(p.author_id))
    )
  );

create policy post_images_select_authenticated
  on public.post_images
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and (
          (p.is_hidden_by_moderation = false and (select private.can_view_author_content(p.author_id)))
          or ((select private.is_verified_authenticated_user()) and (select auth.uid()) = p.author_id)
          or (select private.current_user_has_role('moderator'))
          or (select private.current_user_has_role('admin'))
        )
    )
  );

-- 7.6 Políticas de `public.tags` e `public.post_tags`
create policy tags_select_all
  on public.tags
  for select
  to anon, authenticated
  using (true);

create policy post_tags_select_anon
  on public.post_tags
  for select
  to anon
  using (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.is_hidden_by_moderation = false
        and (select private.can_view_author_content(p.author_id))
    )
  );

create policy post_tags_select_authenticated
  on public.post_tags
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and (
          (p.is_hidden_by_moderation = false and (select private.can_view_author_content(p.author_id)))
          or ((select private.is_verified_authenticated_user()) and (select auth.uid()) = p.author_id)
          or (select private.current_user_has_role('moderator'))
          or (select private.current_user_has_role('admin'))
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 8. Buckets Privados e Políticas RLS do Supabase Storage (`look-media` e `profile-media`)
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values
      ('look-media', 'look-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
      ('profile-media', 'profile-media', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    if not exists (
      select 1 from pg_catalog.pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'lookroom_media_select_authorized'
    ) then
      execute $pol$
        create policy lookroom_media_select_authorized
          on storage.objects
          for select
          to anon, authenticated
          using (
            bucket_id in ('look-media', 'profile-media')
            and (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            and (select private.can_view_author_content(((storage.foldername(name))[1])::uuid))
          )
      $pol$;
    end if;

    if not exists (
      select 1 from pg_catalog.pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'lookroom_media_insert_own_folder'
    ) then
      execute $pol$
        create policy lookroom_media_insert_own_folder
          on storage.objects
          for insert
          to authenticated
          with check (
            bucket_id in ('look-media', 'profile-media')
            and (select private.is_current_user_active())
            and (storage.foldername(name))[1] = (select auth.uid())::text
          )
      $pol$;
    end if;

    if not exists (
      select 1 from pg_catalog.pg_policies
      where schemaname = 'storage' and tablename = 'objects' and policyname = 'lookroom_media_delete_own_folder'
    ) then
      execute $pol$
        create policy lookroom_media_delete_own_folder
          on storage.objects
          for delete
          to authenticated
          using (
            bucket_id in ('look-media', 'profile-media')
            and (select private.is_current_user_active())
            and (storage.foldername(name))[1] = (select auth.uid())::text
          )
      $pol$;
    end if;
  end if;
end $$;
