import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import { createApp } from './index.mjs';
test('interface compilada fica limitada ao diretório público sem expor dados locais',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'mobile-static-test-')),web=join(dir,'web');mkdirSync(web);
  writeFileSync(join(web,'index.html'),'<h1>Interface local de teste</h1>');writeFileSync(join(web,'app.js'),'console.log("local")');writeFileSync(join(web,'engine.wasm'),Buffer.from([0,97,115,109]));
  writeFileSync(join(dir,'secret.png'),'PRIVATE');writeFileSync(join(web,'.env'),'PRIVATE');
  let symlink=false;try{symlinkSync(join(dir,'secret.png'),join(web,'escape.png'),'file');symlink=true;}catch(error){if(!['EPERM','EACCES'].includes(error.code))throw error;}
  const application=createApp({staticDirectory:web}),server=application.server??application;server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  try{
    let response=await fetch(base+'/');assert.equal(response.status,200);assert.match(await response.text(),/Interface local de teste/);
    response=await fetch(base+'/app.js');assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/javascript/);
    response=await fetch(base+'/engine.wasm',{method:'HEAD'});assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/wasm');assert.equal((await response.arrayBuffer()).byteLength,0);
    for(const path of ['/.env','/.local/database.sqlite','/../secret.png','/%00','/unknown'])assert.equal((await fetch(base+path)).status,404);
    if(symlink)assert.equal((await fetch(base+'/escape.png')).status,404);
    assert.equal((await fetch(base+'/api/health')).status,200);
    assert.equal((await fetch(base+'/',{headers:{Origin:'https://example.com'}})).status,403);
  }finally{
    if(application.server)await application.close();else await new Promise(resolve=>server.close(resolve));
    assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.ok(basename(dir).startsWith('mobile-static-test-'));rmSync(dir,{recursive:true});
  }
});
