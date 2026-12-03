# LookRoom

**Moda gamer, criatividade e comunidade em um só lugar.**

O **LookRoom** é uma plataforma social voltada à moda em jogos, criada para que jogadores compartilhem looks, encontrem referências e construam um espaço em torno das próprias criações. Inspirado pela comunidade de *Dress to Impress*, o produto reúne publicações com imagens, legendas, hashtags, perfis e ferramentas de descoberta em uma experiência visual própria: **Pink Dream**.

**Autor:** Thiago José Gomes  
**Versão:** `0.1.0`  
**Aplicação:** [lookroom-ten.vercel.app](https://lookroom-ten.vercel.app)  
**Ambiente de desenvolvimento publicado:** [Preview — pink-dream](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app)

> O LookRoom está em desenvolvimento ativo. As funcionalidades descritas a seguir distinguem o que já está implementado dos recursos planejados. A implantação Production atual utiliza, temporariamente, o mesmo projeto Supabase DEV do Preview; os dois ambientes compartilham dados.

## O que você pode fazer

- **Criar e publicar looks:** enviar de uma a quatro imagens, adicionar legenda, descrição e hashtags.
- **Explorar publicações:** navegar pelo feed, consultar perfis e descobrir looks e temas.
- **Gerenciar suas criações:** editar texto e hashtags de publicações próprias ou excluí-las mediante confirmação.
- **Interagir com a comunidade:** visualizar curtidas e recursos de descoberta e relacionamento disponibilizados na interface.
- **Receber sugestões com IA:** informar uma descrição e gerar uma sugestão de legenda e hashtags via GroqCloud, com revisão antes da publicação.
- **Usar no computador ou celular:** interface responsiva com identidade visual Pink Dream.

A autenticação utiliza Supabase Auth. Os fluxos de cadastro, login e confirmação de e-mail foram testados. **A recuperação de senha foi validada manualmente no Preview e em Production:** após receber um novo e-mail, o usuário conseguiu concluir a redefinição da senha. A correção SSR/PKCE correspondente está publicada nos dois ambientes.

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Interface | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Backend | Route Handlers e Server Actions do Next.js, validação com Zod |
| Dados | Supabase PostgreSQL, Auth, Storage privado e políticas RLS |
| Mídia | Sharp para validação e recodificação de imagens no servidor |
| Inteligência artificial | GroqCloud; modelo configurável, com padrão `openai/gpt-oss-120b` |
| Qualidade | Vitest, Playwright, ESLint e TypeScript |
| Hospedagem | Vercel, com ambientes Preview e Production |

## Como funciona

1. O usuário cria uma conta ou faz login e completa o perfil, quando necessário.
2. No editor, escolhe as imagens, escreve sua descrição e organiza as hashtags.
3. Opcionalmente, solicita uma sugestão de legenda por IA e decide se deseja aplicá-la.
4. A aplicação valida os dados no servidor, processa a mídia e registra a publicação no Supabase.
5. O look aparece no feed e no perfil conforme as regras de acesso; o autor pode editar ou excluir a própria publicação.

As informações persistem em banco relacional. O carregamento das imagens passa por rotas com verificação de acesso, e operações de escrita são protegidas por autenticação, checagens de titularidade e regras do banco.

### Arquitetura resumida

```text
Navegador (React / Next.js)
        |
        v
Next.js (páginas, Server Actions e Route Handlers)
        |                         |
        v                         v
Supabase Auth / PostgreSQL    GroqCloud (sugestões)
        |
        v
Supabase Storage privado
```

O modelo de dados e os relacionamentos estão descritos em [docs/academico/diagrama-banco.md](docs/academico/diagrama-banco.md). As migrations ficam em [supabase/migrations](supabase/migrations/).

## Executar localmente

**Requisitos:** Node.js 24, npm e um projeto Supabase configurado com Auth, PostgreSQL e Storage.

1. Obtenha o código da branch `preview/pink-dream` e instale as dependências:

   ```powershell
   npm.cmd ci
   ```

2. Copie [`.env.example`](.env.example) para `.env.local` e configure as credenciais do **seu ambiente de desenvolvimento**. Remova a linha `NODE_ENV` do arquivo copiado, se presente. Nunca coloque credenciais reais no Git.
3. Prepare um **projeto Supabase descartável** para desenvolvimento. Revise e aplique as [migrations](supabase/migrations/) na ordem dos nomes, confirmando o destino antes de executar. Configure as URLs permitidas no Supabase Auth de acordo com a URL da aplicação.
4. Inicie:

   ```powershell
   npm.cmd run dev
   ```

5. Acesse [http://localhost:3000](http://localhost:3000). Para testar a publicação, utilize uma conta de teste e imagens cujo uso seja autorizado.

### Variáveis de ambiente

| Variável | Finalidade |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | URL base da instalação; deve ser diferente entre Preview e Production |
| `NEXT_PUBLIC_DEFAULT_LOCALE` | Idioma padrão (`pt-BR`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Endpoint do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Chave publicável usada pelo cliente |
| `SUPABASE_SECRET_KEY` | Credencial privada, exclusivamente do servidor |
| `GROQ_API_KEY` | Credencial privada do assistente de legendas |
| `GROQ_MODEL` | Modelo de IA, opcional |
| `FEATURE_REAL_MONEY_PAYMENTS_ENABLED` | Flag de pagamentos reais; manter `false` |
| `FEATURE_REWARDED_ADS_ENABLED` | Flag de anúncios recompensados; manter `false` |

Os ambientes de hospedagem e as URLs de callback devem ser configurados nos respectivos serviços. As variáveis secretas **não** devem ser incluídas no repositório.

## Qualidade e testes

Na validação local mais recente da correção de recuperação de senha, foram relatados:

- **186 testes Vitest aprovados em 19 arquivos**.
- **TypeScript e ESLint aprovados**.
- **Build concluído**, com pré-render de **18/18 páginas**, em uma cópia isolada no Windows. Para contornar uma falha `EPERM` de criação concorrente de diretórios, a execução utilizou `CIRCLE_NODE_TOTAL=2` e `UV_THREADPOOL_SIZE=1` apenas no processo de build.

Comandos usuais:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

Além dos testes automatizados, foram confirmados manualmente login, feed, sessão preservada após F5 e recuperação de senha no ambiente Production. A validação da recuperação foi relatada pelo autor após testar o fluxo real; não há captura específica desse teste anexada ao repositório.

## Estado atual e evolução

O núcleo de autenticação, publicação, consulta e gerenciamento de looks está implementado. A experiência já inclui integração real com o GroqCloud, com evidências de sugestão aplicada a uma publicação. Recursos sociais, personalização e moderação continuam em evolução; sua disponibilidade pode variar entre telas e ambientes. Pagamentos reais e anúncios recompensados estão desativados.

## Documentação

- [Relatório técnico do LookRoom](docs/academico/relatorio.md) — produto, arquitetura, persistência, segurança, IA e resultados.
- [Modelo relacional](docs/academico/diagrama-banco.md) — entidades e relacionamentos.
- [Consultas SQL e laboratório](docs/academico/sql/) — JOIN, agregação, índice e EXPLAIN.
- [Evidências e resultados de testes](docs/academico/evidencias/README.md) — capturas E1–E6 e registros de execução.
- [Registro de entrega e ambientes](docs/academico/entrega.md) — histórico verificável de publicação e validação.
- [Matriz de requisitos acadêmicos](docs/academico/matriz-requisitos.md) — anexo de conferência específico da avaliação.

O projeto é desenvolvido por **Thiago José Gomes**. A documentação acadêmica complementa o registro técnico do produto; não define seu propósito nem limita sua evolução.
