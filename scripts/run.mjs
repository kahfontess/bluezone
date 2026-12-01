import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';

const root=resolve(dirname(fileURLToPath(import.meta.url)), '..');
const action=process.argv[2]??'server';
if(!['server','test'].includes(action)){console.error('Use server ou test.');process.exit(1);}
const candidates=[process.execPath,process.env.NODE24_PATH,join(homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','bin',process.platform==='win32'?'node.exe':'node')].filter(Boolean);
const runtime=candidates.find(candidate=>{
  if(!existsSync(candidate))return false;
  try{return Number(execFileSync(candidate,['--version'],{encoding:'utf8',windowsHide:true}).trim().replace(/^v/,'').split('.')[0])>=24;}catch{return false;}
});
if(!runtime){console.error('Instale Node.js 24 ou defina NODE24_PATH com o caminho do executável.');process.exit(1);}
const child=spawn(runtime,action==='test'?['--test','server/service.test.mjs','server/static.test.mjs']:['server/index.mjs'],{cwd:root,stdio:'inherit',windowsHide:true});
child.on('error',()=>{console.error('Não foi possível iniciar o Node.js 24.');process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code??1;});
