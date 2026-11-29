# Evidências do Projeto Integrador

Data da verificação local **29/11/2026**. O relatório apresenta o contexto, a interpretação técnica e as limitações. [Relatório](../relatorio.md)

| Evidência | Estado | Arquivo ou captura necessária |
| --- | --- | --- |
| E1 · Projeto e histórico | Parcial | GitHub privado e histórico conferidos. Capturar a branch com a documentação publicada e os commits, e confirmar acesso docente. [Histórico local e remoto](E1-historico-local.txt) |
| E2 · Persistência | CRUD SQL no laboratório | Capturar publicação do look fictício, o mesmo look após F5 e o resultado da consulta no banco autorizado. [CRUD local](E2-CRUD-laboratorio.txt) |
| E3 · Integridade e SQL | Gerada no PGlite | O JOIN relacionou três tabelas e mostrou cinco looks com autoria e capa. A agregação encontrou seis looks de dois autores em `pinkdream` e três looks de um autor em `lacos`. [DER](../diagrama-banco.md) · [JOIN](E3-01-looks-com-autoria.txt) · [Agregação](E3-02-looks-por-hashtag.txt) |
| E4 · Índice e plano | Gerada no PGlite | A ordenação explícita desapareceu quando `posts_feed_cursor_idx` passou a fornecer a ordem, com as mesmas 12 linhas. [Antes](E4-explain-antes.txt) · [Depois](E4-explain-depois.txt) · [DDL e ambiente](E4-metadados.txt) |
| E5 · IA real | Captura pendente | Mostrar a entrada fictícia, a saída real do GroqCloud e a opção de aplicar ou ajustar no editor. |
| E6 · Produção e qualidade | Parcial | Produção retorna 404 e preview exige login. Testes locais registrados. [Verificações locais](E6-testes-locais.md) · [Vercel](../entrega.md#vercel) |

## E1 · Projeto e histórico

1. Abra a [branch de avaliação](https://github.com/thiagopit948-stack/lookroom/tree/preview/pink-dream) quando contiver o pacote acadêmico.
2. Capture e salve `E1-01-repositorio.png` com o nome da branch, README e pastas `src/`, `supabase/migrations/` e `docs/academico/`. Salve `E1-02-commits.png` com o histórico, datas e autores registrados.
3. Confirme o acesso com uma conta docente autorizada. Na legenda, indique o commit da entrega e atribua apenas as contribuições confirmadas.

## E2 · Persistência

1. Em um ambiente de demonstração autorizado para gravação, publique um look fictício identificado como “Look acadêmico E2” com uma imagem autorizada. Salve `E2-01-publicacao.png` e copie apenas o `postId` da resposta da requisição `POST /api/looks/publish`.
2. Recarregue o feed, reabra a aplicação e confirme que o mesmo look continua visível. Salve `E2-02-feed-apos-f5.png`.
3. Execute a consulta de leitura com o UUID obtido e salve `E2-03-consulta.png` com a linha do mesmo registro. Para comprovar a atualização, edite a publicação fictícia e capture a nova legenda.

```sql
-- Troque o valor de exemplo pelo UUID do look de demonstração.
SELECT p.id, a.username, p.caption, p.created_at, count(i.id) AS imagens
FROM public.posts AS p
JOIN public.profiles AS a ON a.id = p.author_id
LEFT JOIN public.post_images AS i ON i.post_id = p.id
WHERE p.id = '00000000-0000-4000-8000-000000000000'::uuid
GROUP BY p.id, a.username;
```

Legende a relação entre a requisição `POST /api/looks/publish`, o cartão depois de F5 e a linha em `posts`. Se for mostrar edição e exclusão, use apenas o próprio look fictício e faça a captura da persistência primeiro. A prova local confirma as RPCs e leituras SQL do laboratório. A captura do fluxo com interface está pendente.

## E3 e E4 · Integridade, SQL e índice

Use o DER, a consulta e a respectiva saída para explicar a FK de autoria e a FK de imagem. Para E4, apresente a definição do índice na mesma sequência dos planos antes/depois. Os arquivos de texto registram o resultado completo, incluindo custos, buffers, número de linhas e tempo. O relatório explica os motivos do índice e os limites do experimento.

Imagens renderizadas diretamente a partir das saídas registradas. [JOIN](E3-01-looks-com-autoria.png) · [Agregação](E3-02-looks-por-hashtag.png) · [Plano antes](E4-explain-antes.png) · [Plano depois](E4-explain-depois.png)

## E5 · IA real

1. No editor autenticado, use a descrição fictícia “Look para baile no jogo, com laços lilás e luvas de cetim” e clique em **Gerar com IA**.
2. Salve `E5-01-sugestao-real.png` com a descrição e a resposta retornada no editor. Se o provedor falhar, registre a falha como pendência de E5.
3. Identifique a data, o ambiente, a rota `POST /api/looks/caption-suggestion` e o GroqCloud na legenda. Explique que a saída pode ser revisada antes de publicar. Mantenha credenciais, cookies e cabeçalhos de autorização fora da captura.

## E6 · Produção e qualidade

1. Quando houver URL de produção funcional, abra em janela anônima. Salve `E6-01-producao-desktop.png` com a barra de endereços e a interface visível.
2. Repita na largura de 360 a 390 px e salve `E6-02-producao-mobile.png`. Verifique navegação por teclado e foco visível nas ações principais.
3. Capture um estado de validação, erro ou carregamento no mesmo endereço em `E6-03-estado-da-interface.png`. Registre URL, data, largura, ação e resultado observado.

Guarde as capturas em `docs/academico/evidencias/` e adicione à tabela o link de cada arquivo, acompanhado de legenda. Revise o enquadramento antes de publicar para que as evidências usem somente registros fictícios e dados de avaliação previstos.
