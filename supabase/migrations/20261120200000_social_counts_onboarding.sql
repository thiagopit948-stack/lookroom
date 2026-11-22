-- Replaces two existing functions in place; signatures, owners and grants are retained.
create or replace function public.social_like_states(post_ids uuid[]) returns table(post_id uuid, total bigint, liked boolean)
language sql stable security definer set search_path='' as $$
  select p.id,count(l.user_id),coalesce(bool_or(l.user_id=auth.uid()),false)
  from public.posts p left join public.post_likes l on l.post_id=p.id
    and exists(select from public.profiles liker where liker.id=l.user_id and not liker.is_suspended) and not private.is_blocked_between(l.user_id,p.author_id)
  where p.id=any(post_ids) and cardinality(post_ids)<=24 and not p.is_hidden_by_moderation
    and private.social_actor_active() and private.social_audience(p.author_id)
  group by p.id
$$;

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

  -- Novas contas adultas começam públicas. Menores mantêm a proteção obrigatória.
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
    case when v_declared_tier='adult_18_plus' then 'public' else 'followers_only' end,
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
