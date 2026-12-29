import { readFileSync, writeFileSync } from 'node:fs';
const D='/tmp/t160/package/src/renderers/shaders/', rd=(f)=>/export (?:default|const \w+ =) \/\* glsl \*\/`([\s\S]*?)`;/g;
const chunk=(n)=>{const s=readFileSync(`${D}ShaderChunk/${n}.glsl.js`,'utf8');return /`([\s\S]*)`/.exec(s)[1]};
const LIB={basic:'meshbasic',lambert:'meshlambert',standard:'meshphysical',points:'points',sprite:'sprite'};
const tidy=(s)=>s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/[ \t]*\/\/[^\n]*/g,'').replace(/^[ \t]+/gm,'').replace(/[ \t]+$/gm,'').replace(/\n{2,}/g,'\n').trim()+'\n';
const lib={},need=new Set(['fog_pars_vertex','fog_vertex','fog_pars_fragment','fog_fragment','colorspace_fragment','tonemapping_fragment','logdepthbuf_vertex']);const see=(s)=>{for(const m of s.matchAll(/#include +<([\w]+)>/g))if(!need.has(m[1])){need.add(m[1])}};
for(const [k,f] of Object.entries(LIB)){const s=readFileSync(`${D}ShaderLib/${f}.glsl.js`,'utf8');const [,v,fr]=[null,.../`([\s\S]*?)`/g[Symbol.matchAll](s)].map(m=>m&&m[1]);lib[k]={vertexShader:tidy(v),fragmentShader:tidy(fr)};see(v);see(fr)}
const out={};for(const n of need){const s=chunk(n);out[n]=tidy(s);see(s)}
const J=(o)=>JSON.stringify(o).replace(/`/g,'');
writeFileSync(process.argv[2],`/* Written by a script from three.js 0.160.0 (MIT license, https://github.com/mrdoob/three.js): the shaders of the materials the game uses, without comments. The WebGPU bridge starts from the same text as today's renderer,\n   so that the lines the game adds in onBeforeCompile find their places. Do not edit; tools/gpu/chunks.mjs writes it. */\nexport const LIB = ${J(lib)};\nexport const CHUNKS = ${J(out).replace(/","/g,'",\n"')};\n`);
console.log(need.size);
