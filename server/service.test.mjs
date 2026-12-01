import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, basename } from 'node:path';
import { createApp } from './index.mjs';

const image={base64:Buffer.from([137,80,78,71,13,10,26,10]).toString('base64')};
const incident={plate:'ABC1D23',note:'Registro com imagens fictícias',submissionId:'incident-test-0001',photos:[image,image,image,image]};
async function fixture(options={}) {
  const server=createApp(options);server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  const request=async(path,{token,method='GET',body,headers={}}={})=>{
    const r=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`} :{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
    const type=r.headers.get('content-type')??'';
    return {status:r.status,data:type.includes('application/json')?await r.json():Buffer.from(await r.arrayBuffer()),headers:r.headers};
  };
  const session=async(role)=>(await request('/api/sessions',{method:'POST',body:{role}})).data.token;
  return {request,session,base,close:()=>new Promise(resolve=>server.close(resolve))};
}

test('perfis, expiração e encerramento de sessão são exigidos na API',async()=>{
  let now=100000;const f=await fixture({now:()=>now});
  try {
    assert.equal((await f.request('/api/tickets/00000000-0000-0000-0000-000000000000')).status,401);
    assert.equal((await f.request('/api/sessions',{method:'POST',body:{role:'admin'}})).status,422);
    const token=await f.session('citizen');
    assert.equal((await f.request('/api/inspection?plate=ABC1234',{token})).status,403);
    now+=8*3600000;
    assert.equal((await f.request('/api/inspection?plate=ABC1234',{token})).status,401);
    const fiscal=await f.session('fiscal');
    assert.equal((await f.request('/api/session',{token:fiscal,method:'DELETE'})).status,200);
    assert.equal((await f.request('/api/inspection?plate=ABC1234',{token:fiscal})).status,401);
  } finally {await f.close();}
});
test('placas e durações são validadas; fiscal não cria ticket',async()=>{
  const f=await fixture();try{
    const token=await f.session('citizen');
    for(const plate of ['ABC','AB12345','<script>','ABC@1234'])assert.equal((await f.request('/api/tickets',{token,method:'POST',body:{plate,hours:1,submissionId:'ticket-test-0001'}})).status,422);
    for(const hours of [0,5,1.5,'2'])assert.equal((await f.request('/api/tickets',{token,method:'POST',body:{plate:'ABC1234',hours,submissionId:'ticket-test-0001'}})).status,422);
    assert.equal((await f.request('/api/tickets',{token:await f.session('fiscal'),method:'POST',body:{plate:'ABC1234',hours:1,submissionId:'ticket-test-0001'}})).status,403);
    const valid=await f.request('/api/tickets',{token,method:'POST',body:{plate:' abc-1234 ',hours:1,submissionId:'ticket-test-0001'}});
    assert.equal(valid.data.ticket.plate,'ABC1234');assert.equal(valid.data.ticket.payment,'not-applicable');
  }finally{await f.close();}
});
test('reenvios simultâneos não duplicam tickets e placa ativa não recebe outro',async()=>{
  const f=await fixture();try{
    const token=await f.session('citizen'),body={plate:'ABC1D23',hours:2,submissionId:'ticket-test-0001'};
    const responses=await Promise.all(Array.from({length:4},()=>f.request('/api/tickets',{token,method:'POST',body})));
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,200,200,201]);
    assert.equal(new Set(responses.map(r=>r.data.ticket.id)).size,1);
    assert.equal((await f.request('/api/tickets',{token,method:'POST',body:{...body,hours:3}})).status,409);
    assert.equal((await f.request('/api/tickets',{token:await f.session('citizen'),method:'POST',body:{...body,submissionId:'ticket-test-0002'}})).status,409);
  }finally{await f.close();}
});
test('consulta fiscal usa relógio do servidor e limpa resultado para placa sem registro',async()=>{
  let now=100000;const f=await fixture({now:()=>now});try{
    const token=await f.session('citizen'),fiscal=await f.session('fiscal');
    const t=(await f.request('/api/tickets',{token,method:'POST',body:{plate:'ABC1234',hours:2,submissionId:'ticket-test-0001'}})).data.ticket;
    assert.equal(t.expiresAt-t.createdAt,2*3600000);
    let r=await f.request('/api/inspection?plate=ABC1234',{token:fiscal});assert.equal(r.data.status,'active');assert.equal(r.data.sessionId,undefined);
    r=await f.request('/api/inspection?plate=DEF1234',{token:fiscal});assert.equal(r.data.status,'no-local-ticket');assert.equal(r.data.expiresAt,null);assert.equal(r.data.found,false);
    now+=2*3600000;
    assert.equal((await f.request('/api/inspection?plate=ABC1234',{token:fiscal})).data.status,'expired');
    assert.equal((await f.request('/api/tickets/'+t.id,{token})).data.ticket.status,'expired');
  }finally{await f.close();}
});
test('tickets só pertencem à sessão criadora; cancelamento libera placa',async()=>{
  const f=await fixture();try{
    const token=await f.session('citizen'),other=await f.session('citizen');
    const t=(await f.request('/api/tickets',{token,method:'POST',body:{plate:'ABC1234',hours:1,submissionId:'ticket-test-0001'}})).data.ticket;
    for(const method of ['GET','DELETE'])assert.equal((await f.request('/api/tickets/'+t.id,{token:other,method})).status,404);
    assert.equal((await f.request('/api/tickets/'+t.id,{token,method:'DELETE'})).data.ticket.status,'cancelled');
    assert.equal((await f.request('/api/tickets',{token:other,method:'POST',body:{plate:'ABC1234',hours:1,submissionId:'ticket-test-0002'}})).status,201);
  }finally{await f.close();}
});
test('ocorrência exige quatro imagens válidas e escrita completa; reenvio é idempotente',async()=>{
  const f=await fixture();try{
    const token=await f.session('fiscal');
    for(const photos of [[],[image],Array(5).fill(image),[image,image,image,{base64:'invalid'}]])assert.equal((await f.request('/api/incidents',{token,method:'POST',body:{...incident,photos}})).status,422);
    const responses=await Promise.all([1,2].map(()=>f.request('/api/incidents',{token,method:'POST',body:incident})));
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);assert.equal(responses[0].data.incident.id,responses[1].data.incident.id);
    const stored=await f.request('/api/incidents/'+responses[0].data.incident.id,{token});assert.equal(stored.data.incident.photos.length,4);
    assert.equal((await f.request('/api/incidents',{token,method:'POST',body:{...incident,note:'Outro conteúdo'}})).status,409);
    assert.equal((await f.request('/api/incidents',{token:await f.session('citizen'),method:'POST',body:incident})).status,403);
  }finally{await f.close();}
});
test('registros e imagens não ficam públicos nem acessíveis a outra sessão fiscal',async()=>{
  const f=await fixture();try{
    const token=await f.session('fiscal'),other=await f.session('fiscal');
    const id=(await f.request('/api/incidents',{token,method:'POST',body:incident})).data.incident.id;
    const stored=(await f.request('/api/incidents/'+id,{token})).data.incident;
    const url=`/api/incidents/${id}/photos/${stored.photos[0].id}`;
    assert.equal((await f.request('/api/incidents/'+id,{token:other})).status,404);
    assert.equal((await f.request(url,{token:other})).status,404);
    assert.equal((await f.request(url)).status,401);
    const photo=await f.request(url,{token});assert.equal(photo.status,200);assert.equal(photo.headers.get('cache-control'),'no-store');assert.equal(photo.data.length,8);
  }finally{await f.close();}
});
test('SQLite preserva tickets e ocorrências após reinício',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bluezone-test-')),database=join(dir,'test.sqlite');
  let f=await fixture({database});try{
    const token=await f.session('citizen');
    const t=(await f.request('/api/tickets',{token,method:'POST',body:{plate:'ABC1234',hours:1,submissionId:'ticket-test-0001'}})).data.ticket;
    const fiscal=await f.session('fiscal'),i=(await f.request('/api/incidents',{token:fiscal,method:'POST',body:incident})).data.incident;
    await f.close();f=await fixture({database});
    assert.equal((await f.request('/api/tickets/'+t.id,{token})).status,200);
    assert.equal((await f.request('/api/incidents/'+i.id,{token:fiscal})).data.incident.photos.length,4);
  }finally{await f.close();assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.ok(basename(dir).startsWith('bluezone-test-'));rmSync(dir,{recursive:true,force:true});}
});
test('origem externa, JSON malformado e caminhos privados são rejeitados',async()=>{
  const f=await fixture();try{
    assert.equal((await f.request('/api/health',{headers:{Origin:'https://example.com'}})).status,403);
    const malformed=await fetch(f.base+'/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:'{invalid'});
    assert.equal(malformed.status,400);
    assert.equal((await f.request('/api/sessions',{method:'POST',body:{role:'citizen'},headers:{'Content-Type':'text/plain'}})).status,415);
    assert.equal((await f.request('/.local/bluezone.sqlite')).status,401);
    for(let i=0;i<30;i++)assert.equal((await f.request('/api/sessions',{method:'POST',body:{role:'citizen'}})).status,201);
    assert.equal((await f.request('/api/sessions',{method:'POST',body:{role:'citizen'}})).status,429);
  }finally{await f.close();}
});
