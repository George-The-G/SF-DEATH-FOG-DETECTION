/* The utility poles and overhead wires of San Francisco, connected as they stand: rows of poles along the streets, wires from pole to pole, connections to houses, and the
   Muni wires over the lanes. Measured in the 2023 laser survey and completed by rules (spikes/pointcloud/poles.py, docs/journal/city/poles.md); what a rule added is marked.
     world.overhead = await loadPoles(read, world);      drawing only, nothing collides with it; game/render/wires.js draws it
   A street where the laser saw no wires gets none. */
import { ROOT } from '../game/world/build.js';
import { FILE, BYTES } from './poles_file.js';

const MAGIC = 0x314e504c, CELL = 100; // "LPN1"
export const KIND = { conductor: 0, cable: 1, drop: 2, contact: 3, span: 4 }, ADDED = 8; // ADDED: not seen by the laser, a rule put it there

/// The unpacked file -> { poles: [x, z, top, steel, angle, arms: [[height, half], ...], seen], wires: [x, y, z, x, y, z, sag, kind, seen] }, true metres; z is the scene's, south is up.
export function parsePoles(buffer) {
  const v = new Int32Array(buffer); if (v[0] !== MAGIC) throw new Error('poles: not the right file');
  const [, nP, nA, nS, nF] = v; if (v.length !== 5 + nP * 5 + nA * 3 + nS * 8 + nF * 8) throw new Error('poles: cut short'); let o = 5;
  const table = (n, cols, running) => { const t = []; for (let c = 0; c < cols; c++) { const a = v.slice(o, o + n); o += n; if (c < running) for (let i = 1; i < n; i++) a[i] += a[i - 1]; t.push(a); } return t; }; // the first columns hold steps from row to row
  const [px, pz, pt, pk, pa] = table(nP, 5, 3), poles = []; for (let i = 0; i < nP; i++) poles.push([px[i] / 10, pz[i] / 10, pt[i] / 10, pk[i] & 1, pa[i] * Math.PI / 180, [], !(pk[i] & ADDED)]);
  const [ai, ah, aw] = table(nA, 3, 1); for (let i = 0; i < nA; i++) poles[ai[i]][5].push([poles[ai[i]][2] - ah[i] / 10, aw[i] / 10]);
  const S = table(nS, 8, 1), F = table(nF, 8, 3), wires = [], at = (p, off) => [p[0] - Math.sin(p[4]) * off, p[1] - Math.cos(p[4]) * off];
  for (let i = 0; i < nS; i++) { const a = poles[S[0][i]], b = poles[S[0][i] + S[1][i]]; if (!a || !b) throw new Error('poles: broken wire'); const [x, z] = at(a, S[2][i] / 10), [u, w] = at(b, S[3][i] / 10), k = S[7][i]; wires.push([x, a[2] - S[4][i] / 10, z, u, b[2] - S[5][i] / 10, w, S[6][i] / 100, k & 7, !(k & ADDED)]); }
  for (let i = 0; i < nF; i++) { const x = F[0][i] / 10, z = F[1][i] / 10, y = F[2][i] / 10, k = F[7][i]; wires.push([x, y, z, x + F[3][i] / 10, y + F[5][i] / 10, z + F[4][i] / 10, F[6][i] / 100, k & 7, !(k & ADDED)]); }
  return { poles, wires };
}

/// What stands and hangs near a place: near(x, z, reach) -> { poles: [x, foot, z, top, steel, angle, arms], wires }. The foot is on the ground of the game.
export function plantPoles({ poles, wires }, world) {
  const P = new Map(), W = new Map(), sf = {}, key = (a, b) => a * 100003 + b, put = (m, x, z, v) => { const k = key(Math.floor(x / CELL), Math.floor(z / CELL)), l = m.get(k); if (l) l.push(v); else m.set(k, [v]); }, stood = new Map(), foot = (x, z) => { const y = world.foot ? world.foot(x, z) : NaN; return y === y ? y - ROOT : Infinity; }; // in a level: the lowest ground drawn there
  for (const p of poles) put(P, p[0], p[1], p); for (const w of wires) put(W, (w[0] + w[3]) / 2, (w[2] + w[5]) / 2, w);
  const stand = (k) => { let l = stood.get(k); if (!l) stood.set(k, l = (P.get(k) || []).map(([x, z, top, steel, a, arms]) => { world.surface(x, z, 0, 0, sf); return [x, Math.min(sf.y, top - 4, foot(x, z)), z, top, steel, a, arms]; })); return l; };
  return { network: true, near(x, z, reach) {
    const out = { poles: [], wires: [] }, r2 = reach * reach;
    for (let a = Math.floor((x - reach) / CELL); a <= Math.floor((x + reach) / CELL); a++) for (let b = Math.floor((z - reach) / CELL); b <= Math.floor((z + reach) / CELL); b++) {
      const k = key(a, b); for (const p of stand(k)) if ((p[0] - x) ** 2 + (p[2] - z) ** 2 < r2) out.poles.push(p);
      for (const w of W.get(k) || []) if (((w[0] + w[3]) / 2 - x) ** 2 + ((w[2] + w[5]) / 2 - z) ** 2 < r2) out.wires.push(w);
    } return out;
  } };
}

const unzip = async (b) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
/** read(path) -> ArrayBuffer. own: [file, size] of a city variant whose poles stand elsewhere. */
export async function loadPoles(read, world, own) {
  const [file, bytes] = own || [FILE, BYTES], b = await read(file), raw = new Uint8Array(b)[0] === 0x1f ? await unzip(b) : b; /* a server may have unpacked it on the way */ if (raw.byteLength !== bytes) throw new Error('poles: wrong size');
  return plantPoles(parsePoles(raw), world);
}
