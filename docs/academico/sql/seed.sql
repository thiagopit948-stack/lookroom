-- Dados fictícios para o laboratório em memória.
INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES ('aaaaaaaa-1111-4111-8111-111111111111', 'atelier@example.test', now()),
       ('bbbbbbbb-1111-4111-8111-111111111111', 'estudio@example.test', now());

BEGIN;
INSERT INTO public.profiles (id, username, display_name, visibility)
VALUES ('aaaaaaaa-1111-4111-8111-111111111111', 'atelier_demo', 'Atelier Demo', 'public'),
       ('bbbbbbbb-1111-4111-8111-111111111111', 'estudio_demo', 'Estudio Demo', 'public');
INSERT INTO public.user_safety_settings (user_id, declared_age_tier, terms_version)
SELECT id, 'adult_18_plus', 'demo-v1' FROM public.profiles;
COMMIT;

BEGIN;
INSERT INTO public.posts (id, author_id, caption, is_hidden_by_moderation, created_at)
SELECT ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       CASE WHEN n % 2 = 0 THEN 'aaaaaaaa-1111-4111-8111-111111111111'::uuid
            ELSE 'bbbbbbbb-1111-4111-8111-111111111111'::uuid END,
       'Look fictício ' || n,
       n % 10 = 0,
       timestamptz '2026-11-29 12:00:00+00' - (50000 - n) * interval '1 minute'
FROM generate_series(1, 50000) AS fixture(n);

INSERT INTO public.post_images
  (id, post_id, storage_path, mime_type, width, height, byte_size, sort_order, is_server_validated)
SELECT p.id, p.id, p.author_id || '/' || p.id || '.webp', 'image/webp', 128, 128, 100, 0, true
FROM public.posts AS p;
COMMIT;

INSERT INTO public.tags (slug, display_label)
VALUES ('pinkdream', 'Pink Dream'), ('lacos', 'Laços');

INSERT INTO public.post_tags (post_id, tag_id)
SELECT p.id, t.id
FROM public.posts AS p
JOIN public.tags AS t ON t.slug = 'pinkdream' OR p.author_id = 'aaaaaaaa-1111-4111-8111-111111111111'
WHERE p.created_at >= timestamptz '2026-11-29 11:54:00+00';
