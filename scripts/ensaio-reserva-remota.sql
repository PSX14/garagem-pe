-- Ensaio isolado com IDs fictícios; não é migração nem deve ser implantado.
-- Ensaio de paridade das regras de reserva; nenhuma função é implantada.
begin;

create function pg_temp.within_schedule(
  p_start timestamptz, p_end timestamptz, p_days smallint[], p_open integer, p_close integer
) returns boolean language plpgsql immutable set search_path = pg_temp as $$
declare
  local_start timestamp := (p_start at time zone 'UTC') - interval '3 hours';
  local_end timestamp := (p_end at time zone 'UTC') - interval '3 hours';
  current_day timestamp;
begin
  if p_start is null or p_end is null or p_end <= p_start or p_days is null
     or p_open is null or p_close is null or p_open < 0 or p_close > 1440 or p_close <= p_open then return false; end if;
  if p_days @> array[0,1,2,3,4,5,6]::smallint[] and p_open = 0 and p_close = 1440 then return true; end if;
  if p_end - p_start > interval '7 days' then return false; end if;
  current_day := date_trunc('day', local_start);
  while current_day < local_end loop
    if not (extract(dow from current_day)::smallint = any(p_days))
      or greatest(local_start, current_day) < current_day + p_open * interval '1 minute'
      or least(local_end, current_day + interval '1 day') > current_day + p_close * interval '1 minute'
      then return false; end if;
    current_day := current_day + interval '1 day';
  end loop;
  return true;
end;
$$;

create function pg_temp.quote_reservation(
  p_hour_cents integer, p_day_cents integer, p_start timestamptz, p_end timestamptz, p_mode text
) returns table(total bigint, commission bigint, net bigint)
language plpgsql immutable set search_path = pg_temp as $$
declare amount numeric; duration_seconds numeric;
begin
  duration_seconds := extract(epoch from (p_end - p_start));
  if duration_seconds is null or duration_seconds < 3600 or p_hour_cents is null or p_hour_cents <= 0 then raise exception 'dados de reserva inválidos'; end if;
  if p_mode = 'hour' then amount := round(p_hour_cents * duration_seconds / 3600);
  elsif p_mode = 'day' and p_day_cents > 0 then amount := p_day_cents * ceil(duration_seconds / 86400);
  else raise exception 'modalidade de reserva inválida'; end if;
  if amount > 2147483647 then raise exception 'valor fora do limite'; end if;
  total := amount::bigint;
  commission := round(amount * 15 / 100)::bigint;
  net := total - commission;
  return next;
end;
$$;

do $$
declare result record;
begin
  -- 2030-01-07 é segunda-feira; Recife está três horas atrás de UTC.
  if not pg_temp.within_schedule('2030-01-07 11:00+00', '2030-01-07 13:00+00', array[1]::smallint[], 480, 600) then raise exception 'horário válido recusado'; end if;
  if pg_temp.within_schedule('2030-01-07 10:59+00', '2030-01-07 12:00+00', array[1]::smallint[], 480, 600) then raise exception 'entrada antecipada aceita'; end if;
  if pg_temp.within_schedule('2030-01-08 11:00+00', '2030-01-08 12:00+00', array[1]::smallint[], 480, 600) then raise exception 'dia indisponível aceito'; end if;
  if not pg_temp.within_schedule('2030-01-07 03:00+00', '2030-01-09 03:00+00', array[0,1,2,3,4,5,6]::smallint[], 0, 1440) then raise exception 'disponibilidade contínua recusada'; end if;
  select * into result from pg_temp.quote_reservation(1001, 5000, '2030-01-07 11:00+00', '2030-01-07 12:30+00', 'hour');
  if result.total <> 1502 or result.commission <> 225 or result.net <> 1277 then raise exception 'divisão horária incorreta'; end if;
  select * into result from pg_temp.quote_reservation(1001, 5000, '2030-01-07 11:00+00', '2030-01-08 12:00+00', 'day');
  if result.total <> 10000 or result.commission <> 1500 or result.net <> 8500 then raise exception 'divisão diária incorreta'; end if;
  begin perform pg_temp.quote_reservation(1000, null, '2030-01-07 11:00+00', '2030-01-07 11:59+00', 'hour'); raise exception 'duração curta aceita'; exception when raise_exception then if sqlerrm = 'duração curta aceita' then raise; end if; end;
end;
$$;

-- Completa o ensaio-regras-reserva.sql dentro da mesma transação temporária.
-- Não implantar: faltam migração, fotos, transições, privacidade completa e concorrência real.
create temporary table draft_garage (
  id text primary key, owner_id uuid not null, active boolean not null,
  capacity integer not null, days smallint[] not null, opens integer not null, closes integer not null,
  hourly integer not null, daily integer, accepted_vehicles text[] not null,
  private_address text not null, access_instructions text not null
) on commit drop;
create temporary table draft_booking (
  id text primary key, garage_id text not null, driver_id uuid not null,
  starts_at timestamptz not null, ends_at timestamptz not null, vehicle text not null, mode text not null,
  total bigint not null, commission bigint not null, net bigint not null, status text not null default 'confirmed'
) on commit drop;
revoke all on draft_garage, draft_booking from public, anon, authenticated;

create function pg_temp.reserve_draft(
  p_id text, p_garage text, p_start timestamptz, p_end timestamptz,
  p_vehicle text, p_mode text
) returns table(total bigint, commission bigint, net bigint)
language plpgsql security definer set search_path = pg_temp as $$
declare
  caller uuid := auth.uid(); g draft_garage%rowtype; old draft_booking%rowtype; amounts record; occupied bigint;
begin
  if caller is null then raise exception 'autenticação necessária'; end if;
  if p_id is null or length(trim(p_id)) not between 1 and 128 then raise exception 'identificador inválido'; end if;
  if p_start is null or p_end is null or p_start < now() or p_end <= p_start then raise exception 'horário inválido'; end if;
  select * into g from draft_garage where id = p_garage for update;
  if not found or not g.active then raise exception 'vaga indisponível'; end if;
  select * into old from draft_booking where id = p_id;
  if found then
    if old.driver_id <> caller or old.garage_id <> p_garage or old.starts_at <> p_start or old.ends_at <> p_end
      or old.vehicle is distinct from p_vehicle or old.mode is distinct from p_mode
      then raise exception 'identificador de reserva já usado'; end if;
    return query select old.total, old.commission, old.net; return;
  end if;
  if p_vehicle is null or not (p_vehicle = any(g.accepted_vehicles)) then raise exception 'veículo não aceito'; end if;
  if not pg_temp.within_schedule(p_start, p_end, g.days, g.opens, g.closes) then raise exception 'fora da disponibilidade'; end if;
  select * into amounts from pg_temp.quote_reservation(g.hourly, g.daily, p_start, p_end, p_mode);
  with events as (
    select greatest(starts_at, p_start) as instant, 1 as delta from draft_booking
      where garage_id = p_garage and status in ('confirmed','active') and starts_at < p_end and ends_at > p_start
    union all
    select least(ends_at, p_end), -1 from draft_booking
      where garage_id = p_garage and status in ('confirmed','active') and starts_at < p_end and ends_at > p_start
  ), counts as (select sum(delta) over (order by instant, delta rows unbounded preceding) as n from events)
  select coalesce(max(n), 0) into occupied from counts;
  if occupied >= g.capacity then raise exception 'vaga ocupada'; end if;
  insert into draft_booking (id, garage_id, driver_id, starts_at, ends_at, vehicle, mode, total, commission, net)
    values (p_id, p_garage, caller, p_start, p_end, p_vehicle, p_mode, amounts.total, amounts.commission, amounts.net);
  return query select amounts.total::bigint, amounts.commission::bigint, amounts.net::bigint;
end;
$$;
revoke all on function pg_temp.reserve_draft(text, text, timestamptz, timestamptz, text, text) from public, anon;
grant execute on function pg_temp.reserve_draft(text, text, timestamptz, timestamptz, text, text) to authenticated;

create function pg_temp.private_details_draft(p_garage text)
returns table(private_address text, access_instructions text)
language plpgsql security definer set search_path = pg_temp as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'autenticação necessária'; end if;
  return query select g.private_address, g.access_instructions from draft_garage g
    where g.id = p_garage and (g.owner_id = caller or exists (
      select 1 from draft_booking b where b.garage_id = g.id and b.driver_id = caller
        and b.status in ('confirmed', 'active', 'completed')
    ));
end;
$$;
revoke all on function pg_temp.private_details_draft(text) from public, anon;
grant execute on function pg_temp.private_details_draft(text) to authenticated;

-- Mesma linha bloqueada pela reserva; edição não pode invalidar reservas futuras.
create function pg_temp.update_availability_draft(
  p_garage text, p_capacity integer, p_days smallint[], p_opens integer,
  p_closes integer, p_vehicles text[]
) returns void language plpgsql security definer set search_path = pg_temp as $$
declare caller uuid := auth.uid(); g draft_garage%rowtype; occupied bigint;
begin
  if caller is null then raise exception 'autenticação necessária'; end if;
  select * into g from draft_garage where id = p_garage for update;
  if not found or g.owner_id <> caller then raise exception 'vaga não pertence à conta'; end if;
  if p_capacity is null or p_capacity not between 1 and 100 or p_days is null
    or cardinality(p_days) not between 1 and 7 or array_position(p_days, null) is not null
    or not (p_days <@ array[0,1,2,3,4,5,6]::smallint[])
    or p_opens is null or p_closes is null or p_opens < 0 or p_opens >= 1440
    or p_closes > 1440 or p_closes <= p_opens or p_vehicles is null
    or cardinality(p_vehicles) = 0 or array_position(p_vehicles, null) is not null
    or not (p_vehicles <@ array['car','motorcycle']::text[])
    then raise exception 'disponibilidade inválida'; end if;
  with events as (
    select greatest(starts_at, now()) as instant, 1 as delta from draft_booking
      where garage_id = p_garage and status in ('confirmed','active') and ends_at > now()
    union all
    select ends_at, -1 from draft_booking
      where garage_id = p_garage and status in ('confirmed','active') and ends_at > now()
  ), counts as (select sum(delta) over (order by instant, delta rows unbounded preceding) as n from events)
  select coalesce(max(n), 0) into occupied from counts;
  if occupied > p_capacity then raise exception 'capacidade menor que reservas existentes'; end if;
  if exists(select 1 from draft_booking b where b.garage_id = p_garage
      and b.status in ('confirmed','active') and b.ends_at > now()
      and (not (b.vehicle = any(p_vehicles)) or not pg_temp.within_schedule(b.starts_at, b.ends_at, p_days, p_opens, p_closes)))
    then raise exception 'alteração invalida reserva existente'; end if;
  update draft_garage set capacity=p_capacity, days=p_days, opens=p_opens, closes=p_closes, accepted_vehicles=p_vehicles where id=p_garage;
end;
$$;
revoke all on function pg_temp.update_availability_draft(text, integer, smallint[], integer, integer, text[]) from public, anon;
grant execute on function pg_temp.update_availability_draft(text, integer, smallint[], integer, integer, text[]) to authenticated;

-- Reservas e mudanças de disponibilidade seguem a mesma ordem de bloqueio.
create function pg_temp.change_status_draft(p_id text, p_status text)
returns void language plpgsql security definer set search_path = pg_temp as $$
declare caller uuid := auth.uid(); b draft_booking%rowtype; g draft_garage%rowtype; garage_key text;
begin
  if caller is null then raise exception 'autenticação necessária'; end if;
  select garage_id into garage_key from draft_booking where id = p_id;
  if not found then raise exception 'reserva não encontrada'; end if;
  select * into g from draft_garage where id = garage_key for update;
  if not found then raise exception 'reserva não encontrada'; end if;
  select * into b from draft_booking where id = p_id for update;
  if not found or (caller <> b.driver_id and caller <> g.owner_id) then raise exception 'reserva não encontrada'; end if;
  if p_status is null then raise exception 'situação inválida'; end if;
  if b.status = p_status then return; end if;
  if not ((b.status = 'confirmed' and p_status in ('active','cancelled')) or (b.status = 'active' and p_status = 'completed'))
    then raise exception 'transição inválida'; end if;
  if p_status = 'cancelled' and (caller <> b.driver_id or b.starts_at <= now()) then raise exception 'cancelamento não permitido'; end if;
  if p_status = 'active' and (now() < b.starts_at - interval '30 minutes' or now() >= b.ends_at) then raise exception 'entrada fora do período'; end if;
  update draft_booking set status = p_status where id = p_id;
end;
$$;
revoke all on function pg_temp.change_status_draft(text, text) from public, anon;
grant execute on function pg_temp.change_status_draft(text, text) to authenticated;

insert into draft_garage values ('vaga-teste', '11111111-1111-4111-8111-111111111111'::uuid, true, 1,
  array[0,1,2,3,4,5,6]::smallint[], 0, 1440, 1000, 5000, array['car'], 'Endereço privado de teste', 'Instruções privadas de teste');
select set_config('test.driver', '22222222-2222-4222-8222-222222222222', true);
select set_config('test.other', '33333333-3333-4333-8333-333333333333', true);
select set_config('test.owner', '11111111-1111-4111-8111-111111111111', true);
select set_config('request.jwt.claim.sub', current_setting('test.driver'), true);
set local role authenticated;
do $$
declare amounts record;
begin
  begin perform count(*) from pg_temp.draft_booking; raise exception 'acesso direto a reservas permitido';
    exception when insufficient_privilege then null; end;
  begin perform count(*) from pg_temp.draft_garage; raise exception 'acesso direto ao endereço permitido';
    exception when insufficient_privilege then null; end;
  begin perform pg_temp.update_availability_draft('vaga-teste', 3, array[0,1,2,3,4,5,6]::smallint[], 0, 1440, array['car']);
    raise exception 'motorista editou disponibilidade'; exception when raise_exception then if sqlerrm <> 'vaga não pertence à conta' then raise; end if; end;
  if exists(select 1 from pg_temp.private_details_draft('vaga-teste')) then raise exception 'endereço liberado antes da reserva'; end if;
  select * into amounts from pg_temp.reserve_draft('reserva-1', 'vaga-teste', '2035-01-01 12:00+00', '2035-01-01 14:00+00', 'car', 'hour');
  if not exists(select 1 from pg_temp.private_details_draft('vaga-teste')) then raise exception 'endereço negado ao motorista confirmado'; end if;
  begin perform pg_temp.reserve_draft('reserva-1', 'vaga-teste', '2035-01-01 12:00+00', '2035-01-01 14:00+00', 'car', 'day'); raise exception 'alteração na repetição aceita';
    exception when raise_exception then if sqlerrm <> 'identificador de reserva já usado' then raise; end if; end;
  if amounts.total <> 2000 or amounts.commission <> 300 or amounts.net <> 1700 then raise exception 'cálculo incorreto'; end if;
  select * into amounts from pg_temp.reserve_draft('reserva-1', 'vaga-teste', '2035-01-01 12:00+00', '2035-01-01 14:00+00', 'car', 'hour');
  begin perform pg_temp.reserve_draft('reserva-2', 'vaga-teste', '2035-01-01 13:00+00', '2035-01-01 15:00+00', 'car', 'hour'); raise exception 'sobreposição aceita';
    exception when raise_exception then if sqlerrm <> 'vaga ocupada' then raise; end if; end;
  begin perform pg_temp.reserve_draft('reserva-3', 'vaga-teste', '2035-01-01 14:00+00', '2035-01-01 15:00+00', 'motorcycle', 'hour'); raise exception 'veículo inválido aceito';
    exception when raise_exception then if sqlerrm <> 'veículo não aceito' then raise; end if; end;
end;
$$;
select set_config('request.jwt.claim.sub', current_setting('test.other'), true);
do $$ begin
  if exists(select 1 from pg_temp.private_details_draft('vaga-teste')) then raise exception 'endereço liberado a outra conta'; end if;
  begin perform pg_temp.reserve_draft('reserva-1', 'vaga-teste', '2035-01-01 12:00+00', '2035-01-01 14:00+00', 'car', 'hour'); raise exception 'identificador de outra conta aceito';
    exception when raise_exception then if sqlerrm <> 'identificador de reserva já usado' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', current_setting('test.owner'), true);
set local role authenticated;
do $$ begin
  if not exists(select 1 from pg_temp.private_details_draft('vaga-teste')) then raise exception 'endereço negado ao proprietário'; end if;
  begin perform pg_temp.change_status_draft('reserva-1', 'cancelled'); raise exception 'proprietário cancelou reserva';
    exception when raise_exception then if sqlerrm <> 'cancelamento não permitido' then raise; end if; end;
  begin perform pg_temp.update_availability_draft('vaga-teste', 1, array[0,1,2,3,4,5,6]::smallint[], 0, 1440, array['motorcycle']);
    raise exception 'remoção de veículo reservado aceita'; exception when raise_exception then if sqlerrm <> 'alteração invalida reserva existente' then raise; end if; end;
  begin perform pg_temp.update_availability_draft('vaga-teste', 1, array[0,1,2,3,4,5,6]::smallint[], 0, 60, array['car']);
    raise exception 'horário incompatível aceito'; exception when raise_exception then if sqlerrm <> 'alteração invalida reserva existente' then raise; end if; end;
  perform pg_temp.update_availability_draft('vaga-teste', 2, array[0,1,2,3,4,5,6]::smallint[], 0, 1440, array['car']);
end $$;
reset role;
select set_config('request.jwt.claim.sub', current_setting('test.other'), true);
set local role authenticated;
select * from pg_temp.reserve_draft('reserva-2', 'vaga-teste', '2035-01-01 13:00+00', '2035-01-01 15:00+00', 'car', 'hour');
reset role;
select set_config('request.jwt.claim.sub', current_setting('test.owner'), true);
set local role authenticated;
do $$ begin
  begin perform pg_temp.update_availability_draft('vaga-teste', 1, array[0,1,2,3,4,5,6]::smallint[], 0, 1440, array['car']);
    raise exception 'redução de capacidade aceita'; exception when raise_exception then if sqlerrm <> 'capacidade menor que reservas existentes' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', current_setting('test.driver'), true);
set local role authenticated;
do $$ begin
  begin perform pg_temp.change_status_draft('reserva-1', 'active'); raise exception 'entrada antecipada aceita';
    exception when raise_exception then if sqlerrm <> 'entrada fora do período' then raise; end if; end;
  perform pg_temp.change_status_draft('reserva-1', 'cancelled');
  if exists(select 1 from pg_temp.private_details_draft('vaga-teste')) then raise exception 'endereço liberado após cancelamento'; end if;
end $$;
reset role;
update draft_booking set starts_at = now() - interval '5 minutes', ends_at = now() + interval '1 hour' where id = 'reserva-2';
select set_config('request.jwt.claim.sub', current_setting('test.other'), true);
set local role authenticated;
do $$ begin
  perform pg_temp.change_status_draft('reserva-2', 'active');
  perform pg_temp.change_status_draft('reserva-2', 'completed');
  begin perform pg_temp.change_status_draft('reserva-2', 'active'); raise exception 'reserva concluída reaberta';
    exception when raise_exception then if sqlerrm <> 'transição inválida' then raise; end if; end;
end $$;
reset role;

do $$ begin
  if has_function_privilege('anon', 'pg_temp.reserve_draft(text,text,timestamptz,timestamptz,text,text)', 'EXECUTE')
    or has_function_privilege('anon', 'pg_temp.private_details_draft(text)', 'EXECUTE')
    or has_function_privilege('anon', 'pg_temp.update_availability_draft(text,integer,smallint[],integer,integer,text[])', 'EXECUTE')
    or has_function_privilege('anon', 'pg_temp.change_status_draft(text,text)', 'EXECUTE')
    then raise exception 'função acessível sem autenticação'; end if;
end $$;

rollback;
