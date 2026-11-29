# Conferência da entrega no GitHub

**Status em 29/11/2026: BLOCKED. Prazo 04/12/2026.** E3 e E4 estão prontas. Faltam as capturas de E1, E2, E5 e E6, acesso docente confirmado, identificação da equipe ou autorização de entrega individual e confirmação docente sobre o critério de apresentação oral. [Matriz final](matriz-requisitos.md) · [Evidências](evidencias/README.md)

## Conferência do GitHub

- O GitHub confirmou que o repositório é privado e que `main` é a branch padrão. Use o link da branch de avaliação na submissão e confirme o acesso do docente. [Repositório](https://github.com/thiagopit948-stack/lookroom) · [Branch de avaliação](https://github.com/thiagopit948-stack/lookroom/tree/preview/pink-dream)
- O HEAD local é `ad2bf43`. A branch remota tem um commit adicional, `8edfee2`, que acrescenta o README. O README local revisado incorpora o autor declarado no remoto e usa as evidências do laboratório, pois o README publicado ainda descreve o EXPLAIN como pendente. [README remoto](https://github.com/thiagopit948-stack/lookroom/blob/preview/pink-dream/README.md) · [Histórico](evidencias/E1-historico-local.txt)
- A árvore local já versiona `src/`, `public/`, `supabase/migrations/`, `tests/`, o manifesto e o lockfile. As oito migrations foram reaplicadas em PGlite. O laboratório depende do lockfile e não depende de contas ou chaves remotas. [Instalação](../../README.md#executar-localmente)
- Conferi os nomes dos arquivos versionados e o histórico local disponível. A busca por padrões comuns de chaves Groq, GitHub, Supabase, chaves privadas e DSN com senha apontou somente o placeholder de `.env.example`. `.env.local`, logs, resultados de teste e build são ignorados. A busca por padrões cobre os formatos examinados.
- `FASE-3.10D.md`, os rascunhos e imagens originais de `public/assets/pink-dream/`, `public/auth/camarim.svg` e `supabase/operations/` são arquivos locais pré-existentes fora do pacote acadêmico. A pasta de operações inclui rotinas administrativas de backup e migrations. A aplicação referencia os WebP já versionados em `public/assets/pink-dream/web/`.

## Vercel

| Endereço | Resultado observado sem login |
| --- | --- |
| [Domínio de produção](https://lookroom-tjmlb.vercel.app) | `404 DEPLOYMENT_NOT_FOUND`. O projeto aparece sem produção ativa e a implantação de produção registrada está bloqueada |
| [Preview da branch](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app) | Redirecionou para login do Vercel. O deploy de preview de `8edfee2` está em estado `READY` |

## Arquivos prontos para o próximo commit acadêmico

```text
README.md
docs/academico/diagrama-banco.md
docs/academico/entrega.md
docs/academico/matriz-requisitos.md
docs/academico/relatorio.md
docs/academico/evidencias/README.md
docs/academico/evidencias/E1-historico-local.txt
docs/academico/evidencias/E2-CRUD-laboratorio.txt
docs/academico/evidencias/E3-01-looks-com-autoria.png
docs/academico/evidencias/E3-01-looks-com-autoria.txt
docs/academico/evidencias/E3-02-looks-por-hashtag.png
docs/academico/evidencias/E3-02-looks-por-hashtag.txt
docs/academico/evidencias/E4-explain-antes.png
docs/academico/evidencias/E4-explain-antes.txt
docs/academico/evidencias/E4-explain-depois.png
docs/academico/evidencias/E4-explain-depois.txt
docs/academico/evidencias/E4-metadados.txt
docs/academico/evidencias/E6-testes-locais.md
docs/academico/sql/01-looks-com-autoria.sql
docs/academico/sql/02-looks-por-hashtag.sql
docs/academico/sql/03-feed-explain.sql
docs/academico/sql/laboratorio.mjs
docs/academico/sql/seed.sql
```

## Publicação final

1. Quando houver autorização para modificar o Git, use o HEAD remoto de `preview/pink-dream` como base. Preserve uma cópia do README local antes de sincronizar, pois o arquivo remoto passou a existir. Compare os dois READMEs e reaplique os arquivos acadêmicos sobre a base remota. Revise os caminhos preparados e o diff antes do commit. A revisão do código pode continuar pela branch indicada no edital da entrega.
2. Confirme com o docente a forma de acesso ao repositório privado, a composição da equipe e a situação do requisito oral. Registre apenas as autorizações efetivamente recebidas.
3. Antes de entregar o endereço do Vercel, confirme a política de publicação da branch e verifique a URL de produção sem login. Um push na branch conectada pode disparar um preview automaticamente. Confira a revisão avaliada no GitHub e no Vercel.
4. Finalize as capturas E1, E2, E5 e E6 e registre os comandos de validação na mesma revisão que será entregue. Envie o link direto da branch, a URL pública funcional e a documentação com as evidências.
