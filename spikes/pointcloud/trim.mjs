/* Cut building parts back in the packed city (site/v3/city/laser.js, unpack): a part that reaches over a street without standing there ends at the kerb. Everything else stays as it is, to the byte.
     trimCity(file, reach) -> { file, cut, gone, solids }      reach: number of a part -> { reach: how far over it the street lies, [u from, to, v from, to], each -1 to 1, on: share of its area } (overroad.py)
   Parts are counted as in wallsOf(). solids: numbers, in the new file, of round or tapered ones, which cannot be cut, that lie mostly on the street. */
const ROUND = 7, FULL = .6, LEAST = 1, NOTCH = 4; // share of a part on the street from which all of it goes; m that has to be left of one; m2 worth cutting out a corner for, instead of a strip
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };

/** Where to cut a leaf a0..a1 by b0..b1 (half metres), as few square metres as possible: [side, at, keepFirst, other side's at or null, keepFirst there]. The strip on the street goes, or only
    its end where the street covers no more. null: nothing sensible is left to keep. */
function place([u0, u1, v0, v1], a0, a1, b0, b1) {
  const span = [[(u0 + 1) / 2, (u1 + 1) / 2, a0, a1 - a0], [(1 - v1) / 2, (1 - v0) / 2, b0, b1 - b0]]; // from, to as shares; a recipe counts its second side the other way round
  const one = (s) => { const [f, t, from, n] = span[s], lo = Math.floor(n * f - .5), hi = Math.ceil(n * t + .5); return lo >= n - hi ? [from + lo, true, n - lo, lo] : [from + hi, false, hi, n - hi]; }; // at, keep the first piece, half metres lost, left
  const ways = []; for (const s of [0, 1]) { const [at, first, lost, left] = one(s), [at2, first2, lost2, left2] = one(1 - s), n2 = span[1 - s][3]; if (left < 2 * LEAST) { if (left2 < 2 * LEAST) continue; ways.push([lost2 * span[s][3], [1 - s, at2, first2, null]]); continue; } const end = left2 >= 2 * LEAST && lost * left2 > 4 * NOTCH; ways.push([lost * (end ? lost2 : n2), [s, at, first, end ? at2 : null, first2]]); }
  return ways.length ? ways.sort((p, q) => p[0] - q[0])[0][1] : null;
}

function square(buf, count, first, reach, say) {
  let o = 0; const parts = []; while (o < buf.length) { const n = buf.readUInt32LE(o); parts.push(buf.subarray(o + 4, o + 4 + n)); o += 4 + n; }
  const [head, ops, cuts, hh, rise, more] = parts, reader = (a) => { let i = 0; return { v() { let r = 0, s = 0, b; do { b = a[i++]; r |= (b & 127) << s; s += 7; } while (b & 128); return r; }, raw() { const f = i; while (a[i++] & 128); return a.subarray(f, i); }, b: () => a[i++], skip: (n) => { i += n; } }; };
  const extra = new Map(); if (more) { const r = reader(more), n = r.v(); let id = 0; for (let i = 0; i < n; i++) { id += r.v(); extra.set(id, (extra.get(id) || 0) + 1); for (let k = 0; k < 4; k++) r.v(); r.b(); r.v(); r.v(); r.skip(2); } }
  const H = reader(head), O = reader(ops), C = reader(cuts), S = reader(rise), nh = hh.length / 2, ops2 = [], cuts2 = [], lo = [], hi = [], rise2 = []; let k = 0, part = first, made = say.made; const varint = (n) => { while (n > 127) { cuts2.push(n & 127 | 128); n >>= 7; } cuts2.push(n); };
  for (let id = 0; id < count; id++) {
    H.v(); H.v(); H.b(); const nu = H.v(), nv = H.v(); H.skip(2);
    const walk = (a0, a1, b0, b1) => {
      const t = O.b(); if (t === 8 || t === 9) { ops2.push(t); const n = C.v(); varint(n); if (t === 8) { walk(a0, a0 + n, b0, b1); walk(a0 + n, a1, b0, b1); } else { walk(a0, a1, b0, b0 + n); walk(a0, a1, b0 + n, b1); } return; }
      if (!t) { ops2.push(0); return; }
      const h = hh[k] | hh[nh + k] << 8, r = t > 1 ? S.raw() : [], n = t === ROUND && h ? 2 : 1, over = reach.get(part) || reach.get(part + n - 1); part += n;
      const keep = () => { ops2.push(t); lo.push(hh[k]); hi.push(hh[nh + k]); rise2.push(...r); made += n; };
      const c = over && over.on < FULL ? place(over.reach, a0, a1, b0, b1) : null;
      if (!over || (over.on < FULL && !c)) keep(); else if (!c) { ops2.push(0); say.gone++; } else {
        const [s, at, first, at2, first2] = c, from = [a0, b0], strip = () => { if (at2 === null) { ops2.push(0); return; } ops2.push(9 - s); varint(at2 - from[1 - s]); if (first2) { keep(); ops2.push(0); } else { ops2.push(0); keep(); } };
        ops2.push(8 + s); varint(at - from[s]); if (first) { keep(); strip(); } else { strip(); keep(); } say.cut++;
      }
      k++;
    };
    walk(0, nu, 0, nv); for (let i = 0; i < (extra.get(id) || 0); i++, part++, made++) if (reach.has(part) && reach.get(part).on >= FULL) say.solids.push(made);
  }
  say.made = made; const out = [head, Buffer.from(ops2), Buffer.from(cuts2), Buffer.from([...lo, ...hi]), Buffer.from(rise2), ...(more ? [more] : [])]; return [Buffer.concat(out.flatMap((b) => [u32(b.length), b])), part];
}

export function trimCity(file, reach) {
  const n = file.readUInt32LE(4), np = file.readUInt32LE(8), top = Buffer.from(file.subarray(0, 12 + n * 16 + np * 4)), say = { cut: 0, gone: 0, solids: [], made: 0 }, out = []; let o = top.length, part = 0;
  for (let i = 0; i < n; i++) { const p = 12 + i * 16, len = file.readUInt32LE(p + 12), [b, next] = square(file.subarray(o, o + len), file.readUInt32LE(p + 8), part, reach, say); o += len; part = next; top.writeUInt32LE(b.length, p + 12); out.push(b); }
  return { file: Buffer.concat([top, ...out]), cut: say.cut, gone: say.gone, solids: say.solids };
}
