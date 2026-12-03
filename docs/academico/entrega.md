# Registro de implantação e evidências — LookRoom

**Produto:** LookRoom  
**Autor:** Thiago José Gomes  
**Versão:** `0.1.0`  
**Código de referência:** [preview/pink-dream](https://github.com/thiagopit948-stack/lookroom/tree/preview/pink-dream)

Este documento reúne referências verificáveis de código, ambientes publicados, testes e evidências. É complementar ao [README](../../README.md) e ao [relatório técnico](relatorio.md); não é uma lista de funcionalidades prometidas nem substitui a demonstração do sistema.

## Conferência do GitHub

O repositório do LookRoom está privado. A branch com o código e a documentação atualizados é `preview/pink-dream`; a branch `main` não foi alterada nas atualizações descritas aqui.

O histórico inclui a consolidação da documentação acadêmica (`7b122d5`), as capturas E1 (`af4658e`), o teste manual de persistência (`80f9976`) e a correção SSR de recuperação de senha (`e874244`). Os commits posteriores de documentação registram os resultados de implantação, sem alterar o comportamento do produto.

O código, os testes, o manifesto, o lockfile e as migrations estão versionados. O arquivo `.env.local` é ignorado pelo Git. Valores de segredos devem permanecer apenas no ambiente privado de desenvolvimento ou no serviço de implantação. [`.env.example`](../../.env.example) · [`.gitignore`](../../.gitignore) · [Histórico E1](evidencias/README.md#e1--projeto-e-histórico).

Para avaliação ou colaboração, o proprietário precisa conceder acesso ao repositório privado aos destinatários autorizados.

## Vercel

| Ambiente | URL | Situação verificada |
| --- | --- | --- |
| **Production** | [lookroom-ten.vercel.app](https://lookroom-ten.vercel.app) | Deploy `df58601`, estado Ready. Login, feed, sessão após F5 e recuperação de senha confirmados manualmente pelo autor |
| **Preview** | [lookroom-git-preview-pink-dream-tjmlb.vercel.app](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app) | A branch `preview/pink-dream` recebeu a correção SSR `e874244`, cujo deploy foi confirmado Ready |

O projeto utiliza variáveis de ambiente separadas para as URLs do aplicativo e credenciais restritas ao servidor. **Production e Preview compartilham temporariamente o mesmo Supabase DEV**, portanto os dados persistidos não são isolados entre ambientes.

A correção SSR da recuperação de senha foi publicada inicialmente no **Preview** e posteriormente em **Production** no commit `df58601`. O autor confirmou manualmente o salvamento de uma nova senha com link real em ambos os ambientes. Durante a investigação, o Supabase apresentou um limite temporário de envio (`429 / over_email_send_rate_limit`). E7-01 registra a abertura do formulário de redefinição em Production. [Captura E7-01](evidencias/production/E7-01-recuperacao-senha-production.png)

## Validação

| Verificação | Resultado e origem |
| --- | --- |
| TypeScript e ESLint | Aprovados na validação local mais recente |
| Vitest | **186 testes aprovados em 19 arquivos**, incluindo casos simulados de recuperação de senha |
| Build Next.js | Código `0`, **18/18 páginas** pré-renderizadas na cópia isolada de validação |
| CRUD publicado | Capturas de criação, leitura, edição e exclusão no Preview em [E2](evidencias/README.md#e2--crud-e-persistência) |
| Persistência | F5 e reabertura do navegador no Preview, documentados em [E2-07 a E2-09](evidencias/README.md#e2--teste-manual-de-persistência) |
| IA | Sugestão real via GroqCloud, aplicada ao editor e publicada, documentada em [E5](evidencias/README.md#e5--ia-real) |
| Interface móvel | Feed em navegador móvel, documentado em [E6](evidencias/README.md#e6--preview-público-e-mobile) |
| Production | Acesso no domínio oficial documentado nas cinco capturas de [E7](evidencias/README.md#e7--validação-do-ambiente-production). Login, feed e manutenção da sessão após F5 confirmados pelo autor. |
| Recuperação de senha | Abertura do formulário em [E7-01](evidencias/production/E7-01-recuperacao-senha-production.png). Salvamento da nova senha confirmado manualmente pelo autor em Preview e Production. |

O build foi executado em uma cópia isolada no Windows com `CIRCLE_NODE_TOTAL=2` e `UV_THREADPOOL_SIZE=1` somente no processo. Esse ajuste contornou uma falha `EPERM` relacionada a concorrência de criação de diretórios, sem mudanças permanentes no código da aplicação. [Histórico de testes](evidencias/E6-testes-locais.md).

## Documentação e rastreabilidade

- [Relatório técnico](relatorio.md) — arquitetura, persistência, segurança, IA e consultas.
- [Modelo relacional](diagrama-banco.md) — entidades, relacionamentos e integridade.
- [Consultas e laboratório SQL](sql/) — JOIN, agregação, índice e planos.
- [Índice de evidências](evidencias/README.md) — materiais E1–E7.
- [Matriz de requisitos acadêmicos](matriz-requisitos.md) — conferência complementar específica da avaliação.

As capturas E7 registram a leitura de uma publicação existente e o acesso aos formulários em Production. O resultado do salvamento da senha está registrado no relato do autor. [Escopo das capturas de Production](evidencias/README.md#e7--validação-do-ambiente-production).
