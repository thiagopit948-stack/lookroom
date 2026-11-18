-- ============================================================================
-- LookRoom 2.0 — Migração 0001 (Revisada): Fundação de Identidade,
-- Elegibilidade Etária Auditável, Controle de Papéis (RBAC) e Auditoria Imutável
-- ============================================================================
-- ATENÇÃO: Arquivo local revisado. Nenhuma execução automática sem aprovação.
--
-- Garantias de Segurança e Consistência (Revisão AppSec):
--   1. Separação estrita entre idade autodeclarada (`declared_age_tier`) e idade
--      verificada (`age_verification_status`). Declarar 18+ NÃO habilita compras
--      reais nem anúncios recompensados (`verified_adult` exigido por constraint).
--   2. Onboarding atômico obrigatório via RPC `public.complete_account_onboarding`
--      + constraint trigger `DEFERRABLE INITIALLY DEFERRED` garantindo bijeção 1:1
--      entre `public.profiles` e `public.user_safety_settings` (zero INSERT direto).
--   3. Permissão de UPDATE em `public.profiles` restrita em nível de COLUNA
--      (excluindo `id`, `is_suspended`, `created_at`, `updated_at`) + trigger de
--      defesa em profundidade bloqueando edições por contas suspensas.
--   4. Auditoria completa de funções `SECURITY DEFINER`: proprietário explícito
--      (`postgres`), `set search_path = ''`, revogação de `PUBLIC`/`anon`,
--      checagem contra sessões anônimas (`is_anonymous`) e neutralização imediata
--      de privilégios caso uma conta staff seja suspensa (`is_suspended = true`).
--   5. Imutabilidade física em `public.audit_logs` (append-only via trigger).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Schema interno `private` (invisível à Data API / PostgREST)
-- ----------------------------------------------------------------------------
create schema if not exists private;

revoke all on schema private from public;
do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on schema private from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on schema private from authenticated';
    -- Concede estritamente USAGE para avaliação interna de helpers nas políticas RLS
    execute 'grant usage on schema private to authenticated';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    execute 'grant usage on schema private to service_role';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Tabelas de Fundação
-- ----------------------------------------------------------------------------

-- 2.1 Identidade pública do perfil (sem dados pessoais sensíveis nem faixa etária)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text not null,
  bio text,
  avatar_url text,
  banner_url text,
  visibility text not null default 'followers_only',
  is_suspended boolean not null default false,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),

  constraint profiles_username_unique unique (username),
  constraint profiles_username_format_chk check (username ~ '^[a-z0-9_]{3,24}$'),
  constraint profiles_username_not_reserved_chk check (
    username <> all (array[
      'admin', 'administrator', 'root', 'moderator', 'mod',
      'support', 'suporte', 'lookroom', 'lookshop', 'official',
      'oficial', 'sistema', 'system', 'staff', 'security',
      'seguranca', 'api', 'auth', 'settings', 'configuracoes',
      'explorar', 'explore', 'plus'
    ])
  ),
  constraint profiles_display_name_len_chk check (
    pg_catalog.char_length(pg_catalog.btrim(display_name)) between 2 and 40
  ),
  constraint profiles_bio_len_chk check (
    bio is null or pg_catalog.char_length(bio) <= 280
  ),
  constraint profiles_avatar_url_https_chk check (
    avatar_url is null or (pg_catalog.char_length(avatar_url) <= 512 and avatar_url ~ '^https://')
  ),
  constraint profiles_banner_url_https_chk check (
    banner_url is null or (pg_catalog.char_length(banner_url) <= 512 and banner_url ~ '^https://')
  ),
  constraint profiles_visibility_chk check (
    visibility in ('public', 'followers_only')
  )
);

create index if not exists profiles_created_at_idx on public.profiles (created_at desc);

-- 2.2 Configurações privadas de conformidade, menoridade e verificação etária (LGPD / ECA Digital)
create table if not exists public.user_safety_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  declared_age_tier text not null,
  age_verification_status text not null default 'unverified',
  age_verified_at timestamptz,
  age_verification_method text,
  real_money_purchases_allowed boolean not null default false,
  rewarded_ads_allowed boolean not null default false,
  terms_version text not null,
  terms_accepted_at timestamptz not null default pg_catalog.now(),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),

  constraint user_safety_declared_age_tier_chk check (
    declared_age_tier in ('minor_protected_13_17', 'adult_18_plus')
  ),
  constraint user_safety_verification_status_chk check (
    age_verification_status in (
      'unverified',
      'pending_review',
      'verified_minor',
      'verified_adult',
      'rejected'
    )
  ),
  -- Consistência dos metadados de verificação etária
  constraint user_safety_verification_metadata_chk check (
    (
      age_verification_status in ('verified_minor', 'verified_adult')
      and age_verified_at is not null
      and age_verification_method is not null
      and pg_catalog.char_length(pg_catalog.btrim(age_verification_method)) between 2 and 64
    )
    or (
      age_verification_status in ('unverified', 'pending_review', 'rejected')
      and age_verified_at is null
      and age_verification_method is null
    )
  ),
  -- Menor autodeclarado nunca pode ter status `verified_adult` sem revisão cadastral consistente
  constraint user_safety_minor_tier_consistency_chk check (
    not (declared_age_tier = 'minor_protected_13_17' and age_verification_status = 'verified_adult')
  ),
  -- INVARIANTE ESTRUTURAL: Compras com dinheiro real e anúncios recompensados exigem
  -- `declared_age_tier = 'adult_18_plus'` E `age_verification_status = 'verified_adult'`.
  constraint user_safety_monetization_requires_verified_adult_chk check (
    (real_money_purchases_allowed = false and rewarded_ads_allowed = false)
    or (
      declared_age_tier = 'adult_18_plus'
      and age_verification_status = 'verified_adult'
      and age_verified_at is not null
    )
  ),
  -- TRAVA DE FASE ATUAL: Mantém compras reais e anúncios recompensados globalmente
  -- desativados no banco até existir fluxo de verificação etária formalmente aprovado.
  constraint user_safety_phase2_monetization_disabled_chk check (
    real_money_purchases_allowed = false
    and rewarded_ads_allowed = false
  ),
  constraint user_safety_terms_version_chk check (
    pg_catalog.char_length(pg_catalog.btrim(terms_version)) between 1 and 32
  )
);

-- 2.3 Controle de papéis administrativos (RBAC estrito)
create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),

  primary key (user_id, role),
  constraint user_roles_allowed_chk check (role in ('moderator', 'admin'))
);

create index if not exists user_roles_granted_by_idx on public.user_roles (granted_by);

-- 2.4 Livro de auditoria de segurança e moderação (Append-Only / Imutável)
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_anonymized_hash text,
  action text not null,
  target_type text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default pg_catalog.now(),

  constraint audit_logs_actor_hash_chk check (
    actor_anonymized_hash is null or pg_catalog.char_length(actor_anonymized_hash) between 16 and 128
  ),
  constraint audit_logs_action_len_chk check (
    pg_catalog.char_length(pg_catalog.btrim(action)) between 3 and 120
  ),
  constraint audit_logs_target_type_len_chk check (
    pg_catalog.char_length(pg_catalog.btrim(target_type)) between 2 and 64
  ),
  constraint audit_logs_target_id_len_chk check (
    target_id is null or pg_catalog.char_length(target_id) <= 128
  ),
  constraint audit_logs_metadata_size_chk check (
    pg_catalog.octet_length(metadata::text) <= 8192
  )
);

create index if not exists audit_logs_actor_user_id_idx on public.audit_logs (actor_user_id);
create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);

-- ----------------------------------------------------------------------------
-- 3. Funções Auditadas (`SECURITY INVOKER` e `SECURITY DEFINER` com escopo mínimo)
-- ----------------------------------------------------------------------------

-- 3.1 [SECURITY INVOKER] Valida sessão autenticada real (bloqueia sessões anônimas)
create or replace function private.is_verified_authenticated_user()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false;
$$;

revoke all on function private.is_verified_authenticated_user() from public;
do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.is_verified_authenticated_user() from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function private.is_verified_authenticated_user() to authenticated';
  end if;
end $$;

-- 3.2 [SECURITY DEFINER] Verifica se o próprio usuário autenticado possui perfil ativo (não suspenso).
-- Evita recursão de RLS em `public.profiles` e bloqueia sessões anônimas ou suspensas.
create or replace function private.is_current_user_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.is_suspended = false
    );
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function private.is_current_user_active() owner to postgres';
  end if;
  execute 'revoke all on function private.is_current_user_active() from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.is_current_user_active() from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function private.is_current_user_active() to authenticated';
  end if;
end $$;

-- 3.3 [SECURITY DEFINER] Verifica se o PRÓPRIO usuário autenticado detém papel administrativo
-- E não está suspenso. Nunca aceita `user_id` arbitrário.
create or replace function private.current_user_has_role(required_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    required_role in ('moderator', 'admin')
    and (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and exists (
      select 1
      from public.user_roles ur
      where ur.user_id = (select auth.uid())
        and ur.role = required_role
    )
    and not exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.is_suspended = true
    );
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function private.current_user_has_role(text) owner to postgres';
  end if;
  execute 'revoke all on function private.current_user_has_role(text) from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.current_user_has_role(text) from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function private.current_user_has_role(text) to authenticated';
  end if;
end $$;

-- 3.4 [SECURITY INVOKER] Atualiza `updated_at` automaticamente em updates válidos
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function private.touch_updated_at() from public;
do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.touch_updated_at() from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function private.touch_updated_at() from authenticated';
  end if;
end $$;

create trigger trg_profiles_touch_updated_at
  before update on public.profiles
  for each row
  execute function private.touch_updated_at();

create trigger trg_user_safety_touch_updated_at
  before update on public.user_safety_settings
  for each row
  execute function private.touch_updated_at();

-- 3.5 [SECURITY INVOKER] Defesa em profundidade adicional em `public.profiles`
create or replace function private.enforce_profile_update_safety()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_is_privileged_context boolean;
begin
  if new.id <> old.id or new.created_at <> old.created_at then
    raise exception 'Immutable profile fields cannot be altered.'
      using errcode = '42501';
  end if;

  v_is_privileged_context :=
    current_user in ('postgres', 'service_role', 'supabase_admin');

  if not v_is_privileged_context then
    if old.is_suspended = true then
      raise exception 'Suspended accounts cannot modify profile attributes.'
        using errcode = '42501';
    end if;

    if new.is_suspended is distinct from old.is_suspended then
      raise exception 'Suspension state can only be modified via audited moderation procedures.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_profile_update_safety() from public;
do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.enforce_profile_update_safety() from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function private.enforce_profile_update_safety() from authenticated';
  end if;
end $$;

create trigger trg_profiles_enforce_update_safety
  before update on public.profiles
  for each row
  execute function private.enforce_profile_update_safety();

-- 3.6 [SECURITY DEFINER] Constraint Trigger garantindo bijeção 1:1 no COMMIT entre
-- `public.profiles` e `public.user_safety_settings` em INSERT, UPDATE e DELETE
-- (impede estados órfãos, exclusões isoladas e reset indevido de faixa etária).
create or replace function private.assert_profile_safety_bijection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'profiles' then
      v_user_id := old.id;
    else
      v_user_id := old.user_id;
    end if;

    -- Exclusão só é legítima quando a conta raiz em `auth.users` também foi removida (fluxo LGPD)
    if exists (select 1 from auth.users u where u.id = v_user_id) then
      raise exception 'Integrity violation: profiles and user_safety_settings cannot be deleted while auth.users exists.'
        using errcode = '23514';
    end if;

    return null;
  end if;

  if tg_op = 'UPDATE' then
    if tg_table_name = 'profiles' then
      if new.id <> old.id then
        raise exception 'Integrity violation: primary identity key cannot be reassigned.'
          using errcode = '42501';
      end if;
    else
      if new.user_id <> old.user_id then
        raise exception 'Integrity violation: primary identity key cannot be reassigned.'
          using errcode = '42501';
      end if;
    end if;
  end if;

  if tg_table_name = 'profiles' then
    v_user_id := new.id;
  else
    v_user_id := new.user_id;
  end if;

  if not exists (select 1 from auth.users u where u.id = v_user_id) then
    raise exception 'Integrity violation: auth.users record missing for onboarding entities.'
      using errcode = '23503';
  end if;

  if not exists (select 1 from public.profiles p where p.id = v_user_id)
     or not exists (select 1 from public.user_safety_settings s where s.user_id = v_user_id) then
    raise exception 'Integrity violation: profile and user_safety_settings must exist atomically together.'
      using errcode = '23514';
  end if;

  return null;
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function private.assert_profile_safety_bijection() owner to postgres';
  end if;
  execute 'revoke all on function private.assert_profile_safety_bijection() from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.assert_profile_safety_bijection() from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function private.assert_profile_safety_bijection() from authenticated';
  end if;
end $$;

create constraint trigger trg_profiles_require_safety_settings
  after insert or delete or update of id on public.profiles
  deferrable initially deferred
  for each row
  execute function private.assert_profile_safety_bijection();

create constraint trigger trg_safety_settings_require_profile
  after insert or delete or update of user_id on public.user_safety_settings
  deferrable initially deferred
  for each row
  execute function private.assert_profile_safety_bijection();

-- 3.7 [SECURITY DEFINER] Bloqueio físico contra alteração ou exclusão em `audit_logs`,
-- permitindo exclusivamente a anonimização automática `ON DELETE SET NULL` de `actor_user_id`
-- quando o titular exclui a conta em `auth.users` (conformidade LGPD sem perda contábil/forense).
create or replace function private.prevent_audit_log_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and old.actor_user_id is not null
     and new.actor_user_id is null
     and not exists (select 1 from auth.users u where u.id = old.actor_user_id)
     and new.id = old.id
     and new.actor_anonymized_hash is not distinct from old.actor_anonymized_hash
     and new.action = old.action
     and new.target_type = old.target_type
     and new.target_id is not distinct from old.target_id
     and new.metadata = old.metadata
     and new.created_at = old.created_at then
    return new;
  end if;

  raise exception 'Security violation: audit_logs is append-only and cannot be modified or deleted.'
    using errcode = '42501';
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function private.prevent_audit_log_mutation() owner to postgres';
  end if;
  execute 'revoke all on function private.prevent_audit_log_mutation() from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function private.prevent_audit_log_mutation() from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function private.prevent_audit_log_mutation() from authenticated';
  end if;
end $$;

create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row
  execute function private.prevent_audit_log_mutation();

-- 3.8 [SECURITY DEFINER] Onboarding atômico e único pós-autenticação (`profiles` +
-- `user_safety_settings` + `audit_logs`), compatível com E-mail confirmado e OAuth futuro.
create or replace function public.complete_account_onboarding(
  p_username text,
  p_display_name text,
  p_declared_age_years integer,
  p_terms_version text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_email_confirmed_at timestamptz;
  v_normalized_username text;
  v_normalized_display_name text;
  v_normalized_terms text;
  v_declared_tier text;
  v_actor_hash text;
begin
  -- 1. Exige sessão autenticada real (rejeita anon e tokens is_anonymous=true)
  if not private.is_verified_authenticated_user() then
    raise exception 'Verified non-anonymous authentication is required.'
      using errcode = '42501';
  end if;

  v_user_id := (select auth.uid());

  -- 2. Lock transacional por usuário contra chamadas concorrentes duplicadas
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  -- 3. Confirma existência em auth.users e confirmação de e-mail
  select u.email_confirmed_at
    into v_email_confirmed_at
    from auth.users u
   where u.id = v_user_id;

  if not found then
    raise exception 'Authenticated user record not found.'
      using errcode = '42501';
  end if;

  if v_email_confirmed_at is null then
    raise exception 'Email confirmation is required before completing account onboarding.'
      using errcode = '42501';
  end if;

  -- 4. Impede reexecução do onboarding (imutabilidade da declaração inicial pelo cliente)
  if exists (select 1 from public.profiles p where p.id = v_user_id)
     or exists (select 1 from public.user_safety_settings s where s.user_id = v_user_id) then
    raise exception 'Account onboarding has already been completed.'
      using errcode = '23505';
  end if;

  -- 5. Valida elegibilidade etária (13+ social; monetização SEMPRE desativada sem verificação)
  if p_declared_age_years is null or p_declared_age_years < 13 or p_declared_age_years > 120 then
    raise exception 'Minimum age eligibility requirement (13+) not met.'
      using errcode = '23514';
  end if;

  if p_declared_age_years < 18 then
    v_declared_tier := 'minor_protected_13_17';
  else
    v_declared_tier := 'adult_18_plus';
  end if;

  v_normalized_username := pg_catalog.lower(pg_catalog.btrim(coalesce(p_username, '')));
  v_normalized_display_name := pg_catalog.btrim(coalesce(p_display_name, ''));
  v_normalized_terms := pg_catalog.btrim(coalesce(p_terms_version, ''));

  -- 6. Criação atômica do perfil com privacidade protetiva por padrão (`followers_only`)
  insert into public.profiles (
    id,
    username,
    display_name,
    visibility,
    is_suspended
  ) values (
    v_user_id,
    v_normalized_username,
    v_normalized_display_name,
    'followers_only',
    false
  );

  -- 7. Criação atômica das configurações de segurança (sempre `unverified` e monetização bloqueada)
  insert into public.user_safety_settings (
    user_id,
    declared_age_tier,
    age_verification_status,
    real_money_purchases_allowed,
    rewarded_ads_allowed,
    terms_version
  ) values (
    v_user_id,
    v_declared_tier,
    'unverified',
    false,
    false,
    v_normalized_terms
  );

  -- 8. Registro forense imutável em `audit_logs`
  v_actor_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_user_id::text, 'UTF8')),
    'hex'
  );

  insert into public.audit_logs (
    actor_user_id,
    actor_anonymized_hash,
    action,
    target_type,
    target_id,
    metadata
  ) values (
    v_user_id,
    v_actor_hash,
    'account.onboarding_completed',
    'profile',
    v_user_id::text,
    pg_catalog.jsonb_build_object(
      'declared_age_tier', v_declared_tier,
      'age_verification_status', 'unverified',
      'terms_version', v_normalized_terms
    )
  );

  return v_user_id;
end;
$$;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    execute 'alter function public.complete_account_onboarding(text, text, integer, text) owner to postgres';
  end if;
  execute 'revoke all on function public.complete_account_onboarding(text, text, integer, text) from public';
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.complete_account_onboarding(text, text, integer, text) from anon';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.complete_account_onboarding(text, text, integer, text) to authenticated';
  end if;
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.complete_account_onboarding(text, text, integer, text) to service_role';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 4. Privilégios Mínimos de Tabela e Coluna (GRANT / REVOKE explícitos)
-- ----------------------------------------------------------------------------
revoke all on public.profiles from public;
revoke all on public.user_safety_settings from public;
revoke all on public.user_roles from public;
revoke all on public.audit_logs from public;

do $$
begin
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    execute 'revoke all on public.profiles, public.user_safety_settings, public.user_roles, public.audit_logs from anon';
    -- Visitantes anônimos: leitura estrita de perfis públicos ativos
    execute 'grant select on public.profiles to anon';
  end if;

  if exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public.profiles, public.user_safety_settings, public.user_roles, public.audit_logs from authenticated';

    -- `profiles`: leitura + UPDATE restrito APENAS às colunas editáveis pelo titular!
    -- Zero permissão de INSERT, DELETE ou UPDATE em `id`, `is_suspended`, `created_at`, `updated_at`.
    execute 'grant select on public.profiles to authenticated';
    execute 'grant update (username, display_name, bio, avatar_url, banner_url, visibility) on public.profiles to authenticated';

    -- `user_safety_settings`: SOMENTE leitura (criação ocorre exclusivamente via RPC atômica)
    execute 'grant select on public.user_safety_settings to authenticated';

    -- `user_roles`: SOMENTE leitura (impossível auto-atribuir papéis)
    execute 'grant select on public.user_roles to authenticated';

    -- `audit_logs`: SOMENTE leitura (filtrada por RLS apenas para admins ativos)
    execute 'grant select on public.audit_logs to authenticated';
  end if;

  if exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    execute 'revoke all on public.profiles, public.user_safety_settings, public.user_roles, public.audit_logs from service_role';
    -- Backend administrativo restrito: acesso operacional sem UPDATE/DELETE em audit_logs
    execute 'grant select, insert, update, delete on public.profiles, public.user_safety_settings, public.user_roles to service_role';
    execute 'grant select, insert on public.audit_logs to service_role';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) — Negação por Padrão
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.user_safety_settings enable row level security;
alter table public.user_safety_settings force row level security;

alter table public.user_roles enable row level security;
alter table public.user_roles force row level security;

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

-- 5.1 Políticas de `public.profiles`
create policy profiles_select_anon
  on public.profiles
  for select
  to anon
  using (visibility = 'public' and is_suspended = false);

create policy profiles_select_authenticated
  on public.profiles
  for select
  to authenticated
  using (
    (
      (select private.is_verified_authenticated_user())
      and (select auth.uid()) = id
    )
    or (visibility = 'public' and is_suspended = false)
    or (select private.current_user_has_role('moderator'))
    or (select private.current_user_has_role('admin'))
  );

create policy profiles_update_own_active
  on public.profiles
  for update
  to authenticated
  using (
    (select private.is_current_user_active())
    and (select auth.uid()) = id
  )
  with check (
    (select private.is_current_user_active())
    and (select auth.uid()) = id
    and is_suspended = false
  );

-- 5.2 Políticas de `public.user_safety_settings` (Somente leitura pelo titular verificado ou admin ativo)
create policy user_safety_select_own_or_admin
  on public.user_safety_settings
  for select
  to authenticated
  using (
    (
      (select private.is_verified_authenticated_user())
      and (select auth.uid()) = user_id
    )
    or (select private.current_user_has_role('admin'))
  );

-- 5.3 Políticas de `public.user_roles` (Somente leitura própria ou por admin ativo)
create policy user_roles_select_own_or_admin
  on public.user_roles
  for select
  to authenticated
  using (
    (
      (select private.is_verified_authenticated_user())
      and (select auth.uid()) = user_id
    )
    or (select private.current_user_has_role('admin'))
  );

-- 5.4 Políticas de `public.audit_logs` (Somente leitura por admin ativo)
create policy audit_logs_select_admin_only
  on public.audit_logs
  for select
  to authenticated
  using (
    (select private.current_user_has_role('admin'))
  );

commit;
