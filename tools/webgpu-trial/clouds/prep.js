/* Reads a full-screen shader of the game (GLSL, as fog2.js, skydeck.js and clouds/steady.js write them) and lays it out for another renderer. The math stays the game's own text: only what surrounds it changes.
   prepare(fs, defines) -> { code, uniforms: [{ name, type }], textures: [{ name, dim, depth, scene }], mrt }. code has main() as passMain(), and vUv, gl_FragColor, gl_FragCoord and the uniforms as plain variables. */
const DEPTH = new Set(['uDepth', 'uDepthR', 'uDepthC']), SCENE = new Set(['uScene']); // the depth of the scene, and its picture: WebGPU keeps both with the first row on top
export const keyOf = (fs, defines) => { const s = JSON.stringify(defines || {}) + fs; let a = 2166136261, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

function choose(text, defines) { // #ifdef, #ifndef, #else, #endif
  const on = [], out = []; for (const l of text.split('\n')) { const m = /^\s*#(\w+)\s*(\w*)/.exec(l); if (!m) { if (on.every(Boolean)) out.push(l); continue; }
    if (m[1] === 'ifdef') on.push(m[2] in defines); else if (m[1] === 'ifndef') on.push(!(m[2] in defines)); else if (m[1] === 'else') on.push(!on.pop()); else if (m[1] === 'endif') on.pop(); else throw new Error('directive ' + l); }
  return out.join('\n');
}
const close = (s, i) => { let d = 0; for (; i < s.length; i++) { if (s[i] === '(' || s[i] === '{') d++; else if (s[i] === ')' || s[i] === '}') { if (--d === 0) return i; } } throw new Error('open bracket'); };

export function prepare(fs, defines = {}) {
  let s = choose(fs.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ''), defines || {}); const uniforms = [], textures = [];
  s = s.replace(/\bprecision\s+\w+\s+\w+\s*;/g, '').replace(/\bvarying\s+vec2\s+vUv\s*;/g, '');
  const mrt = /layout\s*\(\s*location\s*=\s*1\s*\)\s*out\s+highp\s+vec4\s+pc_depth\s*;/.test(s); s = s.replace(/layout\s*\(\s*location\s*=\s*1\s*\)\s*out\s+highp\s+vec4\s+pc_depth\s*;/, '');
  s = s.replace(/\buniform\s+(\w+)\s+([^;]+);/g, (_, type, names) => { for (const name of names.split(',').map((x) => x.trim())) (/^sampler/.test(type) ? textures : uniforms).push(/^sampler/.test(type) ? { name, dim: type === 'sampler3D' ? 3 : 2, depth: DEPTH.has(name), scene: SCENE.has(name) } : { name, type }); return ''; });
  for (let m; (m = [...s.matchAll(/\b(\w+)\s+(\w+)\s*\(\s*sampler2D\s+(\w+)\s*,/g)].pop());) { // a function that is handed a texture: one copy for each texture it is called with, the last one first, since it calls the others
    const [, , fn, arg] = m, body0 = s.indexOf('{', m.index), end = close(s, body0), whole = s.slice(m.index, end + 1); s = s.slice(0, m.index) + `@@${fn}@@` + s.slice(end + 1); const used = new Set();
    for (let again = true; again;) { again = false; s = s.replace(new RegExp(`\\b${fn}\\s*\\(\\s*(\\w+)\\s*,`, 'g'), (_, t) => { used.add(t); again = true; return `${fn}_${t}(`; }); }
    s = s.replace(`@@${fn}@@`, () => [...used].map((t) => whole.replace(`sampler2D ${arg},`, '').replace(new RegExp(`\\b${fn}\\b`), `${fn}_${t}`).replace(new RegExp(`\\b${arg}\\b`, 'g'), t).replace(/\(\s+/, '(')).join('\n'));
  }
  s = s.replace(/\bvoid\s+main\s*\(\s*\)/, 'void passMain()').replace(/\btexture2D\s*\(/g, 'texture(');
  const has = (n) => new RegExp(`\\b${n}\\b`).test(s), T = textures.filter((t) => has(t.name)), U = uniforms.filter((u, i) => has(u.name) && uniforms.findIndex((q) => q.name === u.name) === i);
  if (has('linearToOutputTexel')) s = 'vec4 linearToOutputTexel(vec4 c){ return vec4(mix(pow(c.rgb, vec3(.41666)) * 1.055 - vec3(.055), c.rgb * 12.92, vec3(lessThanEqual(c.rgb, vec3(.0031308)))), c.a); }\n' + s;
  return { code: s, uniforms: U, textures: T.filter((t, i) => T.findIndex((q) => q.name === t.name) === i), mrt };
}
/** The code for three's WebGL fallback: the same text, its uniforms as variables that the entry sets. The textures keep their names. */
export function forWebGL(P, name) {
  return { head: `vec2 vUv; ${P.mrt ? 'vec4 pc_depth;' : ''} vec4 passColor; vec4 passAt;\n${P.uniforms.map((u) => `${u.type} ${u.name};`).join(' ')}\n${P.code.replace(/\bgl_FragColor\b/g, 'passColor').replace(/\bgl_FragCoord\b/g, 'passAt')}`,
    entry: `mat4 ${name}(vec2 uv_, vec4 at_${P.uniforms.map((u) => `, ${u.type} i_${u.name}`).join('')}${P.textures.map((t) => `, vec4 T${t.name}`).join('')}) { vUv = uv_; passAt = at_; ${P.uniforms.map((u) => `${u.name} = i_${u.name};`).join(' ')} passMain(); return mat4(passColor, ${P.mrt ? 'pc_depth' : 'vec4(0.)'}, vec4(0.), vec4(0.)); }` };
}
/* WGSL fills or clears every table and array of a function for each pixel, needed or not: the table of neighbors becomes a formula, and the arrays of the edge pixels move into a function that only edge pixels call. Same math. */
function lean(s) {
  const table = /const\s+vec2\s+AROUND\[8\]\s*=\s*vec2\[8\]\(vec2\(1\., 0\.\), vec2\(1\.\), vec2\(0\., 1\.\), vec2\(-1\., 1\.\), vec2\(-1\., 0\.\), vec2\(-1\.\), vec2\(0\., -1\.\), vec2\(1\., -1\.\)\);/;
  if (/\bAROUND\b/.test(s)) { if (!table.test(s)) throw new Error('AROUND is another table now: see lean()'); s = s.replace(table, 'vec2 around_(int k){ return vec2(k < 2 || k == 7 ? 1. : k == 2 || k == 6 ? 0. : -1., k > 0 && k < 4 ? 1. : k == 0 || k == 4 ? 0. : -1.); }').replace(/\bAROUND\[([^\]]+)\]/g, 'around_($1)'); }
  const m = /if \(edge\) \{/.exec(s); if (!m || !/\be\[8\]/.test(s)) return s; const e = close(s, m.index + m[0].length - 1), body = s.slice(m.index + m[0].length, e), at = s.indexOf('void passMain()');
  return `${s.slice(0, at)}vec3 edgeOf(vec3 c, vec2 px, vec2 un, vec2 uf, float an, float af){ ${body} return c; }\n${s.slice(at, m.index)}if (edge) { c = edgeOf(c, px, un, uf, an, af); }${s.slice(e + 1)}`;
}
/* Less work for the same picture, in the last pass: the careful reading of the fog is for the edges of things, and most pixels lie on none */
export function faster(s) {
  if (!/\bvec4 fogUp\(vec2 uv\)/.test(s)) return s; const swap = (a, b) => { if (s.split(a).length !== 2) throw new Error('faster(): the game\'s text has changed: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
  // all four fog points around belong to the same thing: then the sum is what the texture's own filter gives
  swap('float a0 = away(uv), W = 0.', `float a0 = away(uv); { vec2 u0 = (i + .5) / uFogN, u1 = (i + 1.5) / uFogN; vec4 a = vec4(away(u0 + uFogAt), away(vec2(u1.x, u0.y) + uFogAt), away(vec2(u0.x, u1.y) + uFogAt), away(u1 + uFogAt)); if (all(lessThan(abs(a - vec4(a0)), .1 * min(a, vec4(a0))))) return texture(uFog, uv); }
    float W = 0.`);
  // near and far among the nine points: where they are is only asked at an edge
  const loop = 'for (int k = 0; k < 9; k++) { vec2 u = vUv + vec2(float(k % 3 - 1), float(k / 3 - 1)) * px; float a = k == 4 ? af : away(u); if (a < an) { an = a; un = u; } if (a > af) { af = a; uf = u; } }';
  swap(loop, 'vec2 r9 = range_uDepthC(vUv); an = 1. / (1.0001 - r9.x); af = 1. / (1.0001 - r9.y);'); s = s.replace(/if \(edge\) \{/, (m) => `${m} an = away(vUv); af = an; ${loop}`); return s;
}
/** GLSL 450 as naga reads it. mips: textures that are read with a blur of their own choosing. */
export function forNaga(P, mips = new Set(), quick = false) {
  let s = lean(quick ? faster(P.code) : P.code).replace(/\bgl_FragColor\b/g, 'passColor').replace(/\bgl_FragCoord\b/g, 'passAt'), head = '', b = 0;
  for (const t of P.textures) {
    if (t.depth) { head += `float depth_${t.name}(vec2 uv){ return uv.x + 17.25; }\nvec4 depth4_${t.name}(vec2 uv){ return vec4(depth_${t.name}(uv)); }\nivec2 size_${t.name}(){ return ivec2(17, 25); }\n${new RegExp(`range_${t.name}`).test(s) ? `vec2 range_${t.name}(vec2 uv){ return vec2(uv.x + 3.5, uv.y); }\n` : ''}`; s = s.replace(new RegExp(`\\btexture\\s*\\(\\s*${t.name}\\s*,`, 'g'), `depth4_${t.name}(`).replace(new RegExp(`\\btextureSize\\s*\\(\\s*${t.name}\\s*,\\s*0\\s*\\)`, 'g'), `size_${t.name}()`); continue; }
    head += `layout(set = 0, binding = ${b++}) uniform texture${t.dim}D ${t.name};\nlayout(set = 0, binding = ${b++}) uniform sampler ${t.name}_sampler;\n`; const pair = `sampler${t.dim}D(${t.name}, ${t.name}_sampler)`;
    s = s.replace(new RegExp(`\\b(textureLod|textureSize|texelFetch)\\s*\\(\\s*${t.name}\\s*,`, 'g'), `$1(${pair},`);
    for (let m; (m = new RegExp(`\\btexture\\s*\\(\\s*${t.name}\\s*,`).exec(s));) { if (mips.has(t.name)) throw new Error('plain read of ' + t.name); const o = s.indexOf('(', m.index), e = close(s, o), uv = s.slice(m.index + m[0].length, e); s = `${s.slice(0, m.index)}textureLod(${pair}, ${t.scene ? `flipY(${uv})` : uv}, 0.)${s.slice(e + 1)}`; }
  }
  return `#version 450\nlayout(location = 0) out vec4 o0;\nvec2 vUv; vec4 passColor; vec4 passAt; ${P.mrt ? 'vec4 pc_depth;' : ''}\nvec2 flipY(vec2 u){ return vec2(u.x, 1. - u.y); }\n${P.uniforms.map((u) => `${u.type} ${u.name};`).join('\n')}\n${head}${s}\nvoid main(){ passMain(); o0 = passColor; }`;
}
