-- PROPOSTA PARA REVISÃO: não é uma migração nem foi implantada.
-- A publicação exige uma vaga previamente criada na tabela privada garages.
-- Não ligar o aplicativo antes das operações de reserva atômicas e dos testes RLS.
create table public.shared_garage_catalog (
  id text primary key references public.garages(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 100),
  neighborhood text not null check (char_length(trim(neighborhood)) between 2 and 100),
  price_per_hour_cents integer not null check (price_per_hour_cents between 100 and 100000),
  price_per_day_cents integer check (price_per_day_cents between 100 and 2400000),
  capacity integer not null check (capacity between 1 and 100),
  amenities text[] not null default '{}'
    check (array_position(amenities, null) is null and amenities <@ array['covered','camera','accessible','electric','gate','lighting','attendant']::text[]),
  vehicle_types text[] not null check (cardinality(vehicle_types) between 1 and 2 and array_position(vehicle_types, null) is null and vehicle_types <@ array['car','motorcycle']::text[]),
  availability_days smallint[] not null check (cardinality(availability_days) between 1 and 7 and array_position(availability_days, null) is null and availability_days <@ array[0,1,2,3,4,5,6]::smallint[]),
  opens_minute integer not null check (opens_minute between 0 and 1439),
  closes_minute integer not null check (closes_minute between 1 and 1440 and closes_minute > opens_minute),
  active boolean not null default false,
  verification_votes integer not null default 0 check (verification_votes >= 0),
  verification_round integer not null default 1 check (verification_round > 0)
);

alter table public.shared_garage_catalog enable row level security;
revoke all on public.shared_garage_catalog from public, anon, authenticated;
grant select on public.shared_garage_catalog to authenticated;

create table public.garage_verification_votes (
  garage_id text not null references public.shared_garage_catalog(id) on delete restrict,
  voter_id uuid not null references auth.users(id) on delete restrict,
  verification_round integer not null check (verification_round > 0),
  created_at timestamptz not null default now(),
  primary key (garage_id, verification_round, voter_id)
);
alter table public.garage_verification_votes enable row level security;
revoke all on public.garage_verification_votes from public, anon, authenticated;
grant select on public.garage_verification_votes to authenticated;
-- O esquema interno não deve ser exposto pela API. A projeção só é escrita
-- por funções que leem a linha privada; o cliente não fornece preço ou agenda.
create schema garagem_catalog_internal;
revoke all on schema garagem_catalog_internal from public, anon, authenticated;
grant usage on schema garagem_catalog_internal to authenticated;

-- Sessões anônimas também usam a role authenticated no Supabase.
create function garagem_catalog_internal.registered_account()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users u where u.id=(select auth.uid()) and not u.is_anonymous);
$$;
revoke all on function garagem_catalog_internal.registered_account() from public, anon, authenticated;
grant execute on function garagem_catalog_internal.registered_account() to authenticated;
create policy catalog_read on public.shared_garage_catalog for select to authenticated
  using ((select garagem_catalog_internal.registered_account()) and (active or owner_id=(select auth.uid())));
create policy votes_own_read on public.garage_verification_votes for select to authenticated
  using ((select garagem_catalog_internal.registered_account()) and voter_id=(select auth.uid()));

-- Comprovante de publicação guarda somente hash do pedido, não endereço nem fotos.
create table garagem_catalog_internal.publication_requests (
  garage_id text primary key references public.garages(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  payload_hash bytea not null check (octet_length(payload_hash) = 32)
);
revoke all on garagem_catalog_internal.publication_requests from public, anon, authenticated;

-- Reservas antigas são preservadas com valor nulo; novas gravações pela função
-- precisam registrar o tipo do veículo no momento da reserva.
alter table public.bookings add column vehicle_type_snapshot text
  check (vehicle_type_snapshot is null or vehicle_type_snapshot in ('car','motorcycle'));
alter table public.bookings add column agreement_version text;
alter table public.bookings add column agreement_accepted_at timestamptz;
alter table public.bookings add column garage_name_snapshot text;
alter table public.bookings add column driver_name_snapshot text;
alter table public.bookings add column vehicle_label_snapshot text;
alter table public.bookings add column vehicle_plate_snapshot text;
alter table public.bookings add column hourly_price_snapshot integer;
alter table public.bookings add column daily_price_snapshot integer;
alter table public.garages add column space_type_snapshot text check (space_type_snapshot is null or space_type_snapshot in ('garage','driveway','private_lot'));
alter table public.garages add column width_snapshot numeric check (width_snapshot is null or width_snapshot between 1 and 30);
alter table public.garages add column length_snapshot numeric check (length_snapshot is null or length_snapshot between 1 and 50);

create function garagem_catalog_internal.sync_projection(p_id text, p_create boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g public.garages%rowtype; days smallint[]; opens text; closes text;
  opens_min integer; closes_min integer;
begin
  select * into g from public.garages where id=p_id for update;
  if not found then raise exception 'Vaga não encontrada'; end if;
  if not p_create and not exists (select 1 from public.shared_garage_catalog where id=p_id) then return; end if;
  opens := g.availability->>'opens'; closes := g.availability->>'closes';
  if opens is null or opens !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or closes is null or closes !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
    or jsonb_typeof(g.availability->'days') is distinct from 'array'
    then raise exception 'Disponibilidade inválida'; end if;
  select array_agg(value::smallint order by value::smallint) into days
    from jsonb_array_elements_text(g.availability->'days') as value;
  opens_min := split_part(opens, ':', 1)::integer * 60 + split_part(opens, ':', 2)::integer;
  closes_min := split_part(closes, ':', 1)::integer * 60 + split_part(closes, ':', 2)::integer;
  insert into public.shared_garage_catalog
    (id, owner_id, name, neighborhood, price_per_hour_cents, price_per_day_cents,
     capacity, amenities, vehicle_types, availability_days, opens_minute, closes_minute, active)
  values (g.id, g.owner_id, g.name, g.neighborhood, g.price_per_hour_cents, g.price_per_day_cents,
     g.capacity, g.amenities, g.vehicle_types, days, opens_min, closes_min, g.active and g.authorized)
  on conflict (id) do update set owner_id=excluded.owner_id, name=excluded.name,
    neighborhood=excluded.neighborhood, price_per_hour_cents=excluded.price_per_hour_cents,
    price_per_day_cents=excluded.price_per_day_cents, capacity=excluded.capacity,
    amenities=excluded.amenities, vehicle_types=excluded.vehicle_types,
    availability_days=excluded.availability_days, opens_minute=excluded.opens_minute,
    closes_minute=excluded.closes_minute, active=excluded.active;
end $$;
revoke all on function garagem_catalog_internal.sync_projection(text, boolean) from public, anon, authenticated;

create function garagem_catalog_internal.publish_own(p_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare g public.garages%rowtype;
begin
  if auth.uid() is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  select * into g from public.garages where id=p_id for update;
  if not found or g.owner_id <> auth.uid() or not g.authorized then raise exception 'Vaga não autorizada'; end if;
  perform garagem_catalog_internal.sync_projection(p_id, true);
end $$;
revoke all on function garagem_catalog_internal.publish_own(text) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.publish_own(text) to authenticated;
create function public.publish_own_garage(p_id text)
returns void language sql security invoker set search_path = '' as $$
  select garagem_catalog_internal.publish_own(p_id);
$$;
revoke all on function public.publish_own_garage(text) from public, anon, authenticated;
grant execute on function public.publish_own_garage(text) to authenticated;

-- Criação explícita de uma vaga nova. Não atualiza automaticamente uma vaga
-- preexistente: edição exige controle de versão e proteção das reservas.
create function garagem_catalog_internal.create_and_publish(p_id text, p_data jsonb, p_declaration boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); lat double precision; lng double precision;
  prior garagem_catalog_internal.publication_requests%rowtype; payload_digest bytea;
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  if p_declaration is distinct from true then raise exception 'Confirme a autorização da vaga'; end if;
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{1,128}$' or jsonb_typeof(p_data) is distinct from 'object'
    then raise exception 'Dados da vaga inválidos'; end if;
  -- Serializa criações com o mesmo identificador, inclusive antes de existir a linha.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id, 0));
  payload_digest := pg_catalog.sha256(pg_catalog.convert_to(p_data::text, 'UTF8'));
  select * into prior from garagem_catalog_internal.publication_requests where garage_id=p_id;
  if found then
    if prior.owner_id=caller and prior.payload_hash=payload_digest then return; end if;
    raise exception 'Identificador de vaga já usado';
  end if;
  if exists(select 1 from public.garages where id=p_id) then raise exception 'Identificador de vaga já usado'; end if;
  if jsonb_typeof(p_data->'amenities') is distinct from 'array'
    or jsonb_typeof(p_data->'vehicle_types') is distinct from 'array'
    or jsonb_typeof(p_data->'availability') is distinct from 'object'
    or char_length(trim(coalesce(p_data->>'private_address',''))) not between 3 and 250
    or char_length(trim(coalesce(p_data->>'approximate_address',''))) not between 3 and 250
    or char_length(trim(coalesce(p_data->>'neighborhood',''))) not between 2 and 100
    or char_length(coalesce(p_data->>'complement','')) > 200
    or char_length(coalesce(p_data->>'landmark','')) > 200
    or char_length(coalesce(p_data->>'description','')) > 1000
    or char_length(coalesce(p_data->>'rules','')) > 1000
    or char_length(coalesce(p_data->>'access_instructions','')) > 1000
    or p_data->>'space_type' is null or p_data->>'space_type' not in ('garage','driveway','private_lot')
    or p_data->>'width' is null or p_data->>'length' is null
    then raise exception 'Dados da vaga inválidos'; end if;
  lat := (p_data->>'latitude')::double precision; lng := (p_data->>'longitude')::double precision;
  if lat is null or lng is null or not (lat between -90 and 90) or not (lng between -180 and 180)
    then raise exception 'Localização inválida'; end if;
  insert into public.garages(id,owner_id,name,neighborhood,approximate_address,private_address,
    complement,landmark,description,rules,access_instructions,price_per_hour_cents,price_per_day_cents,
    capacity,amenities,active,authorized,latitude,longitude,availability,vehicle_types,photos,space_type_snapshot,width_snapshot,length_snapshot)
  values (p_id,caller,trim(p_data->>'name'),trim(p_data->>'neighborhood'),trim(p_data->>'approximate_address'),trim(p_data->>'private_address'),
    coalesce(p_data->>'complement',''),coalesce(p_data->>'landmark',''),coalesce(p_data->>'description',''),
    coalesce(p_data->>'rules',''),coalesce(p_data->>'access_instructions',''),(p_data->>'price_per_hour_cents')::integer,
    (p_data->>'price_per_day_cents')::integer,(p_data->>'capacity')::integer,
    array(select jsonb_array_elements_text(p_data->'amenities')), true, true,
    lat,lng,p_data->'availability',
    array(select jsonb_array_elements_text(p_data->'vehicle_types')), array[]::text[],p_data->>'space_type',
    (p_data->>'width')::numeric,(p_data->>'length')::numeric);
  perform garagem_catalog_internal.publish_own(p_id);
  insert into garagem_catalog_internal.publication_requests(garage_id,owner_id,payload_hash)
    values (p_id,caller,payload_digest);
end $$;
revoke all on function garagem_catalog_internal.create_and_publish(text,jsonb,boolean) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.create_and_publish(text,jsonb,boolean) to authenticated;
create function public.create_shared_garage(p_id text, p_data jsonb, p_declaration boolean)
returns void language sql security invoker set search_path = '' as $$
  select garagem_catalog_internal.create_and_publish(p_id,p_data,p_declaration);
$$;
revoke all on function public.create_shared_garage(text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.create_shared_garage(text,jsonb,boolean) to authenticated;

-- Um voto por conta, sem voto do proprietário. O contador é uma indicação da
-- comunidade; não comprova propriedade nem autorização jurídica da vaga.
create function garagem_catalog_internal.vote_for_garage(p_id text)
returns integer language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); g public.garages%rowtype; votes integer; current_round integer;
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  select * into g from public.garages where id=p_id for update;
  if not found or g.owner_id=caller or not g.active or not g.authorized
    or not exists(select 1 from public.shared_garage_catalog c where c.id=g.id and c.active)
    then raise exception 'Voto não permitido'; end if;
  select verification_round into current_round from public.shared_garage_catalog where id=g.id;
  insert into public.garage_verification_votes(garage_id,voter_id,verification_round) values (g.id,caller,current_round)
    on conflict (garage_id,verification_round,voter_id) do nothing;
  select count(*)::integer into votes from public.garage_verification_votes where garage_id=g.id and verification_round=current_round;
  update public.shared_garage_catalog set verification_votes=votes where id=g.id;
  return votes;
end $$;
revoke all on function garagem_catalog_internal.vote_for_garage(text) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.vote_for_garage(text) to authenticated;
create function public.vote_for_shared_garage(p_id text)
returns integer language sql security invoker set search_path = '' as $$
  select garagem_catalog_internal.vote_for_garage(p_id);
$$;
revoke all on function public.vote_for_shared_garage(text) from public, anon, authenticated;
grant execute on function public.vote_for_shared_garage(text) to authenticated;

create function garagem_catalog_internal.after_garage_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.private_address,new.approximate_address,new.neighborhood,new.complement,new.latitude,new.longitude,new.authorized)
    is distinct from (old.private_address,old.approximate_address,old.neighborhood,old.complement,old.latitude,old.longitude,old.authorized) then
    update public.shared_garage_catalog set verification_votes=0, verification_round=verification_round+1 where id=new.id;
  end if;
  perform garagem_catalog_internal.sync_projection(new.id, false);
  return new;
end $$;
revoke all on function garagem_catalog_internal.after_garage_update() from public, anon, authenticated;
create trigger sync_published_garage after update on public.garages
  for each row execute function garagem_catalog_internal.after_garage_update();

create function garagem_catalog_internal.within_schedule(
  p_start timestamptz, p_end timestamptz, p_days smallint[], p_open integer, p_close integer
) returns boolean language plpgsql immutable set search_path = '' as $$
declare
  local_start timestamp := p_start at time zone 'America/Recife';
  local_end timestamp := p_end at time zone 'America/Recife';
  current_day timestamp;
begin
  if p_start is null or p_end is null or p_end <= p_start or p_days is null
    or p_open is null or p_close is null or p_open < 0 or p_close > 1440 or p_close <= p_open then return false; end if;
  if p_days @> array[0,1,2,3,4,5,6]::smallint[] and p_open=0 and p_close=1440 then return true; end if;
  if p_end-p_start > interval '7 days' then return false; end if;
  current_day := date_trunc('day', local_start);
  while current_day < local_end loop
    if not (extract(dow from current_day)::smallint = any(p_days))
      or greatest(local_start, current_day) < current_day + p_open * interval '1 minute'
      or least(local_end, current_day + interval '1 day') > current_day + p_close * interval '1 minute'
      then return false; end if;
    current_day := current_day + interval '1 day';
  end loop;
  return true;
end $$;
revoke all on function garagem_catalog_internal.within_schedule(timestamptz, timestamptz, smallint[], integer, integer) from public, anon, authenticated;

-- UPDATE já bloqueia a linha da vaga. A futura reserva precisa obter o mesmo
-- bloqueio antes de consultar ou inserir, para evitar corridas entre ambos.
create function garagem_catalog_internal.guard_garage_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare days smallint[]; opens text; closes text; opens_min integer; closes_min integer; occupied bigint;
begin
  if not exists(select 1 from public.bookings b where b.garage_id=old.id
      and b.status in ('confirmed','active') and b.end_at > now()) then return new; end if;
  if (new.private_address,new.approximate_address,new.neighborhood,new.complement,new.latitude,new.longitude)
    is distinct from (old.private_address,old.approximate_address,old.neighborhood,old.complement,old.latitude,old.longitude)
    then raise exception 'Endereço não pode mudar com reservas existentes'; end if;
  opens := new.availability->>'opens'; closes := new.availability->>'closes';
  if opens is null or opens !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or closes is null or closes !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
    or jsonb_typeof(new.availability->'days') is distinct from 'array'
    then raise exception 'Disponibilidade inválida'; end if;
  select array_agg(value::smallint order by value::smallint) into days
    from jsonb_array_elements_text(new.availability->'days') as value;
  opens_min := split_part(opens, ':', 1)::integer * 60 + split_part(opens, ':', 2)::integer;
  closes_min := split_part(closes, ':', 1)::integer * 60 + split_part(closes, ':', 2)::integer;
  with events as (
    select greatest(b.start_at, now()) as instant, 1 as delta from public.bookings b
      where b.garage_id=old.id and b.status in ('confirmed','active') and b.end_at>now()
    union all
    select b.end_at, -1 from public.bookings b
      where b.garage_id=old.id and b.status in ('confirmed','active') and b.end_at>now()
  ), counts as (select sum(delta) over (order by instant, delta rows unbounded preceding) as n from events)
  select coalesce(max(n), 0) into occupied from counts;
  if new.capacity < occupied then raise exception 'Capacidade menor que reservas existentes'; end if;
  if exists(select 1 from public.bookings b left join public.vehicles v on v.id=b.vehicle_id
    where b.garage_id=old.id and b.status in ('confirmed','active') and b.end_at>now()
      and (not garagem_catalog_internal.within_schedule(b.start_at,b.end_at,days,opens_min,closes_min)
        or (b.vehicle_type_snapshot is not null and not (b.vehicle_type_snapshot=any(new.vehicle_types)))
        or (b.vehicle_type_snapshot is null and new.vehicle_types is distinct from old.vehicle_types)))
    then raise exception 'Alteração invalida reserva existente'; end if;
  return new;
end $$;
revoke all on function garagem_catalog_internal.guard_garage_update() from public, anon, authenticated;
create trigger guard_reserved_garage before update on public.garages
  for each row execute function garagem_catalog_internal.guard_garage_update();

create function garagem_catalog_internal.reserve_own(
  p_id text, p_garage_id text, p_vehicle_id uuid, p_start timestamptz,
  p_end timestamptz, p_mode text, p_payment text, p_agreement text
) returns public.bookings language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid(); g public.garages%rowtype; v public.vehicles%rowtype;
  existing public.bookings%rowtype; created public.bookings%rowtype;
  days smallint[]; opens text; closes text; opens_min integer; closes_min integer;
  occupied bigint; amount numeric; commission bigint; generated_code text; attempt integer; driver_name text;
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{1,128}$'
    or p_garage_id is null or p_vehicle_id is null or p_start is null or p_end is null
    or p_end <= p_start or p_end-p_start < interval '1 hour'
    or p_mode not in ('hour','day') or p_payment not in ('pix','card','cash')
    or p_mode is null or p_payment is null or p_agreement is distinct from 'academico-1' then raise exception 'Dados de reserva inválidos'; end if;
  select * into g from public.garages where id=p_garage_id for update;
  if not found then raise exception 'Vaga indisponível'; end if;
  select * into existing from public.bookings where id=p_id;
  if found then
    if existing.driver_id <> caller or existing.garage_id <> p_garage_id
      or existing.vehicle_id is distinct from p_vehicle_id or existing.start_at <> p_start or existing.end_at <> p_end
      or existing.billing_mode <> p_mode or existing.payment_method <> p_payment or existing.agreement_version is distinct from p_agreement
      then raise exception 'Identificador de reserva já usado'; end if;
    return existing;
  end if;
  if p_start < now() then raise exception 'Dados de reserva inválidos'; end if;
  if not g.active or not g.authorized or g.owner_id=caller
    or not exists(select 1 from public.shared_garage_catalog c where c.id=g.id and c.active and c.verification_votes>=3)
    then raise exception 'Vaga indisponível'; end if;
  select * into v from public.vehicles where id=p_vehicle_id and user_id=caller;
  if not found or not (v.vehicle_type=any(g.vehicle_types)) then raise exception 'Veículo não aceito'; end if;
  opens := g.availability->>'opens'; closes := g.availability->>'closes';
  if opens is null or opens !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or closes is null or closes !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
    or jsonb_typeof(g.availability->'days') is distinct from 'array' then raise exception 'Disponibilidade inválida'; end if;
  select array_agg(value::smallint order by value::smallint) into days from jsonb_array_elements_text(g.availability->'days') as value;
  opens_min := split_part(opens, ':', 1)::integer * 60 + split_part(opens, ':', 2)::integer;
  closes_min := split_part(closes, ':', 1)::integer * 60 + split_part(closes, ':', 2)::integer;
  if not garagem_catalog_internal.within_schedule(p_start,p_end,days,opens_min,closes_min) then raise exception 'Fora da disponibilidade'; end if;
  with events as (
    select greatest(b.start_at,p_start) as instant, 1 as delta from public.bookings b
      where b.garage_id=g.id and b.status in ('confirmed','active') and b.start_at<p_end and b.end_at>p_start
    union all
    select least(b.end_at,p_end), -1 from public.bookings b
      where b.garage_id=g.id and b.status in ('confirmed','active') and b.start_at<p_end and b.end_at>p_start
  ), counts as (select sum(delta) over (order by instant, delta rows unbounded preceding) as n from events)
  select coalesce(max(n),0) into occupied from counts;
  if occupied >= g.capacity then raise exception 'Vaga ocupada'; end if;
  if p_mode='hour' then amount := round(g.price_per_hour_cents * extract(epoch from (p_end-p_start)) / 3600);
  elsif g.price_per_day_cents is not null then amount := g.price_per_day_cents * ceil(extract(epoch from (p_end-p_start)) / 86400);
  else raise exception 'Diária indisponível'; end if;
  if amount <= 0 or amount > 2147483647 then raise exception 'Valor inválido'; end if;
  commission := round(amount * 15 / 100);
  select coalesce(nullif(left(trim(u.raw_user_meta_data->>'full_name'), 100), ''), 'Motorista')
    into driver_name from auth.users u where u.id=caller;
  if driver_name is null then raise exception 'Conta indisponível'; end if;
  for attempt in 1..5 loop
    generated_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
    begin
      insert into public.bookings(id,garage_id,driver_id,vehicle_id,start_at,end_at,total_cents,commission_cents,owner_net_cents,billing_mode,payment_method,booking_code,vehicle_type_snapshot,agreement_version,agreement_accepted_at,garage_name_snapshot,driver_name_snapshot,vehicle_label_snapshot,vehicle_plate_snapshot,hourly_price_snapshot,daily_price_snapshot)
      values (p_id,g.id,caller,v.id,p_start,p_end,amount::integer,commission::integer,(amount-commission)::integer,p_mode,p_payment,generated_code,v.vehicle_type,p_agreement,now(),g.name,driver_name,v.label,v.plate,g.price_per_hour_cents,g.price_per_day_cents)
      returning * into created;
      return created;
    exception when unique_violation then
      if exists(select 1 from public.bookings where id=p_id) then raise exception 'Identificador de reserva já usado'; end if;
    end;
  end loop;
  raise exception 'Não foi possível gerar o código da reserva';
end $$;
revoke all on function garagem_catalog_internal.reserve_own(text,text,uuid,timestamptz,timestamptz,text,text,text) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.reserve_own(text,text,uuid,timestamptz,timestamptz,text,text,text) to authenticated;
create function public.reserve_shared_garage(p_id text, p_garage_id text, p_vehicle_id uuid, p_start timestamptz, p_end timestamptz, p_mode text, p_payment text, p_agreement text)
returns public.bookings language sql security invoker set search_path = '' as $$
  select garagem_catalog_internal.reserve_own(p_id,p_garage_id,p_vehicle_id,p_start,p_end,p_mode,p_payment,p_agreement);
$$;
revoke all on function public.reserve_shared_garage(text,text,uuid,timestamptz,timestamptz,text,text,text) from public, anon, authenticated;
grant execute on function public.reserve_shared_garage(text,text,uuid,timestamptz,timestamptz,text,text,text) to authenticated;

create function garagem_catalog_internal.change_booking_status(p_id text, p_status text)
returns public.bookings language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); garage_key text; g public.garages%rowtype; b public.bookings%rowtype;
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  select garage_id into garage_key from public.bookings where id=p_id;
  if not found then raise exception 'Reserva não encontrada'; end if;
  select * into g from public.garages where id=garage_key for update;
  if not found then raise exception 'Reserva não encontrada'; end if;
  select * into b from public.bookings where id=p_id for update;
  if not found or (b.driver_id <> caller and g.owner_id <> caller) then raise exception 'Reserva não encontrada'; end if;
  if p_status is null then raise exception 'Situação inválida'; end if;
  if b.status=p_status then return b; end if;
  if not ((b.status='confirmed' and p_status in ('active','cancelled')) or (b.status='active' and p_status='completed'))
    then raise exception 'Transição inválida'; end if;
  if p_status='cancelled' and (caller<>b.driver_id or b.start_at<=now()) then raise exception 'Cancelamento não permitido'; end if;
  if p_status='active' and (now()<b.start_at-interval '30 minutes' or now()>=b.end_at) then raise exception 'Entrada fora do período'; end if;
  update public.bookings set status=p_status where id=p_id returning * into b;
  return b;
end $$;
revoke all on function garagem_catalog_internal.change_booking_status(text,text) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.change_booking_status(text,text) to authenticated;
create function public.change_shared_booking_status(p_id text, p_status text)
returns public.bookings language sql security invoker set search_path = '' as $$
  select garagem_catalog_internal.change_booking_status(p_id,p_status);
$$;
revoke all on function public.change_shared_booking_status(text,text) from public, anon, authenticated;
grant execute on function public.change_shared_booking_status(text,text) to authenticated;

create function garagem_catalog_internal.booking_access_details(p_id text)
returns table(private_address text, complement text, landmark text, access_instructions text)
language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  return query select g.private_address,g.complement,g.landmark,g.access_instructions
    from public.bookings b join public.garages g on g.id=b.garage_id
    where b.id=p_id and (g.owner_id=caller or (b.driver_id=caller and b.status in ('confirmed','active','completed')));
end $$;
revoke all on function garagem_catalog_internal.booking_access_details(text) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.booking_access_details(text) to authenticated;
create function public.shared_booking_access_details(p_id text)
returns table(private_address text, complement text, landmark text, access_instructions text)
language sql security invoker set search_path = '' as $$
  select * from garagem_catalog_internal.booking_access_details(p_id);
$$;
revoke all on function public.shared_booking_access_details(text) from public, anon, authenticated;
grant execute on function public.shared_booking_access_details(text) to authenticated;

-- PENDENTE: testes de concorrência, tratamento de falhas e integração antes
-- da implantação. Pagamentos permanecem simulados.
