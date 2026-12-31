/* Writes site/v3/gpu/chunks.js: the shaders of three.js 0.160's materials that the game uses, without comments.
     node tools/gpu/chunks.mjs <folder of the unpacked npm package three@0.160.0> <file to write> */
import { readFileSync, writeFileSync } from 'node:fs';
const [, , three, to] = process.argv, D = `${three}/src/renderers/shaders/`, LIB = { basic: 'meshbasic', lambert: 'meshlambert', phong: 'meshphong', standard: 'meshphysical', points: 'points', sprite: 'sprite' };
const chunk = (n) => /`([\s\S]*)`/.exec(readFileSync(`${D}ShaderChunk/${n}.glsl.js`, 'utf8'))[1];
const tidy = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/[ \t]*\/\/[^\n]*/g, '').replace(/^[ \t]+/gm, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').trim() + '\n';
const lib = {}, out = {}, need = new Set(['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment', 'colorspace_fragment', 'tonemapping_fragment', 'logdepthbuf_vertex']), see = (s) => { for (const m of s.matchAll(/#include +<(\w+)>/g)) need.add(m[1]); };
for (const [k, f] of Object.entries(LIB)) { const [v, fr] = [...readFileSync(`${D}ShaderLib/${f}.glsl.js`, 'utf8').matchAll(/`([\s\S]*?)`/g)].map((m) => m[1]); lib[k] = { vertexShader: tidy(v), fragmentShader: tidy(fr) }; see(v); see(fr); }
for (const n of need) { const s = chunk(n); out[n] = tidy(s); see(s); } // a part may ask for more: the set grows while it is walked
const J = (o) => JSON.stringify(o).replace(/`/g, '');
writeFileSync(to, `/* Written by a script from three.js 0.160.0 (MIT license, https://github.com/mrdoob/three.js): the shaders of the materials the game uses, without comments. The WebGPU bridge starts from the same text as today's renderer,\n   so that the lines the game adds in onBeforeCompile find their places. Do not edit; tools/gpu/chunks.mjs writes it. */\nexport const LIB = ${J(lib)};\nexport const CHUNKS = ${J(out).replace(/","/g, '",\n"')};\n`);
console.log(`${need.size} parts`);
