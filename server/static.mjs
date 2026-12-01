import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep, extname } from 'node:path';

const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.wasm':'application/wasm','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.ttf':'font/ttf','.otf':'font/otf','.woff':'font/woff','.woff2':'font/woff2','.bin':'application/octet-stream'};
const key=value=>process.platform==='win32'?value.toLowerCase():value;
export function serveLocalInterface(req,res,directory,url) {
  if(!directory||!['GET','HEAD'].includes(req.method)||url.pathname.startsWith('/api/'))return false;
  const missing=()=>{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end('Recurso local não encontrado.');return true;};
  try {
    const relative=decodeURIComponent(url.pathname).replace(/^\//,'')||'index.html';
    if(relative.includes('\\')||relative.includes('\0')||relative.split('/').some(part=>part.startsWith('.')))return missing();
    const root=realpathSync(resolve(directory)),file=realpathSync(resolve(root,relative));
    if(!key(file).startsWith(key(root+sep))||!mime[extname(file).toLowerCase()])return missing();
    const stat=statSync(file);if(!stat.isFile()||stat.size>50*1024*1024)return missing();
    res.writeHead(200,{'Content-Type':mime[extname(file).toLowerCase()],'Content-Length':stat.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    res.end(req.method==='HEAD'?undefined:readFileSync(file));return true;
  } catch {return missing();}
}
