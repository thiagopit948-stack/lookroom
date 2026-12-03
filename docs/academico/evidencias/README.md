# Evidências técnicas e registros de validação — LookRoom

Este índice reúne capturas de interface, resultados do laboratório SQL e registros de testes do LookRoom. As categorias E1–E7 organizam a comprovação acadêmica e os registros técnicos do produto.

As capturas do Preview foram feitas em **29/11/2026**; E3 e E4 correspondem a um laboratório PostgreSQL/PGlite com dados fictícios. As imagens de Preview não devem ser apresentadas como capturas de Production. [Relatório técnico](../relatorio.md) · [Production](https://lookroom-ten.vercel.app) · [Preview](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app)

| Evidência | Estado | Comprovação |
| --- | --- | --- |
| E1 · Projeto e histórico | Capturas adicionadas | Branch de avaliação, histórico e commit acadêmico documentados. O histórico comprova a existência dos commits; permissões de acesso ao repositório são geridas separadamente. [Capturas](#e1--projeto-e-histórico) |
| E2 · CRUD e persistência | Demonstrados | CRUD capturado e teste manual após F5 e reabertura do navegador. [CRUD](#e2--crud-e-persistência) · [Teste de persistência](#e2--teste-manual-de-persistência) |
| E3 · Integridade e SQL | Gerada no PGlite | O JOIN relacionou três tabelas e mostrou cinco looks com autoria e capa. A agregação encontrou seis looks de dois autores em `pinkdream` e três looks de um autor em `lacos`. [DER](../diagrama-banco.md) · [JOIN](E3-01-looks-com-autoria.txt) · [Agregação](E3-02-looks-por-hashtag.txt) |
| E4 · Índice e plano | Gerada no PGlite | A ordenação explícita desapareceu quando `posts_feed_cursor_idx` passou a fornecer a ordem, com as mesmas 12 linhas. [Antes](E4-explain-antes.txt) · [Depois](E4-explain-depois.txt) · [DDL e ambiente](E4-metadados.txt) |
| E5 · IA real | Demonstrada no Preview | Entrada, resposta do GroqCloud, aplicação e resultado publicado. [Capturas](#e5--ia-real) |
| E6 · Preview público e mobile | Demonstrada no Preview | Responsividade em celular capturada. Acesso sem login do Vercel informado pelo autor. [Capturas](#e6--preview-público-e-mobile) |
| E7 · Validação do ambiente Production | Capturas e teste manual | Telas de redefinição, feed, editor e cadastro no domínio oficial. Persistência após F5 e redefinição de senha confirmadas pelo autor. [Capturas](#e7--validação-do-ambiente-production) |

## E1 · Projeto e histórico

| Arquivo | O que a captura comprova |
| --- | --- |
| [E1-01 · Branch e repositório](E1-01-branch-repositorio.png) | A visão do repositório no GitHub mostra a branch `preview/pink-dream`, o README e o diretório `docs/academico/`. |
| [E1-02 · Histórico de commits](E1-02-historico-commits.png) | O histórico mostra mensagens de commits e registros em datas diferentes, incluindo a atualização acadêmica e a revisão de autenticação. |
| [E1-03 · Commit acadêmico](E1-03-commit-academico.png) | A página de `7b122d5` identifica o commit de consolidação das evidências e os 16 arquivos alterados naquela publicação. |

O acesso ao repositório privado é concedido pelo proprietário aos colaboradores ou avaliadores autorizados. [Branch de referência](https://github.com/thiagopit948-stack/lookroom/tree/preview/pink-dream) · [Registro histórico](E1-historico-local.txt)

## E2 · CRUD e persistência

| Arquivo | Resultado registrado |
| --- | --- |
| [E2-01 · Criação no editor](E2-01-criacao-editor.png) | Imagem, legenda, descrição e hashtags preenchidas antes da publicação. |
| [E2-02 · Publicação no feed](E2-02-publicacao-feed.png) | Look de teste publicado, com imagem, texto e hashtags visíveis. |
| [E2-03 · Formulário de edição](E2-03-edicao-formulario.png) | Descrição modificada no formulário antes de salvar. |
| [E2-04 · Edição salva](E2-04-edicao-salva.png) | Mensagem de sucesso e descrição atualizada no cartão. |
| [E2-05 · Confirmação de exclusão](E2-05-confirmacao-exclusao.png) | Diálogo de confirmação para o look de teste. |
| [E2-06 · Galeria após exclusão](E2-06-galeria-apos-exclusao.png) | Galeria do perfil com zero publicações após a exclusão, conforme o teste manual relatado. |

O autor relatou a conclusão do cadastro e da confirmação de e-mail. O CRUD por SQL permanece disponível como evidência do laboratório isolado. [CRUD SQL](E2-CRUD-laboratorio.txt)

### E2 · Teste manual de persistência

O teste de 29/11/2026 verificou a leitura de uma publicação existente no Preview. O autor confirmou que a publicação continuou visível após F5 e após fechar e reabrir o navegador.

| Horário informado | Captura | Observação |
| --- | --- | --- |
| 18:12:10 | [E2-07 · Feed antes do fechamento](E2-07-persistencia-antes.png) | A publicação de Evangeline Fox estava visível em `/feed`. |
| 18:12:25 | [E2-08 · Área de trabalho](E2-08-navegador-fechado.png) | Área de trabalho sem janela visível do navegador, registrada após o fechamento relatado. |
| 18:13:00 | [E2-09 · Feed após a reabertura](E2-09-persistencia-apos-reabertura.png) | A mesma publicação estava disponível em `/feed`, com imagem, legenda, hashtags e duas curtidas. A conta continuava autenticada. |

Os horários exatos vêm do relato do teste. O relógio visível em E2-09 exibe 18:12. A captura da área de trabalho registra o estado visível da interface. O encerramento de processos em segundo plano ficou fora do teste.

## E3 e E4 · Integridade, SQL e índice

Use o DER, a consulta e a respectiva saída para explicar a FK de autoria e a FK de imagem. Para E4, apresente a definição do índice na mesma sequência dos planos antes/depois. Os arquivos de texto registram o resultado completo, incluindo custos, buffers, número de linhas e tempo. O relatório explica os motivos do índice e os limites do experimento.

Imagens renderizadas diretamente a partir das saídas registradas. [JOIN](E3-01-looks-com-autoria.png) · [Agregação](E3-02-looks-por-hashtag.png) · [Plano antes](E4-explain-antes.png) · [Plano depois](E4-explain-depois.png)

## E5 · IA real

| Arquivo | Resultado registrado |
| --- | --- |
| [E5-01 · Sugestão de IA](E5-01-sugestao-ia.png) | Descrição “gotica com o gato” e resposta real com legenda e cinco hashtags, prontas para revisão. |
| [E5-02 · Sugestão aplicada](E5-02-sugestao-aplicada.png) | Legenda e hashtags preenchidas no editor após aplicar a sugestão. |
| [E5-03 · Publicação com IA](E5-03-publicacao-com-ia.png) | Sugestão aplicada visível no cartão publicado no feed. |

A interface orienta a revisar a resposta do GroqCloud antes de publicar. As evidências E5-02 e E5-03 documentam etapas relacionadas ao mesmo fluxo de criação apresentado em E2-01 e E2-02, mas os arquivos de imagem correspondentes são distintos; não devem ser descritos como capturas idênticas.

## E6 · Preview público e mobile

| Arquivo | Resultado registrado |
| --- | --- |
| [E6-01 · Feed mobile](E6-01-feed-mobile-principal.jpg) | Navegação, busca, abas e cartão de look no navegador móvel. |
| [E6-02 · Publicação no celular](E6-02-post-mobile-completo.jpg) | Mídia, navegação do carrossel, legenda, hashtags e indicador de curtidas. |

O autor confirmou que o endereço abriu sem autenticação do Vercel. As imagens mostram o feed em celular com sessão do LookRoom. O ambiente documentado é um Preview da branch de avaliação. [Preview público](https://lookroom-git-preview-pink-dream-tjmlb.vercel.app) · [Testes locais](E6-testes-locais.md) · [Distinção de ambientes](../entrega.md#vercel)

## E7 — Validação do ambiente Production

O domínio `lookroom-ten.vercel.app` está visível nas cinco capturas. [Abrir Production](https://lookroom-ten.vercel.app)

| Captura | O que está documentado |
| --- | --- |
| [E7-01 · Redefinir senha](production/E7-01-recuperacao-senha-production.png) | A tela `/atualizar-senha` foi aberta em Production, com os campos de nova senha e confirmação. |
| [E7-02 · Feed](production/E7-02-feed-production.png) | A rota `/feed` exibe uma publicação existente, com imagem, legenda, hashtags e contagem de curtidas. |
| [E7-03 · Feed após F5](production/E7-03-persistencia-f5-production.png) | A rota `/feed` continuou acessível após o F5 relatado pelo autor, com a mesma publicação visível. |
| [E7-04 · Criar look](production/E7-04-criar-look-production.png) | A rota `/looks/novo` exibe o editor, com seleção de imagens e campos de legenda, descrição e hashtags. |
| [E7-05 · Criar conta](production/E7-05-criar-conta-production.png) | A rota `/criar-conta` exibe o formulário de cadastro, incluindo e-mail, senha, data de nascimento e aceite dos termos. |

As capturas dos formulários registram sua abertura. Publicação de um novo look, conclusão de cadastro e salvamento de senha ficaram fora desses registros visuais.

**Teste manual de recuperação.** Thiago José Gomes confirmou que conseguiu redefinir e salvar uma nova senha com um link real no Preview e em Production. [Registro do teste](../entrega.md#vercel)
