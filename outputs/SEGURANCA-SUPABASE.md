# Garagem PE — segurança das tabelas remotas

Este registro descreve uma alteração aplicada ao projeto Supabase independente do Garagem PE. Não contém senhas nem chaves secretas.

## Privacidade da tabela de vagas

A tabela `public.garages` contém `private_address`, `complement` e `access_instructions`. A política anterior permitia que qualquer conta autenticada consultasse linhas de vagas ativas, inclusive esses campos. O aplicativo desta revisão não usa essa tabela: ele mantém uma cópia de estado por conta em `public.app_states`. No momento da verificação, `garages` e `bookings` não tinham registros.

Foi aplicada a migração remota `20261130021307`, chamada `restrict_private_garage_access_and_table_privileges`. Ela restringe a leitura de `garages` ao proprietário e remove os privilégios `TRUNCATE`, `REFERENCES` e `TRIGGER` dos papéis `anon` e `authenticated` nas sete tabelas públicas do aplicativo. As permissões de leitura, inserção e atualização necessárias à sincronização em `app_states` foram preservadas. Nenhuma tabela ou registro foi apagado.

```sql
alter policy "public can view active garages" on public.garages
  rename to "owner can view garages";
alter policy "owner can view garages" on public.garages
  using ((select auth.uid()) = owner_id);
revoke truncate, references, trigger on table
  public.app_states, public.bookings, public.favorites, public.garages,
  public.profiles, public.reviews, public.vehicles
  from anon, authenticated;
```

Em uma transação revertida, uma vaga fictícia ativa ficou visível para a identidade proprietária e não para outra identidade autenticada. Também foi conferido que os dois papéis não têm `TRUNCATE` nas sete tabelas e que `authenticated` mantém `SELECT`, `INSERT` e `UPDATE` em `app_states`. Após a migração, outra transação revertida confirmou que uma conta autenticada consegue atualizar sua revisão atual, enquanto uma atualização com a revisão anterior não modifica a linha. Essas verificações SQL não substituem testes da API com usuários reais.

Para implementar um catálogo compartilhado no futuro, será necessário separar os campos públicos aproximados dos campos privados e revisar as políticas de reservas e acesso. A política atual não oferece busca de vagas entre contas na tabela `garages`.

O verificador de segurança do Supabase também indicou que a proteção contra senhas vazadas está desativada. Essa configuração não foi alterada nesta etapa.

## Gravação direta de reservas

Em 29/11/2026, a tabela normalizada `bookings` continuava vazia e não era utilizada pelo aplicativo. Suas permissões permitiam a contas autenticadas inserir e atualizar diretamente campos como valores e horários, sem demonstrar validação atômica de capacidade. A migração `restrict_unimplemented_booking_writes` removeu `INSERT`, `UPDATE` e `DELETE` de `anon` e `authenticated` nessa tabela; a leitura autenticada permanece sujeita às políticas existentes. Não foi removido nenhum registro. A criação de reservas compartilhadas precisará de um mecanismo no servidor com validação apropriada antes de ser habilitada. As reservas locais e o backup em `app_states` não usam essa tabela.

## Armazenamento privado de fotos

Em 30/11/2026 foi criado o bucket privado `garage-photos`, vazio, limitado a 6 MiB por arquivo e aos tipos JPEG, PNG, WebP, HEIC e HEIF. A migração `20261130104849` criou políticas para permitir que a conta autenticada leia, envie e exclua somente objetos em sua própria pasta `id-da-conta/id-da-vaga/arquivo`; não foi concedida atualização por substituição nem leitura pública. Um ensaio em tabela temporária com as mesmas expressões verificou a inserção na própria pasta e a recusa de outra conta e de extensão inválida. Ele não substitui um teste real da API Storage com contas autenticadas.

O aplicativo ainda não usa o bucket e nenhuma foto foi enviada. O acesso às fotos de anúncios por outras contas e o ciclo completo de publicação continuam pendentes; a política atual não os permite.
