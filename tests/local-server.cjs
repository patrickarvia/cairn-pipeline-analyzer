// Local test fixture: enforce deployment CSP except HTTPS-only upgrade on localhost.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const config=require('../vercel.json');
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.xml':'application/xml'};
http.createServer((req,res)=>{
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end();}
 for(const {key,value} of config.headers[0].headers) res.setHeader(key,key==='Content-Security-Policy'?value.replace(/; upgrade-insecure-requests/g,''):value);
 let pathname;
 try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}
 catch{return res.writeHead(400).end();}
 if(pathname==='/api/hubspot/status'){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  return res.end(JSON.stringify({configured:false,connected:false,hubId:null,expiresAt:null}));
 }
 const requested=pathname==='/'?'index.html':pathname.slice(1);
 const resolved=path.resolve(root,requested);
 if(!resolved.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 fs.readFile(resolved,(err,bytes)=>{
  if(err){res.writeHead(404);return res.end('Not found');}
  res.setHeader('Content-Type',types[path.extname(resolved)]||'application/octet-stream');
  if(req.method==='HEAD')return res.end();
  res.end(bytes);
 });
}).listen(8787,'127.0.0.1',()=>console.log('Cairn HTTP test fixture ready on 8787'));
