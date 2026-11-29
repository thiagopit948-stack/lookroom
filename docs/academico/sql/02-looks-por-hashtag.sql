-- Conta looks públicos recentes e autores distintos por hashtag na janela das fixtures.
SELECT t.slug, count(*) AS looks, count(DISTINCT p.author_id) AS autores
FROM public.tags AS t
JOIN public.post_tags AS pt ON pt.tag_id = t.id
JOIN public.posts AS p ON p.id = pt.post_id
JOIN public.profiles AS a ON a.id = p.author_id
WHERE p.is_hidden_by_moderation = false
  AND a.visibility = 'public' AND NOT a.is_suspended
  AND p.created_at >= timestamptz '2026-11-29 11:54:00+00'
GROUP BY t.slug
ORDER BY looks DESC, t.slug;
