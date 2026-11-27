# Garagem PE — evidências de testes

Integrantes: Gabriel Santos e Hirla de Andrade.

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

