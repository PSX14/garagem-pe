-- Executar somente após as propostas e o ensaio de catálogo, dentro de BEGIN/ROLLBACK.
reset role;
do $$ begin
  begin
    insert into public.bookings(id,garage_id,driver_id,vehicle_id,start_at,end_at,total_cents,commission_cents,owner_net_cents,billing_mode,payment_method,booking_code,agreement_version)
      select 'ensaio-sem-fotos',garage_id,driver_id,vehicle_id,start_at,end_at,total_cents,commission_cents,owner_net_cents,billing_mode,payment_method,'SEMFOTOS01','academico-1' from public.bookings where id='ensaio-reserva-1';
    raise exception 'reserva sem fotos aceita';
  exception when raise_exception then if sqlerrm <> 'Vaga indisponível' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888882',true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.shared_garage_catalog where id='ensaio-nova-vaga') then raise exception 'vaga sem fotos apareceu para outra conta'; end if;
  begin perform public.set_shared_garage_photos('ensaio-nova-vaga',array['x','y','z']); raise exception 'outra conta conseguiu publicar fotos';
    exception when raise_exception then if sqlerrm <> 'Vaga não autorizada' then raise; end if; end;
  begin insert into public.shared_garage_photos(garage_id,path,position) values ('ensaio-nova-vaga','indevido',0); raise exception 'escrita direta permitida';
    exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888881',true);
set local role authenticated;
do $$ begin
  if not exists(select 1 from public.shared_garage_catalog where id='ensaio-nova-vaga') then raise exception 'proprietário perdeu acesso à vaga sem fotos'; end if;
  begin perform public.set_shared_garage_photos('ensaio-nova-vaga',array['x','y']); raise exception 'quantidade inválida aceita';
    exception when raise_exception then if sqlerrm <> 'Selecione de três a cinco fotos diferentes' then raise; end if; end;
  begin perform public.set_shared_garage_photos('ensaio-nova-vaga',array['x','y','z']); raise exception 'fotos não autorizadas aceitas';
    exception when raise_exception then if sqlerrm <> 'Foto indisponível ou não autorizada' then raise; end if; end;
  if exists(select 1 from public.shared_garage_photos where garage_id='ensaio-nova-vaga') then raise exception 'fotos inválidas foram associadas'; end if;
end $$;
reset role;
