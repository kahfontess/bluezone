import { serveLocalInterface } from './static.mjs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { openService, InputError } from './service.mjs';
export function createApp({database=':memory:',now,staticDirectory}={}) {
  const service=openService(database,now),rates=new Map();
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    try {
      if(!/^(localhost|127\.0\.0\.1|10\.0\.2\.2|\[::1\])(?::\d{1,5})?$/.test(req.headers.host??''))throw new InputError('Host local obrigatório.',403);
      if(req.headers.origin){let o;try{o=new URL(req.headers.origin);}catch{throw new InputError('Origem inválida.',403);}
        if(o.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(o.hostname))throw new InputError('Origem local obrigatória.',403);
        res.setHeader('Access-Control-Allow-Origin',req.headers.origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS');}
      if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
      const url=new URL(req.url,'http://localhost');
      if(serveLocalInterface(req,res,staticDirectory,url))return;
      if(req.method==='GET'&&url.pathname==='/api/health')return send(200,{environment:'local-test',service:'bluezone',serverNow:Date.now()});
      let body={};
      if(req.method==='POST'){
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw new InputError('Use JSON.',415);
        const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>6*1024*1024)throw new InputError('Envio excessivo.',413);chunks.push(chunk);}
        try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new InputError('JSON inválido.',400);}
      }
      if(req.method==='POST'&&url.pathname==='/api/sessions'){
        const key=req.socket.remoteAddress,instant=Date.now(),previous=rates.get(key);
        const current=previous&&previous.until>instant?previous:{count:0,until:instant+600000};current.count++;rates.set(key,current);
        if(current.count>30)throw new InputError('Aguarde antes de iniciar outra sessão.',429);
        return send(201,service.createSession(body));
      }
      const s=service.authenticate((req.headers.authorization??'').replace(/^Bearer /,''));
      if(req.method==='DELETE'&&url.pathname==='/api/session'){service.endSession(s);return send(200,{closed:true});}
      if(req.method==='POST'&&url.pathname==='/api/tickets'){const r=service.createTicket(s,body);return send(r.created?201:200,r);}
      if(req.method==='GET'&&url.pathname==='/api/inspection')return send(200,service.inspect(s,url.searchParams.get('plate')));
      let match=url.pathname.match(/^\/api\/tickets\/([a-f0-9-]{36})$/);
      if(match&&req.method==='GET')return send(200,{ticket:service.ticket(s,match[1])});
      if(match&&req.method==='DELETE')return send(200,service.cancelTicket(s,match[1]));
      if(req.method==='POST'&&url.pathname==='/api/incidents'){const r=service.createIncident(s,body);return send(r.created?201:200,r);}
      match=url.pathname.match(/^\/api\/incidents\/([a-f0-9-]{36})$/);
      if(match&&req.method==='GET')return send(200,{incident:service.incident(s,match[1])});
      match=url.pathname.match(/^\/api\/incidents\/([a-f0-9-]{36})\/photos\/([a-f0-9-]{36})$/);
      if(match&&req.method==='GET'){const p=service.photo(s,match[1],match[2]);res.writeHead(200,{'Content-Type':p.type,'Content-Length':p.body.length,'Content-Disposition':'inline'});return res.end(p.body);}
      throw new InputError('Rota não encontrada.',404);
    }catch(e){if(!res.headersSent)send(e instanceof InputError?e.status:500,{error:e instanceof InputError?e.message:'Não foi possível concluir a operação local.'});else res.end();}
  });
  server.requestTimeout=15000;server.headersTimeout=10000;
  server.on('close',()=>service.close());return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const server=createApp({database:process.env.BLUEZONE_DATABASE??resolve('.local/bluezone.sqlite'),staticDirectory:resolve('.local/web')});
  server.listen(Number(process.env.PORT??18092),'127.0.0.1',()=>console.log('BlueZone local: http://127.0.0.1:18092 · somente dados fictícios'));
}
