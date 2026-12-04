import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import net from 'node:net';
import { createRequire } from 'node:module';

const root = process.cwd();
const pg = createRequire(path.join(root, 'package.json'))('pg');
const binary = path.join(root, 'binarios', 'pgsql', 'bin');
const runDir = path.join(root, `ensaio-${randomUUID()}`);
const dataDir = path.join(runDir, 'dados');
const passFile = path.join(runDir, 'senha-temporaria.txt');
const logFile = path.join(runDir, 'postgres.log');
const password = randomBytes(24).toString('hex');
let port;
const owner='11111111-1111-4111-8111-111111111111', driver='22222222-2222-4222-8222-222222222222', voter2='33333333-3333-4333-8333-333333333333', voter3='44444444-4444-4444-8444-444444444444';
const vehicle='55555555-5555-4555-8555-555555555555';
const secondVehicle='66666666-6666-4666-8666-666666666666';
const guest='12121212-1212-4212-8212-121212121212';
const ids=['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'];
const paths=ids.map((_,i)=>`${owner}/vaga-1/foto-${i}.jpg`);
let started = false;
const clients = [];
function run(program,args) {
  // O servidor não deve herdar os pipes usados pelo processo que aguarda o pg_ctl.
  const result = spawnSync(path.join(binary,`${program}.exe`),args,{encoding:'utf8',windowsHide:true,stdio:program === 'pg_ctl' && args.includes('start') ? 'ignore' : 'pipe'});
  if (result.status !== 0) throw new Error(`${program} falhou: ${result.stderr || result.stdout}`);
}
function check(condition,message) { if (!condition) throw new Error(message); }
async function connect(userId) {
  const client = new pg.Client({host:'127.0.0.1',port,user:'garagem_test',password,database:'postgres',connectionTimeoutMillis:5000});
  await client.connect(); clients.push(client);
  if (userId) { await client.query('select set_config($1,$2,false)',['request.jwt.claim.sub',userId]); await client.query('set role authenticated'); }
  return client;
}
async function waitBlocked(admin, pid) {
  for(let attempt=0;attempt<100;attempt++) {
    const row=(await admin.query('select cardinality(pg_blocking_pids($1)) as n',[pid])).rows[0];
    if (row.n > 0) return;
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  throw new Error('A segunda sessão não ficou bloqueada como esperado.');
}
const observed = promise => promise.then(value=>({value}),error=>({error}));

try {
  port = await new Promise((resolve,reject) => {
    const probe=net.createServer();
    probe.once('error',reject);
    probe.listen(0,'127.0.0.1',() => { const address=probe.address(); if (!address || typeof address==='string') { probe.close(); reject(new Error('Porta local indisponível.')); return; } probe.close(() => resolve(address.port)); });
  });
  await mkdir(runDir,{recursive:true});
  await writeFile(passFile,password,{encoding:'utf8',mode:0o600});
  run('initdb',['-D',dataDir,'-U','garagem_test','--pwfile',passFile,'--auth','scram-sha-256','--encoding=UTF8','--locale=C']);
  await unlink(passFile);
  run('pg_ctl',['-D',dataDir,'-l',logFile,'-o',`-p ${port} -h 127.0.0.1`,'-w','start']); started=true;
  const admin=await connect();
  const fixture=await readFile(path.join(root,'..','..','outputs','verificacao-postgres','base-pglite.mjs'),'utf8');
  const match=fixture.match(/try\s*\{\s*await db\.exec\(`([\s\S]*?)`\);/);
  if (!match) throw new Error('Estrutura fictícia de teste não encontrada.');
  const values={owner,driver,voter2,voter3,vehicle};
  const setup=match[1].replace(/\$\{(owner|driver|voter2|voter3|vehicle)\}/g,(_,key)=>values[key]);
  await admin.query(setup);
  for(const file of ['proposta-catalogo-compartilhado.sql','proposta-fotos-compartilhadas.sql','proposta-status-vaga-remota.sql','proposta-edicao-vaga-remota.sql']) await admin.query(await readFile(path.join(root,'..','..','scripts',file),'utf8'));
  await admin.query('insert into public.vehicles(id,user_id,label,plate,vehicle_type) values($1,$2,$3,$4,$5)',[secondVehicle,voter2,'Segundo veículo fictício','DEF2G34','car']);
  await admin.query('insert into auth.users(id,is_anonymous) values($1,true)',[guest]);
  for(let i=0;i<3;i++) await admin.query('insert into storage.objects(id,bucket_id,name,owner_id) values($1,$2,$3,$4)',[ids[i],'garage-photos',paths[i],owner]);
  const a=await connect(owner), b=await connect(owner), firstDriver=await connect(driver), secondDriver=await connect(voter2), thirdVoter=await connect(voter3);
  const payload={name:'Vaga fictícia',neighborhood:'Centro',approximate_address:'Região central',private_address:'Endereço privado fictício',access_instructions:'Instrução privada',price_per_hour_cents:1000,price_per_day_cents:5000,capacity:1,amenities:['covered'],vehicle_types:['car'],latitude:-8,longitude:-34,space_type:'garage',width:2.5,length:5,availability:{days:[0,1,2,3,4,5,6],opens:'00:00',closes:'24:00'}};
  await a.query('select public.create_shared_garage($1,$2::jsonb,true)',['vaga-1',JSON.stringify(payload)]);
  await a.query('select public.set_shared_garage_photos($1,$2::text[])',['vaga-1',paths]);
  const guestClient=await connect(guest);
  check((await guestClient.query('select count(*)::int as n from public.shared_garage_catalog')).rows[0].n===0,'Sessão anônima leu o catálogo.');
  check((await guestClient.query('select count(*)::int as n from public.shared_garage_photos')).rows[0].n===0,'Sessão anônima leu fotos compartilhadas.');
  check((await guestClient.query('select count(*)::int as n from storage.objects')).rows[0].n===0,'Sessão anônima leu metadados de fotos.');
  for (const [sql,args] of [
    ['select public.vote_for_shared_garage($1)',['vaga-1']],
    ['select public.create_shared_garage($1,$2::jsonb,true)',['vaga-anonima',JSON.stringify(payload)]],
    ['select public.reserve_shared_garage($1,$2,$3::uuid,$4::timestamptz,$5::timestamptz,$6,$7,$8)',['reserva-anonima','vaga-1',vehicle,'2035-01-01T12:00:00Z','2035-01-01T13:00:00Z','hour','pix','academico-1']],
    ['select public.set_shared_garage_photos($1,$2::text[])',['vaga-1',paths]],
    ['select public.change_shared_garage_status($1,$2::bigint,$3,$4::uuid)',['vaga-1',1,false,'cccccccc-cccc-4ccc-8ccc-cccccccccccc']],
    ['select public.edit_shared_garage($1,$2::bigint,$3::jsonb,true,$4::uuid)',['vaga-1',1,JSON.stringify(payload),'dddddddd-dddd-4ddd-8ddd-dddddddddddd']],
    ['select public.resolve_shared_garage_change($1,$2::bigint,$3::uuid,$4,$5,$6::jsonb)',['vaga-1',1,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','status',false,null]],
    ['select public.change_shared_booking_status($1,$2)',['reserva-inexistente','cancelled']],
    ['select * from public.shared_booking_access_details($1)',['reserva-inexistente']],
  ]) {
    const outcome=await observed(guestClient.query(sql,args));
    check(outcome.error?.message.includes('Conta cadastrada necessária'),'Sessão anônima executou operação exclusiva de conta cadastrada.');
  }
  for(const voter of [firstDriver,secondDriver,thirdVoter]) await voter.query('select public.vote_for_shared_garage($1)',['vaga-1']);
  const reserve='select (public.reserve_shared_garage($1,$2,$3::uuid,$4::timestamptz,$5::timestamptz,$6,$7,$8)).*';
  await firstDriver.query('begin'); await secondDriver.query('begin');
  await firstDriver.query(reserve,['reserva-a','vaga-1',vehicle,'2035-01-01T12:00:00Z','2035-01-01T13:00:00Z','hour','pix','academico-1']);
  const competing=observed(secondDriver.query(reserve,['reserva-b','vaga-1',secondVehicle,'2035-01-01T12:00:00Z','2035-01-01T13:00:00Z','hour','pix','academico-1']));
  await waitBlocked(admin,secondDriver.processID); await firstDriver.query('commit');
  const competingResult=await competing;
  check(competingResult.error?.message.includes('Vaga ocupada'),'Segunda reserva simultânea não foi recusada.');
  await secondDriver.query('rollback');
  check((await admin.query("select count(*)::int as n from public.bookings where id in ('reserva-a','reserva-b')")).rows[0].n===1,'Quantidade de reservas incorreta.');

  // A exclusão da foto deve aguardar a transação de reserva que a validou.
  const deleting=await connect();
  await firstDriver.query('begin'); await deleting.query('begin');
  await firstDriver.query(reserve,['reserva-foto','vaga-1',vehicle,'2035-02-01T12:00:00Z','2035-02-01T13:00:00Z','hour','pix','academico-1']);
  const deletingPhoto=observed(deleting.query('delete from storage.objects where id=$1',[ids[0]]));
  await waitBlocked(admin,deleting.processID); await firstDriver.query('commit');
  const deletion=await deletingPhoto;
  check(!deletion.error && deletion.value.rowCount===1,'Exclusão não prosseguiu após a confirmação da reserva.');
  await deleting.query('rollback');

  const status='select * from public.change_shared_garage_status($1,$2::bigint,$3,$4::uuid)';
  const resolve='select * from public.resolve_shared_garage_change($1,$2::bigint,$3::uuid,$4,$5,$6::jsonb)';
  let revision=(await a.query("select revision from public.garages where id='vaga-1'")).rows[0].revision;
  const requestA='77777777-7777-4777-8777-777777777777';
  await a.query('begin'); await b.query('begin');
  await a.query(status,['vaga-1',revision,false,requestA]);
  const resolution=observed(b.query(resolve,['vaga-1',revision,requestA,'status',false,null]));
  await waitBlocked(admin,b.processID); await a.query('commit');
  const applied=await resolution;
  check(!applied.error && applied.value.rows[0].result_status==='applied','Não identificou alteração já aplicada.');
  await b.query('commit');

  revision=(await a.query("select revision from public.garages where id='vaga-1'")).rows[0].revision;
  const requestB='88888888-8888-4888-8888-888888888888';
  await a.query('begin'); await b.query('begin');
  await a.query(resolve,['vaga-1',revision,requestB,'status',true,null]);
  const delayed=observed(b.query(status,['vaga-1',revision,true,requestB]));
  await waitBlocked(admin,b.processID); await a.query('commit');
  const cancelled=await delayed;
  check(cancelled.error?.message.includes('cancelada'),'Alteração atrasada não foi bloqueada.');
  await b.query('rollback');

  revision=(await a.query("select revision from public.garages where id='vaga-1'")).rows[0].revision;
  const edit='select * from public.edit_shared_garage($1,$2::bigint,$3::jsonb,true,$4::uuid)';
  await a.query('begin'); await b.query('begin');
  await a.query(edit,['vaga-1',revision,JSON.stringify({...payload,name:'Primeira edição'}),'99999999-9999-4999-8999-999999999999']);
  const staleEdit=observed(b.query(edit,['vaga-1',revision,JSON.stringify({...payload,name:'Segunda edição'}),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']));
  await waitBlocked(admin,b.processID); await a.query('commit');
  const stale=await staleEdit;
  check(stale.error?.message.includes('outro aparelho'),'Edição antiga não foi recusada.');
  await b.query('rollback');
  check((await a.query("select name from public.garages where id='vaga-1'")).rows[0].name==='Primeira edição','A edição mais recente foi sobrescrita.');
  revision=(await a.query("select revision from public.garages where id='vaga-1'")).rows[0].revision;
  await a.query(status,['vaga-1',revision,true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']);
  // Se a exclusão ganhar a disputa, a reserva deve observar a foto ausente.
  await deleting.query('begin'); await firstDriver.query('begin');
  await deleting.query('delete from storage.objects where id=$1',[ids[0]]);
  const reservationAfterDelete=observed(firstDriver.query(reserve,['reserva-foto-removida','vaga-1',vehicle,'2035-03-01T12:00:00Z','2035-03-01T13:00:00Z','hour','pix','academico-1']));
  await waitBlocked(admin,firstDriver.processID); await deleting.query('commit');
  const absent=await reservationAfterDelete;
  check(absent.error?.message.includes('Vaga indisponível'),'Reserva aceitou foto excluída simultaneamente.');
  await firstDriver.query('rollback');
  console.log('PASS: sessão anônima, última vaga, disputas por foto, resolução e conflito entre edições.');
} catch(error) { console.error('FAIL:',error.message); process.exitCode=1; }
finally {
  for(const client of clients) await client.end().catch(()=>undefined);
  if(started) try { run('pg_ctl',['-D',dataDir,'-m','fast','-w','stop']); } catch(error) { console.error('Não foi possível parar o servidor isolado:',error.message); process.exitCode=1; }
  await unlink(passFile).catch(()=>undefined);
}
