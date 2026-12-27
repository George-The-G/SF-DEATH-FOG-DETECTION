/* Cut building parts back in the packed city (site/v3/city/laser.js, unpack): a part that reaches over a street without standing there ends at the kerb. Everything else stays as it is, to the byte.
     trimCity(file, reach) -> { file, cut, gone, solids }      reach: number of a part -> how far over it the street lies, [u from, to, v from, to], each -1 to 1 (overroad.py)
   Parts are counted as in wallsOf(). solids: numbers, in the new file, of round or tapered ones, which cannot be cut. */
const ROUND = 7, FULL = .6, LEAST = 1; // share of a part that has to go before all of it goes; m that has to be left of one
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };

/** Where to cut a leaf a0..a1 by b0..b1 (half metres): [side, at, keepFirst], or null when all of it goes. */
function place([u0, u1, v0, v1], a0, a1, b0, b1) {
  const [lo, hi] = [-v1, -v0]; // a recipe counts its second side the other way round
  const ways = [[0, a1 - a0, (u0 + 1) / 2, (1 - u1) / 2, a0], [1, b1 - b0, (lo + 1) / 2, (1 - hi) / 2, b0]].flatMap(([side, n, before, after, from]) => [[side, from + Math.floor(n * before - .5), true, n], [side, from + Math.ceil(n * (1 - after) + .5), false, n]].map(([s, at, first, len]) => { const left = first ? at - from : from + len - at; return { s, at, first, left, share: left / len }; }));
  const best = ways.sort((p, q) => q.share - p.share)[0]; return best.share < 1 - FULL || best.left * .5 < LEAST ? null : [best.s, best.at, best.first];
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
      if (!over) keep(); else { const c = place(over, a0, a1, b0, b1); if (!c || c[1] <= (c[0] ? b0 : a0) || c[1] >= (c[0] ? b1 : a1)) { if (c) keep(); else { ops2.push(0); say.gone++; } } else { ops2.push(8 + c[0]); varint(c[1] - (c[0] ? b0 : a0)); if (c[2]) { keep(); ops2.push(0); } else { ops2.push(0); keep(); } say.cut++; } }
      k++;
    };
    walk(0, nu, 0, nv); for (let i = 0; i < (extra.get(id) || 0); i++, part++, made++) if (reach.has(part)) say.solids.push(made);
  }
  say.made = made; const out = [head, Buffer.from(ops2), Buffer.from(cuts2), Buffer.from([...lo, ...hi]), Buffer.from(rise2), ...(more ? [more] : [])]; return [Buffer.concat(out.flatMap((b) => [u32(b.length), b])), part];
}

export function trimCity(file, reach) {
  const n = file.readUInt32LE(4), np = file.readUInt32LE(8), top = Buffer.from(file.subarray(0, 12 + n * 16 + np * 4)), say = { cut: 0, gone: 0, solids: [], made: 0 }, out = []; let o = top.length, part = 0;
  for (let i = 0; i < n; i++) { const p = 12 + i * 16, len = file.readUInt32LE(p + 12), [b, next] = square(file.subarray(o, o + len), file.readUInt32LE(p + 8), part, reach, say); o += len; part = next; top.writeUInt32LE(b.length, p + 12); out.push(b); }
  return { file: Buffer.concat([top, ...out]), cut: say.cut, gone: say.gone, solids: say.solids };
}
