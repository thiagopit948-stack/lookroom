-- Leitura ordenada que o índice parcial suporta, isolada das regras de audiência.
SELECT id, created_at
FROM public.posts
WHERE is_hidden_by_moderation = false
  AND created_at >= timestamptz '2026-11-29 00:00:00+00'
ORDER BY created_at DESC, id DESC
LIMIT 12;
