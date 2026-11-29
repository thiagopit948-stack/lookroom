# Conferência da entrega no GitHub

**Entrega em 04/12/2026. Evidências atualizadas em 29/11/2026.** E1 registra a branch de avaliação, o histórico e o commit acadêmico. E2, E5 e E6 documentam os testes manuais no Preview. E3 e E4 preservam os resultados do laboratório PostgreSQL/PGlite. [Matriz final](matriz-requisitos.md) · [Índice das evidências](evidencias/README.md)

## Conferência do GitHub

- O repositório de avaliação é privado e a branch indicada para submissão é `preview/pink-dream`. O acesso do docente deve ser confirmado. [Repositório](https://github.com/thiagopit948-stack/lookroom) · [Branch de avaliação](https://github.com/thiagopit948-stack/lookroom/tree/preview/pink-dream)
- O commit acadêmico `69be4e8` precede a revisão de autenticação `78c5628`. O commit `7b122d5` consolidou cinco documentos e onze capturas na branch de avaliação. As três novas capturas de E1 registram a branch, o histórico e o diff desse commit. [Registro histórico](evidencias/E1-historico-local.txt) · [Capturas de E1](evidencias/README.md#e1--projeto-e-histórico) · [Commit acadêmico](https://github.com/thiagopit948-stack/lookroom/commit/7b122d5d523826ff7318737d15c724326515d099)
- O código, os testes, o manifesto, o lockfile e as migrations estão versionados. O laboratório histórico registrou a execução de oito migrations em PGlite. O repositório inclui também a migration de segurança do onboarding. [Instalação](../../README.md#executar-localmente) · [Migrations](../../supabase/migrations/)
- O arquivo `.env.local` é ignorado pelo Git. A busca histórica por padrões comuns de credenciais encontrou apenas o placeholder de `.env.example`. [Exemplo de ambiente](../../.env.example) · [Regras de exclusão](../../.gitignore)

## Vercel

O autor confirmou em 29/11/2026 que a URL da branch abre em navegador sem autenticação do Vercel. O acesso ao Preview e o login do próprio LookRoom são verificações distintas. Os testes manuais foram relatados no Preview. O item do edital que menciona teste no endereço de Production segue parcial. [Preview público](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app) · [Capturas em celular](evidencias/README.md#e6--preview-público-e-mobile)

| Verificação no Preview | Registro |
| --- | --- |
| Cadastro e confirmação de e-mail | Concluídos segundo o teste manual informado pelo autor. |
| Criar, ler, editar e excluir um look | Fluxo completo relatado pelo autor e documentado nas seis capturas. [E2](evidencias/README.md#e2--crud-e-persistência) |
| Persistência após F5 e reabertura do navegador | No teste manual de 29/11/2026, a publicação de Evangeline Fox continuou visível em `/feed` com a mesma imagem, legenda, hashtags e duas curtidas. A conta permaneceu autenticada. [Sequência de capturas E2-07 a E2-09](evidencias/README.md#e2--teste-manual-de-persistência) |
| GroqCloud | Geração de legenda e hashtags, aplicação no editor e publicação do resultado no feed. [E5](evidencias/README.md#e5--ia-real) |
| Interface em celular | Feed com navegação, busca, abas e cartão de publicação. [E6](evidencias/README.md#e6--preview-público-e-mobile) |

## Validação

Na Fase 3.22, o build local completo concluiu com código 0 e 18 páginas geradas no pré-render. Vitest registrou 176 testes aprovados em 18 arquivos. TypeScript e ESLint passaram. A inspeção dos 54 artefatos públicos do build local não encontrou a chave sintética nem os padrões de credenciais examinados. [Registros anteriores](evidencias/E6-testes-locais.md)

O índice reúne as capturas E1, E2, E5 e E6 e os resultados do laboratório em E3 e E4. [README principal](../../README.md) · [Matriz](matriz-requisitos.md) · [Relatório](relatorio.md) · [Índice de evidências](evidencias/README.md)

## Pendências de submissão

1. Confirmar o acesso do docente à branch privada e registrar a autoria e as contribuições individuais confirmadas.
2. Revisar o diff acadêmico antes de commit e push, mediante autorização. Enviar a branch de avaliação, a URL do Preview e o índice das evidências.
