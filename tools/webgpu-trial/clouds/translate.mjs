/* GLSL of the game -> WGSL, by naga (the translator of Firefox's WebGPU). node translate.mjs <shaders.json> <out.json> [quick]; quick: with faster() of prep.js; NAGA = path of the unpacked npm package naga-wasm */
import { readFileSync, writeFileSync } from 'node:fs'; import { prepare, forNaga, keyOf } from './prep.js';
const N = await import((process.env.NAGA || '/tmp/gl/naga-wasm/package') + '/dist/node.js'), out = {}; let bad = 0;
for (const { fs, defines } of JSON.parse(readFileSync(process.argv[2], 'utf8'))) {
  const key = keyOf(fs, defines), P = prepare(fs, defines); if (out[key]) continue; const src = forNaga(P, new Set(), process.argv[4] === 'quick');
  try {
    let w = N.translate({ from: 'glsl', to: 'wgsl', source: src, parseOptions: { stage: 'fragment' } }); if (typeof w !== 'string') w = w.code;
    w = w.replace(/@fragment[\s\S]*$/, '').replace(/^@group\(\d+\) @binding\(\d+\)\s*\nvar .*$/gm, '').replace(/struct FragmentOutput \{[^}]*\}\n?/, '');
    for (const t of P.textures) if (t.depth) { // the scene's depth is a kind of texture of its own there
      w = w.replace(new RegExp(`fn depth_${t.name}\\((\\w+): vec2<f32>\\) -> f32 \\{[\\s\\S]*?\\n\\}`), (_, a) => `fn depth_${t.name}(${a}: vec2<f32>) -> f32 { let s = vec2<i32>(textureDimensions(${t.name})); return textureLoad(${t.name}, clamp(vec2<i32>(floor(vec2(${a}.x, 1f - ${a}.y) * vec2<f32>(s))), vec2(0i), s - 1i), 0); }`)
        .replace(new RegExp(`fn size_${t.name}\\(\\) -> vec2<i32> \\{[\\s\\S]*?\\n\\}`), `fn size_${t.name}() -> vec2<i32> { return vec2<i32>(textureDimensions(${t.name})); }`)
        .replace(new RegExp(`fn range_${t.name}\\((\\w+): vec2<f32>\\) -> vec2<f32> \\{[\\s\\S]*?\\n\\}`), (_, a) => `fn range_${t.name}(${a}: vec2<f32>) -> vec2<f32> { let m = vec2<i32>(textureDimensions(${t.name})) - 1i; let p = clamp(vec2<i32>(floor(vec2(${a}.x, 1f - ${a}.y) * vec2<f32>(m + 1i))), vec2(0i), m); let lo = max(p - 1i, vec2(0i)); let hi = min(p + 1i, m); let a = vec4(${['lo.x, lo.y', 'p.x, lo.y', 'hi.x, lo.y', 'lo.x, p.y'].map((q) => `textureLoad(${t.name}, vec2(${q}), 0)`).join(', ')}); let b = vec4(${['hi.x, p.y', 'lo.x, hi.y', 'p.x, hi.y', 'hi.x, hi.y'].map((q) => `textureLoad(${t.name}, vec2(${q}), 0)`).join(', ')}); let c = textureLoad(${t.name}, p, 0); let n = min(a, b); let x = max(a, b); return vec2(min(c, min(min(n.x, n.y), min(n.z, n.w))), max(c, max(max(x.x, x.y), max(x.z, x.w)))); }`); }
    const names = [...w.matchAll(/var<private> (\w+)/g)].map((m) => m[1]), bare = (n) => n.replace(/_+$/, ''), find = (n) => names.find((q) => q === n) || names.find((q) => bare(q) === bare(n)); /* naga changes underscores at the end of a name */ const g = {}; for (const n of ['vUv', 'passColor', 'passAt', 'pc_depth', ...P.uniforms.map((u) => u.name)]) { const q = find(n); if (q) g[n] = q; else if (P.uniforms.some((u) => u.name === n)) console.log('not in the translation:', key, n); }
    if (new Set(Object.values(g)).size !== Object.keys(g).length) throw new Error('two names became one');
    out[key] = { wgsl: w, globals: g, main: /fn (passMain_?)\(/.exec(w)[1] };
  } catch (e) { bad++; console.log('FAILED', key, String(e.message || e).slice(0, 1200)); writeFileSync(`/tmp/w/bad_${key}.glsl`, src); }
}
writeFileSync(process.argv[3], JSON.stringify(out)); console.log(Object.keys(out).length, 'translated,', bad, 'failed'); process.exit(bad ? 1 : 0);
