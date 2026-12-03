# Relatório técnico do Projeto Integrador

**LookRoom · Desenvolvimento Web para IA + Banco de Dados · Entrega em 04/12/2026**

O README da branch remota identifica Thiago José Gomes como autor. A composição da equipe ou autorização de entrega individual ainda precisa de confirmação docente. [Edital do Projeto Integrador](https://chatgpt.com/library?file_id=libfile_f04eb28a7e048191850f6ea9be047129&account_id=personal)

## Problema e público

O LookRoom ajuda jogadores de moda a organizar e compartilhar looks que de outra forma ficariam dispersos em capturas de tela. A publicação reúne uma a quatro imagens, texto descritivo e hashtags. A comunidade consulta o feed e encontra referências por perfis e temas.

## Fluxo principal e persistência

| Operação | Fluxo demonstrado no Preview |
| --- | --- |
| Criar | Editor React → `POST /api/looks/publish` → validação do usuário e dos dados → recodificação das imagens → Storage privado → `create_validated_look_post` |
| Ler | Recarregar o feed ou perfil → leitura no servidor com a sessão do usuário → Supabase → cartão do look e imagens autorizadas |
| Atualizar | Menu da publicação → `PATCH /api/looks/[postId]` → verificação de titularidade → `update_owned_look_post` |
| Excluir | Menu e confirmação → `DELETE /api/looks/[postId]` → verificação de titularidade → `delete_owned_look_post` e limpeza da mídia |

As chamadas RPC recebem argumentos tipados. Os handlers verificam origem e sessão nas mutações e as políticas RLS condicionam leituras de acordo com visibilidade e estado da conta. A edição e a exclusão verificam titularidade e moderação antes de chamar a RPC protegida. O autor confirmou o cadastro e a confirmação de e-mail. E2 documenta o CRUD pela interface, incluindo a confirmação de edição e a galeria vazia após a exclusão do look de teste. [Diagrama e integridade](diagrama-banco.md) · [Capturas do CRUD](evidencias/README.md#e2--crud-e-persistência)

No teste manual de persistência em 29/11/2026, a publicação de Evangeline Fox continuou em `/feed` após F5 e após reabrir o navegador. A imagem, a legenda, as hashtags e as duas curtidas permaneceram visíveis, e a conta continuou autenticada. As capturas registram o feed antes e depois e a área de trabalho entre as duas etapas. [Teste de persistência](evidencias/README.md#e2--teste-manual-de-persistência)

### Wireframe retrospectivo

| Tela | Estrutura e fluxo |
| --- | --- |
| Entrada | Identificação do LookRoom → e-mail e senha → ação de entrar → alternativa para criar conta |
| Editor | Prévia das imagens → descrição e legenda → sugestões de IA e hashtags → botão Publicar |
| Feed | Navegação e ação Criar look → cartões com autor, mídia e legenda → menu de edição/exclusão no próprio look |
| Perfil | Cabeçalho do perfil → galeria → abrir publicação |

## IA integrada

No teste publicado, a descrição digitada foi “gotica com o gato”. A interface envia esse contexto a `POST /api/looks/caption-suggestion`. O servidor valida a entrada, aplica um limite por conta e por processo e chama o modelo no GroqCloud. A resposta do teste incluiu uma legenda iniciada por “Mistério em preto” e cinco hashtags, entre elas `#gothicstyle` e `#catvibes`. O autor aplicou a sugestão no editor e publicou o look. A sugestão é revisável antes da publicação. [Entrada e resposta](evidencias/E5-01-sugestao-ia.png) · [Sugestão aplicada](evidencias/E5-02-sugestao-aplicada.png) · [Publicação](evidencias/E5-03-publicacao-com-ia.png)

## SQL e índice

O laboratório usa as oito migrations do projeto e um seed de 50.000 posts sintéticos. O JOIN relaciona `posts`, `profiles` e `post_images` e mostra autoria e capa dos looks elegíveis. A agregação usa a relação N:N de hashtags para contar looks e autores na janela demonstrada. [Consultas SQL](sql/) · [Resultados e planos](evidencias/README.md)

O índice parcial `posts_feed_cursor_idx`, definido na migration `20261118041500`, ordena por `created_at DESC, id DESC` e inclui posts com `is_hidden_by_moderation = false`. A consulta de laboratório reproduz o filtro e a ordenação da leitura do feed. A autorização da audiência é coberta pelo aplicativo e pelos testes de RLS locais. Para reproduzir o experimento, execute `node docs/academico/sql/laboratorio.mjs` no diretório do projeto. O comando grava as novas saídas em uma pasta temporária por padrão.

O script usa PostgreSQL embutido no PGlite com contratos mínimos de Auth e Storage. A comparação usa a mesma consulta, dados e índices concorrentes em ambas as fases. O índice é removido e recriado pelo DDL do catálogo dentro de uma transação do banco descartável. São verificadas as mesmas 12 linhas e a mesma ordem, sem forçar o planejador a escolher um tipo de scan.

Antes, o PostgreSQL usou `posts_author_cursor_idx` para localizar candidatos, leu as linhas do heap, descartou 73 entradas ocultas, ordenou 648 linhas visíveis e retornou 12. Depois, `posts_feed_cursor_idx` entregou as 12 linhas em ordem diretamente ao `LIMIT`, com 12 visitas ao heap para checar visibilidade transacional. O custo estimado no nó `Limit` passou de `729.11..729.14` para `0.29..14.60`. Os tempos registrados de 0,456 ms e 0,078 ms são de uma única execução com dados sintéticos e estados de cache diferentes. [Antes](evidencias/E4-explain-antes.txt) · [Depois](evidencias/E4-explain-depois.txt)

## Situação da submissão

O autor verificou em 29/11/2026 o Preview público em navegador sem autenticação do Vercel. As imagens E6 mostram o feed no celular. Em 02/12/2026, um deployment de Production do commit `80f9976` ficou Ready no domínio `https://lookroom-ten.vercel.app`. O autor confirmou manualmente login com conta existente, feed, leitura das publicações e persistência da autenticação após F5. O teste de recuperação de senha não passou: o link abriu o login e novas solicitações receberam `429` por limite de e-mail no Supabase; a mensagem de erro foi corrigida posteriormente no código, mas o fluxo completo exige novo teste. A comprovação específica em captura de Production ainda não foi anexada. [Preview público](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app) · [Evidências de mobile](evidencias/README.md#e6--preview-público-e-mobile)

O repositório de avaliação é privado. O acesso do docente e a identificação das contribuições da equipe ainda precisam de confirmação. [Conferência da entrega](entrega.md) · [Matriz do edital](matriz-requisitos.md)
