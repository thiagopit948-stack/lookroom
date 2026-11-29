-- Looks recentes com autoria e imagem de capa. Uso administrativo no laboratório.
SELECT p.id, a.username, p.caption, i.mime_type
FROM public.posts AS p
JOIN public.profiles AS a ON a.id = p.author_id
JOIN public.post_images AS i ON i.post_id = p.id AND i.sort_order = 0
WHERE p.is_hidden_by_moderation = false AND i.is_server_validated
  AND a.visibility = 'public' AND NOT a.is_suspended
ORDER BY p.created_at DESC, p.id DESC
LIMIT 5;
