-- Ensaio isolado: somente objetos temporários e dados fictícios; executar com ROLLBACK.
create temporary table objetos_teste (id uuid primary key, bucket text, path text);
create temporary table fotos_teste (vaga text, object_id uuid, path text, position integer);
create function pg_temp.fotos_prontas(vaga_id text) returns boolean language sql stable as $$
  select count(*) between 3 and 5 and count(o.id)=count(*) from fotos_teste p
    left join objetos_teste o on o.id=p.object_id and o.bucket='garage-photos' and o.path=p.path
  where p.vaga=vaga_id;
$$;
do $$ begin
  if pg_temp.fotos_prontas('vaga') then raise exception 'vaga sem fotos considerada pronta'; end if;
end $$;
insert into objetos_teste values
 ('11111111-1111-4111-8111-111111111111','garage-photos','conta/vaga/1.jpg'),
 ('22222222-2222-4222-8222-222222222222','garage-photos','conta/vaga/2.jpg'),
 ('33333333-3333-4333-8333-333333333333','garage-photos','conta/vaga/3.jpg');
insert into fotos_teste select 'vaga', id, path, row_number() over (order by path)-1 from objetos_teste;
do $$ begin
  if not pg_temp.fotos_prontas('vaga') then raise exception 'três fotos válidas recusadas'; end if;
end $$;
delete from objetos_teste where path='conta/vaga/3.jpg';
do $$ begin
  if pg_temp.fotos_prontas('vaga') then raise exception 'imagem removida não ocultou vaga'; end if;
end $$;
insert into objetos_teste values ('44444444-4444-4444-8444-444444444444','garage-photos','conta/vaga/3.jpg');
do $$ begin
  if pg_temp.fotos_prontas('vaga') then raise exception 'substituição de arquivo manteve validação anterior'; end if;
end $$;
update fotos_teste set object_id='44444444-4444-4444-8444-444444444444' where path='conta/vaga/3.jpg';
do $$ begin
  if not pg_temp.fotos_prontas('vaga') then raise exception 'imagem substituída e reassociada não foi reconhecida'; end if;
end $$;
