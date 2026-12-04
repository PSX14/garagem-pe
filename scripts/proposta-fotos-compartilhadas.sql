-- PROPOSTA NÃO IMPLANTADA. Requer proposta-catalogo-compartilhado.sql.
-- Não habilitar antes de validar RLS, disponibilidade de arquivos e concorrência.
create table public.shared_garage_photos (
  garage_id text not null references public.shared_garage_catalog(id) on delete restrict,
  path text not null,
  object_id uuid not null,
  position smallint not null check (position between 0 and 4),
  primary key (garage_id, position),
  unique (garage_id, path)
);
alter table public.shared_garage_photos enable row level security;
revoke all on public.shared_garage_photos from public, anon, authenticated;
grant select on public.shared_garage_photos to authenticated;

-- A função interna evita recursão de RLS entre catálogo, fotos e Storage.
create function garagem_catalog_internal.photos_ready(p_id text)
returns boolean language sql stable security definer set search_path='' as $$
  select count(*) between 3 and 5 and count(o.id)=count(*) from public.shared_garage_photos p
  left join storage.objects o on o.id=p.object_id and o.bucket_id='garage-photos' and o.name=p.path
  where p.garage_id=p_id;
$$;
revoke all on function garagem_catalog_internal.photos_ready(text) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.photos_ready(text) to authenticated;

-- O proprietário ainda pode consultar a vaga enquanto prepara as fotos.
drop policy catalog_read on public.shared_garage_catalog;
create policy catalog_read on public.shared_garage_catalog for select to authenticated
  using ((select garagem_catalog_internal.registered_account()) and (owner_id=(select auth.uid()) or (active and garagem_catalog_internal.photos_ready(id))));
create policy shared_photos_read on public.shared_garage_photos for select to authenticated
  using (exists (select 1 from public.shared_garage_catalog c where c.id=garage_id and (c.active or c.owner_id=(select auth.uid()))));

-- Esta política soma-se às políticas existentes: apenas arquivos listados em
-- uma vaga ativa são acessíveis a outras contas autenticadas.
create policy "shared garage photos select" on storage.objects for select to authenticated
  using (bucket_id='garage-photos' and exists (
    select 1 from public.shared_garage_photos p join public.shared_garage_catalog c on c.id=p.garage_id
    where p.object_id=storage.objects.id and p.path=storage.objects.name and c.active
  ));

create function garagem_catalog_internal.set_shared_photos(p_id text, p_paths text[])
returns void language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid(); g public.garages%rowtype; p text; current_paths text[];
  current_ids uuid[]; new_ids uuid[] := '{}'; object_key uuid;
begin
  if caller is null then raise exception 'Autenticação necessária'; end if;
  if not garagem_catalog_internal.registered_account() then raise exception 'Conta cadastrada necessária'; end if;
  select * into g from public.garages where id=p_id for update;
  if not found or g.owner_id<>caller or not g.authorized then raise exception 'Vaga não autorizada'; end if;
  if not exists(select 1 from public.shared_garage_catalog where id=p_id) then raise exception 'Vaga não publicada'; end if;
  if p_paths is null or cardinality(p_paths) not between 3 and 5 or array_position(p_paths, null) is not null
    or (select count(distinct x) from unnest(p_paths) x) <> cardinality(p_paths)
    then raise exception 'Selecione de três a cinco fotos diferentes'; end if;
  foreach p in array p_paths loop
    if split_part(p,'/',1) <> caller::text or split_part(p,'/',2) <> p_id
      or array_length(string_to_array(p,'/'),1) <> 3 or split_part(p,'/',3) !~* '^[a-zA-Z0-9_-]+\.(jpe?g|png|webp|heic|heif)$'
      then raise exception 'Foto indisponível ou não autorizada'; end if;
    -- Bloqueia exclusão e alteração do caminho até a associação ser confirmada.
    select o.id into object_key from storage.objects o where o.bucket_id='garage-photos' and o.name=p and coalesce(o.owner_id,o.owner::text)=caller::text for share;
    if not found then raise exception 'Foto indisponível ou não autorizada'; end if;
    new_ids := array_append(new_ids, object_key);
  end loop;
  select array_agg(path order by position), array_agg(object_id order by position) into current_paths, current_ids from public.shared_garage_photos where garage_id=p_id;
  if current_paths is not distinct from p_paths and current_ids is not distinct from new_ids then return; end if;
  delete from public.shared_garage_photos where garage_id=p_id;
  insert into public.shared_garage_photos(garage_id,path,object_id,position)
    select p_id, value, new_ids[ordinality], (ordinality-1)::smallint from unnest(p_paths) with ordinality as x(value,ordinality);
  -- Mudança nas fotos reinicia a rodada, mantendo os votos antigos para auditoria.
  if current_paths is not null then
    update public.shared_garage_catalog set verification_round=verification_round+1, verification_votes=0 where id=p_id;
  end if;
end $$;
revoke all on function garagem_catalog_internal.set_shared_photos(text,text[]) from public, anon, authenticated;
grant execute on function garagem_catalog_internal.set_shared_photos(text,text[]) to authenticated;
create function public.set_shared_garage_photos(p_id text, p_paths text[])
returns void language sql security invoker set search_path='' as $$
  select garagem_catalog_internal.set_shared_photos(p_id,p_paths);
$$;
revoke all on function public.set_shared_garage_photos(text,text[]) from public, anon, authenticated;
grant execute on function public.set_shared_garage_photos(text,text[]) to authenticated;

create function garagem_catalog_internal.guard_booking_photos()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.agreement_version='academico-1' then
    -- A reserva já bloqueia a vaga. Retém também os objetos existentes até o
    -- fim da transação, impedindo exclusão ou renomeação durante a confirmação.
    perform o.id from storage.objects o join public.shared_garage_photos p
      on p.object_id=o.id and o.bucket_id='garage-photos' and o.name=p.path
      where p.garage_id=new.garage_id order by o.id for share of o;
    if not garagem_catalog_internal.photos_ready(new.garage_id) then raise exception 'Vaga indisponível'; end if;
  end if;
  return new;
end $$;
revoke all on function garagem_catalog_internal.guard_booking_photos() from public, anon, authenticated;
create trigger require_shared_photos before insert on public.bookings
  for each row execute function garagem_catalog_internal.guard_booking_photos();
