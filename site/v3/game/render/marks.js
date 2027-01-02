/* The lines that wheels leave on the road: a ring of flat quads that stay until newer ones replace them, in one draw call. Its size is fixed, so a ride of any length costs the same.
   Every quad knows when it was made (at, in rows of whoever keeps time), so the road can be shown as it was at any moment. That is how going back in time (open/rewind.js) and a saved ride (open/cinema.js) show only what the wheels had drawn by then:
     marks.at = row; marks.quad(...)   made at that row
     marks.show(row, own)              only what was there at that row, until all(). own: only the player's own lines go, everybody else's stay (online)
     marks.cut(row, own)               forget what came after
     marks.save(row) / load(kept, own) the whole road, put aside and brought back
   hold: '' wheels draw lines as they are drawn, 'own' the player's don't, 'all' nobody's do. */
/** How strong a line is, 0 to 1, from how thick a film of urethane lies there (m). FILM: what hides about two thirds of the road [ASSUMED]. Fainter than FAINT isn't drawn. */
export const FILM = 0.9e-6, FAINT = 0.04, darkOf = (film) => 0.9 * (1 - Math.exp(-film / FILM));
/** How wide a wheel's line is: all of its contact when it slides a little, only the short length of it when it slides square. */
export const sweeps = (wide, long, slid) => wide * Math.abs(Math.cos(slid)) + long * Math.abs(Math.sin(slid));
export const OWN = 1; // whose: the player's own. 0: nobody in particular; else the id of somebody online
const EVER = Number.MAX_VALUE, NEVER = Infinity; // EVER: a moment after all others; NEVER: made then, a quad is never seen

export function createMarks({ THREE, material, most = 4800 }) {
  const up = new Float32Array(most * 18); for (let i = 1; i < up.length; i += 3) up[i] = 1;
  const pos = new THREE.BufferAttribute(new Float32Array(most * 18), 3), col = new THREE.BufferAttribute(new Float32Array(most * 24), 4), geo = new THREE.BufferGeometry(), tint = new THREE.Color();
  pos.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position', pos); geo.setAttribute('color', col); geo.setAttribute('normal', new THREE.BufferAttribute(up, 3)); geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, material); mesh.name = 'skids'; mesh.frustumCulled = false; mesh.renderOrder = 1;
  const Q = { born: new Float64Array(most), take: new Float64Array(most), solid: new Float32Array(most), who: new Int32Array(most) }, all1 = { pos: pos.array, col: col.array, ...Q }, seen = new Uint8Array(most); // when it was made; the row of the recording, or the tick of the city for somebody online; how strong it is; whose it is
  const tracks = new Map(); // who -> where their wheels were last
  let next = 0, used = 0, now = EVER, ownOnly = false, only = null;
  const fresh = [[pos, 18, most, -1], [col, 24, most, -1]]; // what the graphics card hasn't got yet: attribute, numbers in a quad, first and last quad
  const touch = (i, both) => { for (const f of both ? fresh : [fresh[1]]) { if (i < f[2]) f[2] = i; if (i > f[3]) f[3] = i; } };
  const there = (i) => (Q.born[i] === NEVER ? 0 : (ownOnly && Q.who[i] !== OWN) || (Q.born[i] <= now && (!only || only(Q.take[i]))) ? 1 : 0);
  const paint = (i) => { const a = seen[i] ? Q.solid[i] : 0; for (let k = i * 24 + 3, e = k + 24; k < e; k += 4) col.array[k] = a; };
  const look = () => { for (let i = 0; i < used; i++) { const s = there(i); if (s !== seen[i]) { seen[i] = s; paint(i); touch(i, false); } } };
  /* the ring anew from these, the oldest first: [arrays, place]. No empty places stay, or they would push out what is still there */
  function fill(list) {
    const n = Math.min(most, list.length), o = { pos: new Float32Array(n * 18), col: new Float32Array(n * 24) }; for (const q in Q) o[q] = new Q[q].constructor(n);
    list.slice(list.length - n).forEach(([from, i], m) => { o.pos.set(from.pos.subarray(i * 18, i * 18 + 18), m * 18); o.col.set(from.col.subarray(i * 24, i * 24 + 24), m * 24); for (const q in Q) o[q][m] = from[q][i]; });
    for (const q in o) all1[q].set(o[q]); used = n; next = n % most; for (let i = 0; i < n; i++) { seen[i] = there(i); paint(i); } if (n) { touch(0, true); touch(n - 1, true); }
  }
  function forget(gone) { let some = false; const list = []; for (let m = 0; m < used; m++) { const i = used < most ? m : (next + m) % most; if (gone(i)) some = true; else list.push([all1, i]); } if (some) fill(list); }
  const step = () => { const i = next; next = (next + 1) % most; if (used < most) used++; return i; };
  const api = {
    mesh, tracks, at: 0, take: 0, hold: '', /** Goes up with every picture or step in which wheels draw. */ beat: 0,
    quad(ax, ay, az, bx, by, bz, half, hex, alpha = 0.72, who = 0, take = api.take) {
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1, nx = (-dz / len) * half, nz = (dx / len) * half, i = step();
      pos.array.set([ax + nx, ay, az + nz, bx + nx, by, bz + nz, ax - nx, ay, az - nz, bx + nx, by, bz + nz, bx - nx, by, bz - nz, ax - nx, ay, az - nz], i * 18); // seen from above
      tint.setHex(hex); for (let k = i * 24, n = 0; n < 6; n++, k += 4) { col.array[k] = tint.r; col.array[k + 1] = tint.g; col.array[k + 2] = tint.b; }
      Q.born[i] = api.at; Q.take[i] = take; Q.solid[i] = alpha; Q.who[i] = who; seen[i] = there(i); paint(i); touch(i, true);
    },
    /** belongs(take): of a recording with every try in it, only these rows. */ show(row, own = false, belongs = null) { if (row === now && own === ownOnly && !belongs && !only) return; now = row; ownOnly = own; only = belongs; look(); },
    all() { api.show(EVER); },
    cut(row, own = false) { now = EVER; ownOnly = false; only = null; tracks.clear(); forget((i) => Q.born[i] > row && (!own || Q.who[i] === OWN)); look(); },
    /** Somebody online went back in time: what they drew after one tick of the city and up to another is undone. */
    undone(who, after, upTo) { forget((i) => Q.who[i] === who && Q.take[i] > after && Q.take[i] <= upTo); },
    /** Since when nothing is missing: the oldest lines give way once the ring is full. */
    get since() { return used < most ? -EVER : Q.born[next]; },
    get count() { let n = 0; for (let i = 0; i < used; i++) n += seen[i]; return n; },
    save(row = EVER) { const k = { next, used, pos: pos.array.slice(0, used * 18), col: col.array.slice(0, used * 24) }; for (const q in Q) k[q] = Q[q].slice(0, used); for (let i = 0; i < used; i++) if (k.born[i] > row) k.born[i] = NEVER; return k; },
    load(k, own = false) {
      tracks.clear(); now = EVER; ownOnly = false; only = null; const list = []; const add = (from, n, next, want) => { for (let m = 0; m < n; m++) { const i = n < most ? m : (next + m) % most; if (from.born[i] !== NEVER && want(i)) list.push([from, i]); } };
      add(k, k.used, k.next, (i) => !own || k.who[i] === OWN); if (own) add(all1, used, next, (i) => Q.who[i] !== OWN); fill(list);
    },
    clear() { tracks.clear(); next = used = 0; now = EVER; ownOnly = false; only = null; geo.setDrawRange(0, 0); },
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

/* A recording with every try in it: which of its rows belong to the ride as it stood in each try, as stretches [from, to). Who goes back to a row goes on from the ride that row was part of, also when that one had been undone */
export function triesOf(back) {
  const starts = [0], all = [[[0, NEVER]]];
  for (const [end, to] of back) { let q = starts.length - 1; while (q > 0 && starts[q] > to - 1) q--; all.push([...all[q].filter(([a]) => a < to).map(([a, b]) => [a, Math.min(b, to)]), [end, NEVER]]); starts.push(end); } return all;
}
const LAY = 2, BEFORE = 20 * 60; // rows from one piece of a line to the next; how far back before the row that is shown lines are drawn
/* The road while a clip is watched (open/cinema.js). The lines of the ride one has just had are put aside, and the clip draws its own as its wheels roll. What it has drawn is then only shown up to the row that is on, so playing it again, or back and forth, draws nothing twice.
     road = createFilmRoad(entities); road.play(clip, film); before every picture road.to(row); road.close() */
export function createFilmRoad(entities) {
  const marks = entities.marks; let tries = null, clip = null, film = null, kept = null, first = 0, last = -1, scene = -1;
  return {
    play(c, f) { if (!marks) return; clip = c; film = f; tries = c.raws ? triesOf(c.back) : null; last = -1; kept ||= marks.save(); marks.hold = 'all'; marks.clear(); },
    to(row) {
      if (!film) return; const r = Math.floor(row / LAY) * LAY;
      if (last < 0 || row < first || r > last + BEFORE) { marks.clear(); first = Math.max(0, r - BEFORE); last = first - LAY; scene = -1; }
      for (let k = last + LAY; k <= r; k += LAY) {
        marks.at = k; marks.beat++; if (tries) marks.take = clip.raws[k]; if (clip.fast?.[k]) { scene = -1; continue; } // on the way back in time lines go, and none are drawn
        const q = film.at(k); if (q.scene !== scene) { marks.tracks.clear(); scene = q.scene; } entities.lay(q.it); if (!film.own) entities.lay(q.me); for (const o of q.skaters) entities.lay(o);
      }
      last = Math.max(last, r); first = Math.max(first, marks.since); 
      if (!tries) marks.show(row); else { const k = Math.min(clip.n - 1, Math.floor(row)), of = tries[clip.tries[k] - 1], most = clip.fast[k] ? clip.raws[k] : NEVER; marks.show(row, false, (t) => t <= most && of.some(([a, b]) => t >= a && t < b)); }
    },
    close() { if (!kept) return; marks.load(kept); marks.hold = ''; clip = film = kept = null; },
  };
}
