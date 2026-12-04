-- Ensaio descartável: não cria objetos permanentes nem publica vagas reais.
-- A tabela temporária contém dados fictícios e a transação é revertida ao final.
begin;

create temporary table catalog_private_draft (
  id text primary key, owner_id uuid not null, name text not null,
  neighborhood text not null, private_address text not null,
  access_instructions text not null, active boolean not null
) on commit drop;
revoke all on catalog_private_draft from public, anon, authenticated;

insert into catalog_private_draft values
  ('ativa', '11111111-1111-4111-8111-111111111111', 'Vaga exemplo', 'Bairro exemplo', 'endereço confidencial', 'instrução confidencial', true),
  ('pausada', '11111111-1111-4111-8111-111111111111', 'Vaga pausada', 'Bairro exemplo', 'endereço secreto', 'instrução secreta', false);

-- A assinatura limita a projeção; o código definitivo ainda precisa de RLS,
-- contratos de gravação e regras de concorrência próprias do esquema final.
create function pg_temp.read_catalog_draft()
returns table(id text, name text, neighborhood text)
language plpgsql security definer set search_path = pg_temp as $$
begin
  if auth.uid() is null then raise exception 'autenticação necessária'; end if;
  return query select g.id, g.name, g.neighborhood from catalog_private_draft g where g.active;
end;
$$;
revoke all on function pg_temp.read_catalog_draft() from public, anon;
grant execute on function pg_temp.read_catalog_draft() to authenticated;

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
set local role authenticated;
do $$
begin
  begin
    perform private_address from pg_temp.catalog_private_draft;
    raise exception 'acesso direto ao endereço permitido';
  exception when insufficient_privilege then null; end;
  if (select count(*) from pg_temp.read_catalog_draft()) <> 1 then raise exception 'filtro de vagas ativas incorreto'; end if;
  if not exists(select 1 from pg_temp.read_catalog_draft() where id = 'ativa') then raise exception 'vaga ativa ausente'; end if;
  if exists(select 1 from pg_temp.read_catalog_draft() where id = 'pausada') then raise exception 'vaga pausada exposta'; end if;
end;
$$;
reset role;
set local role anon;
do $$
begin
  begin
    perform * from pg_temp.read_catalog_draft();
    raise exception 'catálogo acessível sem autenticação';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
rollback;
