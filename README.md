# LookRoom — Pink Dream

Rede social para jogadores que criam looks e querem compartilhar suas produções, encontrar referências e organizar publicações por hashtags. O fluxo de demonstração é criar um look, consultar o feed após recarregar, editar a publicação e excluir o item de teste. O tema visual é Pink Dream.

**Projeto Integrador — Desenvolvimento Web para IA + Banco de Dados. Prazo 04/12/2026.**

| Informação | Situação |
| --- | --- |
| Instituição e curso | Piauí Instituto de Tecnologia. Bacharelado em Inteligência Artificial, 3º período |
| Docente indicado no README do GitHub | Gabriel |
| Versão da aplicação | `0.1.0` |
| Autor identificado no README do GitHub | Thiago José Gomes. Composição da equipe e eventual autorização de entrega individual a confirmar com o docente |
| Repositório de avaliação | Privado. Confirmar o acesso dos docentes à [branch preview/pink-dream](https://github.com/thiagopit948-stack/lookroom/tree/preview/pink-dream) |
| Vercel | [Preview público da branch](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app). Acesso sem autenticação do Vercel verificado pelo autor em 29/11/2026. [Registro da entrega](docs/academico/entrega.md#vercel) |

O LookRoom se inspira em Dress to Impress. As primeiras verificações acadêmicas usaram o commit `ad2bf43`. A documentação final foi preparada na branch `preview/pink-dream`, sobre a revisão publicada `78c5628`.

## Executar localmente

1. Abra a cópia entregue da branch `preview/pink-dream`. Use Node.js 24 e npm. Na raiz, execute `npm ci`.
2. Para testar cadastro e publicação, use uma instância Supabase descartável com Auth, PostgreSQL e Storage. Em uma instância nova, aplique as nove [migrations](supabase/migrations/) em ordem de nome e pare no primeiro erro. Elas dependem de esquemas e papéis provisionados pelo Supabase. Confirme o destino antes de aplicar. Configure a URL local no Auth. Para login social, habilite os provedores e autorize `http://localhost:3000/api/auth/callback`.
3. Se ainda não houver `.env.local`, copie [.env.example](.env.example) com `Copy-Item .env.example .env.local`. Preencha o arquivo local com as credenciais do ambiente de teste e remova a linha `NODE_ENV` copiada para deixar que os comandos do Next.js selecionem o modo de execução.
4. Execute `npm run dev` e abra [localhost:3000](http://localhost:3000). Use cadastro fictício e uma imagem autorizada. Se a confirmação de e-mail estiver ativa, use uma caixa de teste que a equipe controla. Após completar o perfil, acesse **Criar look** e publique.

| Variável | Onde é usada |
| --- | --- |
| `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_DEFAULT_LOCALE` | URL da instalação e idioma. Exemplo local `http://localhost:3000` e `pt-BR` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | API do Supabase e chave publicável do ambiente escolhido |
| `SUPABASE_SECRET_KEY` | Servidor. Operações protegidas de onboarding, publicação e Storage |
| `GROQ_API_KEY` | Servidor. Necessária para gerar sugestões reais de legenda |
| `GROQ_MODEL` | Servidor. Opcional, padrão `openai/gpt-oss-120b`. O modelo deve aceitar saída estruturada estrita |
| `FEATURE_REAL_MONEY_PAYMENTS_ENABLED`, `FEATURE_REWARDED_ADS_ENABLED` | Flags de servidor. Use `false` para ambas |

`.env.local` é ignorado pelo Git. O Next.js define `NODE_ENV` de acordo com o comando. Mantenha as chaves privadas no ambiente do servidor.

## Arquitetura e rotas

React 19 e Tailwind 4 compõem a interface. Next.js 16 (App Router) e TypeScript implementam páginas e APIs. O Supabase fornece Auth, PostgreSQL e Storage. O editor envia imagens e campos ao servidor, que valida e recodifica a mídia com Sharp antes da gravação. A IA usa GroqCloud a partir do servidor, com validação via Zod.

| Entrada | Função |
| --- | --- |
| `/entrar`, `/criar-conta`, `/onboarding` | Entrar, cadastrar e concluir perfil |
| `/looks/novo` → `POST /api/looks/publish` | Publicar um look persistido em `posts`, com referências à mídia e às hashtags |
| `/feed`, `/perfil/[username]`, `/explorar` | Consultar looks autorizados pelo servidor e pelo banco |
| `PATCH` e `DELETE /api/looks/[postId]` | Editar campos e excluir publicação própria pelo menu |
| `GET /api/looks/media/[imageId]` | Ler mídia mediante autorização |
| `POST /api/looks/caption-suggestion` | Sugerir legenda e hashtags para revisão no editor |

O usuário descreve o look antes de clicar em **Gerar com IA**. A interface avisa que a descrição vai ao GroqCloud e que a sugestão precisa de revisão. O provedor pode ficar indisponível ou atingir a quota, e a edição manual continua disponível. A edição de um look altera texto e hashtags. Pagamentos reais, anúncios recompensados e chat ficam fora do fluxo acadêmico.

## Resultados verificados

O laboratório em PostgreSQL/PGlite reaplicou as oito migrations e executou CRUD pelas RPCs, JOIN, agregação e `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` em dados fictícios. Com `posts_feed_cursor_idx`, o plano passou de leitura por bitmap com ordenação para `Index Only Scan`, com as mesmas 12 linhas na mesma ordem. [Planos e evidências](docs/academico/evidencias/README.md#e3-e-e4--integridade-sql-e-índice)

Em 29/11/2026, o autor testou cadastro com confirmação de e-mail e o CRUD completo no Preview publicado. Após recarregar o feed, o look continuou visível. O teste com GroqCloud gerou legenda e hashtags, aplicadas no editor e exibidas no feed. As capturas em celular mostram a navegação e o cartão de publicação. [Evidências do Preview](docs/academico/evidencias/README.md)

Na Fase 3.22, o build completo, 176 testes Vitest, TypeScript e ESLint passaram na cópia isolada da atualização de autenticação. [Registro histórico dos testes](docs/academico/evidencias/E6-testes-locais.md) · [Resultado final](docs/academico/entrega.md#validação)

## Testes e documentação

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
node docs/academico/sql/laboratorio.mjs
```

O laboratório aplica as migrations em PostgreSQL embutido no PGlite, usa dados fictícios e gera resultados de CRUD SQL, JOIN, agregação e EXPLAIN em uma pasta temporária. O fluxo completo de cadastro e publicação requer Supabase com Auth e Storage, e a geração de legenda requer a chave Groq. Os scripts `test:rls:real` e `test:rls:cleanup` podem usar um Supabase remoto.

- [Relatório técnico](docs/academico/relatorio.md)
- [Diagrama relacional](docs/academico/diagrama-banco.md)
- [Matriz do edital](docs/academico/matriz-requisitos.md)
- [Evidências E1–E6](docs/academico/evidencias/README.md)
- [Conferência da entrega](docs/academico/entrega.md)
