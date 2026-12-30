/* The WebGL 2 fallback of three.js' WebGPURenderer runs the game's shaders as they are: only the words that three names itself (uniforms, attributes, varyings, what gl_ words stand for) are put in.
     toGLSL(tree, { outside }) -> { code, main }, as gpu/wgsl.js does for WebGPU */
const OLD = { texture2D: 'texture', texture2DLodEXT: 'textureLod', texture2DLod: 'textureLod', texture2DGradEXT: 'textureGrad' };
const mine = (n) => (n.endsWith('_') ? n + 'x' : n + '_'); // two underscores in a row are not allowed
export function toGLSL(tree, { outside }) {
  const G = new Map(tree.globals.map((g) => [g.name, g])), F = new Map(), S = new Map(), done = new Set(), out = [], T = tree.tokens; for (const f of tree.functions) if (f.k === 'fn') F.set(f.name, [...(F.get(f.name) || []), f]); else S.set(f.name, f);
  /// The words from..to of the text, with every name from outside replaced. own: names of the function itself, which hide the others.
  const text = (from, to, own = new Set()) => {
    let s = ''; const ends = []; // where a [] of a uniform list closes: [depth, what follows]
    let depth = 0; for (let i = from; i < to; i++) {
      const t = T[i]; let w = t.s; if (w === '[') depth++; if (w === ']') { depth--; const e = ends[ends.length - 1]; if (e && e[0] === depth) { ends.pop(); w += e[1]; } }
      if (t.k === 'word' && T[i - 1]?.s !== '.' && !own.has(w)) {
        if (S.has(w)) struct(w); else if (F.has(w)) { for (const f of F.get(w)) fn(f); w = mine(w); } else if (w in OLD) w = OLD[w]; else { const g = G.get(w), o = outside(w, g); if (o) { w = o.code; if (o.pad && T[i + 1]?.s === '[') ends.push([depth, o.pad]); } else if (g) { global(g); w = mine(w); } }
      }
      s += w + (/^[;{}]$/.test(t.s) ? '\n' : ' ');
    }
    return s;
  };
  const struct = (n) => { if (done.has('s' + n)) return; done.add('s' + n); const f = S.get(n); out.push(text(f.from, f.to, new Set([n]))); };
  function global(g) { if (done.has('g' + g.name)) return; done.add('g' + g.name); if (g.kind === 'varying') { out.push(`${g.type} ${mine(g.name)};\n`); return; } // the other stage does not read it
    for (const q of tree.globals) if (q.from === g.from) done.add('g' + q.name); /* a list declares them all */ const s = text(g.from, g.to); out.push(s); }
  function fn(f) { const k = 'f' + f.from; if (done.has(k)) return; done.add(k); const own = new Set(f.params.map((p) => p.name)); let i = f.from; while (T[i].s !== '(') i++; const see = (L) => L.forEach((s) => { if (!s) return; if (s.k === 'decl') s.vars.forEach((v) => own.add(v.name)); for (const q of [s.body, s.yes, s.no, s.a ? [s.a] : null]) if (Array.isArray(q)) see(q); }); see(f.body); const s = text(f.from, f.to, own); out.push(s); }
  for (const f of F.get('main')) fn(f); return { code: out.join('\n'), main: 'main_' };
}
