import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachDeathmatch } from './rooms.js';

const root=fileURLToPath(new URL('../dist/',import.meta.url));
const publicFiles=new Set(['index.html','pixelfx-license.txt','vite.svg','favicon.svg']);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.txt':'text/plain; charset=utf-8'};
const server=createServer(async(req,res)=>{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
  let name;
  try{name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html';}
  catch {res.writeHead(400).end();return;}
  if(name==='healthz'){
    res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
    res.end(req.method==='HEAD'?undefined:'ok');
    return;
  }
  if (!publicFiles.has(name) && !/^assets\/[A-Za-z0-9_.-]+$/.test(name)){res.writeHead(404).end();return;}
  const path=resolve(root,name);
  if(!path.startsWith(resolve(root)+sep)){res.writeHead(404).end();return;}
  const file=await stat(path).catch(()=>null);
  if(!file?.isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream','Content-Length':file.size,
    'X-Content-Type-Options':'nosniff','Cache-Control':name.startsWith('assets/')?'public, max-age=31536000, immutable':'no-cache'});
  if(req.method==='HEAD')res.end();
  else createReadStream(path).on('error',()=>res.destroy()).pipe(res);
});
attachDeathmatch(server,{allowedOrigins:(process.env.LOWLINE_ALLOWED_ORIGINS??'').split(',').map(value=>value.trim()).filter(Boolean)});
const port=Number(process.env.PORT||8080);
server.listen(port,process.env.LOWLINE_BIND||'0.0.0.0',()=>console.log('LOWLINE listening on port '+server.address().port));
