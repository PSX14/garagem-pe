-- Executar apenas junto da proposta de catálogo e dentro de BEGIN/ROLLBACK.
-- Contas, endereços e vagas são fictícios e não devem ser persistidos.
insert into auth.users(id) values
  ('88888888-8888-4888-8888-888888888881'),
  ('88888888-8888-4888-8888-888888888882'),
  ('88888888-8888-4888-8888-888888888883'),
  ('88888888-8888-4888-8888-888888888884');
insert into auth.users(id,is_anonymous) values ('88888888-8888-4888-8888-888888888885',true);
insert into public.garages
  (id, owner_id, name, neighborhood, approximate_address, private_address, price_per_hour_cents,
   capacity, active, authorized, latitude, longitude, availability)
values ('ensaio-vaga-nao-publicar', '88888888-8888-4888-8888-888888888881',
  'Vaga fictícia', 'Bairro fictício', 'Local aproximado', 'Endereço privado fictício',
  1000, 2, true, true, -8.0, -34.0, '{"days":[1],"opens":"08:00","closes":"18:00"}'::jsonb);
insert into public.vehicles(id,user_id,label,plate,vehicle_type) values
  ('99999999-9999-4999-8999-999999999991', '88888888-8888-4888-8888-888888888882', 'Carro fictício', 'ABC1234', 'car');
insert into public.bookings(id,garage_id,driver_id,vehicle_id,start_at,end_at,total_cents,commission_cents,owner_net_cents,billing_mode,payment_method,booking_code)
values
  ('ensaio-reserva-1', 'ensaio-vaga-nao-publicar', '88888888-8888-4888-8888-888888888882', '99999999-9999-4999-8999-999999999991', '2035-01-01 12:00+00', '2035-01-01 14:00+00', 2000, 300, 1700, 'hour', 'pix', 'ENSAIO1'),
  ('ensaio-reserva-2', 'ensaio-vaga-nao-publicar', '88888888-8888-4888-8888-888888888882', '99999999-9999-4999-8999-999999999991', '2035-01-01 12:00+00', '2035-01-01 14:00+00', 2000, 300, 1700, 'hour', 'pix', 'ENSAIO2');
insert into public.bookings(id,garage_id,driver_id,vehicle_id,start_at,end_at,total_cents,commission_cents,owner_net_cents,billing_mode,payment_method,booking_code)
values ('ensaio-checkin', 'ensaio-vaga-nao-publicar', '88888888-8888-4888-8888-888888888882', '99999999-9999-4999-8999-999999999991', now()-interval '5 minutes', now()+interval '1 hour', 1000, 150, 850, 'hour', 'pix', 'ENSAIOCHECKIN');

select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888881', true);
set local role authenticated;
do $$ declare payload jsonb := '{"name":"Outra vaga","neighborhood":"Bairro fictício","approximate_address":"Local aproximado","private_address":"Endereço protegido","price_per_hour_cents":1500,"price_per_day_cents":null,"capacity":1,"amenities":["covered"],"vehicle_types":["car"],"latitude":-8.0,"longitude":-34.0,"space_type":"garage","width":2.5,"length":5,"availability":{"days":[1],"opens":"08:00","closes":"18:00"}}'::jsonb; begin
  begin perform public.create_shared_garage('ensaio-nova-vaga',payload,false); raise exception 'declaração dispensada';
    exception when raise_exception then if sqlerrm <> 'Confirme a autorização da vaga' then raise; end if; end;
  if exists(select 1 from public.garages where id='ensaio-nova-vaga') then raise exception 'vaga criada sem declaração'; end if;
  perform public.create_shared_garage('ensaio-nova-vaga',payload,true);
  if not exists(select 1 from public.garages where id='ensaio-nova-vaga' and private_address='Endereço protegido')
    or not exists(select 1 from public.shared_garage_catalog where id='ensaio-nova-vaga' and active) then raise exception 'publicação incompleta'; end if;
  perform public.create_shared_garage('ensaio-nova-vaga',payload,true);
  if (select count(*) from public.garages where id='ensaio-nova-vaga') <> 1 then raise exception 'repetição duplicou vaga'; end if;
  begin perform public.create_shared_garage('ensaio-nova-vaga',jsonb_set(payload,'{name}','"Outro nome"'),true); raise exception 'pedido divergente aceito';
    exception when raise_exception then if sqlerrm <> 'Identificador de vaga já usado' then raise; end if; end;
end $$;
select public.publish_own_garage('ensaio-vaga-nao-publicar');
do $$ begin
  if not exists(select 1 from public.shared_garage_catalog where id='ensaio-vaga-nao-publicar') then raise exception 'proprietário não consegue ler'; end if;
  begin perform public.vote_for_shared_garage('ensaio-vaga-nao-publicar'); raise exception 'voto próprio aceito';
    exception when raise_exception then if sqlerrm <> 'Voto não permitido' then raise; end if; end;
  begin update public.garages set capacity=1 where id='ensaio-vaga-nao-publicar'; raise exception 'redução de capacidade aceita';
    exception when raise_exception then if sqlerrm <> 'Capacidade menor que reservas existentes' then raise; end if; end;
  begin update public.garages set availability='{"days":[2],"opens":"08:00","closes":"18:00"}'::jsonb where id='ensaio-vaga-nao-publicar'; raise exception 'alteração de dia aceita';
    exception when raise_exception then if sqlerrm <> 'Alteração invalida reserva existente' then raise; end if; end;
  begin update public.garages set vehicle_types=array['motorcycle'] where id='ensaio-vaga-nao-publicar'; raise exception 'remoção de veículo aceito';
    exception when raise_exception then if sqlerrm <> 'Alteração invalida reserva existente' then raise; end if; end;
  begin update public.garages set private_address='Outro endereço' where id='ensaio-vaga-nao-publicar'; raise exception 'mudança de endereço com reservas aceita';
    exception when raise_exception then if sqlerrm <> 'Endereço não pode mudar com reservas existentes' then raise; end if; end;
end $$;
reset role;

select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888882', true);
set local role authenticated;
do $$ begin
  begin perform public.create_shared_garage('ensaio-nova-vaga','{"name":"Outra vaga","neighborhood":"Bairro fictício","approximate_address":"Local aproximado","private_address":"Endereço protegido","price_per_hour_cents":1500,"price_per_day_cents":null,"capacity":1,"amenities":["covered"],"vehicle_types":["car"],"latitude":-8.0,"longitude":-34.0,"space_type":"garage","width":2.5,"length":5,"availability":{"days":[1],"opens":"08:00","closes":"18:00"}}'::jsonb,true); raise exception 'publicação de outra conta aceita';
    exception when raise_exception then if sqlerrm <> 'Identificador de vaga já usado' then raise; end if; end;
  begin perform public.reserve_shared_garage('ensaio-antes-votos','ensaio-vaga-nao-publicar','99999999-9999-4999-8999-999999999991',
    '2035-01-01 15:00+00','2035-01-01 16:30+00','hour','pix','academico-1'); raise exception 'reserva antes dos votos aceita';
    exception when raise_exception then if sqlerrm <> 'Vaga indisponível' then raise; end if; end;
  if public.vote_for_shared_garage('ensaio-vaga-nao-publicar') <> 1 or public.vote_for_shared_garage('ensaio-vaga-nao-publicar') <> 1
    then raise exception 'voto duplicado contado'; end if;
  if public.vote_for_shared_garage('ensaio-nova-vaga') <> 1 then raise exception 'primeiro voto da nova vaga ausente'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888885', true);
set local role authenticated;
do $$ begin
  begin perform public.vote_for_shared_garage('ensaio-vaga-nao-publicar'); raise exception 'voto anônimo aceito';
    exception when raise_exception then if sqlerrm <> 'Conta cadastrada necessária' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888883', true);
set local role authenticated;
do $$ begin if public.vote_for_shared_garage('ensaio-vaga-nao-publicar') <> 2 or public.vote_for_shared_garage('ensaio-nova-vaga') <> 2 then raise exception 'segundo voto ausente'; end if; end $$;
reset role;
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888884', true);
set local role authenticated;
do $$ begin if public.vote_for_shared_garage('ensaio-vaga-nao-publicar') <> 3 or public.vote_for_shared_garage('ensaio-nova-vaga') <> 3 then raise exception 'terceiro voto ausente'; end if; end $$;
reset role;
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888882', true);
set local role authenticated;
do $$ declare amount integer; vehicle_snapshot text; contract_version text; accepted_at timestamptz; code1 text; code2 text; begin
  if not exists(select 1 from public.shared_garage_catalog where id='ensaio-vaga-nao-publicar') then raise exception 'vaga ativa não aparece'; end if;
  if exists(select 1 from public.garages where id='ensaio-vaga-nao-publicar') then raise exception 'vaga privada exposta'; end if;
  begin
    update public.shared_garage_catalog set name='Alteração indevida' where id='ensaio-vaga-nao-publicar';
    raise exception 'escrita direta aceita';
  exception when insufficient_privilege then null; end;
  begin perform public.publish_own_garage('ensaio-vaga-nao-publicar'); raise exception 'publicação de vaga alheia aceita';
    exception when raise_exception then if sqlerrm <> 'Vaga não autorizada' then raise; end if; end;
  select total_cents, vehicle_type_snapshot, agreement_version, agreement_accepted_at, booking_code into amount, vehicle_snapshot, contract_version, accepted_at, code1 from public.reserve_shared_garage(
    'ensaio-reserva-3','ensaio-vaga-nao-publicar','99999999-9999-4999-8999-999999999991',
    '2035-01-01 15:00+00','2035-01-01 16:30+00','hour','pix','academico-1');
  if amount <> 1500 or vehicle_snapshot <> 'car' or contract_version <> 'academico-1' or accepted_at is null or code1 !~ '^[A-F0-9]{12}$' then raise exception 'valor, veículo ou contrato incorreto'; end if;
  if not exists(select 1 from public.shared_booking_access_details('ensaio-reserva-3') where private_address='Endereço privado fictício') then raise exception 'endereço não liberado ao motorista confirmado'; end if;
  perform public.change_shared_booking_status('ensaio-checkin','active');
  perform public.change_shared_booking_status('ensaio-checkin','completed');
  begin perform public.change_shared_booking_status('ensaio-checkin','active'); raise exception 'transição reversa aceita';
    exception when raise_exception then if sqlerrm <> 'Transição inválida' then raise; end if; end;
  begin perform public.change_shared_booking_status('ensaio-reserva-3','active'); raise exception 'entrada antecipada aceita';
    exception when raise_exception then if sqlerrm <> 'Entrada fora do período' then raise; end if; end;
  select booking_code into code2 from public.reserve_shared_garage('ensaio-reserva-3','ensaio-vaga-nao-publicar','99999999-9999-4999-8999-999999999991',
    '2035-01-01 15:00+00','2035-01-01 16:30+00','hour','pix','academico-1');
  if code1 <> code2 then raise exception 'repetição gerou outro código'; end if;
  begin perform public.reserve_shared_garage('ensaio-reserva-4','ensaio-vaga-nao-publicar','99999999-9999-4999-8999-999999999991',
    '2035-01-01 12:00+00','2035-01-01 13:00+00','hour','pix','academico-1'); raise exception 'reserva sobreposta aceita';
    exception when raise_exception then if sqlerrm <> 'Vaga ocupada' then raise; end if; end;
  begin perform public.reserve_shared_garage('ensaio-reserva-5','ensaio-vaga-nao-publicar','99999999-9999-4999-8999-999999999991',
    '2035-01-01 17:00+00','2035-01-01 18:00+00','hour','pix',null); raise exception 'reserva sem aceite aceita';
    exception when raise_exception then if sqlerrm <> 'Dados de reserva inválidos' then raise; end if; end;
end $$;
reset role;

select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888883', true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.shared_booking_access_details('ensaio-reserva-3')) then raise exception 'endereço liberado a pessoa não participante'; end if;
  begin perform public.change_shared_booking_status('ensaio-reserva-3','cancelled'); raise exception 'cancelamento por terceiro aceito';
    exception when raise_exception then if sqlerrm <> 'Reserva não encontrada' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888881', true);
set local role authenticated;
do $$ begin
  if not exists(select 1 from public.shared_booking_access_details('ensaio-reserva-3')) then raise exception 'endereço negado ao proprietário'; end if;
  begin perform public.change_shared_booking_status('ensaio-reserva-3','cancelled'); raise exception 'cancelamento pelo proprietário aceito';
    exception when raise_exception then if sqlerrm <> 'Cancelamento não permitido' then raise; end if; end;
end $$;
update public.garages set active=false, price_per_hour_cents=1200 where id='ensaio-vaga-nao-publicar';
update public.garages set private_address='Novo endereço protegido' where id='ensaio-nova-vaga';
do $$ begin
  if not exists(select 1 from public.shared_garage_catalog where id='ensaio-vaga-nao-publicar') then raise exception 'proprietário não vê vaga pausada'; end if;
  if not exists(select 1 from public.shared_garage_catalog where id='ensaio-vaga-nao-publicar' and not active and price_per_hour_cents=1200) then raise exception 'projeção desatualizada'; end if;
  if not exists(select 1 from public.shared_garage_catalog where id='ensaio-nova-vaga' and verification_votes=0 and verification_round=2) then raise exception 'votação não reiniciada'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.garage_verification_votes where garage_id='ensaio-nova-vaga' and verification_round=1) <> 3 then raise exception 'histórico de votos perdido'; end if;
end $$;
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888882', true);
set local role authenticated;
do $$ begin
  if public.vote_for_shared_garage('ensaio-nova-vaga') <> 1 then raise exception 'voto na nova rodada falhou'; end if;
  if exists(select 1 from public.shared_garage_catalog where id='ensaio-vaga-nao-publicar') then raise exception 'vaga pausada exposta'; end if;
  update public.vehicles set label='Outro nome' where id='99999999-9999-4999-8999-999999999991';
  if not exists(select 1 from public.bookings where id='ensaio-reserva-3' and garage_name_snapshot='Vaga fictícia'
    and vehicle_label_snapshot='Carro fictício' and vehicle_plate_snapshot='ABC1234' and hourly_price_snapshot=1000)
    then raise exception 'dados históricos da reserva não foram preservados'; end if;
  perform public.change_shared_booking_status('ensaio-reserva-3','cancelled');
  if exists(select 1 from public.shared_booking_access_details('ensaio-reserva-3')) then raise exception 'endereço exposto após cancelamento'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform count(*) from public.shared_garage_catalog; raise exception 'catálogo acessível a anônimo';
    exception when insufficient_privilege then null; end;
end $$;
reset role;
