/* node export.mjs <work folder>: the street graph and the boxes of the houses, as plain numbers for the Python scripts beside this. */
import { readFileSync,writeFileSync } from 'node:fs';
const R=new URL('../../../site/v3/', import.meta.url).pathname;
const {loadLaser,loadLaserGround,COLS}=await import(R+'city/laser.js');const {loadWorld,createWorld}=await import(R+'game/world/index.js');
const site=new URL('file://'+R),buf=u=>{const b=readFileSync(u);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)},read=async p=>buf(new URL(p,site));
const L=await loadLaser(read),land=await loadLaserGround(read),data=await loadWorld({base:site.href+'?',read:async u=>{const p=u.slice(u.indexOf('?')+1);return land.get(p)||read(p)}});
const g=data.graph;const f=(n,a)=>writeFileSync(process.argv[2]+'/g_'+n+'.f64',Buffer.from(Float64Array.from(a).buffer));
for(const k of ['px','py','pz','polyOff','edgeA','edgeB','edgeLen','edgeHalfW','edgeClass','edgeFlags','edgeStreet','nodeX','nodeY','nodeZ','nodeR'])f(k,g[k]);
writeFileSync(process.argv[2]+'/streets.json',JSON.stringify(g.streets));
const P=[];for(const q of L.squares)for(let k=0;k<q.parts.length;k+=COLS){const s=q.parts.subarray(k,k+COLS);P.push(s[0],s[1],s[2],s[3],s[4],s[5]+s[6])}
f('parts',P);console.log(COLS,P.length/6,g.nEdges,g.streets.slice(0,3),Object.keys(L.squares[0]));
