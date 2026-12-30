/* Writes a shader that gpu/glsl.js has read again in WGSL, WebGPU's language. The maths stays the same, statement by statement.
     toWGSL(tree, { outside }) -> { code, used, main }
   outside(name): what a uniform, varying, attribute or gl_ word is called on the other side, or null for the shader's own words. */

// @sec: types
const SCALAR = { float: 'f32', int: 'i32', uint: 'u32', bool: 'bool' }, COMP = { v: 'float', i: 'int', u: 'uint', b: 'bool' };
const vecOf = (t) => { const m = /^([biu]?)vec([234])$/.exec(t); return m ? { c: COMP[m[1] || 'v'], n: +m[2] } : t in SCALAR ? { c: t, n: 1 } : null; };
const matOf = (t) => { const m = /^mat([234])$/.exec(t); return m ? +m[1] : 0; }, vec = (c, n) => (n === 1 ? c : ({ float: '', int: 'i', uint: 'u', bool: 'b' })[c] + 'vec' + n), arrOf = (t) => { const m = /^(.*)\[(\d*)\]$/.exec(t); return m ? { of: m[1], n: +m[2] } : null; };
/// Of the four depths in a smoothed pixel, the one WebGL hands on: its first, which lies near the lower edge of the picture. WebGPU counts from the top; its first would take a horizon for sky.
export const LOWEST = 3;
export function wgslType(t) {
  const a = arrOf(t); if (a) return `array<${wgslType(a.of)}, ${a.n}>`; const v = vecOf(t); if (v) return v.n === 1 ? SCALAR[v.c] : `vec${v.n}<${SCALAR[v.c]}>`; const m = matOf(t); if (m) return `mat${m}x${m}<f32>`;
  if (t === 'sampler2D') return 'texture_2d<f32>'; if (t === 'sampler3D') return 'texture_3d<f32>'; return t + '_';
}
const AXES = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3, s: 0, t: 1, p: 2, q: 3 }, XYZW = 'xyzw';

// @sec: what GLSL has and WGSL lacks, put in only when a shader uses it
const LIB = {
  mod: (t) => `fn mod_${t}(a: ${wgslType(t)}, b: ${wgslType(t)}) -> ${wgslType(t)} { return a - b * floor(a / b); }`,
  sst: (t) => `fn sst_${t}(a: ${wgslType(t)}, b: ${wgslType(t)}, x: ${wgslType(t)}) -> ${wgslType(t)} { let t = clamp((x - a) / (b - a), ${wgslType(t)}(0.), ${wgslType(t)}(1.)); return t * t * (3. - 2. * t); }`,
  m3: () => 'fn m3_mat4(m: mat4x4<f32>) -> mat3x3<f32> { return mat3x3<f32>(m[0].xyz, m[1].xyz, m[2].xyz); }',
  m4: () => 'fn m4_mat3(m: mat3x3<f32>) -> mat4x4<f32> { return mat4x4<f32>(vec4<f32>(m[0], 0.), vec4<f32>(m[1], 0.), vec4<f32>(m[2], 0.), vec4<f32>(0., 0., 0., 1.)); }',
  inv: (t) => (t === 'mat2' ? 'fn inv_mat2(m: mat2x2<f32>) -> mat2x2<f32> { let d = 1. / determinant(m); return mat2x2<f32>(m[1][1] * d, -m[0][1] * d, -m[1][0] * d, m[0][0] * d); }' : 'fn inv_mat3(m: mat3x3<f32>) -> mat3x3<f32> { let a = cross(m[1], m[2]); let b = cross(m[2], m[0]); let c = cross(m[0], m[1]); return transpose(mat3x3<f32>(a, b, c)) * (1. / dot(m[0], a)); }'),
};
const SAME = new Set('radians degrees sin cos tan asin acos sinh cosh tanh exp log exp2 log2 sqrt abs sign floor ceil trunc fract normalize'.split(' ')), RENAME = { inversesqrt: 'inverseSqrt', roundEven: 'round', round: 'round', dFdx: 'dpdx' }, COMPARE = { lessThan: '<', lessThanEqual: '<=', greaterThan: '>', greaterThanEqual: '>=', equal: '==', notEqual: '!=' };
const SAMPLE = { texture2D: 'texture', texture: 'texture', texture2DLodEXT: 'textureLod', texture2DLod: 'textureLod', textureLod: 'textureLod', texture2DGradEXT: 'textureGrad', textureGrad: 'textureGrad' };
const num = (v) => (/^0[xX]/.test(v) ? v.toLowerCase() : v.replace(/[fF]$/, '')), strip = (s) => (/^\([^()]*\)$/.test(s) ? s.slice(1, -1) : s);

export function toWGSL(tree, { outside, stage, texel = () => null }) {
  const lib = new Map(), used = new Map(), G = new Map(tree.globals.map((g) => [g.name, g])), F = new Map(), S = tree.structs, made = new Map(), order = []; let line = null, tmp = 0, scope = null, fn = null, changed = null;
  for (const f of tree.functions) if (f.k === 'fn') { if (!F.has(f.name)) F.set(f.name, []); F.get(f.name).push(f); }
  const need = (k, t) => { lib.set(`${k}_${t}`, LIB[k](t)); return `${k}_${t}`; }, fail = (m) => { throw new Error(`${m} (in ${fn ? fn.name : 'the globals'})`); }, put = (s) => line.push(s);
  const find = (n) => { for (let s = scope; s; s = s.up) if (s.names.has(n)) return s.names.get(n); return null; }, bind = (n, v) => { scope.names.set(n, v); return v; }, inner = (go) => { scope = { up: scope, names: new Map() }; try { return go(); } finally { scope = scope.up; } };
  /// Collect what go writes, without putting it into the text yet.
  const aside = (go) => { const was = line; line = []; try { const r = go(); return [r, line]; } finally { line = was; } };
  const cast = (e, t) => { if (e.t === t) return e.c; const a = vecOf(e.t), b = vecOf(t); if (!a || !b) fail(`${e.t} as ${t}`); if (a.n === b.n) return `${wgslType(t)}(${strip(e.c)})`; if (a.n === 1) return `${wgslType(t)}(${a.c === b.c ? strip(e.c) : `${SCALAR[b.c]}(${strip(e.c)})`})`; return fail(`${e.t} as ${t}`); };
  const wide = (e, t) => (e.t === t ? strip(e.c) : cast(e, t)), hold = (e) => { if (/^[\w.]+$/.test(e.c)) return e; const n = 't' + tmp++; put(`let ${n} = ${strip(e.c)};`); return { t: e.t, c: n }; };

  // @sec: expressions. Each gives { t: type, c: text }; what has to happen before it is put into the lines
  function name(n) {
    const v = find(n); if (v) return { t: v.t, c: v.ptr ? `(*${v.c})` : v.c, own: v, tex: v.tex };
    const o = outside(n, G.get(n)); if (o) { used.set(n, o); return { t: o.type, c: o.code, tex: o.sampler ? { s: o.sampler, o } : null, pad: o.pad, outer: true }; }
    const g = G.get(n); if (g) { global(g); return { t: g.type, c: n + '_', outer: true }; } return fail('unknown word ' + n);
  }
  function global(g) {
    const key = 'g ' + g.name; if (made.has(key)) return; made.set(key, null); const saved = [line, scope, fn]; line = []; scope = null; fn = null; let text;
    if (!g.v) text = `var<private> ${g.name}_ : ${wgslType(g.type)};`; else { const e = expr(g.v); if (line.length) fail('a global that needs steps: ' + g.name); text = g.kind === 'const' ? `const ${g.name}_ : ${wgslType(g.type)} = ${wide(e, g.type)};` : `var<private> ${g.name}_ : ${wgslType(g.type)} = ${wide(e, g.type)};`; }
    [line, scope, fn] = saved; made.set(key, text); order.push(key);
  }
  const plain = (e) => { if (!e || typeof e !== 'object') return true; if (e.k === 'call' && (F.has(e.name) || e.name in SAMPLE)) return false; if (e.k === 'set' || e.k === 'step') return false; return Object.values(e).every((v) => (Array.isArray(v) ? v.every(plain) : plain(v))); };
  function expr(e) {
    switch (e.k) {
      case 'num': return { t: e.t, c: num(e.v), lit: Number(e.v.replace(/[fFuU]$/, '')) };
      case 'bool': return { t: 'bool', c: e.v };
      case 'id': return name(e.name);
      case 'dot': { const o = expr(e.of), v = vecOf(o.t); if (!v || v.n === 1) { const f = (S[o.t] || []).find((q) => q.name === e.f); if (!f) fail(`.${e.f} of ${o.t}`); return { t: f.type, c: `${o.c}.${e.f}_` }; } return { t: vec(v.c, e.f.length), c: `${o.c}.${[...e.f].map((c) => XYZW[AXES[c]]).join('')}` }; }
      case 'at': { const o = expr(e.of), i = expr(e.at), a = arrOf(o.t), m = matOf(o.t), v = vecOf(o.t); const t = a ? a.of : m ? 'vec' + m : v ? v.c : fail('[] of ' + o.t); return { t, c: `${o.c}[${strip(i.c)}]${a && o.pad ? o.pad : ''}` }; }
      case 'un': { const o = expr(e.of); if (e.op === '+') return o; return { t: o.t, c: `(${e.op}${o.c})`, lit: e.op === '-' && o.lit !== undefined ? -o.lit : undefined }; }
      case 'bin': return binary(e);
      case 'cond': return choose(e);
      case 'make': return make(e.type, e.args);
      case 'call': return call(e);
      case 'list': { for (const q of e.L.slice(0, -1)) act(q); return expr(e.L[e.L.length - 1]); }
      case 'set': act(e); return expr(e.to);
      case 'step': { if (!e.after) { act(e); return expr(e.of); } const n = 't' + tmp++, o = expr(e.of); put(`let ${n} = ${o.c};`); act(e); return { t: o.t, c: n }; }
      default: return fail('expression ' + e.k);
    }
  }
  function binary(e) {
    const a = expr(e.a);
    if (e.op === '&&' || e.op === '||') { const [b, before] = aside(() => expr(e.b)); if (!before.length) return { t: 'bool', c: `(${a.c} ${e.op} ${b.c})` }; const n = 't' + tmp++; put(`var ${n} = ${a.c};`); put(`if (${e.op === '&&' ? n : `!${n}`}) {`); line.push(...before); put(`${n} = ${b.c};`); put('}'); return { t: 'bool', c: n }; }
    const b = expr(e.b); if (e.op === '^^') return { t: 'bool', c: `(${a.c} != ${b.c})` };
    if (e.op === '==' || e.op === '!=') { const v = vecOf(a.t); if (v && v.n > 1) return { t: 'bool', c: `${e.op === '==' ? 'all' : 'any'}(${a.c} ${e.op} ${b.c})` }; return { t: 'bool', c: `(${a.c} ${e.op} ${b.c})` }; }
    if ('< > <= >='.split(' ').includes(e.op)) return { t: 'bool', c: `(${a.c} ${e.op} ${b.c})` };
    if (e.op === '<<' || e.op === '>>') { const v = vecOf(a.t); return { t: a.t, c: `(${a.c} ${e.op} ${cast(b, vec('uint', v.n))})` }; }
    const t = result(e.op, a, b); if (matOf(a.t) && e.op === '/') return { t, c: `(${a.c} * (1. / ${b.c}))` }; return { t, c: `(${a.c} ${e.op} ${b.c})` };
  }
  function result(op, a, b) { const ma = matOf(a.t), mb = matOf(b.t), va = vecOf(a.t), vb = vecOf(b.t); if (ma && mb) return a.t; if (ma) return vb && vb.n > 1 ? b.t : a.t; if (mb) return va && va.n > 1 ? a.t : b.t; if (!va || !vb) fail(`${a.t} ${op} ${b.t}`); if (va.c !== vb.c || (va.n > 1 && vb.n > 1 && va.n !== vb.n)) fail(`${a.t} ${op} ${b.t}`); return va.n >= vb.n ? a.t : b.t; }
  /// a ? b : c. Work is only done for the side that is taken, as in GLSL, when a side calls a function or reads a texture.
  function choose(e) {
    const c = expr(e.c), [a, before] = aside(() => expr(e.a)), [b, after] = aside(() => expr(e.b));
    if (!before.length && !after.length && plain(e.a) && plain(e.b) && vecOf(a.t)) return { t: a.t, c: `select(${strip(b.c)}, ${strip(a.c)}, ${strip(c.c)})` };
    const n = 't' + tmp++; put(`var ${n} : ${wgslType(a.t)};`); put(`if (${strip(c.c)}) {`); line.push(...before); put(`${n} = ${strip(a.c)};`); put('} else {'); line.push(...after); put(`${n} = ${strip(b.c)};`); put('}'); return { t: a.t, c: n };
  }
  function make(type, args) {
    const L = args.map(expr), a = arrOf(type); if (a) { const n = a.n || L.length, t = `${a.of}[${n}]`; return { t, c: `${wgslType(t)}(${L.map((q) => wide(q, a.of)).join(', ')})` }; } if (S[type]) return { t: type, c: `${type}_(${L.map((q, i) => wide(q, S[type][i].type)).join(', ')})` };
    const m = matOf(type), v = vecOf(type), T = wgslType(type);
    if (m) { if (L.length === 1) { const o = L[0], k = matOf(o.t); if (k === m) return o; if (k === 4 && m === 3) return { t: type, c: `${need('m3', 'mat4')}(${o.c})` }; if (k === 3 && m === 4) return { t: type, c: `${need('m4', 'mat3')}(${o.c})` }; if (k) fail(`${type} of ${o.t}`); const h = hold({ t: 'float', c: cast(o, 'float') }); return { t: type, c: `${T}(${Array.from({ length: m * m }, (_, i) => (i % (m + 1) ? '0.' : h.c)).join(', ')})` }; } return { t: type, c: `${T}(${L.map((q) => cast(q, vec('float', vecOf(q.t).n))).join(', ')})` }; }
    if (!v) fail('making ' + type); if (v.n === 1) { const o = L[0], ov = vecOf(o.t); if (ov.n > 1) return { t: type, c: cast({ t: ov.c, c: `${o.c}.x` }, type) }; return { t: type, c: cast(o, type), lit: o.lit }; }
    if (L.length === 1) { const o = L[0], ov = vecOf(o.t); if (!ov) fail(`${type} of ${o.t}`); if (ov.n > v.n) return { t: type, c: cast({ t: vec(ov.c, v.n), c: `${o.c}.${XYZW.slice(0, v.n)}` }, type) }; return { t: type, c: cast(o, type) }; }
    let left = v.n; const P = []; for (const o of L) { const ov = vecOf(o.t); if (!ov) fail(`${type} of ${o.t}`); const k = Math.min(left, ov.n); if (k <= 0) break; P.push(cast(k < ov.n ? { t: vec(ov.c, k), c: `${o.c}.${XYZW.slice(0, k)}` } : o, vec(v.c, k))); left -= k; } return { t: type, c: `${T}(${P.map(strip).join(', ')})` };
  }
  function call(e) {
    if (F.has(e.name)) return own(e); const n = e.name;
    if (n in SAMPLE || n === 'texelFetch' || n === 'textureSize') return sample(e);
    const A = e.args.map(expr), a = A[0], T = a && a.t, big = () => A.reduce((t, q) => (vecOf(q.t).n > vecOf(t).n ? q.t : t), T), all = (t) => A.map((q) => wide(q, t)).join(', ');
    if (SAME.has(n)) return { t: T, c: `${n}(${strip(a.c)})` }; if (n in RENAME) return { t: T, c: `${RENAME[n]}(${strip(a.c)})` };
    if (n === 'dFdy') return { t: T, c: `(-dpdy(${strip(a.c)}))` }; if (n === 'fwidth') return { t: T, c: `fwidth(${strip(a.c)})` }; // the picture's first row is the top one here
    if (n in COMPARE) return { t: vec('bool', vecOf(T).n), c: `(${a.c} ${COMPARE[n]} ${A[1].c})` }; if (n === 'not') return { t: T, c: `(!${a.c})` }; if (n === 'any' || n === 'all') return { t: 'bool', c: `${n}(${strip(a.c)})` };
    if (n === 'atan') return { t: T, c: A.length > 1 ? `atan2(${all(T)})` : `atan(${strip(a.c)})` };
    if (n === 'min' || n === 'max' || n === 'clamp' || n === 'pow' || n === 'step') { const t = big(); return { t, c: `${n}(${all(t)})` }; } if (n === 'mod') { const t = big(); return { t, c: `${need('mod', t)}(${all(t)})` }; }
    if (n === 'smoothstep') { const t = big(), up = a.lit !== undefined && A[1].lit !== undefined && a.lit < A[1].lit; return { t, c: `${up ? 'smoothstep' : need('sst', t)}(${all(t)})` }; } // WGSL leaves a falling step undefined, the game uses it
    if (n === 'mix') { const k = A[2]; if (vecOf(k.t).c === 'bool') return { t: T, c: `select(${strip(a.c)}, ${strip(A[1].c)}, ${strip(k.c)})` }; return { t: T, c: `mix(${strip(a.c)}, ${strip(A[1].c)}, ${strip(k.c)})` }; }
    if (n === 'length' || n === 'distance' || n === 'dot') { const one = vecOf(T).n === 1; return { t: 'float', c: one ? (n === 'length' ? `abs(${strip(a.c)})` : n === 'dot' ? `(${a.c} * ${A[1].c})` : `abs(${a.c} - ${A[1].c})`) : `${n}(${A.map((q) => strip(q.c)).join(', ')})` }; }
    if (n === 'cross' || n === 'reflect' || n === 'refract' || n === 'faceforward') return { t: T, c: `${n === 'faceforward' ? 'faceForward' : n}(${A.map((q) => strip(q.c)).join(', ')})` };
    if (n === 'transpose') return { t: T, c: `transpose(${a.c})` }; if (n === 'determinant') return { t: 'float', c: `determinant(${a.c})` }; if (n === 'inverse') { if (T === 'mat4') fail('inverse of a mat4'); return { t: T, c: `${need('inv', T)}(${a.c})` }; }
    if (n === 'floatBitsToInt' || n === 'floatBitsToUint' || n === 'intBitsToFloat' || n === 'uintBitsToFloat') { const t = vec(/Float$/.test(n) ? 'float' : /Uint/.test(n) ? 'uint' : 'int', vecOf(T).n); return { t, c: `bitcast<${wgslType(t)}>(${strip(a.c)})` }; }
    return fail('unknown function ' + n);
  }
  function sample(e) {
    const s = expr(e.args[0]); if (!s.tex) fail('not a texture'); const A = e.args.slice(1).map(expr), o = s.tex.o || {}, deep = s.t === 'sampler3D', flip = o.flip, one = o.depth;
    const back = (c) => ({ t: 'vec4', c: one ? `vec4<f32>(${c}, 0., 0., 1.)` : c }), uvOf = (q) => { if (!flip) return strip(q.c); const h = hold(q).c; return deep ? `vec3<f32>(${h}.x, 1. - ${h}.y, ${h}.z)` : `vec2<f32>(${h}.x, 1. - ${h}.y)`; }; // each layer of a 3D target has its first row on top, like a flat one
    if (e.name === 'textureSize') return { t: deep ? 'ivec3' : 'ivec2', c: `vec${deep ? 3 : 2}<i32>(textureDimensions(${s.c}${o.many ? '' : `, u32(${strip(A[0].c)})`}))` };
    if (e.name === 'texelFetch') { let p = A[0]; if (flip) { p = hold(p); p = { t: p.t, c: deep ? `vec3<i32>(${p.c}.x, i32(textureDimensions(${s.c}).y) - 1 - ${p.c}.y, ${p.c}.z)` : `vec2<i32>(${p.c}.x, i32(textureDimensions(${s.c}).y) - 1 - ${p.c}.y)` }; } return back(`textureLoad(${s.c}, ${strip(p.c)}, ${o.many ? LOWEST : strip(A[1].c)})`); }
    const own = texel(s.tex.o); if (own) return back(`${own}(${s.c}, ${flip ? uvOf(hold(A[0])) : strip(A[0].c)})`); // a texture that the chip cannot smooth by itself
    const kind = s.tex.o && o.flat && SAMPLE[e.name] === 'texture' ? 'flat' : SAMPLE[e.name], uv = flip ? uvOf(hold(A[0])) : strip(A[0].c);
    if (kind === 'textureLod' || kind === 'flat' /* one size only: the same picture, and allowed inside an if */ || stage === 'vertex') return back(`textureSampleLevel(${s.c}, ${s.tex.s}, ${uv}, ${one ? `i32(${kind === 'textureLod' ? A[1].c : '0'})` : kind === 'textureLod' ? cast(A[1], 'float') : '0.'})`);
    if (kind === 'textureGrad') return back(`textureSampleGrad(${s.c}, ${s.tex.s}, ${uv}, ${strip(A[1].c)}, ${strip(A[2].c)})`);
    return back(A.length > 1 ? `textureSampleBias(${s.c}, ${s.tex.s}, ${uv}, ${strip(A[1].c)})` : `textureSample(${s.c}, ${s.tex.s}, ${uv})`);
  }
  /// A call of one of the shader's functions. What it hands back through its arguments goes through variables of its own.
  function own(e) {
    const A = e.args.map((q) => (q.k === 'id' ? name(q.name) : null)), T = e.args.map((q, i) => A[i] || aside(() => expr(q))[0]), L = F.get(e.name).filter((f) => f.params.length === e.args.length), f = L.length === 1 ? L[0] : L.find((q) => q.params.every((p, i) => p.type === T[i].t)); if (!f) fail(`no ${e.name}(${T.map((q) => q.t).join(', ')})`);
    const P = [], after = [], given = [], back = f.params.some((p) => p.out);
    f.params.forEach((p, i) => {
      if (/^sampler/.test(p.type)) { const s = A[i]; if (!s || !s.tex) fail('a texture is handed over by its name'); if (s.tex.o) { given.push([p.name, s]); return; } P.push(s.c, s.tex.s); return; }
      if (!p.out) { P.push(wide(expr(e.args[i]), p.type)); return; }
      const n = 't' + tmp++; put(p.given ? `var ${n} : ${wgslType(p.type)} = ${wide(expr(e.args[i]), p.type)};` : `var ${n} : ${wgslType(p.type)};`); P.push('&' + n); after.push([e.args[i], { t: p.type, c: n }]);
    });
    const c = `${define(f, given)}(${P.join(', ')})`; if (!back) return { t: f.type, c }; let r = { t: f.type, c }; if (f.type === 'void') { put(c + ';'); r = { t: 'void', c: '' }; } else { const n = 't' + tmp++; put(`let ${n} = ${c};`); r = { t: f.type, c: n }; } for (const [to, v] of after) assign(to, '=', v); return r;
  }

  // @sec: statements
  function assign(to, op, v) {
    if (to.k === 'dot') {
      const o = expr(to.of), vt = vecOf(o.t); if (vt && vt.n > 1 && to.f.length > 1) {
        const t = vec(vt.c, to.f.length); let val = v; if (op !== '=') { const now = { t, c: `${o.c}.${[...to.f].map((c) => XYZW[AXES[c]]).join('')}` }; val = { t: result(op[0], now, v), c: `${now.c} ${op.slice(0, -1)} ${v.c}` }; } if (vecOf(val.t).n === 1) val = { t, c: wide(val, t) };
        const n = 't' + tmp++; put(`let ${n} = ${strip(val.c)};`); [...to.f].forEach((c, i) => put(`${o.c}.${XYZW[AXES[c]]} = ${n}.${XYZW[i]};`)); return;
      }
    }
    const o = expr(to); if (o.pad) fail('writing to a uniform'); if (op === '=') { put(`${o.c} = ${wide(v, o.t)};`); return; }
    if (op === '<<=' || op === '>>=') { put(`${o.c} = ${o.c} ${op.slice(0, 2)} ${cast(v, vec('uint', vecOf(v.t).n))};`); return; } put(`${o.c} = ${o.c} ${op.slice(0, -1)} ${v.c};`);
  }
  function act(e) {
    if (e.k === 'set') { assign(e.to, e.op, expr(e.v)); return; } if (e.k === 'step') { const o = expr(e.of); put(`${o.c} = ${o.c} ${e.op[0]} ${vecOf(o.t).c === 'float' ? '1.' : vecOf(o.t).c === 'uint' ? '1u' : '1'};`); return; }
    if (e.k === 'list') { e.L.forEach(act); return; } const r = expr(e); if (r.c && e.k === 'call') put(r.t === 'void' ? r.c + ';' : `_ = ${r.c};`);
  }
  function declare(s) {
    for (const v of s.vars) {
      const init = v.v ? expr(v.v) : null, a = arrOf(v.type), t = v.type.endsWith('[]') ? init.t : v.type; let c = v.name + '_'; if (scope.names.has(v.name)) fail('declared twice: ' + v.name);
      const fixed = init && !changed.has(v.name) && !a; if (fixed) put(`let ${c} : ${wgslType(t)} = ${wide(init, t)};`); else put(`var ${c} : ${wgslType(t)}${init ? ` = ${wide(init, t)}` : ''};`); bind(v.name, { t, c });
    }
  }
  const body = (L) => inner(() => { for (const s of L) state(s); });
  function state(s) {
    switch (s.k) {
      case 'decl': declare(s); return; case 'do': act(s.e); return; case 'block': if (s.body.length) { put('{'); body(s.body); put('}'); } return;
      case 'if': { const c = expr(s.c); put(`if (${strip(c.c)}) {`); body(s.yes); if (s.no) { put('} else {'); body(s.no); } put('}'); return; }
      case 'for': inner(() => { put('{'); if (s.a) state(s.a); put('loop {'); if (s.c) { const c = expr(s.c); put(`if (!(${strip(c.c)})) { break; }`); } body(s.body); if (s.u) { put('continuing {'); act(s.u); put('}'); } put('}'); put('}'); }); return;
      case 'return': if (!s.v) put('return;'); else { const v = expr(s.v); put(`return ${wide(v, fn.type)};`); } return;
      case 'break': case 'continue': put(s.k + ';'); return; case 'discard': put('discard;'); return; default: fail('statement ' + s.k);
    }
  }
  /// The names a function writes to: all others can be constants.
  function writes(f) { const W = new Set(), root = (e) => { while (e.k === 'dot' || e.k === 'at') e = e.of; if (e.k === 'id') W.add(e.name); }, see = (e) => { if (!e || typeof e !== 'object') return; if (Array.isArray(e)) { e.forEach(see); return; } if (e.k === 'set') root(e.to); if (e.k === 'step') root(e.of); if (e.k === 'call' && F.has(e.name)) e.args.forEach((a, i) => { if (F.get(e.name).some((q) => q.params[i] && q.params[i].out)) root(a); }); for (const v of Object.values(e)) see(v); }; see(f.body); return W; }
  /// given: textures of the page that are handed over, [parameter, texture]. The function is written once for each, since each may be read in its own way.
  function define(f, given = []) {
    const list = F.get(f.name), id = `${f.name}_${list.length > 1 ? list.indexOf(f) + '_' : ''}${given.map(([, s]) => s.c.replace(/\W/g, '_') + '_').join('')}`, key = 'f ' + id; if (made.has(key)) return id; made.set(key, null); const saved = [line, scope, fn, changed]; line = []; scope = { up: null, names: new Map() }; fn = f; changed = writes(f); const P = [];
    for (const p of f.params) {
      const n = p.name + '_', tex = given.find((q) => q[0] === p.name); if (tex) { bind(p.name, { t: p.type, c: tex[1].c, tex: tex[1].tex }); continue; } if (/^sampler/.test(p.type)) { P.push(`${n} : ${wgslType(p.type)}`, `${n}s : sampler`); bind(p.name, { t: p.type, c: n, tex: { s: n + 's' } }); continue; }
      if (p.out) { P.push(`${n} : ptr<function, ${wgslType(p.type)}>`); bind(p.name, { t: p.type, c: n, ptr: true }); continue; }
      if (changed.has(p.name)) { P.push(`${n}in : ${wgslType(p.type)}`); put(`var ${n} = ${n}in;`); } else P.push(`${n} : ${wgslType(p.type)}`); bind(p.name, { t: p.type, c: n });
    }
    body(f.body); const text = `fn ${id}(${P.join(', ')})${f.type === 'void' ? '' : ` -> ${wgslType(f.type)}`} {\n${line.join('\n')}\n}`; [line, scope, fn, changed] = saved; made.set(key, text); order.push(key); return id;
  }
  const mainId = define((F.get('main') || fail('no main'))[0]);
  const structs = Object.entries(S).filter(([n]) => order.some((k) => new RegExp(`\\b${n}_\\b`).test(made.get(k)))).map(([n, L]) => `struct ${n}_ { ${L.map((f) => `${f.name}_ : ${wgslType(f.type)}`).join(', ')} };`);
  return { code: [...structs, ...lib.values(), ...order.map((k) => made.get(k))].join('\n'), used, main: mainId };
}
