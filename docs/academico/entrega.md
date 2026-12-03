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
| **Production** | [lookroom-ten.vercel.app](https://lookroom-ten.vercel.app) | Deploy `80f9976`, estado Ready. Login, feed, publicações e sessão após F5 confirmados manualmente pelo autor |
| **Preview** | [lookroom-git-preview-pink-dream-tjmlb.vercel.app](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app) | A branch `preview/pink-dream` recebeu a correção SSR `e874244`, cujo deploy foi confirmado Ready |

O projeto utiliza variáveis de ambiente separadas para as URLs do aplicativo e credenciais restritas ao servidor. **Production e Preview compartilham temporariamente o mesmo Supabase DEV**, portanto os dados persistidos não são isolados entre ambientes.

A correção do fluxo de recuperação de senha está publicada no **Preview**, mas o teste real do link ainda não foi concluído. O endereço Production continua na versão anterior à correção. Em teste real anterior, o link de recuperação retornou ao login e novas tentativas foram bloqueadas pelo Supabase com `429 / over_email_send_rate_limit`; os testes automatizados não equivalem à validação do envio de e-mails.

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
| Production | Login, feed e sessão após F5 confirmados pelo autor; capturas específicas desse ambiente ainda não anexadas |
| Recuperação de senha | Correção SSR validada localmente com mocks; envio e link reais ainda exigem reteste |

O build foi executado em uma cópia isolada no Windows com `CIRCLE_NODE_TOTAL=2` e `UV_THREADPOOL_SIZE=1` somente no processo. Esse ajuste contornou uma falha `EPERM` relacionada a concorrência de criação de diretórios, sem mudanças permanentes no código da aplicação. [Histórico de testes](evidencias/E6-testes-locais.md).

## Documentação e rastreabilidade

- [Relatório técnico](relatorio.md) — arquitetura, persistência, segurança, IA e consultas.
- [Modelo relacional](diagrama-banco.md) — entidades, relacionamentos e integridade.
- [Consultas e laboratório SQL](sql/) — JOIN, agregação, índice e planos.
- [Índice de evidências](evidencias/README.md) — materiais E1–E6.
- [Matriz de requisitos acadêmicos](matriz-requisitos.md) — conferência complementar específica da avaliação.

**Pontos ainda a validar:** teste real da recuperação de senha na versão corrigida, publicação posterior dessa correção em Production e evidências próprias do domínio Production. Nenhum desses resultados é declarado concluído sem teste correspondente.
