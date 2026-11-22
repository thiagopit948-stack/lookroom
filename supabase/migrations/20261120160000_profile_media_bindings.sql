-- Nullable references preserve existing profiles and HTTPS legacy fields.
-- Authenticated clients have column-specific UPDATE grants from migration 0001.
alter table public.profiles
  add column avatar_path text,
  add column banner_path text,
  add constraint profiles_avatar_owned_path check (
    avatar_path is null or avatar_path ~ ('^' || id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|webp)$')
  ),
  add constraint profiles_banner_owned_path check (
    banner_path is null or banner_path ~ ('^' || id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|webp)$')
  );
do $$
begin
  if has_column_privilege('authenticated','public.profiles','avatar_path','INSERT,UPDATE')
    or has_column_privilege('authenticated','public.profiles','banner_path','INSERT,UPDATE')
    or has_column_privilege('anon','public.profiles','avatar_path','INSERT,UPDATE')
    or has_column_privilege('anon','public.profiles','banner_path','INSERT,UPDATE') then
    raise exception 'Unexpected client privilege on profile media bindings';
  end if;
  if not has_column_privilege('service_role','public.profiles','avatar_path','UPDATE')
    or not has_column_privilege('service_role','public.profiles','banner_path','UPDATE') then
    raise exception 'Server cannot update profile media bindings';
  end if;
end $$;
