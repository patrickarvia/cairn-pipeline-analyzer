const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const url='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
(async()=>{
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const integrity=html.match(/integrity="sha384-([A-Za-z0-9+/=]+)"/);
 assert(integrity,'SheetJS SRI digest not found');
 const response=await fetch(url,{signal:AbortSignal.timeout(25000)});
 assert.equal(response.status,200,'SheetJS CDN did not return HTTP 200');
 const digest=crypto.createHash('sha384').update(Buffer.from(await response.arrayBuffer())).digest('base64');
 assert.equal(digest,integrity[1],'Pinned SheetJS SHA-384 digest differs from actual CDN file');
 console.log('Pinned SheetJS SHA-384 matches downloaded vendor script');
})().catch(error=>{console.error(error);process.exitCode=1;});
