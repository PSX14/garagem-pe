# Garagem PE — evidências de testes

Integrantes: Gabriel Santos e Hirla de Andrade.

## Atualização da revisão em rascunho

A revisão [#3](https://github.com/PSX14/garagem-pe/pull/3), incluindo o código do commit `58a659d`, foi verificada em cópia limpa. Ela ainda não foi integrada à branch principal.

| Verificação | Resultado | Evidência e limite |
| --- | --- | --- |
| Instalação, estrutura, TypeScript e lint | Aprovados | `npm ci`, `npm run check`, `npm run typecheck` e `npm run lint` terminaram com sucesso na cópia isolada. |
| Testes automatizados | Aprovados | 220 testes em 17 suítes; incluem persistência, separação por conta, proteção contra conflitos e edição de vaga com seleção de fotos simulada. |
| Compatibilidade e Expo Doctor | Aprovados | `expo install --check` e Expo Doctor 20/20 na cópia isolada. |
| Exportação Android | Aprovada | Bundle gerado; não é APK e não comprova funcionamento no telefone. |
| Abertura, login e reserva no Expo Go | Relato do usuário em revisão anterior | O aplicativo abriu, o usuário entrou, encontrou vagas após limpar filtros e confirmou que a reserva permaneceu após reabrir. Essa sessão antecede o último ajuste de recuperação de conta. |
| Proprietário, três fotos e reinício na revisão atual | Pendente | Executar no telefone e registrar o resultado. |
| Sincronização por API com duas sessões | Pendente | A comparação de revisão foi testada em SQL com RLS e transação revertida; falta observar o comportamento pela API e nos aparelhos. |
| Acesso remoto sem login | Aprovado | Consulta à tabela `app_states` com a chave pública e sem sessão foi recusada com erro de permissão. As sete tabelas públicas têm RLS habilitado; isso não verifica todas as políticas nem substitui o teste entre contas. |
| Privacidade de vagas na tabela remota | Aprovado em transação SQL revertida | Uma vaga fictícia temporária ficou visível para o proprietário e não para outra identidade autenticada. A política foi restringida ao proprietário; o aplicativo atual não usa essa tabela para montar o catálogo. A transação foi revertida e não deixou a vaga de teste no banco. |
| Comparação visual e capturas atuais | Pendente | As capturas de setembro são históricas e não comprovam a aparência atual. |

Em 29/11/2026, uma nova sessão da revisão foi disponibilizada no Expo Go. A resposta de abertura e os testes manuais ainda precisam ser registrados.

Resultados da execução de 27/11/2026 sobre uma cópia isolada dos arquivos locais. Estes resultados não substituem uma demonstração da versão publicada no telefone.

| Verificação | Resultado | Observação |
| --- | --- | --- |
| Instalação pelo lockfile | Aprovada | `npm ci` em cópia isolada; na pasta principal ocorreu erro de permissão EPERM. |
| TypeScript | Aprovado | `npm run typecheck`. |
| Lint | Aprovado | `npm run lint`, sem avisos. |
| Testes automatizados | Aprovados | 171 testes em 12 suítes. A configuração da cópia foi ajustada para permitir executar testes dentro da pasta `work`. |
| Bundle Android | Aprovado | `expo export --platform android`; bundle não é um APK instalável. |
| Expo Doctor | Parcial | 18/20; consultas online falharam, incluindo DNS para `exp.host`. |
| Login e reserva no celular | Relato anterior | O usuário informou que conseguiu entrar e fazer uma reserva; a revisão atual precisa ser repetida. |
| Persistência após reinício e fluxo proprietário | Pendente | Repetir na versão atual do Expo Go e registrar o resultado. |
| Capturas atuais e comparação com mockups | Pendente | As capturas de setembro são históricas. |

O cadastro e login usam Supabase. O aplicativo mantém estado local e tenta salvar uma cópia por conta; não há catálogo compartilhado entre contas, nem sincronização de fotos ou resolução de conflitos entre aparelhos. Valores e pagamentos são simulados.
