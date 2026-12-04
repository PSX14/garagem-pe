-- PROPOSTA NÃO IMPLANTADA. Requer proposta-catalogo-compartilhado.sql.
-- A UI deve tratar resposta incerta com o mesmo pedido e reconciliar estado local.
alter table public.garages add column revision bigint not null default 1 check (revision > 0);

create function garagem_catalog_internal.bump_garage_revision()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.revision >= 9223372036854775807 then raise exception 'Revisão esgotada'; end if;
  new.revision := old.revision+1;
  return new;
end $$;
revoke all on function garagem_catalog_internal.bump_garage_revision() from public, anon, authenticated;
create trigger bump_garage_revision before update on public.garages
  for each row execute function garagem_catalog_internal.bump_garage_revision();

create table garagem_catalog_internal.garage_status_requests (
  request_id uuid primary key,
  garage_id text not null references public.garages(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  expected_revision bigint not null,
  requested_active boolean not null,
  result_revision bigint not null
);
revoke all on garagem_catalog_internal.garage_status_requests from public, anon, authenticated;

-- Marcadores permanentes impedem que um pedido atrasado seja aplicado após descarte.
create table garagem_catalog_internal.cancelled_garage_requests (
  request_id uuid primary key,
  garage_id text not null references public.garages(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  request_kind text not null check (request_kind in ('status','edit')),
  request_hash bytea not null check (octet_length(request_hash)=32)
);
revoke all on garagem_catalog_internal.cancelled_garage_requests from public, anon, authenticated;

create function garagem_catalog_internal.change_garage_status(p_id text, p_expected bigint, p_active boolean, p_request uuid)
returns table(result_revision bigint, result_active boolean) language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid(); g public.garages%rowtype; prior garagem_catalog_internal.garage_status_requests%rowtype;
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{1,128}$' or p_expected is null or p_expected < 1 or p_active is null or p_request is null
    then raise exception 'Dados inválidos'; end if;
  -- A alteração e o descarte serializam pelo pedido antes de bloquear a vaga.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('garage-change:' || p_request::text,0));
  select * into g from public.garages where id=p_id for update;
  if not found or g.owner_id<>caller then raise exception 'Vaga não encontrada'; end if;
  if exists(select 1 from garagem_catalog_internal.cancelled_garage_requests c where c.request_id=p_request)
    then raise exception 'Solicitação cancelada'; end if;
  select * into prior from garagem_catalog_internal.garage_status_requests where request_id=p_request;
  if found then
    if prior.owner_id<>caller or prior.garage_id<>p_id or prior.expected_revision<>p_expected or prior.requested_active<>p_active
      then raise exception 'Identificador de solicitação já usado'; end if;
    return query select prior.result_revision, prior.requested_active;
    return;
  end if;
  if g.revision<>p_expected then raise exception 'Vaga alterada em outro aparelho'; end if;
  update public.garages set active=p_active where id=p_id returning * into g;
  insert into garagem_catalog_internal.garage_status_requests(request_id,garage_id,owner_id,expected_revision,requested_active,result_revision)
    values(p_request,p_id,caller,p_expected,p_active,g.revision);
  return query select g.revision, g.active;
end $$;
revoke all on function garagem_catalog_internal.change_garage_status(text,bigint,boolean,uuid) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.change_garage_status(text,bigint,boolean,uuid) to authenticated;
create function public.change_shared_garage_status(p_id text,p_expected bigint,p_active boolean,p_request uuid)
returns table(result_revision bigint,result_active boolean) language sql security invoker set search_path='' as $$
  select * from garagem_catalog_internal.change_garage_status(p_id,p_expected,p_active,p_request);
$$;
revoke all on function public.change_shared_garage_status(text,bigint,boolean,uuid) from public, anon, authenticated;
grant execute on function public.change_shared_garage_status(text,bigint,boolean,uuid) to authenticated;
