# Relatório técnico do Projeto Integrador

**LookRoom · Desenvolvimento Web para IA + Banco de Dados · Entrega em 04/12/2026**

O README da branch remota identifica Thiago José Gomes como autor. A composição da equipe ou autorização de entrega individual ainda precisa de confirmação docente. [Edital do Projeto Integrador](https://chatgpt.com/library?file_id=libfile_f04eb28a7e048191850f6ea9be047129&account_id=personal)

## Problema e público

O LookRoom ajuda jogadores de moda a organizar e compartilhar looks que de outra forma ficariam dispersos em capturas de tela. A publicação reúne uma a quatro imagens, texto descritivo e hashtags. A comunidade consulta o feed e encontra referências por perfis e temas.

## Fluxo principal e persistência

| Operação | Fluxo a demonstrar |
| --- | --- |
| Criar | Editor React → `POST /api/looks/publish` → validação do usuário e dos dados → recodificação das imagens → Storage privado → `create_validated_look_post` |
| Ler | Recarregar o feed ou perfil → leitura no servidor com a sessão do usuário → Supabase → cartão do look e imagens autorizadas |
| Atualizar | Menu da publicação → `PATCH /api/looks/[postId]` → verificação de titularidade → `update_owned_look_post` |
| Excluir | Menu e confirmação → `DELETE /api/looks/[postId]` → verificação de titularidade → `delete_owned_look_post` e limpeza da mídia |

As chamadas RPC recebem argumentos tipados. Os handlers verificam origem e sessão nas mutações e as políticas RLS condicionam leituras de acordo com visibilidade e estado da conta. A edição e a exclusão verificam titularidade e moderação antes de chamar a RPC protegida. [Diagrama e integridade](diagrama-banco.md)

### Wireframe retrospectivo

| Tela | Estrutura e fluxo |
| --- | --- |
| Entrada | Identificação do LookRoom → e-mail e senha → ação de entrar → alternativa para criar conta |
| Editor | Prévia das imagens → descrição e legenda → sugestões de IA e hashtags → botão Publicar |
| Feed | Navegação e ação Criar look → cartões com autor, mídia e legenda → menu de edição/exclusão no próprio look |
| Perfil | Cabeçalho do perfil → galeria → abrir publicação |

## IA integrada

Uma descrição como “Look fictício para baile no jogo, com laços lilás e luvas de cetim” serve como entrada de verificação. A interface envia o contexto a `POST /api/looks/caption-suggestion`. O servidor valida a entrada, aplica um limite por conta e por processo e chama o modelo no GroqCloud. A sugestão retorna ao editor para revisão e entra no look quando o usuário aplica a sugestão e publica. O código e os testes com provedor simulado foram verificados. A confirmação da inferência publicada permanece em E5.

## SQL e índice

O laboratório usa as oito migrations do projeto e um seed de 50.000 posts sintéticos. O JOIN relaciona `posts`, `profiles` e `post_images` e mostra autoria e capa dos looks elegíveis. A agregação usa a relação N:N de hashtags para contar looks e autores na janela demonstrada. [Consultas SQL](sql/) · [Resultados e planos](evidencias/README.md)

O índice parcial `posts_feed_cursor_idx`, definido na migration `20261118041500`, ordena por `created_at DESC, id DESC` e inclui posts com `is_hidden_by_moderation = false`. A consulta de laboratório reproduz o filtro e a ordenação da leitura do feed. A autorização da audiência é coberta pelo aplicativo e pelos testes de RLS locais. Para reproduzir o experimento, execute `node docs/academico/sql/laboratorio.mjs` no diretório do projeto. O comando grava as novas saídas em uma pasta temporária por padrão.

O script usa PostgreSQL embutido no PGlite com contratos mínimos de Auth e Storage. A comparação usa a mesma consulta, dados e índices concorrentes em ambas as fases. O índice é removido e recriado pelo DDL do catálogo dentro de uma transação do banco descartável. São verificadas as mesmas 12 linhas e a mesma ordem, sem forçar o planejador a escolher um tipo de scan.

Antes, o PostgreSQL usou `posts_author_cursor_idx` para localizar candidatos, leu as linhas do heap, descartou 73 entradas ocultas, ordenou 648 linhas visíveis e retornou 12. Depois, `posts_feed_cursor_idx` entregou as 12 linhas em ordem diretamente ao `LIMIT`, com 12 visitas ao heap para checar visibilidade transacional. O custo estimado no nó `Limit` passou de `729.11..729.14` para `0.29..14.60`. Os tempos registrados de 0,456 ms e 0,078 ms são de uma única execução com dados sintéticos e estados de cache diferentes. [Antes](evidencias/E4-explain-antes.txt) · [Depois](evidencias/E4-explain-depois.txt)

## Situação da submissão

O aluno informou que não fará apresentação oral. O critério correspondente continua pendente até haver confirmação docente de dispensa ou de formato substitutivo. Os demais critérios do edital continuam aplicáveis. [Matriz do edital](matriz-requisitos.md) · [Evidências E1–E6](evidencias/README.md)

O repositório de avaliação está privado. Na verificação em 29/11/2026, o domínio de produção exibiu `404 DEPLOYMENT_NOT_FOUND` e o preview redirecionou para login do Vercel. O pacote inclui os resultados locais E3 e E4 e o roteiro de captura das demais evidências. [Conferência de publicação](entrega.md)
