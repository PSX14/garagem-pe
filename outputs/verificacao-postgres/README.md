# Ensaio isolado de concorrência PostgreSQL

Este ensaio executa as quatro propostas SQL do catálogo usando tabelas, contas, reservas e objetos de armazenamento fictícios. Verifica a recusa de sessões anônimas e abre conexões independentes para testar disputa pela última vaga, exclusão concorrente de metadados de fotos durante uma reserva em ambas as ordens, resolução de alteração aplicada, cancelamento de pedido atrasado e conflito entre edições. Não conecta ao Supabase, não reproduz integralmente a configuração dele e não substitui testes de API, Storage ou Android.

Em 04/12/2026, o ensaio passou em PostgreSQL 17.12 no Windows. O arquivo ZIP da EDB teve SHA-256 `6ae2465747d38647b156ad2465b16a3e463e88e4b22bd8e154333144c7b04ef4`. O servidor de teste usa senha gerada, escuta apenas em `127.0.0.1`, é desligado ao final e cria seus dados sob `work/postgres-isolado`. Uma interrupção forçada pode exigir que o servidor seja parado manualmente. Não usar dados reais.

Para reproduzir a partir da raiz do projeto no PowerShell, com Node.js e acesso à internet:

```powershell
New-Item -ItemType Directory -Force work\postgres-isolado | Out-Null
Set-Content -Path work\postgres-isolado\package.json -Value '{"private":true,"name":"garagem-pe-postgres-concurrency-test","version":"1.0.0"}' -Encoding utf8
Set-Location work\postgres-isolado
Invoke-WebRequest -Uri 'https://get.enterprisedb.com/postgresql/postgresql-17.12-3-windows-x64-binaries.zip' -OutFile postgres.zip
(Get-FileHash -Algorithm SHA256 postgres.zip).Hash -eq '6AE2465747D38647B156AD2465B16A3E463E88E4B22BD8E154333144C7B04EF4'
```

Prossiga apenas se o último comando mostrar `True`:

```powershell
Expand-Archive postgres.zip -DestinationPath binarios
npm.cmd install --no-save --package-lock=false pg@8.23.1
node.exe ..\..\outputs\verificacao-postgres\concorrencia.mjs
```

O resultado esperado começa com `PASS:`. A pasta `work/` é temporária e não faz parte do aplicativo. As propostas continuam não implantadas e o recurso permanece desativado.
