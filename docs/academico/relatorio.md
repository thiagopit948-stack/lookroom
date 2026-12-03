# Relatório técnico — LookRoom

**Produto:** LookRoom · Plataforma social de moda gamer  
**Autor:** Thiago José Gomes  
**Versão:** `0.1.0`  
**Aplicação:** [lookroom-ten.vercel.app](https://lookroom-ten.vercel.app)  
**Código:** [GitHub — preview/pink-dream](https://github.com/thiagopit948-stack/lookroom/tree/preview/pink-dream)

## Visão geral

O LookRoom é uma plataforma social para pessoas que criam looks em jogos de moda e querem publicar, organizar e compartilhar essas produções. O foco está em dar continuidade às criações para além de uma partida: cada look pode ser acompanhado de imagens, descrição e hashtags, consultado no feed e encontrado por meio de perfis e recursos de descoberta.

A interface adota a identidade visual **Pink Dream**. O produto combina navegação social, persistência em banco relacional e um assistente de escrita com inteligência artificial. O uso da IA é complementar à criação humana: ela sugere conteúdo, mas a pessoa decide o que publicar.

Este documento apresenta a arquitetura, os fluxos implementados, os cuidados de segurança, o modelo de dados e os resultados de validação disponíveis.

## Problema e público

Jogadores de experiências de moda costumam registrar seus visuais em capturas de tela, mas esses registros ficam dispersos e não formam, por si só, um histórico pesquisável e compartilhável. O LookRoom reúne os looks em publicações com autoria, imagens e texto, permitindo consultar criações e encontrar referências por temas.

O público principal é formado por jogadores interessados em moda gamer, personalização de avatares e compartilhamento de ideias visuais, incluindo a comunidade de *Dress to Impress*, que serviu de inspiração para a proposta.

## Objetivos e escopo

O núcleo funcional do LookRoom é permitir que o usuário se autentique, publique um look com imagens e dados descritivos, consulte a publicação persistida e gerencie conteúdo próprio. A plataforma também oferece navegação por feed, perfil e descoberta, além de sugestões de legendas e hashtags com IA.

O desenvolvimento é incremental. Nem todos os recursos sociais e de personalização planejados estão disponíveis em todos os ambientes. Pagamentos com dinheiro real e anúncios recompensados estão desativados.

## Arquitetura e tecnologias

O frontend utiliza **Next.js 16**, **React 19**, **TypeScript** e **Tailwind CSS 4**. O Next.js também hospeda as rotas de API e ações executadas no servidor. O **Supabase** fornece autenticação, PostgreSQL e Storage; **Zod** valida entradas, **Sharp** processa imagens e **GroqCloud** atende às solicitações de sugestões por IA.

O fluxo geral separa três responsabilidades:

1. **Interface:** recebe a interação, apresenta prévias, mensagens e resultados.
2. **Servidor:** verifica sessão, valida entradas e executa operações protegidas.
3. **Persistência e serviços:** mantém registros relacionais e mídia privada no Supabase; consulta o provedor de IA quando solicitado.

Credenciais privadas permanecem no servidor. O navegador recebe somente variáveis explicitamente públicas, como URL e chave publicável do Supabase. As regras RLS do PostgreSQL e as verificações de titularidade complementam os controles aplicados nos handlers.

## Fluxo principal e persistência

| Operação | Implementação |
| --- | --- |
| **Criar** | Editor React → `POST /api/looks/publish` → validação e autenticação → recodificação de imagem → Storage privado → RPC `create_validated_look_post` |
| **Consultar** | Feed e perfil → verificação de sessão e visibilidade → consulta ao Supabase → cartão de publicação e mídia autorizada |
| **Atualizar** | Menu da publicação → `PATCH /api/looks/[postId]` → conferência de autoria → RPC `update_owned_look_post` |
| **Excluir** | Confirmação no menu → `DELETE /api/looks/[postId]` → conferência de autoria → RPC `delete_owned_look_post` e rotina de limpeza de mídia |

A publicação aceita de uma a quatro imagens. A interface permite revisar texto e hashtags antes de gravar. Alterações e exclusões exigem permissão sobre o conteúdo correspondente.

As operações são persistidas em banco de dados, não em uma lista temporária do navegador. No teste manual de 29/11/2026, uma publicação existente permaneceu visível no feed após F5 e após fechar e reabrir o navegador, conservando imagem, legenda, hashtags e duas curtidas. A sessão também permaneceu autenticada. [Capturas E2-07 a E2-09](evidencias/README.md#e2--teste-manual-de-persistência).

O conjunto [E2 — CRUD](evidencias/README.md#e2--crud-e-persistência) apresenta criação, leitura, edição e exclusão em interface publicada. Os arquivos SQL e testes de segurança complementam a demonstração visual.

### Wireframe retrospectivo

O registro abaixo descreve as estruturas de tela presentes no produto. É uma **representação retrospectiva**, não evidência de que esses esquemas tenham sido criados antes da implementação.

| Tela | Organização da experiência |
| --- | --- |
| Autenticação | Identidade visual → e-mail e senha → ação principal → alternativas de cadastro e recuperação |
| Editor | Seleção e prévia de imagens → legenda, descrição e hashtags → sugestão opcional por IA → publicação |
| Feed | Navegação e descoberta → cartões com autoria, mídia, texto e ações disponíveis |
| Perfil | Identificação do usuário → informações e galeria → acesso às publicações |

## Segurança e privacidade

O LookRoom adota processamento de imagens no servidor com Sharp, com recodificação e remoção de metadados no fluxo de publicação. A mídia fica em buckets privados, e a leitura é mediada por rotas com verificação de autorização.

No banco, a modelagem relacional utiliza chaves primárias, estrangeiras, restrições e políticas de acesso. Ações de modificação passam por handlers autenticados e por RPCs restritas ao servidor. Os controles de segurança são verificáveis no código e nos testes; isso não equivale a afirmar que o produto esteja livre de vulnerabilidades.

A recuperação de senha envolve um callback SSR com troca de código ou token por sessão. A correção foi validada com testes simulados de PKCE, `token_hash`, cookies e rotas protegidas. Posteriormente, o autor confirmou a redefinição de senha com um link real no Preview e informou que o mesmo fluxo passou a funcionar em Production. Limites temporários de envio do Supabase foram observados durante a investigação anterior.

## Modelo de dados

As tabelas centrais incluem `profiles`, `posts`, `post_images`, `tags` e `post_tags`. O vínculo de autoria entre `posts` e `profiles` e o vínculo entre `post_images` e `posts` são exemplos diretos de integridade referencial.

Hashtags são relacionadas às publicações por uma tabela associativa N:N. O sistema também possui estruturas para interações e proteção das contas, descritas no [modelo relacional](diagrama-banco.md) e nas [migrations versionadas](../../supabase/migrations/).

## IA integrada

O assistente de legenda recebe uma descrição escrita pelo usuário e solicita ao GroqCloud uma sugestão de texto e hashtags. O endpoint `POST /api/looks/caption-suggestion` faz validação de entrada e executa a chamada no servidor. O modelo padrão configurado é `openai/gpt-oss-120b`, podendo ser ajustado por variável de ambiente.

Em um teste publicado, a entrada foi “gotica com o gato”. A resposta gerou uma legenda iniciada por “Mistério em preto” e cinco hashtags, incluindo `#gothicstyle` e `#catvibes`. A sugestão foi aplicada ao editor e posteriormente publicada.

Esses registros demonstram uma integração real, e não uma resposta fixa simulada. A saída é **sugestiva e revisável**: o usuário mantém controle editorial. O serviço externo pode apresentar falhas, indisponibilidade ou limites de utilização. [Entrada e saída](evidencias/E5-01-sugestao-ia.png) · [Aplicação](evidencias/E5-02-sugestao-aplicada.png) · [Publicação](evidencias/E5-03-publicacao-com-ia.png).

## SQL e índice

Para analisar o acesso relacional aos dados, foi utilizado um laboratório reproduzível com **PostgreSQL embutido no PGlite**, migrations do projeto e uma massa sintética de **50.000 publicações**. Esse ambiente de teste é independente dos dados reais.

As consultas demonstradas incluem:

- **JOIN:** `posts`, `profiles` e `post_images`, relacionando a publicação, seu autor e a imagem de capa.
- **Agregação:** associação de hashtags a publicações, com contagem de looks e autores.
- **Paginação do feed:** filtragem de publicações visíveis e ordenação por `created_at DESC, id DESC`.

O índice parcial `posts_feed_cursor_idx` foi criado para apoiar esse padrão de consulta, restringindo as entradas a publicações não ocultadas pela moderação. Sua definição e as consultas estão versionadas no repositório. [Consultas SQL](sql/) · [Diagrama](diagrama-banco.md).

### Comparação do plano de execução

O experimento executou a mesma consulta e confirmou as **mesmas 12 linhas, na mesma ordem**, antes e depois da disponibilização do índice.

| Indicador | Antes | Depois |
| --- | --- | --- |
| Caminho observado | `posts_author_cursor_idx`, leitura de candidatos e ordenação | `posts_feed_cursor_idx`, leitura já ordenada |
| Custo estimado no `Limit` | `729.11..729.14` | `0.29..14.60` |
| Tempo observado | 0,456 ms | 0,078 ms |

Antes, o PostgreSQL leu candidatos, descartou 73 entradas ocultas, ordenou 648 linhas visíveis e retornou 12. Depois, o índice entregou diretamente a ordem exigida pelo `LIMIT`, com 12 verificações de visibilidade no heap.

Os tempos correspondem a **uma única execução com dados fictícios e condições de cache diferentes**; não devem ser interpretados como garantia de ganho em produção. Os arquivos de EXPLAIN preservam planos, custos e demais métricas. [Plano antes](evidencias/E4-explain-antes.txt) · [Plano depois](evidencias/E4-explain-depois.txt) · [Metadados](evidencias/E4-metadados.txt).

Para reproduzir o laboratório:

```powershell
node docs/academico/sql/laboratorio.mjs
```

O script utiliza dados sintéticos e grava os resultados em pasta temporária, sem executar operações no banco remoto de Production.

## Testes e validação

Na validação local mais recente da correção SSR de autenticação, foram relatados **186 testes aprovados em 19 arquivos**, além de TypeScript e ESLint sem erros. O build completo terminou com código `0` e concluiu **18/18 páginas** no pré-render em cópia isolada. No Windows, o processo de build utilizou `CIRCLE_NODE_TOTAL=2` e `UV_THREADPOOL_SIZE=1` para contornar a falha `EPERM` de criação concorrente de diretórios.

Os testes automatizados da recuperação utilizaram Supabase simulado. Em seguida, o autor confirmou manualmente que salvou uma nova senha com um link real no Preview e em Production. E7-01 registra a abertura da tela de redefinição no domínio de Production. [Captura E7-01](evidencias/production/E7-01-recuperacao-senha-production.png)

No domínio de Production, [lookroom-ten.vercel.app](https://lookroom-ten.vercel.app), o autor confirmou manualmente login com conta existente, leitura das publicações e manutenção da sessão após F5. A Vercel registrou o deployment Production `df58601` como **Ready**. E7-02 mostra uma publicação persistida no feed e E7-03 registra o feed após o F5 informado pelo autor. E7-04 e E7-05 mostram os formulários de criação de look e de cadastro abertos. [Validação de Production](evidencias/README.md#e7--validação-do-ambiente-production)

As [evidências E1–E7](evidencias/README.md) reúnem os testes de interface e os resultados SQL. O [registro de ambientes e implantação](entrega.md) distingue os testes do Preview dos registros de Production.

## Limitações e próximos cuidados

A aplicação continua em evolução, especialmente nos recursos sociais adicionais e nas integrações com serviços externos. O envio de e-mails permanece sujeito à política e aos limites do Supabase, embora a recuperação de senha já tenha sido confirmada manualmente no Preview e em Production.

Preview e Production utilizam temporariamente o mesmo banco Supabase DEV, compartilhando contas e publicações. Trata-se de uma configuração de demonstração, não de isolamento entre ambientes. A evolução para uso ampliado requer separar infraestruturas, revisar observabilidade e realizar novas verificações de segurança e operação.

## Documentação complementar

- [README e execução local](../../README.md)
- [Modelo relacional](diagrama-banco.md)
- [Código das consultas e laboratório](sql/)
- [Evidências de implementação e testes](evidencias/README.md)
- [Histórico de deployment e conferência](entrega.md)
- [Matriz acadêmica de requisitos](matriz-requisitos.md)
