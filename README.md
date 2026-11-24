# LookRoom — Pink Dream

Rede social de moda gamer inspirada em Dress to Impress, com assistência
de inteligência artificial para criação de legendas e hashtags.

## Projeto acadêmico

- Instituição: Piauí Instituto de Tecnologia
- Curso: Bacharelado em Inteligência Artificial — 3º período
- Professor: Gabriel
- Autor: Thiago José Gomes
- Ano: 2026

## Demonstração

- [Aplicação no Vercel
  (Preview)](https://lookroom-l5hfhnn9g-tjmlb.vercel.app)
- [Código-fonte](https://github.com/thiagopit948-stack/lookroom/tree/preview/pink-dream)
- Commit de referência: `ad2bf43e97c3ac87d3a15a3ba064094204b39a7a`
- Versão: 0.1.0

## Funcionalidades

O escopo relatado do projeto inclui autenticação, feed, publicação de
looks com imagens, edição e exclusão pelo autor, perfis, galerias,
hashtags, busca e assistência de IA. A confirmação individual das
funcionalidades no deployment deve acompanhar as evidências de entrega.

## Tecnologias

| Tecnologia              | Versão / finalidade     |
|-------------------------|-------------------------|
| Next.js                 | 16.4.6                  |
| React                   | 19.3.1                  |
| TypeScript              | 5.9.3                   |
| Node.js                 | 24.x                    |
| Tailwind CSS            | 4.3.5                   |
| Supabase JS             | 2.119.0                 |
| PostgreSQL              | Banco relacional        |
| Supabase Auth e Storage | Autenticação e arquivos |
| Zod                     | 4.6.7 — validação       |
| Sharp                   | 0.35.5 — imagens        |
| GroqCloud               | Assistente de IA        |
| Vitest                  | 5.1.0                   |
| Playwright              | 1.65.1                  |
| ESLint                  | 9.39.5                  |

## Arquitetura

``` mermaid
flowchart TD
  U[Usuário] --> F[React / Next.js]
  F --> B[Servidor Next.js]
  B --> D[Supabase / PostgreSQL]
  B --> S[Supabase Storage]
  B --> I[GroqCloud API]
```

O servidor intermedeia operações protegidas e a integração com IA. A
interface apresenta os resultados ao usuário.

## Instalação local

Pré-requisitos: Git, Node.js 24.x e um ambiente Supabase de
desenvolvimento autorizado.

``` bash
git clone --branch preview/pink-dream https://github.com/thiagopit948-stack/lookroom.git
cd lookroom
npm install
npm run dev
```

Os comandos npm são compatíveis com os scripts do package.json; conferir
o gerenciador e lockfile do repositório antes da instalação. A aplicação
depende da configuração de ambiente e do banco. Consultar as migrations
em `supabase/migrations/` e aplicá-las somente em ambiente isolado
autorizado, em ordem cronológica.

### Variáveis de ambiente

Configurar URL do Supabase, chave pública do cliente, credencial
privilegiada exclusivamente no servidor quando necessária e chave da
Groq exclusivamente no servidor. Conferir os nomes exatos no código e no
`.env.example` antes de executar; este rascunho não confirma os nomes
nem a existência desse arquivo. Nunca publicar `.env.local` ou valores
secretos.

## Como utilizar

Criar uma conta de demonstração fictícia, autenticar-se, abrir o editor
de looks, adicionar imagens autorizadas, escrever a descrição, solicitar
sugestões de IA, revisar e publicar. Conferir o feed e a galeria após
atualizar a página. Testar edição e exclusão apenas em publicações
próprias de demonstração.

## Banco de dados

``` mermaid
erDiagram
  PROFILES ||--o{ POSTS : publica
  POSTS ||--o{ POST_IMAGES : possui
  POSTS ||--o{ POST_TAGS : associa
  TAGS ||--o{ POST_TAGS : classifica
```

Modelo parcial confirmado na migration
`20261118041500_social_core_profiles_posts_tags_storage.sql`. As tabelas
`posts`, `post_images`, `tags` possuem PK `id`; `post_tags` possui PK
composta (`post_id`, `tag_id`). As FKs ligam publicações a perfis,
imagens a publicações e tags a publicações. A migration também define
restrições de integridade e relacionamentos de seguidores e bloqueios.

### Consultas SQL demonstrativas

JOIN entre publicações e imagens:

``` sql
SELECT p.id, p.caption, i.sort_order
FROM public.posts p
JOIN public.post_images i ON i.post_id = p.id
ORDER BY p.created_at DESC, i.sort_order;
```

Agregação por hashtag:

``` sql
SELECT t.slug, COUNT(*) AS total
FROM public.tags t
JOIN public.post_tags pt ON pt.tag_id = t.id
GROUP BY t.slug
ORDER BY total DESC;
```

Executar com dados fictícios autorizados e anexar resultados reais.
Estas consultas são exemplos baseados no esquema, não resultados já
coletados.

## Índices e EXPLAIN

Índice existente na migration:

``` sql
CREATE INDEX IF NOT EXISTS posts_author_cursor_idx
ON public.posts (author_id, created_at DESC, id DESC);
```

O índice B-tree favorece a filtragem por autor e a ordenação cronológica
com desempate por ID. `EXPLAIN` mostra o plano estimado;
`EXPLAIN ANALYZE` executa a consulta e mede o plano real. O planejador
pode preferir busca sequencial em tabelas pequenas.

### Experimento reproduzível e isolado

Executar em uma sessão PostgreSQL de testes, sem modificar tabelas do
LookRoom. O exemplo usa uma tabela temporária com 100 mil registros
fictícios e 1.000 autores simulados.

``` sql
BEGIN;
CREATE TEMP TABLE explain_posts (
  id bigint PRIMARY KEY,
  author_id integer NOT NULL,
  created_at timestamp NOT NULL
) ON COMMIT DROP;
INSERT INTO explain_posts
SELECT g, g % 1000, timestamp '2026-01-01' + g * interval '1 second'
FROM generate_series(1, 100000) AS g;
ANALYZE explain_posts;
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM explain_posts WHERE author_id = 42
ORDER BY created_at DESC, id DESC;
CREATE INDEX explain_posts_author_cursor_idx
ON explain_posts (author_id, created_at DESC, id DESC);
ANALYZE explain_posts;
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM explain_posts WHERE author_id = 42
ORDER BY created_at DESC, id DESC;
ROLLBACK;
```

Comparar tipo de scan, ordenação, buffers e tempo de execução. Repetir
medições para reduzir efeitos de cache. O experimento representa a
estratégia do índice real, mas não mede a produção. Resultados
antes/depois: pendentes de execução e captura; nenhuma melhoria numérica
é alegada.

## Inteligência artificial

A integração relatada com GroqCloud auxilia na elaboração de legendas e
hashtags a partir da descrição do look. A chave deve permanecer no
servidor. O resultado é uma sugestão, pode conter erros e deve ser
revisado pelo usuário antes de publicar. Anexar entrada e saída reais,
sem credenciais.

## Segurança

A arquitetura utiliza validação de entradas, políticas RLS, controle de
acesso por papéis e armazenamento privado de mídia. As migrations
incluem regras de integridade, privacidade e autorização. A presença
dessas regras no código não substitui testes de segurança no ambiente
publicado.

## Testes e qualidade

``` bash
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
```

Scripts confirmados no package.json. Os resultados atuais precisam ser
anexados; não foram executados durante a elaboração deste README.

## Evidências para o edital

- E1: estrutura do GitHub, README e histórico de commits.
- E2: publicação fictícia, persistência após F5 e consulta ao banco.
- E3: DER, chaves estrangeiras e resultado real do JOIN.
- E4: índice e planos EXPLAIN antes/depois.
- E5: entrada e saída reais da IA.
- E6: endereço Vercel, interface mobile e estados de erro/carregamento.

## Limitações e situação da entrega

A versão de referência está em Preview, com status READY confirmado no
Vercel. O autor relata ter testado a aplicação. O edital exige endereço
público de produção, cuja conformidade ainda precisa ser confirmada. O
edital também prevê trio; apenas um autor foi informado, portanto a
autorização de entrega individual deve ser confirmada com o professor.
Evidências, configuração exata de ambiente e resultados de testes ainda
precisam ser completados. Funcionalidades futuras não são apresentadas
como entregues.

## Referências

- [Next.js](https://nextjs.org/docs)
- [React](https://react.dev/)
- [Supabase](https://supabase.com/docs)
- [PostgreSQL —
  EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- [GroqCloud](https://console.groq.com/docs)
- [Vercel](https://vercel.com/docs)
