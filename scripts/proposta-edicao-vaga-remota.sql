-- PROPOSTA NÃO IMPLANTADA. Requer catálogo e status versionado.
-- A revogação evita alterações diretas que contornem revisão e validações.
revoke insert, update, delete on public.garages from authenticated;

create table garagem_catalog_internal.garage_edit_requests (
  request_id uuid primary key,
  garage_id text not null references public.garages(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  expected_revision bigint not null,
  payload_hash bytea not null check (octet_length(payload_hash)=32),
  result_revision bigint not null
);
revoke all on garagem_catalog_internal.garage_edit_requests from public, anon, authenticated;

create function garagem_catalog_internal.edit_garage(p_id text,p_expected bigint,p_data jsonb,p_declaration boolean,p_request uuid)
returns table(result_revision bigint) language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid(); g public.garages%rowtype; prior garagem_catalog_internal.garage_edit_requests%rowtype;
  payload_digest bytea; lat double precision; lng double precision;
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  if p_declaration is distinct from true then raise exception 'Confirme a autorização da vaga'; end if;
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{1,128}$' or p_expected is null or p_expected<1 or p_request is null
    or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Dados da vaga inválidos'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('garage-change:' || p_request::text,0));
  select * into g from public.garages where id=p_id for update;
  if not found or g.owner_id<>caller then raise exception 'Vaga não encontrada'; end if;
  if exists(select 1 from garagem_catalog_internal.cancelled_garage_requests c where c.request_id=p_request)
    then raise exception 'Solicitação cancelada'; end if;
  payload_digest := pg_catalog.sha256(pg_catalog.convert_to(p_data::text,'UTF8'));
  select * into prior from garagem_catalog_internal.garage_edit_requests where request_id=p_request;
  if found then
    if prior.owner_id<>caller or prior.garage_id<>p_id or prior.expected_revision<>p_expected or prior.payload_hash<>payload_digest
      then raise exception 'Identificador de solicitação já usado'; end if;
    return query select prior.result_revision; return;
  end if;
  if g.revision<>p_expected then raise exception 'Vaga alterada em outro aparelho'; end if;
  if jsonb_typeof(p_data->'amenities') is distinct from 'array' or jsonb_typeof(p_data->'vehicle_types') is distinct from 'array'
    or jsonb_typeof(p_data->'availability') is distinct from 'object'
    or char_length(trim(coalesce(p_data->>'name',''))) not between 2 and 100
    or char_length(trim(coalesce(p_data->>'private_address',''))) not between 3 and 250
    or char_length(trim(coalesce(p_data->>'approximate_address',''))) not between 3 and 250
    or char_length(trim(coalesce(p_data->>'neighborhood',''))) not between 2 and 100
    or char_length(coalesce(p_data->>'complement',''))>200 or char_length(coalesce(p_data->>'landmark',''))>200
    or char_length(coalesce(p_data->>'description',''))>1000 or char_length(coalesce(p_data->>'rules',''))>1000
    or char_length(coalesce(p_data->>'access_instructions',''))>1000
    or p_data->>'space_type' is null or p_data->>'space_type' not in ('garage','driveway','private_lot')
    or p_data->>'width' is null or p_data->>'length' is null then raise exception 'Dados da vaga inválidos'; end if;
  lat := (p_data->>'latitude')::double precision; lng := (p_data->>'longitude')::double precision;
  if lat is null or lng is null or not(lat between -90 and 90) or not(lng between -180 and 180) then raise exception 'Localização inválida'; end if;
  update public.garages set name=trim(p_data->>'name'), neighborhood=trim(p_data->>'neighborhood'),
    approximate_address=trim(p_data->>'approximate_address'), private_address=trim(p_data->>'private_address'),
    complement=coalesce(p_data->>'complement',''), landmark=coalesce(p_data->>'landmark',''),
    description=coalesce(p_data->>'description',''), rules=coalesce(p_data->>'rules',''), access_instructions=coalesce(p_data->>'access_instructions',''),
    price_per_hour_cents=(p_data->>'price_per_hour_cents')::integer, price_per_day_cents=(p_data->>'price_per_day_cents')::integer,
    capacity=(p_data->>'capacity')::integer, amenities=array(select jsonb_array_elements_text(p_data->'amenities')),
    vehicle_types=array(select jsonb_array_elements_text(p_data->'vehicle_types')), latitude=lat, longitude=lng,
    availability=p_data->'availability', space_type_snapshot=p_data->>'space_type', width_snapshot=(p_data->>'width')::numeric,
    length_snapshot=(p_data->>'length')::numeric, authorized=true
    where id=p_id returning * into g;
  insert into garagem_catalog_internal.garage_edit_requests(request_id,garage_id,owner_id,expected_revision,payload_hash,result_revision)
    values(p_request,p_id,caller,p_expected,payload_digest,g.revision);
  return query select g.revision;
end $$;
revoke all on function garagem_catalog_internal.edit_garage(text,bigint,jsonb,boolean,uuid) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.edit_garage(text,bigint,jsonb,boolean,uuid) to authenticated;
create function public.edit_shared_garage(p_id text,p_expected bigint,p_data jsonb,p_declaration boolean,p_request uuid)
returns table(result_revision bigint) language sql security invoker set search_path='' as $$
  select * from garagem_catalog_internal.edit_garage(p_id,p_expected,p_data,p_declaration,p_request);
$$;
revoke all on function public.edit_shared_garage(text,bigint,jsonb,boolean,uuid) from public, anon, authenticated;
grant execute on function public.edit_shared_garage(text,bigint,jsonb,boolean,uuid) to authenticated;

-- Só confirma descarte depois de bloquear o mesmo identificador usado pelo envio.
-- Uma resposta perdida pode ser consultada repetindo exatamente os parâmetros.
create function garagem_catalog_internal.resolve_garage_change(
  p_id text, p_expected bigint, p_request uuid, p_kind text, p_active boolean, p_data jsonb
) returns table(result_status text, result_revision bigint)
language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid(); g public.garages%rowtype;
  s garagem_catalog_internal.garage_status_requests%rowtype;
  e garagem_catalog_internal.garage_edit_requests%rowtype;
  c garagem_catalog_internal.cancelled_garage_requests%rowtype;
  fingerprint bytea; data_hash bytea;
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{1,128}$' or p_request is null or p_expected is null or p_expected<1
    or p_kind is null or p_kind not in ('status','edit')
    or (p_kind='status' and (p_active is null or p_data is not null))
    or (p_kind='edit' and (p_active is not null or jsonb_typeof(p_data) is distinct from 'object'))
    then raise exception 'Dados inválidos'; end if;
  fingerprint := pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_object(
    'kind',p_kind,'expected',p_expected,'active',p_active,'data',p_data)::text,'UTF8'));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('garage-change:' || p_request::text,0));
  select * into g from public.garages where id=p_id for update;
  if not found or g.owner_id<>caller then raise exception 'Vaga não encontrada'; end if;
  select * into c from garagem_catalog_internal.cancelled_garage_requests where request_id=p_request;
  if found then
    if c.owner_id<>caller or c.garage_id<>p_id or c.request_kind<>p_kind or c.request_hash<>fingerprint
      then raise exception 'Identificador de solicitação já usado'; end if;
    return query select 'cancelled'::text, null::bigint; return;
  end if;
  select * into s from garagem_catalog_internal.garage_status_requests where request_id=p_request;
  if found then
    if p_kind<>'status' or s.owner_id<>caller or s.garage_id<>p_id or s.expected_revision<>p_expected or s.requested_active<>p_active
      then raise exception 'Identificador de solicitação já usado'; end if;
    return query select 'applied'::text, s.result_revision; return;
  end if;
  select * into e from garagem_catalog_internal.garage_edit_requests where request_id=p_request;
  if found then
    data_hash := pg_catalog.sha256(pg_catalog.convert_to(p_data::text,'UTF8'));
    if p_kind<>'edit' or e.owner_id<>caller or e.garage_id<>p_id or e.expected_revision<>p_expected or e.payload_hash<>data_hash
      then raise exception 'Identificador de solicitação já usado'; end if;
    return query select 'applied'::text, e.result_revision; return;
  end if;
  insert into garagem_catalog_internal.cancelled_garage_requests(request_id,garage_id,owner_id,request_kind,request_hash)
    values(p_request,p_id,caller,p_kind,fingerprint);
  return query select 'cancelled'::text, null::bigint;
end $$;
revoke all on function garagem_catalog_internal.resolve_garage_change(text,bigint,uuid,text,boolean,jsonb) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.resolve_garage_change(text,bigint,uuid,text,boolean,jsonb) to authenticated;
create function public.resolve_shared_garage_change(p_id text,p_expected bigint,p_request uuid,p_kind text,p_active boolean,p_data jsonb)
returns table(result_status text,result_revision bigint) language sql security invoker set search_path='' as $$
  select * from garagem_catalog_internal.resolve_garage_change(p_id,p_expected,p_request,p_kind,p_active,p_data);
$$;
revoke all on function public.resolve_shared_garage_change(text,bigint,uuid,text,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.resolve_shared_garage_change(text,bigint,uuid,text,boolean,jsonb) to authenticated;
