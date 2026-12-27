/* The weather colours of the streets: one small picture on the graphics card that the far streets (city/streets.js) and the near ones (roads.js) both read, so they always agree.
   The weather files have one column about every 25 m of street. Here every such spot gets the mean of the columns around it, so twin roadways, crossings and
   ribbons that lie over each other show the same colour where they meet. Only the drawing: the figures people read come from the files themselves.
   Two hours are kept, the ones the clock is between; the card mixes them. A new hour costs one pass over the spots, nothing is done per frame. Render only. */
const TEXW = 4096, NONE = 255, REACH = 55; // texture width, the value for no data, how far a column counts (m)

/// Vertex shader part: street(vec3 spot A, spot B, mix) -> value (as in the file) and 1, or 0 0 without data. wetOnly leaves out sunshine and road temperature.
export const weatherGLSL = `
  uniform sampler2D uWet, uAlt; uniform float uMode, uRows, uFa, uFb, uU;
  float pix(int s, float slot, bool alt){ ivec2 p = ivec2(s & 4095, int(slot + .5) * int(uRows + .5) + (s >> 12)); return (alt ? texelFetch(uAlt, p, 0).r : texelFetch(uWet, p, 0).r) * 255.; }
  vec2 spot(float c, bool alt){ int s = int(c + .5); float a = pix(s, uFa, alt), b = pix(s, uFb, alt); if (a > 254.5) a = b; if (b > 254.5) b = a; return a > 254.5 ? vec2(0.) : vec2(mix(a, b, uU), 1.); }
  vec2 street(vec3 c, bool alt){ vec2 a = spot(c.x, alt), b = spot(c.y, alt); float w = a.y * (1. - c.z) + b.y * c.z; return w > 0. ? vec2((a.x * a.y * (1. - c.z) + b.x * b.y * c.z) / w, 1.) : vec2(0.); }`;

/// Spots along every street, both ends included, and for each the columns around it with their shares (of 65535). Plain arrays, so tests can read them.
export function weatherSpots(g) {
  const E = g.nEdges, off = new Uint32Array(E + 1); for (let e = 0; e < E; e++) off[e + 1] = off[e] + Math.max(2, g.wetOff[e + 1] - g.wetOff[e]);
  const T = off[E], tx = new Float32Array(T), ty = new Float32Array(T), tz = new Float32Array(T), nC = g.wetCol.length;
  if (!nC) return { T, off, from: new Uint32Array(T + 1), cols: new Uint32Array(0), part: new Uint16Array(0) };
  const cx = new Float32Array(nC), cy = new Float32Array(nC), cz = new Float32Array(nC);
  const walk = (e, n, put) => { // n places from end to end; a single one lies in the middle
    let p = g.polyOff[e]; const last = g.polyOff[e + 1] - 2;
    for (let i = 0; i < n; i++) { const s = g.edgeLen[e] * (n > 1 ? i / (n - 1) : 0.5); while (p < last && g.ps[p + 1] < s) p++; const u = Math.min(1, Math.max(0, (s - g.ps[p]) / (g.ps[p + 1] - g.ps[p] || 1))); put(i, g.px[p] + (g.px[p + 1] - g.px[p]) * u, g.py[p] + (g.py[p + 1] - g.py[p]) * u, g.pz[p] + (g.pz[p + 1] - g.pz[p]) * u); }
  };
  for (let e = 0; e < E; e++) {
    walk(e, off[e + 1] - off[e], (i, x, y, z) => { const k = off[e] + i; tx[k] = x; ty[k] = y; tz[k] = z; });
    walk(e, g.wetOff[e + 1] - g.wetOff[e], (i, x, y, z) => { const k = g.wetOff[e] + i; cx[k] = x; cy[k] = y; cz[k] = z; });
  }
  // the columns by square, as one sorted list
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < nC; i++) { x0 = Math.min(x0, cx[i]); x1 = Math.max(x1, cx[i]); z0 = Math.min(z0, cz[i]); z1 = Math.max(z1, cz[i]); }
  const nx = Math.floor((x1 - x0) / REACH) + 1, nz = Math.floor((z1 - z0) / REACH) + 1, first = new Uint32Array(nx * nz + 1), cell = (x, z) => Math.floor((z - z0) / REACH) * nx + Math.floor((x - x0) / REACH);
  for (let i = 0; i < nC; i++) first[cell(cx[i], cz[i]) + 1]++; for (let c = 0; c < nx * nz; c++) first[c + 1] += first[c];
  const items = new Uint32Array(nC), at = first.slice(); for (let i = 0; i < nC; i++) items[at[cell(cx[i], cz[i])]++] = i;
  const from = new Uint32Array(T + 1); let cols = new Uint32Array(T * 8), part = new Uint16Array(T * 8), n = 0; const C = [], W = [];
  for (let t = 0; t < T; t++) {
    C.length = W.length = 0; let sum = 0; const i0 = Math.floor((tx[t] - x0) / REACH), j0 = Math.floor((tz[t] - z0) / REACH);
    for (let j = Math.max(0, j0 - 1); j <= j0 + 1 && j < nz; j++) for (let i = Math.max(0, i0 - 1); i <= i0 + 1 && i < nx; i++) for (let k = first[j * nx + i]; k < first[j * nx + i + 1]; k++) {
      const q = items[k], d2 = (cx[q] - tx[t]) ** 2 + (cz[q] - tz[t]) ** 2; if (d2 >= REACH * REACH) continue;
      if (Math.abs(cy[q] - ty[t]) > 5 + 0.3 * Math.sqrt(d2)) continue; // another level: a bridge, a tunnel
      const w = (1 - d2 / (REACH * REACH)) ** 2, c = g.wetCol[q], h = C.indexOf(c); sum += w; if (h < 0) { C.push(c); W.push(w); } else W[h] += w;
    }
    if (n + C.length > cols.length) { const a = new Uint32Array(cols.length * 2), b = new Uint16Array(cols.length * 2); a.set(cols); b.set(part); cols = a; part = b; }
    for (let k = 0; k < C.length; k++) { const w = Math.round(W[k] / sum * 65535); if (w > 300) { cols[n] = C[k]; part[n++] = w; } }
    from[t + 1] = n;
  }
  return { T, off, from, cols: cols.slice(0, n), part: part.slice(0, n) };
}

/// One hour of a file, by spot. data holds `stride` columns an hour; a past night covers the two districts only.
export function blendHour(S, data, frame, stride, out, at = 0) {
  const { T, from, cols, part } = S, o = frame * stride;
  for (let t = 0; t < T; t++) {
    let sum = 0, w = 0; for (let k = from[t]; k < from[t + 1]; k++) { const c = cols[k]; if (c >= stride) continue; const v = data[o + c]; if (v !== NONE) { sum += part[k] * v; w += part[k]; } }
    out[at + t] = w ? Math.round(sum / w) : NONE;
  }
}

export function createStreetWeather({ THREE, graph: g }) {
  let S = null; const spots = () => S || (S = weatherSpots(g)), KEY = ['uWet', 'uAlt'];
  const red = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const blank = red(new Uint8Array([NONE]), 1, 1), uniforms = { uWet: { value: blank }, uAlt: { value: blank }, uMode: { value: 0 }, uRows: { value: 0 }, uFa: { value: 0 }, uFb: { value: 0 }, uU: { value: 0 } };
  const files = [null, null, null], tex = [null, null], held = [[], []]; let at = 0; // files: wetness, sunshine, road temperature. held: what lies in the two halves of each texture
  function fill(k, kind) { // the hours around `at` of one file into texture k: only those that are not there yet
    const F = files[kind]; if (!F) { uniforms[KEY[k]].value = blank; return; }
    const { T } = spots(), rows = Math.ceil(T / TEXW), a = Math.min(F.frames - 1, Math.floor(at)), b = Math.min(F.frames - 1, a + 1);
    if (!tex[k]) tex[k] = red(new Uint8Array(TEXW * rows * 2).fill(NONE), TEXW, rows * 2);
    uniforms[KEY[k]].value = tex[k]; uniforms.uRows.value = rows;
    for (const f of [a, b]) { const h = held[k][f & 1]; if (h && h.F === F && h.f === f) continue; blendHour(S, F.data, f, F.cols, tex[k].image.data, (f & 1) * rows * TEXW); held[k][f & 1] = { F, f }; tex[k].needsUpdate = true; }
  }
  const api = {
    uniforms,
    /// Where a vertex looks its weather up: [spot, next spot, mix] at s metres along street e.
    at(e, s) { const { off } = spots(), n = off[e + 1] - off[e], f = Math.min(n - 1, Math.max(0, s / (g.edgeLen[e] || 1) * (n - 1))), a = Math.min(n - 2, Math.floor(f)); return [off[e] + a, off[e] + a + 1, f - a]; },
    /// The same for a point of a junction, dx, dz from its middle: as the street it lies in, so the two agree.
    atNode(n, dx, dz) {
      let best = -1, far = 0; for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) {
        const e = g.nodeEdge[k], a = g.edgeA[e] === n, p = a ? g.polyOff[e] : g.polyOff[e + 1] - 1, q = a ? p + 1 : p - 1, x = g.px[q] - g.px[p], z = g.pz[q] - g.pz[p], s = (x * dx + z * dz) / (Math.hypot(x, z) || 1);
        if (best < 0 || s > far) { best = e; far = s; }
      }
      far = Math.max(0, far); return api.at(best, g.edgeA[best] === n ? far : g.edgeLen[best] - far);
    },
    /// kind 0 wetness, 1 sunshine, 2 road temperature: one byte per column and hour, 255 = no data.
    setFile(kind, data, frames, cols) {
      if (data.length !== frames * cols) throw new Error(`street data has ${data.length} bytes, expected ${frames * cols}`);
      files[kind] = { data, frames, cols }; api.setFrame(at);
    },
    setMode(m) { uniforms.uMode.value = m; api.setFrame(at); },
    setFrame(f) {
      const m = uniforms.uMode.value, last = files[0] ? files[0].frames - 1 : 0; at = Math.min(Math.max(f, 0), last); const a = Math.floor(at), b = Math.min(a + 1, last);
      fill(0, 0); if (m > 0) fill(1, m); uniforms.uFa.value = a & 1; uniforms.uFb.value = b & 1; uniforms.uU.value = at - a;
    },
    dispose() { for (const t of [...tex, blank]) if (t) t.dispose(); },
  };
  return api;
}
