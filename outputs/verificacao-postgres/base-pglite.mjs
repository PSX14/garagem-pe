import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
const db = new PGlite();
const owner='11111111-1111-4111-8111-111111111111', driver='22222222-2222-4222-8222-222222222222', voter2='33333333-3333-4333-8333-333333333333', voter3='44444444-4444-4444-8444-444444444444';
const vehicle='55555555-5555-4555-8555-555555555555';
const ids=['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'];
const paths=ids.map((_,i)=>`${owner}/vaga-1/foto-${i}.jpg`);
const check=(condition,message)=>{if(!condition)throw new Error(message)};
async function as(user) { await db.exec(`reset role; select set_config('request.jwt.claim.sub','${user}',false); set role authenticated;`); }
try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth; create schema storage;
    grant usage on schema auth,storage to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table auth.users(id uuid primary key,is_anonymous boolean not null default false,raw_user_meta_data jsonb default '{}');
    create table public.garages(id text primary key,owner_id uuid references auth.users(id),name text not null,neighborhood text not null,approximate_address text not null,private_address text not null,complement text not null default '',landmark text not null default '',description text not null default '',rules text not null default '',access_instructions text not null default '',price_per_hour_cents integer not null,price_per_day_cents integer,capacity integer not null,amenities text[] not null default '{}',active boolean not null default false,authorized boolean not null default false,latitude double precision not null,longitude double precision not null,availability jsonb not null,vehicle_types text[] not null default '{car,motorcycle}',photos text[] not null default '{}',created_at timestamptz default now(),updated_at timestamptz default now());
    create table public.vehicles(id uuid primary key,user_id uuid references auth.users(id),label text not null,plate text not null,vehicle_type text not null,created_at timestamptz default now(),unique(user_id,plate));
    create table public.bookings(id text primary key,garage_id text references public.garages(id),driver_id uuid references auth.users(id),vehicle_id uuid references public.vehicles(id),start_at timestamptz not null,end_at timestamptz not null,total_cents integer not null,commission_cents integer not null,owner_net_cents integer not null,billing_mode text not null,payment_method text not null,status text not null default 'confirmed',booking_code text unique not null,created_at timestamptz default now());
    create table storage.objects(id uuid primary key,bucket_id text,name text,owner_id text,owner uuid);
    alter table public.garages enable row level security; alter table public.vehicles enable row level security; alter table public.bookings enable row level security; alter table storage.objects enable row level security;
    grant select,insert,update,delete on public.garages,public.vehicles to authenticated; grant select on public.bookings,storage.objects to authenticated;
    create policy garage_own on public.garages for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
    create policy vehicle_own on public.vehicles for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
    create policy booking_participants on public.bookings for select to authenticated using(driver_id=auth.uid() or exists(select 1 from public.garages g where g.id=garage_id and g.owner_id=auth.uid()));
    create policy owner_storage on storage.objects for select to authenticated using(owner_id=auth.uid()::text);
    insert into auth.users(id,raw_user_meta_data) values ('${owner}','{"full_name":"Proprietário fictício"}'),('${driver}','{"full_name":"Motorista fictício"}'),('${voter2}','{}'),('${voter3}','{}');
    insert into public.vehicles(id,user_id,label,plate,vehicle_type) values ('${vehicle}','${driver}','Carro fictício','ABC1D23','car');
  `);
  await db.exec(await readFile('../../scripts/proposta-catalogo-compartilhado.sql','utf8'));
  await db.exec(await readFile('../../scripts/proposta-fotos-compartilhadas.sql','utf8'));
  await db.exec(await readFile('../../scripts/proposta-status-vaga-remota.sql','utf8'));
  await db.exec(await readFile('../../scripts/proposta-edicao-vaga-remota.sql','utf8'));
  const payload={name:'Vaga fictícia',neighborhood:'Centro',approximate_address:'Região central',private_address:'Endereço privado fictício',access_instructions:'Instrução privada',price_per_hour_cents:1000,price_per_day_cents:null,capacity:1,amenities:['covered'],vehicle_types:['car'],latitude:-8,longitude:-34,space_type:'garage',width:2.5,length:5,availability:{days:[0,1,2,3,4,5,6],opens:'00:00',closes:'24:00'}};
  await as(owner);
  await db.query('select public.create_shared_garage($1,$2::jsonb,true)',['vaga-1',JSON.stringify(payload)]);
  await db.query('select public.create_shared_garage($1,$2::jsonb,true)',['vaga-1',JSON.stringify(payload)]);
  await as(driver);
  check((await db.query('select count(*)::int as n from public.shared_garage_catalog')).rows[0].n===0,'vaga sem fotos exposta');
  await db.exec('reset role');
  for(let i=0;i<3;i++) await db.query('insert into storage.objects(id,bucket_id,name,owner_id) values($1,$2,$3,$4)',[ids[i],'garage-photos',paths[i],owner]);
  await as(owner); await db.query('select public.set_shared_garage_photos($1,$2::text[])',['vaga-1',paths]);
  await as(driver); check((await db.query('select count(*)::int as n from public.shared_garage_catalog')).rows[0].n===1,'vaga com fotos não exposta');
  const args=['reserva-1','vaga-1',vehicle,'2035-01-01T12:00:00Z','2035-01-01T13:00:00Z','hour','pix','academico-1'];
  const query='select (public.reserve_shared_garage($1,$2,$3::uuid,$4::timestamptz,$5::timestamptz,$6,$7,$8)).*';
  let denied=false;
  try { await db.query(query,args); } catch(error) { denied=error.message.includes('Vaga indisponível'); }
  check(denied,'reserva sem três votos foi aceita');
  await db.query('select public.vote_for_shared_garage($1)',['vaga-1']);
  await as(voter2); await db.query('select public.vote_for_shared_garage($1)',['vaga-1']);
  await as(voter3); await db.query('select public.vote_for_shared_garage($1)',['vaga-1']);
  await as(driver);
  const booking=(await db.query(query,args)).rows[0];
  check(booking.total_cents===1000 && booking.commission_cents===150 && booking.owner_net_cents===850,'cálculo incorreto');
  const again=(await db.query(query,args)).rows[0]; check(again.booking_code===booking.booking_code,'repetição não idempotente');
  denied=false; try { await db.query(query,['reserva-2',...args.slice(1)]); } catch(error) { denied=error.message.includes('Vaga ocupada'); }
  check(denied,'duas reservas ocupam uma vaga de capacidade um');
  await as(owner);
  const currentRevision=(await db.query("select revision from public.garages where id='vaga-1'")).rows[0].revision;
  denied=false; try { await db.query('select * from public.edit_shared_garage($1,$2::bigint,$3::jsonb,true,$4::uuid)',['vaga-1',currentRevision,JSON.stringify({...payload,vehicle_types:['motorcycle']}),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']); } catch(error) { denied=error.message.includes('invalida reserva'); }
  check(denied,'edição que invalida reserva existente foi aceita');
  await as(driver);
  check((await db.query('select * from public.shared_booking_access_details($1)',['reserva-1'])).rows[0].private_address==='Endereço privado fictício','participante sem acesso');
  await as(voter2); check((await db.query('select * from public.shared_booking_access_details($1)',['reserva-1'])).rows.length===0,'terceiro acessou endereço');
  await as(driver); await db.query("select public.change_shared_booking_status($1,'cancelled')",['reserva-1']);
  check((await db.query('select * from public.shared_booking_access_details($1)',['reserva-1'])).rows.length===0,'cancelamento não revogou acesso');
  await as(owner);
  const previous=(await db.query("select revision from public.garages where id='vaga-1'")).rows[0].revision;
  const request='66666666-6666-4666-8666-666666666666';
  const pauseArgs=['vaga-1',previous,false,request];
  const paused=(await db.query('select * from public.change_shared_garage_status($1,$2::bigint,$3,$4::uuid)',pauseArgs)).rows[0];
  check(paused.result_active===false && Number(paused.result_revision)===Number(previous)+1,'pausa não atualizou revisão');
  const repeat=(await db.query('select * from public.change_shared_garage_status($1,$2::bigint,$3,$4::uuid)',pauseArgs)).rows[0];
  check(repeat.result_revision===paused.result_revision,'repetição de pausa alterou revisão');
  denied=false; try { await db.query('select * from public.change_shared_garage_status($1,$2::bigint,$3,$4::uuid)',['vaga-1',previous,true,'77777777-7777-4777-8777-777777777777']); } catch(error) { denied=error.message.includes('outro aparelho'); }
  check(denied,'revisão antiga alterou a vaga');
  await as(driver); check((await db.query('select count(*)::int as n from public.shared_garage_catalog')).rows[0].n===0,'vaga pausada permaneceu visível');
  denied=false; try { await db.query('select * from public.change_shared_garage_status($1,$2::bigint,$3,$4::uuid)',['vaga-1',paused.result_revision,true,'88888888-8888-4888-8888-888888888888']); } catch(error) { denied=error.message.includes('não encontrada'); }
  check(denied,'outra conta alterou a vaga');
  await as(owner);
  denied=false; try { await db.query("update public.garages set name='Sobrescrita' where id='vaga-1'"); } catch(error) { denied=error.code==='42501'; }
  check(denied,'edição direta contornou revisão');
  const editRequest='99999999-9999-4999-8999-999999999999';
  const editPayload={...payload,name:'Nome atualizado'};
  const editArgs=['vaga-1',paused.result_revision,JSON.stringify(editPayload),true,editRequest];
  const editQuery='select * from public.edit_shared_garage($1,$2::bigint,$3::jsonb,$4,$5::uuid)';
  const edited=(await db.query(editQuery,editArgs)).rows[0];
  check(Number(edited.result_revision)===Number(paused.result_revision)+1,'edição não incrementou revisão');
  check((await db.query(editQuery,editArgs)).rows[0].result_revision===edited.result_revision,'repetição de edição não idempotente');
  denied=false; try { await db.query(editQuery,['vaga-1',paused.result_revision,JSON.stringify({...editPayload,name:'Outro'}),true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']); } catch(error) { denied=error.message.includes('outro aparelho'); }
  check(denied,'edição com revisão antiga foi aceita');
  check((await db.query("select name from public.garages where id='vaga-1'")).rows[0].name==='Nome atualizado','edição alterou dados incorretamente');
  const votesBefore=(await db.query("select verification_votes from public.shared_garage_catalog where id='vaga-1'")).rows[0].verification_votes;
  check(votesBefore===3,'edição somente de nome modificou os votos');
  await db.query(editQuery,['vaga-1',edited.result_revision,JSON.stringify({...editPayload,private_address:'Novo endereço fictício'}),true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']);
  check((await db.query("select verification_votes from public.shared_garage_catalog where id='vaga-1'")).rows[0].verification_votes===0,'alteração de endereço não reiniciou votos');
  const resolve='select * from public.resolve_shared_garage_change($1,$2::bigint,$3::uuid,$4,$5,$6::jsonb)';
  const resolvedApplied=(await db.query(resolve,['vaga-1',previous,request,'status',false,null])).rows[0];
  check(resolvedApplied.result_status==='applied' && resolvedApplied.result_revision===paused.result_revision,'operação aplicada não reconhecida');
  const resolvedEdit=(await db.query(resolve,['vaga-1',paused.result_revision,editRequest,'edit',null,JSON.stringify(editPayload)])).rows[0];
  check(resolvedEdit.result_status==='applied' && resolvedEdit.result_revision===edited.result_revision,'edição aplicada não reconhecida');
  denied=false; try { await db.query(resolve,['vaga-1',paused.result_revision,editRequest,'edit',null,JSON.stringify({...editPayload,name:'Outro'})]); } catch(error) { denied=error.message.includes('já usado'); }
  check(denied,'reconciliação aceitou edição divergente');
  const cancelId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const current=(await db.query("select revision from public.garages where id='vaga-1'")).rows[0].revision;
  const cancelArgs=['vaga-1',current,cancelId,'status',true,null];
  check((await db.query(resolve,cancelArgs)).rows[0].result_status==='cancelled','descarte não confirmado');
  check((await db.query(resolve,cancelArgs)).rows[0].result_status==='cancelled','descarte não é idempotente');
  denied=false; try { await db.query(resolve,['vaga-1',current,cancelId,'status',false,null]); } catch(error) { denied=error.message.includes('já usado'); }
  check(denied,'descarte aceitou dados divergentes');
  denied=false; try { await db.query('select * from public.change_shared_garage_status($1,$2::bigint,$3,$4::uuid)',['vaga-1',current,true,cancelId]); } catch(error) { denied=error.message.includes('cancelada'); }
  check(denied,'pedido de status atrasado foi aplicado');
  const cancelEdit='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  await db.query(resolve,['vaga-1',current,cancelEdit,'edit',null,JSON.stringify(editPayload)]);
  denied=false; try { await db.query(editQuery,['vaga-1',current,JSON.stringify(editPayload),true,cancelEdit]); } catch(error) { denied=error.message.includes('cancelada'); }
  check(denied,'edição atrasada foi aplicada');
  await as(driver);
  denied=false; try { await db.query(resolve,cancelArgs); } catch(error) { denied=error.message.includes('não encontrada'); }
  check(denied,'outra conta resolveu alteração da vaga');
  await as(owner);
  const dailyPayload={...editPayload,private_address:'Novo endereço fictício',price_per_day_cents:5000};
  const dailyRevision=(await db.query(editQuery,['vaga-1',current,JSON.stringify(dailyPayload),true,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'])).rows[0].result_revision;
  await db.query('select * from public.change_shared_garage_status($1,$2::bigint,$3,$4::uuid)',['vaga-1',dailyRevision,true,'ffffffff-ffff-4fff-8fff-ffffffffffff']);
  await as(driver); await db.query('select public.vote_for_shared_garage($1)',['vaga-1']);
  await as(voter2); await db.query('select public.vote_for_shared_garage($1)',['vaga-1']);
  await as(voter3); await db.query('select public.vote_for_shared_garage($1)',['vaga-1']);
  await as(driver);
  const daily=(await db.query(query,['reserva-dia','vaga-1',vehicle,'2035-01-02T12:00:00Z','2035-01-03T13:00:00Z','day','pix','academico-1'])).rows[0];
  check(daily.total_cents===10000 && daily.commission_cents===1500 && daily.owner_net_cents===8500,'valor de 25 horas por diária incorreto');
  console.log('PASS: publicação, fotos, votos, reserva, privacidade e cancelamento no banco isolado.');
} catch(error) { console.error('FAIL:',error.message); process.exitCode=1; } finally { await db.close(); }
