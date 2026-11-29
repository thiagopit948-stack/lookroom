# Modelo relacional do LookRoom

O diagrama mostra as tabelas do fluxo de publicação e descoberta. As migrations são a definição completa do esquema.

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : identifica
    PROFILES ||--o{ POSTS : publica
    POSTS ||--o{ POST_IMAGES : referencia
    POSTS ||--o{ POST_TAGS : recebe
    TAGS ||--o{ POST_TAGS : classifica

    AUTH_USERS {
        uuid id PK
    }
    PROFILES {
        uuid id PK, FK
        text username UK
        text display_name
        text visibility
        boolean is_suspended
    }
    POSTS {
        uuid id PK
        uuid author_id FK
        text caption
        boolean is_hidden_by_moderation
        timestamptz created_at
    }
    POST_IMAGES {
        uuid id PK
        uuid post_id FK
        text storage_path UK
        smallint sort_order
        boolean is_server_validated
    }
    TAGS {
        uuid id PK
        text slug UK
        text display_label
    }
    POST_TAGS {
        uuid post_id PK, FK
        uuid tag_id PK, FK
    }
```

| Vínculo | Integridade |
| --- | --- |
| `profiles.id → auth.users.id` | PK também é FK. A fundação exige que perfil e configuração de segurança sejam criados atomicamente juntos |
| `posts.author_id → profiles.id` | Um perfil pode publicar vários looks. A exclusão do perfil propaga para as publicações |
| `post_images.post_id → posts.id` | Cada imagem pertence a um look. `UNIQUE(post_id, sort_order)` protege a posição e o servidor valida uma a quatro imagens na publicação |
| `post_tags.post_id → posts.id` e `post_tags.tag_id → tags.id` | Associação N:N. A chave composta evita repetir a mesma hashtag no look. A exclusão de um dos lados remove o vínculo |
| `post_likes.post_id → posts.id` e `post_likes.user_id → profiles.id` | Um registro por par de publicação e perfil |
| `follows.follower_id` / `following_id` e `user_blocks.blocker_id` / `blocked_id` → `profiles.id` | Pares de perfis, representados por PKs compostas. Seguir usa status pendente ou aceito |

`user_safety_settings.user_id`, `user_roles.user_id` e `audit_logs.actor_user_id` apontam para `auth.users.id`. `user_roles.granted_by` também referencia essa identidade. Os objetos de imagem ficam em Storage privado, enquanto `post_images` mantém a referência e os metadados.
