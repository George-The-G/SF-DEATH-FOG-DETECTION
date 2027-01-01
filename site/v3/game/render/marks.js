/* The lines that wheels leave on the road: a ring of flat quads that stay until newer ones replace them, in one draw call. Its size is fixed, so a ride of any length costs the same.
   Every quad knows when it was made (at, in rows of whoever keeps time), so the road can be shown as it was at any moment. That is how going back in time (open/rewind.js) and a saved ride (open/cinema.js) show only what the wheels had drawn by then:
     marks.at = row; marks.quad(...)   made at that row
     marks.show(row, own)              only what was there at that row, until all(). own: only the player's own lines go, everybody else's stay (online)
     marks.cut(row, own)               forget what came after
     marks.save(row) / load(kept, own) the whole road, put aside and brought back
   hold: '' wheels draw lines as they are drawn, 'own' the player's don't, 'all' nobody's do. */
const EVER = Number.MAX_VALUE, NEVER = Infinity; // EVER: a moment after all others; NEVER: made then, a quad is never seen

export function createMarks({ THREE, material, most = 4800 }) {
  const up = new Float32Array(most * 18); for (let i = 1; i < up.length; i += 3) up[i] = 1;
  const pos = new THREE.BufferAttribute(new Float32Array(most * 18), 3), col = new THREE.BufferAttribute(new Float32Array(most * 24), 4), geo = new THREE.BufferGeometry(), tint = new THREE.Color();
  pos.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position', pos); geo.setAttribute('color', col); geo.setAttribute('normal', new THREE.BufferAttribute(up, 3)); geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, material); mesh.name = 'skids'; mesh.frustumCulled = false; mesh.renderOrder = 1;
  const Q = { born: new Float64Array(most), gone: new Float64Array(most), take: new Float32Array(most), solid: new Float32Array(most), own: new Uint8Array(most) }, seen = new Uint8Array(most); // from when to when it is there; the row of the recording it belongs to; how strong it is
  const tracks = new Map(); // who -> where their wheels were last
  let next = 0, used = 0, now = EVER, ownOnly = false;
  const fresh = [[pos, 18, most, -1], [col, 24, most, -1]]; // what the graphics card hasn't got yet: attribute, numbers in a quad, first and last quad
  const touch = (i, both) => { for (const f of both ? fresh : [fresh[1]]) { if (i < f[2]) f[2] = i; if (i > f[3]) f[3] = i; } };
  const there = (i) => (Q.born[i] === NEVER ? 0 : (ownOnly && !Q.own[i]) || (Q.born[i] <= now && Q.gone[i] > now) ? 1 : 0);
  const paint = (i) => { const a = seen[i] ? Q.solid[i] : 0; for (let k = i * 24 + 3, e = k + 24; k < e; k += 4) col.array[k] = a; };
  const look = () => { for (let i = 0; i < used; i++) { const s = there(i); if (s !== seen[i]) { seen[i] = s; paint(i); touch(i, false); } } };
  const step = () => { const i = next; next = (next + 1) % most; if (used < most) used++; return i; };
  const api = {
    mesh, tracks, at: 0, take: 0, hold: '', /** Goes up with every picture or step in which wheels draw. */ beat: 0,
    quad(ax, ay, az, bx, by, bz, half, hex, alpha = 0.72, own = false) {
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1, nx = (-dz / len) * half, nz = (dx / len) * half, i = step();
      pos.array.set([ax + nx, ay, az + nz, bx + nx, by, bz + nz, ax - nx, ay, az - nz, bx + nx, by, bz + nz, bx - nx, by, bz - nz, ax - nx, ay, az - nz], i * 18); // seen from above
      tint.setHex(hex); for (let k = i * 24, n = 0; n < 6; n++, k += 4) { col.array[k] = tint.r; col.array[k + 1] = tint.g; col.array[k + 2] = tint.b; }
      Q.born[i] = api.at; Q.gone[i] = NEVER; Q.take[i] = api.take; Q.solid[i] = alpha; Q.own[i] = own ? 1 : 0; seen[i] = there(i); paint(i); touch(i, true);
    },
    show(row, own = false) { if (row === now && own === ownOnly) return; now = row; ownOnly = own; look(); },
    all() { api.show(EVER); },
    cut(row, own = false) {
      for (let i = 0; i < used; i++) if (Q.born[i] > row && (!own || Q.own[i])) Q.born[i] = NEVER;
      for (let n = used; n > 0; n--) { const i = (next - 1 + most) % most; if (Q.born[i] !== NEVER) break; next = i; } if (used < most) used = next; // their places are free again
      tracks.clear(); now = EVER; ownOnly = false; look();
    },
    /** In a recording with every try in it: from now (at) on, what was made after this row of it is undone. */
    undo(take) { for (let i = 0; i < used; i++) if (Q.take[i] > take && Q.gone[i] === NEVER) Q.gone[i] = api.at; },
    /** Since when nothing is missing: the oldest lines give way once the ring is full. */
    get since() { return used < most ? -EVER : Q.born[next]; },
    get count() { let n = 0; for (let i = 0; i < used; i++) n += seen[i]; return n; },
    save(row = EVER) { const k = { next, used, pos: pos.array.slice(0, used * 18), col: col.array.slice(0, used * 24) }; for (const q in Q) k[q] = Q[q].slice(0, used); for (let i = 0; i < used; i++) if (k.born[i] > row) k.born[i] = NEVER; return k; },
    load(k, own = false) {
      tracks.clear(); now = EVER; ownOnly = false;
      if (!own) { next = k.next; used = k.used; pos.array.set(k.pos); col.array.set(k.col); for (const q in Q) Q[q].set(k[q]); for (let i = 0; i < used; i++) { seen[i] = there(i); paint(i); } if (used) { touch(0, true); touch(used - 1, true); } return; }
      for (let i = 0; i < used; i++) if (Q.own[i]) Q.born[i] = NEVER; look();
      for (let n = 0; n < k.used; n++) { const j = k.used < most ? n : (k.next + n) % most; if (!k.own[j] || k.born[j] === NEVER) continue; const i = step(); pos.array.set(k.pos.subarray(j * 18, j * 18 + 18), i * 18); col.array.set(k.col.subarray(j * 24, j * 24 + 24), i * 24); for (const q in Q) Q[q][i] = k[q][j]; seen[i] = there(i); paint(i); touch(i, true); }
    },
    clear() { tracks.clear(); next = used = 0; now = EVER; ownOnly = false; geo.setDrawRange(0, 0); },
    /** Before a picture: sends what is new. */
    flush() {
      for (const f of fresh) { const [a, w, lo, hi] = f; if (hi < 0) continue; a.clearUpdateRanges(); a.addUpdateRange(lo * w, (hi - lo + 1) * w); a.needsUpdate = true; f[2] = most; f[3] = -1; }
      geo.setDrawRange(0, used * 6);
    },
    /** Forget where wheels were that have not drawn for a while. */
    tidy() { for (const [key, t] of tracks) if (api.beat - t.beat > 120) tracks.delete(key); },
    dispose() { tracks.clear(); geo.dispose(); },
  };
  return api;
}

const LAY = 2, BEFORE = 20 * 60; // rows from one piece of a line to the next; how far back before the row that is shown lines are drawn
/* The road while a clip is watched (open/cinema.js). The lines of the ride one has just had are put aside, and the clip draws its own as its wheels roll. What it has drawn is then only shown up to the row that is on, so playing it again, or back and forth, draws nothing twice.
     road = createFilmRoad(entities); road.play(clip, film); before every picture road.to(row); road.close() */
export function createFilmRoad(entities) {
  const marks = entities.marks; let clip = null, film = null, kept = null, first = 0, last = -1, scene = -1;
  return {
    play(c, f) { if (!marks) return; clip = c; film = f; last = -1; kept ||= marks.save(); marks.hold = 'all'; marks.clear(); },
    to(row) {
      if (!film) return; const r = Math.floor(row / LAY) * LAY;
      if (last < 0 || row < first || r > last + BEFORE) { marks.clear(); first = Math.max(0, r - BEFORE); last = first - LAY; scene = -1; }
      for (let k = last + LAY; k <= r; k += LAY) {
        marks.at = k; marks.beat++; if (clip.raws) marks.undo(marks.take = clip.raws[k]); if (clip.fast?.[k]) { scene = -1; continue; } // on the way back in time lines go, and none are drawn
        const q = film.at(k); if (q.scene !== scene) { marks.tracks.clear(); scene = q.scene; } entities.lay(q.it); if (!film.own) entities.lay(q.me); for (const o of q.skaters) entities.lay(o);
      }
      last = Math.max(last, r); first = Math.max(first, marks.since); marks.show(row);
    },
    close() { if (!kept) return; marks.load(kept); marks.hold = ''; clip = film = kept = null; },
  };
}
