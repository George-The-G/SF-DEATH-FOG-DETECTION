const fs=require('fs'),http=require('http'),path=require('path'),{chromium}=require('playwright');const root=process.argv[2];
const T={'.js':'text/javascript','.html':'text/html','.webp':'image/webp','.jpg':'image/jpeg'};
(async()=>{const srv=http.createServer((q,r)=>{const p=q.url.split('?')[0].replace(/\/$/,'/index.html');fs.readFile(path.join(root,p),(e,d)=>{if(e)console.log('404',p);r.writeHead(e?404:200,{'content-type':T[path.extname(p)]||'application/octet-stream'});r.end(d)})});await new Promise(o=>srv.listen(0,o));
const b=await chromium.launch({args:['--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({viewport:{width:440,height:800}});
await p.route('**/three@0.160.0/**',r=>r.fulfill({path:'/tmp/three160/package/build/three.module.js',contentType:'text/javascript'}));await p.route('**/fonts.g*/**',r=>r.abort());
p.on('pageerror',e=>console.log('PE',e.stack.slice(0,800)));p.on('console',m=>{if(/rror/.test(m.text())||m.type()==='error')console.log(m.text().slice(0,500))});
await p.addInitScript(()=>{window.__opt={offscreen:true,rounds:1,warm:0,poses:1,spots:1,turns:1,views:1};window.claude={use:async()=>({doc:(k)=>({set:async(v)=>{window.__stored=[k,(v.json||v.jpg).length]}})})}});
await p.goto(`http://localhost:${srv.address().port}/`);await p.waitForTimeout(500);await p.screenshot({path:'/tmp/w/p1.png'});await p.click('#go');await p.waitForTimeout(12000);await p.screenshot({path:'/tmp/w/p2.png'});
await p.waitForFunction(()=>window.__stored||/stopped/.test(document.getElementById('say').textContent),null,{timeout:150000}).catch(e=>console.log('late'));await p.waitForTimeout(300);await p.screenshot({path:'/tmp/w/p3.png'});
console.log(await p.evaluate(()=>JSON.stringify([window.__stored,document.getElementById('say').textContent,window.__result])));await b.close();srv.close()})()
