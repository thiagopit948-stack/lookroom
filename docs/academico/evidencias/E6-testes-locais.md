# Verificações de qualidade locais

Execuções em 29/11/2026 na branch `preview/pink-dream`, HEAD local `ad2bf43`, Node `24.22.0`. A validação local usou placeholders de Supabase no build e nenhuma chave Groq válida.

| Comando | Fase 3.13 | Observação |
| --- | --- | --- |
| `npm test` | 16 arquivos e 131 testes passaram | Vitest unitário e segurança SQL com PGlite |
| `npm run lint` | Passou | ESLint |
| `npm run typecheck` | Passou | Geração dos tipos de rotas e TypeScript |
| `npm run build` | Compilação e TypeScript passaram. O pré-render parou com `EPERM` ao criar diretório em `.next` | A falha de permissão também ocorreu em cópia descartável. Na Fase 3.12, o build completo processou 17 entradas estáticas com Next.js 16.4.6 e Webpack |
| `node docs/academico/sql/laboratorio.mjs` | Passou | Oito migrations, CRUD das RPCs, JOIN, agregação e dois planos. Seis saídas regeneradas em pasta temporária. Evidências originais preservadas |
| `npm run test:e2e` | Sem execução de cenários nesta fase | Na Fase 3.12, o Chrome do Playwright abriu em teste isolado, mas o preparo do servidor expirou. Uma requisição direta ao endereço local retornou `EACCES` |

O Vercel retornou `404 DEPLOYMENT_NOT_FOUND` no domínio de produção e redirecionou o preview para login. A responsividade publicada, as capturas de persistência pelo navegador e a IA real seguem pendentes. [URLs verificadas](../entrega.md#vercel)
