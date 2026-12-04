# Gerar o APK do Garagem PE

O perfil `preview` em `eas.json` gera um APK de instalação direta, com o aplicativo e seus recursos incluídos. Depois de instalado, ele funciona sem Expo Go ou Metro. Cadastro e login usam Supabase e precisam de conexão; pagamentos permanecem simulados.

## No PowerShell

Execute na pasta do projeto, um comando por vez. Use `npm.cmd` e `npx.cmd` para evitar o bloqueio de scripts `.ps1` encontrado neste Windows.

```powershell
cd "C:\caminho\para\a\pasta\garagem-pe"
npm.cmd ci
npx.cmd eas-cli@latest login
```

Entre com sua conta Expo no próprio terminal. Se ainda não tem conta, crie uma em [expo.dev/signup](https://expo.dev/signup). O EAS Build aceita contas do plano gratuito, sujeito aos limites e à fila do serviço.

Configure o arquivo `.env` com a URL e a chave pública do Supabase usando `.env.example` como modelo. Esse arquivo pode ser enviado ao serviço de build conforme as regras de `.easignore`: coloque nele **somente** valores públicos (`EXPO_PUBLIC_`), nunca senhas ou chaves secretas. Na mesma janela, inicie a compilação:

```powershell
npx.cmd eas-cli@latest build --platform android --profile preview
```

Na primeira execução:

1. Se o CLI pedir autorização para instalar `eas-cli`, responda `y`.
2. Confirme a criação/vinculação do projeto Garagem PE na sua conta Expo. O CLI registra o identificador do projeto na configuração local.
3. Se perguntar sobre gerar uma nova chave Android, escolha `Generate new keystore`/`Yes`. Essa chave assina o APK e fica gerenciada pelo EAS.
4. Aguarde o resultado no terminal ou acompanhe o link da compilação. Quando terminar com sucesso, abra o link de download do APK no Android.
5. Instale o arquivo e, se o Android solicitar, permita a instalação por esse navegador ou gerenciador de arquivos. Abra o ícone **Garagem PE**.

O EAS envia os fontes necessários ao serviço para compilar. `.easignore` exclui caches, temporários, capturas, relatórios, bundles anteriores e arquivos locais de assinatura do envio. Não há publicação na Play Store neste procedimento.

## Particularidades desta versão

- O perfil APK define `EXPO_PUBLIC_MAP_MODE=local`. Ele abre diretamente o mapa esquemático nativo, com preços clicáveis e os mesmos filtros/lista. Não monta o Google Maps sem uma chave Android própria. O esquema é aproximado, sem ruas ou rotas.
- O modo Expo Go continua com o mapa nativo e a alternativa local quando ele não carrega.
- O APK tem armazenamento local próprio, separado do Expo Go. O código atual detecta conflitos entre cópias do estado e oferece escolha explícita; fotos precisam de cópia privada e recuperação próprias. Esses fluxos precisam ser testados no APK gerado e em outro aparelho antes de presumir que todos os dados foram transferidos.
- Fotos, reservas e alterações passam a persistir no APK. Teste fechar e reabrir o aplicativo; não limpe seus dados durante a verificação.
- Atualizações do APK devem manter o pacote `br.com.garagempe.app` e a mesma chave de assinatura. Ao gerar versões futuras, reutilize as credenciais do projeto.
- O ZIP `Garagem-PE-bundle-android.zip` contém o bundle Expo exportado anteriormente. O arquivo instalável `.apk` será fornecido pela compilação EAS.

## Estado desta preparação

O APK corrigido de 02/12/2026 abriu no celular, conforme confirmação do usuário, mas seus fluxos completos e sua persistência não foram confirmados. Alterações posteriores do código não estão nesse APK. Em 04/12/2026, a versão local passou em 355 testes, tipagem, lint, Expo Doctor e exportação Android com configuração fictícia; essa exportação não é um APK nem comprova o funcionamento no aparelho.

Consulte a página de builds do projeto Expo para verificar se há um APK concluído. A instalação e o teste no celular devem ser confirmados separadamente.

Referências oficiais: [APK no EAS Build](https://docs.expo.dev/build-reference/apk/), [primeira compilação e assinatura Android](https://docs.expo.dev/build/setup/), [exclusão de arquivos do envio](https://docs.expo.dev/build-reference/easignore/).
