# Instalação do Garagem PE no Android

O APK é uma versão de demonstração instalável diretamente no Android, sem precisar abrir o Expo Go. Sua geração usa o perfil `preview` do EAS Build e mantém o pagamento simulado.

**Estado do APK:** uma compilação anterior instalou, mas fechou ao abrir. Em 02/12/2026, o APK corrigido `36739b21-1495-4d32-858b-fbdbe9f95a7b` foi instalado como atualização e o usuário confirmou que abriu. Login, reserva e persistência após reinício não foram confirmados nesse APK. Ele não inclui as alterações locais posteriores; para avaliá-las, é necessário gerar e testar uma nova compilação.

## Instalar no celular

1. Abra no celular o link de download do APK fornecido pela equipe e baixe o arquivo.
2. Toque no arquivo baixado. Se o Android impedir a instalação, permita instalações dessa fonte apenas se confiar no arquivo e depois retorne à instalação.
3. Conclua a instalação e abra **Garagem PE**. Para usar a conta, o serviço Supabase e a conexão à internet precisam estar disponíveis.
4. Entre com sua conta ou crie uma. Se o e-mail de confirmação abrir `localhost`, volte ao aplicativo e tente entrar depois de confirmar; o redirecionamento ainda precisa ser corrigido.

## O que testar

- Entre e confirme se o nome exibido corresponde à conta.
- Procure uma vaga, selecione período e veículo e aceite os dois textos acadêmicos antes de confirmar a reserva simulada.
- Em Perfil, alterne para Proprietário e teste o cadastro de uma vaga com três a cinco fotos e declaração de autorização.
- Feche e reabra o aplicativo e verifique seus dados sem limpar o armazenamento.

## Limitações conhecidas

Vagas e reservas ainda não são compartilhadas automaticamente entre contas. O código atual mantém o estado local separado por conta e oferece uma cópia privada de fotos por ação explícita do proprietário; isso não confirma que uma compilação anterior contenha todas as alterações ou que a recuperação de fotos tenha sido testada em outro aparelho. Não existe cobrança ou repasse real. Os documentos da reserva são apenas uma demonstração, sem assinatura do proprietário ou revisão jurídica. O perfil de APK configurado usa o mapa esquemático local.

O APK tem armazenamento próprio, separado do Expo Go. Não desinstale nem limpe dados esperando preservação local. Atualizações sobre uma instalação existente exigem o mesmo identificador Android e assinatura compatível.
