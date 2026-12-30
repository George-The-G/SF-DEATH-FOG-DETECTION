/* The ride benchmark: a skater goes down real runs, San Francisco's and the generated levels', and every place gets its frame rate, what the time went to and how much was drawn. Beta only, and only when asked for:
   Settings > Performance > Run benchmark > Skate the runs. How to read the file: docs/perf/README.md. The skater's way is worked out from the road (bench_path.js); his physics, the traffic, the crowd and the game's
   own camera run as in a real ride, one tick a picture, from one seed, at one hour, in one kind of weather. So two visits draw the same pictures.
   Two ways:  quick  stops at places along each run and draws a few pictures as fast as they go, whole and with parts left out. No screen rhythm in it, so it shows how much room there is above 60 as well.
              full   rides one run from top to bottom at the screen's own pace, as a player would see it, and then stops at places too. Shows single slow pictures.
   The page of a run measures it, writes it into the queue (sessionStorage) and opens the page of the next.
     bench=ride   &stops=<n> places a run   &at=<m>,<m> these places instead, in this order; a place may come twice   &full=1   &count=1 only count what is drawn, time nothing (tools/play/ride_bench.mjs count)   &runs=a,b which of San Francisco's   &hour=<h> of the recorded weather there
     ways=1 the same places by turns with today's renderer, WebGPU and its WebGL fallback (gpu/index.js), whole pictures only and without clouds, whose share ways=cost tells; &at= and &runs= or &track= as above
     ways=cost where the graphics chip's time goes: the same place with one thing changed at a time (fewer pixels, one triangle a draw, a part left out...), 24 pictures in a row each, with WebGPU and with today's renderer, clouds in all but one; `clouds` in the file: how often they were drawn in those 24; also the chip's own clock where the browser has one
     ways=parts the most that skipping unseen building parts could save: all, only those in the picture, also none under 2 pixels, no buildings; without clouds. &parts=1, 2 or 3 with tools/gpu/shots.cjs: one of the first three as a picture
     ways=air what the moving road fog costs (gpu/air.js), with WebGPU only and fog in any weather: as it is, the air worked out but no fog drawn, without it; without clouds
     ways=hills what the fog that runs over the hills costs (clouds/spill.js), over a sea of fog on Old San Marcos Road, with WebGPU and with today's renderer: as it is, the flat clouds, without clouds
     ways=corners the buildings with fewer corners against the way before (city/laser.js, corners=old), with WebGPU and with today's renderer, there and back again
   Change what is drawn here (path, weather, hour, settling) and RIDE_BENCH has to go up: numbers of different RIDE_BENCH cannot be compared. */
import { el, button, card, style, gpuTimer, browser, copy, r1, spread, sum, settle, sizesOf, STEP } from './bench.js';
import { createRidePath } from './bench_path.js';
import { createFileSaver } from '../game/ui/savefile.js';

export const RIDE_BENCH = 2, HOUR = Date.UTC(2026, 9, 1, 22) /* three in the afternoon in California */, SEED = 20261224;
const EVERY = 300 /* m between two stops */, STOPS = [6, 24], SETTLE = 36, LEAP = 3 /* ticks a picture while settling: things that fade in need seconds */, WARM = 2, TIMED = 4, ROUNDS = 4, AWAKE = [300, 1200, 60] /* ms of steady drawing before a stop is timed: at least, at most, at least before its later rounds */, BIN = 100 /* m */, ROW = 24 /* pictures drawn before one wait */;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

// @sec: parts of the picture
export const PARTS = [['plants', 'Trees and plants', /^(tree-|trees$|dress-trees|brush)/], ['buildings', 'Buildings', /^(buildings|landmarks)/], ['road', 'Road, walls, wires', /^(roads|streets|edge|power|dress-|barriers|laser-freeways|places)/], ['people', 'Skaters and cars', /^(entities|traffic-far|city-dots)/], ['ground', 'Ground', /^(terrain-|ocean)/]];
/** Which part a thing in the scene belongs to, by the names on the way up from it: the nearest one that is known counts. '' for the rest (sky, effects). */
export function partOf(o) { for (; o; o = o.parent) for (const [id, , re] of PARTS) if (o.name && re.test(o.name)) return id; return ''; }
/* Hidden by layer, not by `visible`: the game sets that itself on every frame. Its own work on them goes on, so what is missing from the time is the drawing alone. */
function hider(scene) {
  let off = []; return (id) => { for (const [o, m] of off) o.layers.mask = m; off = []; if (id) scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && partOf(o) === id) { off.push([o, o.layers.mask]); o.layers.mask = 0; } }); };
}
/** What skipping unseen building parts could save at most, before anybody builds it: sorts the parts of each list once, first those that show in the picture, then those smaller than `small` pixels, then those outside it (NEAR metres to spare,
    for he rides on a little). A list then only has to end earlier. -> { show(k): 1 without those outside, 2 also without the small ones, 0 all; counts } */
const NEAR = 8 /* he rides 7 to 8 m between the sorting and the last measurement: more rounds need more */; export const IN_VIEW = 'only building parts in the picture', IN_SIGHT = 'and none under 2 pixels', UNSEEN = 'fog worked out, not drawn', NO_AIR = 'without the moving fog', FLAT = 'flat fog, as before';
export function sortParts(scene, camera, high, small = 2) {
  const lists = [], P = camera.projectionMatrix.elements, counts = [0, 0, 0]; scene.updateMatrixWorld(); /* nothing may have been drawn yet (tools/gpu/shots.cjs) */ camera.updateMatrixWorld(); const V = camera.matrixWorldInverse.elements, wide = Math.hypot(1, P[0]), tall = Math.hypot(1, P[5]);
  scene.traverseVisible((o) => {
    if (!o.isInstancedMesh || partOf(o) !== 'buildings') return; const n = o.count, M = o.instanceMatrix.array, W = o.matrixWorld.elements, kinds = [[], [], []];
    for (let i = 0; i < n; i++) {
      const k = i * 16, up = .5, l = [M[k + 12] + M[k + 4] * up, M[k + 13] + M[k + 5] * up, M[k + 14] + M[k + 6] * up], w = [0, 1, 2].map((a) => W[a] * l[0] + W[a + 4] * l[1] + W[a + 8] * l[2] + W[a + 12]), v = [0, 1, 2].map((a) => V[a] * w[0] + V[a + 4] * w[1] + V[a + 8] * w[2] + V[a + 12]);
      const size = [0, 4, 8].map((c) => Math.hypot(...[0, 1, 2].map((a) => W[a] * M[k + c] + W[a + 4] * M[k + c + 1] + W[a + 8] * M[k + c + 2]))), R = Math.hypot(...size) * .75 /* roofs and the dark foot reach beyond the box */, far = -v[2], ball = R + NEAR;
      const out = far < -ball || Math.abs(v[0]) * P[0] - far > ball * wide || Math.abs(v[1]) * P[5] - far > ball * tall; kinds[out ? 2 : 2 * R * P[5] * high / 2 / Math.max(1, far) < small ? 1 : 0].push(i);
    }
    const order = kinds.flat(), swap = (a) => { const was = a.array.slice(), q = a.itemSize; order.forEach((from, to) => { for (let j = 0; j < q; j++) a.array[to * q + j] = was[from * q + j]; }); a.needsUpdate = true; };
    swap(o.instanceMatrix); if (o.instanceColor) swap(o.instanceColor); for (const a of Object.values(o.geometry.attributes)) if (a.isInstancedBufferAttribute) swap(a);
    kinds.forEach((l, k) => { counts[k] += l.length; }); lists.push([o, [n, kinds[0].length + kinds[1].length, kinds[0].length]]);
  });
  return { counts, show(k) { for (const [o, n] of lists) o.count = n[k]; } };
}
/** Bytes on the graphics card, as far as the scene tells: shapes and pictures once each. The buffers the clouds are drawn in are not in it. */
export function memoryOf(scene) {
  const seen = new Set(), n = { shapesMB: 0, picturesMB: 0 }, once = (o, k, b) => { if (o && !seen.has(o)) { seen.add(o); n[k] += b(o); } }, attr = (a) => once(a && (a.data || a), 'shapesMB', (q) => q.array?.byteLength || 0);
  const pic = (t) => once(t && t.isTexture ? t : null, 'picturesMB', (q) => { const i = q.image || {}; return (i.data?.byteLength || (i.width || 0) * (i.height || 0) * 4) * (q.generateMipmaps ? 4 / 3 : 1); });
  scene.traverse((o) => { const g = o.geometry; if (g) { for (const k in g.attributes) attr(g.attributes[k]); attr(g.index); } attr(o.instanceMatrix); attr(o.instanceColor); for (const m of [o.material].flat()) if (m) { for (const k in m) pic(m[k]); for (const k in m.uniforms || {}) pic(m.uniforms[k]?.value); } });
  for (const k in n) n[k] = r1(n[k] / 1e6); return n;
}
/* what came over the network, by kind. fromCache: how many files the browser had already; then the loading time is not a first visit's */
function network() {
  const kinds = { level: /game\/tracks\//, code: /\.(m?js|css|html)(\?|$)|three@/, city: /lasercity|game\/data|\/data\//, }, out = {}, all = performance.getEntriesByType('resource'); let cached = 0, bytes = 0;
  for (const e of all) { const k = Object.keys(kinds).find((q) => kinds[q].test(e.name)) || 'other', b = e.encodedBodySize || 0; out[k] = (out[k] || 0) + b; bytes += b; if (!e.transferSize && b) cached++; }
  for (const k in out) out[k] = r1(out[k] / 1e6); return { files: all.length, fromCache: cached, MB: r1(bytes / 1e6), byKind: out };
}

// @sec: places
export function stopsOf(length, want = 0) { const n = want || clamp(Math.round(length / EVERY), ...STOPS); return Array.from({ length: n }, (_, i) => Math.round(length * (i + .5) / n)); }
/** rows of the whole ride, one a picture -> one a stretch of BIN metres. */
export function binsOf(rows, bin = BIN) {
  const out = new Map(); for (const r of rows) { const k = Math.floor(r.m / bin); if (!out.has(k)) out.set(k, []); out.get(k).push(r); }
  return [...out].map(([k, l]) => { const s = sum(l); return { from: k * bin, to: (k + 1) * bin, pictures: l.length, fps: s.fps, worst: s.ms && s.ms.worst, over20ms: s.over20ms, cpu: s.cpu && s.cpu.mean, calls: s.calls.median, triangles: s.triangles.median }; });
}
/** The stops of a run from the slowest on, each with the part that costs most there. */
export function slowest(run, n = 3) {
  return run.stops.filter((s) => s.ms).sort((a, b) => b.ms - a.ms).slice(0, n).map((s) => {
    const [id, saved] = Object.entries(s.without || {}).filter(([k]) => PARTS.some((p) => p[0] === k) || k === 'clouds').map(([k, w]) => [k, s.ms - w.ms]).sort((a, b) => b[1] - a[1])[0] || [];
    return { m: s.m, ms: s.ms, fps: Math.round(1000 / s.ms), most: saved > Math.max(.5, s.swing || 0) ? id : null, saved: r1(saved) };
  });
}

// @sec: the ride
/** The game's own ride, moved along the path. app: createGameApp() with a free ride going on. Every tick the board is set on the path and the physics, the traffic and the crowd do their work from there. */
export function rideAlong(app, route) {
  const path = createRidePath(route, (x, z) => app.world.surface(x, z, 0, 0, {}).y), body = app.body, sim = body.sim, q = {}, was = body.step; if (!sim) throw new Error('the ride needs the realistic skater (beta)');
  let t = 0, steer = 0, work = 0;
  body.step = (input, env, emit) => { // no cars to run into, and nobody told of tricks
    path.at(t += 1 / 60, q); const b = sim.s, turn = wrap(q.h - b.h); b.x = q.x; b.z = q.z; b.h = wrap(b.h + turn); b.psi = wrap(b.psi + turn); b.vx = Math.cos(b.h) * q.speed; b.vz = Math.sin(b.h) * q.speed; b.speed = q.speed;
    steer += (clamp(q.bend * q.speed ** 2 / 9.81, -.7, .7) * 127 - steer) * .08; was.call(body, { steer: Math.round(steer), thr: 0, btn: 0 }, env && { ...env, cars: null }, () => {});
  };
  const game = app.game, step = game.step; game.step = (i) => { const t0 = real(); const r = step.call(game, i); work += real() - t0; return r; };
  return {
    path, get m() { return q.m || 0; }, get done() { return t >= path.seconds - .5; },
    /// Set down m metres along the run. cut: the camera starts behind him anew.
    put(m, cut = true) { t = path.time(m); path.at(t, q); if (cut) { body.place(q.x, q.z, q.h, q.speed); steer = 0; app.cam.reset(body.s); } },
    /// Milliseconds the game itself took (physics, traffic, crowd) since the last call.
    took() { const w = work; work = 0; return w; },
    free() { body.step = was; game.step = step; },
  };
}
const real = performance.now.bind(performance);

/** The screen's next picture, with the ride going on. The game pauses itself when its page is hidden and waits for the player: here nobody presses Resume. Throws when the person pressed Stop. */
export async function inPlay(host, opt = {}) { const t = await host.next(); if (opt.stopped?.()) throw new Error('stopped'); if (host.app.phase === 'pause') host.app.resume(); return t; }
/** host: { app, route, scene, draw(ms) one picture, next() the screen's next one, scale(k) share of the width, fog, name, id, place }; opt: { full, stops, count, say(text), look(name) } (look: only a picture a stop, for tools/gpu/shots.cjs; look.on(false) while nobody looks). -> one entry of `runs` in the file. */
export async function measure(host, opt = {}) {
  const { app, renderer, scene, fog } = host, next = () => inPlay(host, opt), gl = renderer.getContext(), info = renderer.info, ride = rideAlong(app, host.route), hide = hider(scene), timer = gpuTimer(gl), px = new Uint8Array(4), size = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; return this; }, floor() { this.x = Math.floor(this.x); this.y = Math.floor(this.y); return this; }, multiplyScalar(k) { this.x *= k; this.y *= k; return this; } };
  const wait = renderer.gpu ? renderer.gpu.done : () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }, half = Math.SQRT1_2; // reading one pixel back waits for the graphics chip
  const shot = (row = {}, step = STEP) => { host.clock.now += step; info.reset(); const p0 = fog?.passes || 0, t0 = real(); host.draw(host.clock.now); row.cpu = r1(real() - t0); row.game = r1(ride.took()); row.calls = info.render.drawCalls ?? info.render.calls; row.triangles = info.render.triangles; row.clouds = (fog?.passes || 0) - p0; return row; };
  const settleAt = async (m) => { const t1 = SETTLE * LEAP / 60; ride.put(Math.max(0, m - ride.path.at(ride.path.time(m)).speed * t1)); for (let i = 0; i < SETTLE; i++) { if (i % 6 === 0) await next(); shot({}, STEP * LEAP); } if (!opt.count) await wait(); };
  // A phone's chip runs slowly while little is asked of it, up to three times slower: it is kept drawing until its times stop falling. The scene stands still meanwhile: how long this takes differs, and the traffic must not.
  const wake = async (least) => { const t0 = real(); let last = Infinity; for (;;) { const t = real(); for (let i = 0; i < 6; i++) { shot({}, 0); await wait(); } const took = real() - t, all = real() - t0; if (all > AWAKE[1] || (all > least && took > last * .95)) return; last = took; } };
  const STORED = fog ? 'samples stored, no clouds' : 'samples stored'; // the clouds draw the scene into a target of their own, whose depth they read: compare with "without clouds"
  const knob = { 'half the pixels': () => host.scale(half), 'a tenth of the pixels': () => host.scale(Math.sqrt(.1)), 'a dot': () => host.scale(.05), 'no smooth edges': () => host.edges?.(false), [STORED]: () => { fog?.setVisible(false); renderer.gpu.keep = true; }, 'one triangle a draw': () => { renderer.gpu.pools.tiny = true; } }, gpuOnly = renderer.gpu?.pools ? [...(host.edges ? [STORED] : []), 'one triangle a draw'] : []; if (!host.edges) delete knob['no smooth edges']; // a level's page draws straight to the screen: nothing to switch there
  let sorted = null; if (opt.parts) { knob[IN_VIEW] = () => sorted?.show(1); knob[IN_SIGHT] = () => sorted?.show(2); } const roadAir = opt.air ? scene.getObjectByName('road-air')?.userData.air : null; if (opt.air) { knob[UNSEEN] = () => roadAir?.show(2); knob[NO_AIR] = () => roadAir?.show(0); } const hills = opt.hills ? fog?.hills : null; if (opt.hills) knob[FLAT] = () => hills?.show(false);
  const VARIANTS = opt.hills ? ['nothing', FLAT, 'clouds'] : opt.air ? ['nothing', UNSEEN, NO_AIR] : opt.parts ? ['nothing', IN_VIEW, IN_SIGHT, 'buildings'] : opt.cost ? ['nothing', ...Object.keys(knob).filter((k) => k !== STORED && k !== 'one triangle a draw'), ...gpuOnly, ...PARTS.map((p) => p[0]), ...(fog ? ['clouds'] : [])] : opt.bare ? ['nothing'] : ['nothing', ...PARTS.map((p) => p[0]), ...(fog ? ['clouds'] : []), 'half the pixels'], choose = (w) => { hide(PARTS.some((p) => p[0] === w) ? w : ''); fog?.setVisible(w !== 'clouds' && !opt.bare); host.scale(1); sorted?.show(0); roadAir?.show(1); hills?.show(true); if (opt.cost) { host.edges?.(true); if (renderer.gpu) renderer.gpu.keep = false; if (renderer.gpu?.pools) renderer.gpu.pools.tiny = false; } knob[w]?.(); };
  info.autoReset = false; const DRAWS = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']; if (opt.count) for (const k of DRAWS) gl[k] = () => {}; // nothing is painted: only what would be is counted
  const out = { id: host.id, name: host.name, place: host.place, ...(opt.cost ? { cost: true } : {}), ...(opt.bare || opt.cost ? { way: (renderer.gpu?.name || 'today') + (opt.old ? '-old' : '') } : {}), metres: Math.round(ride.path.length), seconds: Math.round(ride.path.seconds), load: { ...host.load, network: network() }, stops: [] };
  try {
    if (opt.full) { // the whole run at the screen's own pace
      ride.put(0); for (let i = 0; i < SETTLE; i++) { await next(); shot({}, STEP); }
      const before = { ...info.memory }, rows = []; let last = null, seen = host.hidden(), told = -1; ride.put(0, false);
      while (!ride.done) {
        const ts = await next(); timer.read(); if (last !== null) rows[rows.length - 1].ms = host.hidden() === seen ? r1(ts - last) : null; last = ts; seen = host.hidden();
        const row = { ms: null, cpu: 0, gpu: null }; timer.begin(); shot(row); timer.end(row); row.m = ride.m; renderer.getDrawingBufferSize(size); row.size = `${size.x}x${size.y}`; row.part = 'ride'; rows.push(row);
        const pc = Math.floor(100 * ride.m / ride.path.length); if (pc !== told) opt.say?.(`${host.name}, ${told = pc}%`);
      }
      rows.pop(); out.ride = { all: sum(rows), game: spread(rows.map((r) => r.game)), bins: binsOf(rows), sizes: sizesOf(rows).all, new: { geometries: info.memory.geometries - before.geometries, textures: info.memory.textures - before.textures },
        slowest: rows.filter((r) => r.ms).sort((a, b) => b.ms - a.ms).slice(0, 12).map(({ m, ms, cpu, game, gpu, calls, triangles }) => ({ m: Math.round(m), ms, cpu, game, gpu, calls, triangles })) };
    }
    const own = (opt.at || []).filter((m) => m >= 0 && m <= ride.path.length), at = own.length ? own : stopsOf(ride.path.length, opt.stops);
    for (let n = 0; n < at.length; n++) {
      const m = at[n], seen = host.hidden(); opt.say?.(`${host.name}, stop ${n + 1} of ${at.length}`); opt.look?.on(false); await settleAt(m); if (opt.parts) { choose('nothing'); renderer.getDrawingBufferSize(size); sorted = sortParts(scene, app.camera, size.y); } for (let i = 0; opt.cost && !opt.bare && fog?.skyInfo && !fog.skyInfo() && i < 600; i++) { await next(); shot({}, 0); } /* the clouds fetch their sky once they are drawn */ if (opt.look) { opt.look.on(true); choose(window.__clouds ? 'nothing' : 'clouds'); for (let i = 0; i < (window.__clouds ? 40 : 1); i++) { shot({}, 0); await next(); } /* the clouds fetch their sky once they are drawn */ if (opt.parts) sorted.show(+opt.parts - 1); shot({}, 0); await opt.look(`${host.id}-${m}`); continue; } const got = VARIANTS.map((w) => ({ w, times: [], cpu: [], game: [], row: null }));
      for (let k = 0; k < (opt.count ? 1 : ROUNDS); k++) for (const g of k % 2 ? [...got].reverse() : got) { // there and back again, so that a chip that slows down does so for all alike
        await next(); choose(g.w); ride.put(m, false); if (!opt.count && g === (k % 2 ? got[got.length - 1] : got[0])) { await wake(k ? AWAKE[2] : AWAKE[0]); ride.put(m, false); } if (opt.count) { g.row = shot(); continue; }
        for (let i = 0; i < WARM; i++) { shot(); await wait(); }
        if (opt.cost) { // in a row, as in play, and then the chip's own clock for single pictures
          const t1 = real(), rows = []; for (let i = 0; i < ROW; i++) rows.push(shot()); await wait(); g.times.push((real() - t1) / ROW); g.row = rows[ROW - 1]; g.clouds = rows.reduce((s, r) => s + r.clouds, 0); g.cpu.push(...rows.map((r) => r.cpu)); g.game.push(...rows.map((r) => r.game));
          if (renderer.gpu?.clock?.(true)) { for (let i = 0; i < TIMED; i++) { await renderer.gpu.took(); shot(); await wait(); (g.chip ||= []).push(await renderer.gpu.took()); } renderer.gpu.clock(false); } continue;
        }
        const t0 = real(), rows = []; for (let i = 0; i < TIMED; i++) { rows.push(shot()); await wait(); } g.times.push((real() - t0) / TIMED); // all at once: Safari's clock only knows whole ms
        g.row = rows[TIMED - 1]; g.cpu.push(...rows.map((r) => r.cpu)); g.game.push(...rows.map((r) => r.game));
        if (opt.bare) { const t1 = real(); for (let i = 0; i < ROW; i++) shot(); await wait(); (g.inRow ||= []).push((real() - t1) / ROW); }
      }
      if (host.hidden() !== seen) { choose('nothing'); n--; continue; } // the page was away: this place once more
      const [whole, ...rest] = got, mean = (l) => (l.length ? r1(l.reduce((s, v) => s + v, 0) / l.length) : null), entry = (g) => ({ ...(opt.count ? { ms: null } : settle(g.times)), calls: g.row.calls, triangles: g.row.triangles, ...(opt.cost ? { cpu: mean(g.cpu), chip: g.chip ? r1(settle(g.chip).ms) : null, clouds: g.clouds ?? null } : {}) });
      choose('nothing'); renderer.getDrawingBufferSize(size); out.stops.push({ m, ...(sorted ? { parts: sorted.counts } : {}), ...entry(whole), cpu: mean(whole.cpu), game: mean(whole.game), size: `${size.x}x${size.y}`, ...(whole.inRow ? { inRow: settle(whole.inRow) } : {}), without: Object.fromEntries(rest.map((g) => [g.w, entry(g)])) });
    }
    out.memory = { ...memoryOf(scene), geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? null, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null };
  } finally { choose('nothing'); if (opt.count) for (const k of DRAWS) delete gl[k]; info.autoReset = true; ride.free(); }
  return out;
}

// @sec: the player's own things
/** The ride is not the player's: from now until this page is left, nothing the game keeps in the browser changes (his metres, his place in the city, hints he was offered). Only the results are let through.
    And what he chose for the levels (crowd, traffic, a computer rider beside him) is not seen: it would change what is drawn from one visit to the next. */
const OWN = ['deathfog.hilltop']; // game/open/hilltop.js
export function guard(storage, proto = Object.getPrototypeOf(storage)) {
  const { getItem, setItem, removeItem } = proto; proto.getItem = function (k) { return this === storage && OWN.includes(k) ? null : getItem.call(this, k); }; proto.setItem = function (k, v) { if (this !== storage || k === LAST) setItem.call(this, k, v); }; proto.removeItem = function (k) { if (this !== storage) removeItem.call(this, k); };
}
const guarded = () => { try { guard(localStorage); } catch { /* no storage, nothing to lose */ } };

// @sec: the queue
const KEY = 'deathfog.benchride', store = () => { try { return sessionStorage; } catch { return null; } };
export const readQueue = () => { try { return JSON.parse(store()?.getItem(KEY)); } catch { return null; } };
const go = (u) => { if (window.__openPage) window.__openPage(u); else location.href = u; }; // a private page has no addresses of its own
const writeQueue = (q) => { try { store().setItem(KEY, JSON.stringify(q)); return true; } catch { return false; } };
/** The page that measures one entry of the queue: { track, route } or { city: 'potrero,..' }. */
export function pageOf(e, full = false) {
  const p = new URLSearchParams(e.track ? { track: e.track, route: e.route, mode: 'roam', newskater: 1, crowds: 1, poses: 1, tidy: 1, seed: SEED } : { runs: e.city }); p.set('beta', '1'); p.set('bench', 'ride'); p.set('feat', '-outlook'); /* the weather and hour he chose for levels would win over the benchmark's */ if (full) p.set('full', '1'); if (e.at) { p.set('at', e.at); if (!e.cost || e.parts || e.air) p.set('bare', '1'); } if (e.parts) p.set('parts', '1'); if (e.hills) { p.set('clouds', 'column-hills'); p.set('hills', '1'); } if (e.cost) p.set('cost', '1'); if (e.hour) p.set('hour', e.hour); if (e.corners) p.set('corners', e.corners); if (e.gpu !== undefined) p.set('gpu', e.gpu || '0'); /* without the word beta picks for itself */ if (e.gpu) p.set('air', e.air ? '1' : '0'); /* the moving fog only where it is what is measured */ return `${e.track ? 'game' : 'index'}.html?${p}`;
}
/** All runs there are: one entry a page. The levels come from their catalogue, so a new one is in without a change here. */
export async function allRuns(get = (u) => fetch(new URL(u, new URL('../', import.meta.url))).then((r) => r.json())) {
  const [cat, city] = await Promise.all([get('game/tracks/catalog.json'), get('game/data/routes.json')]), out = city.routes.map((r) => ({ city: r.id, name: r.name || r.id }));
  for (const t of cat.tracks || []) { const roads = (await get(`game/tracks/${t.id}/routes.json`).catch(() => ({ routes: [] }))).routes; const r = roads.filter((q) => !q.of).sort((a, b) => (b.length || 0) - (a.length || 0))[0] || roads[0]; if (r) out.push({ track: t.id, route: r.id, name: t.name }); }
  return out;
}
/** What starts it: every run in the quick way, or one in full. The runs of San Francisco share a page. */
export function begin(list, { full = false, back = location.href } = {}) {
  const city = list.filter((e) => e.city).map((e) => e.city), pages = [...(city.length ? [{ city: city.join() }] : []), ...list.filter((e) => e.track)];
  if (!writeQueue({ full, back, pages, at: 0, runs: [], lost: [], interrupted: 0, wide: innerWidth > innerHeight })) throw new Error('this browser keeps nothing between pages, as in a private window'); go(pageOf(pages[0], full));
}
/** The pages of a comparison: there and back again through the three ways, so that a phone that slows down does so for all alike. */
export function waysOf(q) {
  const e = q.get('track') ? { track: q.get('track'), route: q.get('route') } : { city: q.get('runs') || 'ggh-yellow' }, at = q.get('at') || (e.track ? '1950' : '1647'); if (q.get('ways') === 'cost') return ['1', ''].map((gpu) => ({ ...e, at, gpu, cost: 1, ...(e.city ? { hour: q.get('hour') || OVERCAST } : {}) })); if (q.get('ways') === 'air') return [{ ...e, at, gpu: '1', cost: 1, air: 1 }]; if (q.get('ways') === 'hills') return ['1', ''].map((gpu) => ({ track: q.get('track') || 'old-san-marcos', route: q.get('route') || 'old-san-marcos-run', at: q.get('at') || '1450', gpu, cost: 1, hills: 1 })); if (q.get('ways') === 'parts') return ['1', ''].map((gpu) => ({ ...e, at, gpu, cost: 1, parts: 1 })); if (q.get('ways') === 'corners') { const four = [['1'], ['1', 'old'], [''], ['', 'old']]; return [...four, ...four.reverse()].map(([gpu, corners]) => ({ ...e, at, gpu, ...(corners ? { corners } : {}) })); } const ways = ['', '1', 'webgl']; return [...ways, ...ways.reverse()].map((gpu) => ({ ...e, at, gpu }));
}
const OVERCAST = 2.5; // the hour of play/weather/ with clouds all over the sky: at .5, the hour of the other ways, it is clear and clouds would seem to cost nothing
const WAYS = { today: 'Today', 'today-old': 'Today, old corners', webgpu: 'WebGPU', 'webgpu-old': 'WebGPU, old corners', webgl: 'WebGPU\'s fallback' }, middle = (l) => { l = l.filter((v) => v != null).sort((a, b) => a - b); return l.length ? r1((l[l.length - 1 >> 1] + l[l.length >> 1]) / 2) : null; };
/** One line a way: milliseconds of a picture that is waited for, of one in a row of pictures, and of the page's own code. */
export const compared = (runs) => (runs.some((r) => r.cost) ? [] : Object.keys(WAYS).map((way) => ({ way, stops: runs.filter((r) => r.way === way).flatMap((r) => r.stops) })).filter((w) => w.stops.length).map(({ way, stops }) => ({ way, name: WAYS[way], ms: middle(stops.map((s) => s.ms)), inRow: middle(stops.map((s) => s.inRow?.ms)), cpu: middle(stops.map((s) => s.cpu)) })));
/** One line for each thing changed: { what, webgpu, today }, each { ms in a row, cpu, chip }. */
export function costs(runs) {
  const by = {}; for (const r of runs) if (r.cost && r.stops[0]) { const s = r.stops[0]; by[r.way] = { 'as it is': s, ...s.without }; } const names = [...new Set(Object.values(by).flatMap((b) => Object.keys(b)))];
  return names.map((what) => ({ what: what === 'clouds' || PARTS.some((p) => p[0] === what) ? `without ${what}` : what, ...Object.fromEntries(Object.entries(by).map(([way, b]) => [way, b[what] || null])) }));
}
/** What "Skate the runs" in the settings opens. */
export async function offer() {
  if (document.querySelector('.bench.card')) return; const list = await allRuns(), last = lastRide(), pick = el('select', { ariaLabel: 'Run' }), note = el('p', {}); note.setAttribute('role', 'status'); pick.append(...list.map((e, i) => el('option', { value: i, textContent: e.name.replace(/ \(.*/, '') })));
  const start = (which, full) => { try { begin(which, { full }); } catch (e) { note.textContent = `It could not start: ${e.message}.`; } };
  const c = card('Skate the runs', el('p', { textContent: 'A simulated skater goes down the real runs. Quick stops at places along every run and times a few pictures there, which takes about five minutes. Full rides one run from top to bottom, as long as a real ride takes.' }),
    el('p', { textContent: 'Leave the page open and don\'t touch it. On a phone, turn off low power mode and keep it upright. Afterwards you can share or copy the results.' }), el('label', {}, el('span', { textContent: 'Full ride' }), pick), note,
    el('div', { className: 'row' }, button('Quick, every run', () => start(list, false), true), button('Full, this run', () => start([list[+pick.value]], true)), ...(last ? [button('Last results', () => { c.remove(); show(last, true); })] : []), button('Cancel', () => c.remove())));
}
const LAST = 'deathfog.benchride.last';
export const lastRide = () => { try { const R = JSON.parse(localStorage.getItem(LAST)); return R && R.runs ? R : null; } catch { return null; } };

async function deviceOf(gl) {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info'), gpu = navigator.gpu ? await Promise.race([navigator.gpu.requestAdapter().then((a) => (a ? 'yes' : 'no adapter'), () => 'no adapter'), new Promise((r) => setTimeout(() => r('no answer'), 2000))]) : 'no';
  return { ...browser(), gpu: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'not told', cores: navigator.hardwareConcurrency || null, memoryGB: navigator.deviceMemory || null, touch: matchMedia('(pointer: coarse)').matches, window: [innerWidth, innerHeight], pixelRatio: r1(devicePixelRatio), webgpu: gpu };
}

// @sec: a page of the queue
/* hosts: () -> a list of hosts for measure(), made one after another. Takes the page's clock, measures, writes into the queue and goes on to the next page */
let dark = false; // the browser would not keep the screen on
async function page(q, makeHosts, common) {
  const runs = [], lost = []; let hidden = 0, stopped = false, lock = null; style(); const queue = readQueue(), full = q.get('full') === '1', count = q.get('count') === '1', say = el('span', { textContent: 'Getting ready…' }), stop = button('Stop', () => { stopped = true; top.remove(); quit(runs, lost, hidden); });
  const head = (t) => { say.textContent = (queue ? `${queue.at + 1} of ${queue.pages.length}: ${t}` : t) + (dark ? '. The screen may go dark by itself' : ''); }, top = el('div', { className: 'bench now' }, say, stop); say.setAttribute('role', 'status'); document.body.append(top);
  /* a phone that is turned draws another picture: the measuring waits until it is back as it was when the runs began, and does that place again */
  const wide = queue?.wide ?? innerWidth > innerHeight, turned = () => matchMedia('(pointer: coarse)').matches && innerWidth > innerHeight !== wide, next = async () => { let t = await common.next(); if (turned()) { hidden++; head(`Turn the phone ${wide ? 'back on its side' : 'upright again'} to go on`); while (turned() && !stopped) t = await common.next(); } return t; };
  const awake = async () => { try { lock = await navigator.wakeLock.request('screen'); } catch { if (!document.hidden) dark = true; } }, away = () => { if (document.hidden) hidden++; else if (!stopped) awake(); }; document.addEventListener('visibilitychange', away); await awake(); // the browser takes the lock back whenever the page is hidden
  const { renderer, clock } = common; Math.random = seeded(SEED); performance.now = () => clock.now;
  try {
    for await (const host of makeHosts(head)) { if (stopped) break; try { runs.push(await measure({ ...common, ...host, next, hidden: () => hidden }, { stopped: () => stopped, full, count, bare: q.get('bare') === '1', parts: q.get('parts'), air: q.get('air') === '1' && q.get('cost') === '1', hills: q.get('hills') === '1', cost: q.get('cost') === '1', old: q.get('corners') === 'old', look: window.__look, stops: +q.get('stops') || 0, at: (q.get('at') || '').split(',').filter(Boolean).map(Number), say: head })); } catch (e) { console.error(e); lost.push({ name: host.name, why: String(e.message || e) }); } }
  } catch (e) { console.error(e); lost.push({ name: queue ? queue.pages[queue.at].track || 'San Francisco' : 'this page', why: String(e.message || e) }); }
  delete performance.now; lock?.release().catch(() => {}); document.removeEventListener('visibilitychange', away); top.remove();
  if (!stopped) await onward(runs, lost, hidden, await deviceOf(renderer.getContext()), full);
}
/* what a page found goes into the queue, and on to the next page, or to the result */
function filed(runs, lost, hidden, full) { const Q = readQueue() || { full, back: 'index.html?beta=1', pages: [0], at: 0, runs: [], lost: [], interrupted: 0 }; Q.runs.push(...runs); Q.lost.push(...lost); Q.interrupted += hidden; Q.dark ||= dark; Q.at++; return Q; }
/** Stop: the runs that are done are shown, the one under way is dropped. With none done, back to where it began. */
export async function quit(runs, lost, hidden, leave = go) { const Q = filed(runs, lost, hidden); if (Q.runs.length) return finish(Q); store()?.removeItem(KEY); leave(Q.back); }
async function onward(runs, lost, hidden, device, full = false) {
  const Q = filed(runs, lost, hidden, full); Q.device ||= device;
  if (Q.at < Q.pages.length) { writeQueue(Q); go(pageOf(Q.pages[Q.at], Q.full)); return; }
  await finish(Q);
}
/** A page of the queue that did not even start: noted, and the others go on. */
export const failed = (e, name) => onward([], [{ name, why: String(e?.message || e) }], 0, null);
async function finish(Q) {
  store()?.removeItem(KEY); const v = await fetch('version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const R = { what: 'Death Fog ride benchmark', bench: RIDE_BENCH, made: new Date(realDate()).toISOString().slice(0, 16) + 'Z', app: v ? { version: v.version, commit: v.commit } : null, way: Q.full ? 'full' : 'quick', device: Q.device || browser(), interrupted: Q.interrupted, screenKeptOn: !Q.dark, lost: Q.lost, back: Q.back,
    read: { stops: 'places along the run (m). ms: one picture drawn as fast as it goes, code and graphics chip one after the other, so 1000 / ms is a careful estimate of the frame rate. without: the same picture with that part left out; the difference is what drawing it costs, if it is more than swing', cpu: 'time in the page\'s own code for a picture, of which game = physics, traffic, crowd', ride: 'the whole run at the screen\'s pace. bins: stretches of 100 m', memory: 'shapes and pictures in the scene; not the browser\'s own and not the cloud buffers' }, runs: Q.runs };
  try { localStorage.setItem(LAST, JSON.stringify(R)); } catch { /* no storage */ } window.__bench = R; show(R);
}
const seeded = (a) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
let realDate = Date.now.bind(Date);

/** Before the game of a level is made (game/main.js): the hour stands still, and the forecast is one made up, the same for every place. */
export async function prepare() {
  guarded();
  const { forecast } = await import('../clouds/madeup.js'), was = window.fetch.bind(window); Date.now = () => HOUR; const get = /[?&]hills=1(&|$)/.test(location.search) ? forecast('sea', 170, HOUR) : forecast('fair', undefined, HOUR); window.fetch = (u, o) => (String(u?.url || u).startsWith('https://api.open-meteo.com/') ? get(String(u?.url || u)) : was(u, o));
}
/** A level's page. app: the game, with a ride begun at the top. */
export async function level(app, q) {
  const id = q.get('track'), route = app.routes.find((r) => r.id === q.get('route')) || app.routes[0], loaded = Math.round(real()), clock = { now: Math.ceil(real() + 1000) }, base = app.renderer.getPixelRatio(); document.getElementById('ui').style.visibility = 'hidden'; if (app.phase !== 'play') app.start({ modeId: 'roam', routeId: route.id });
  const next = () => new Promise((ok) => requestAnimationFrame(ok)); let k0 = 1;
  await page(q, async function* () { yield { id, place: 'level', name: route.name, route, load: { readyMs: loaded } }; }, { app, clock, next, renderer: app.renderer, scene: app.scene, fog: app.clouds?.fog || null, draw: (t) => app.frame(t), scale(k) { if (k !== k0) { k0 = k; app.renderer.setPixelRatio(base * k); } } });
}
/** San Francisco's page. host: the benchmark's host in app.js. */
export const city = (host) => { if (host.q.get('ways')) { const pages = waysOf(host.q); if (!writeQueue({ full: false, back: 'index.html?beta=1', pages, at: 0, runs: [], lost: [], interrupted: 0, wide: innerWidth > innerHeight })) return failed(new Error('this browser keeps nothing between pages'), 'The comparison'); return go(pageOf(pages[0])); } guarded(); return down(host).catch((e) => { console.error(e); return failed(e, 'San Francisco'); }); };
async function down(host) {
  const clock = { now: 1000 }; let want = null, draw = null, quiet = false /* no picture but those that are measured: WebGPU is waited for while the screen goes on */; host.drive((ts, d) => { draw = d; const w = want; want = null; if (w) w(ts); else if (!quiet) d(clock.now); }); const next = () => new Promise((ok) => { want = ok; });
  while (!window.__ready || !window.__liveFull) await new Promise((r) => setTimeout(r, 100));
  const V = await host.view(); if (!V) throw new Error('the city did not load'); await V.laid; const loaded = Math.round(real()); host.hour = +(host.q.get('hour') || .5); clock.now = Math.max(600000, Math.ceil(real() + 1000)); host.setPlaying(false);
  const wanted = (host.q.get('runs') || '').split(',').filter(Boolean), levels = V.levels.map((L) => L.route).filter((r) => !wanted.length || wanted.includes(r.id)); if (!levels.length) throw new Error('no such run'); let app = null;
  const common = { get app() { return app; }, clock, next, renderer: host.renderer, scene: host.scene, fog: host.fog, draw: (t) => { host.invalidate(2); draw(t); }, scale: (k) => { host.scale = k; }, edges: (on) => { host.edges = on; } };
  await page(host.q, async function* (say) {
    say('Going down to the street'); const down = V.join({ modeId: 'roam', route: levels[0], at: levels[0].start, cut: true }); let there = false; down.then(() => { there = true; }); while (!there) { await next(); clock.now += STEP; common.draw(clock.now); } if (!V.street) throw new Error('the street did not open'); quiet = true;
    for (const route of levels) { app = V.app; document.querySelectorAll('.cl-street').forEach((e) => { e.style.visibility = 'hidden'; }); app.start({ modeId: 'roam', route }); yield { app, id: route.id, place: 'city', name: route.name, route, load: { readyMs: loaded } }; }
  }, common); host.drive(() => {}); // the last picture stays, and the device can rest
}

// @sec: the result
/** How many places of a run have rounds that disagree by more than a quarter: there a small difference means nothing. */
export const unsteady = (run) => run.stops.filter((s) => s.ms && s.swing > Math.max(.5, s.ms / 4)).length;
const fpsOf = (s) => Math.round(1000 / s.ms), typical = (run) => spread(run.stops.map((s) => s.ms));
/** The report as text short enough to paste into a chat. */
export function brief(R) {
  const d = R.device || {}, k = (v) => `${Math.round(v / 1000)}k`, out = [`Death Fog ride benchmark ${R.bench}, ${R.way}, ${R.made}, version ${R.app ? `${R.app.version} ${R.app.commit}` : '-'}`, `${d.browser}, ${d.system}, ${d.gpu}, screen ${d.window?.join('x')} at ${d.pixelRatio}, WebGPU ${d.webgpu}, interrupted ${R.interrupted}${R.screenKeptOn === false ? ', screen not kept on' : ''}`, 'stops: metres ms, ± half of how far the rounds were apart (without plants/buildings/road/people/ground/clouds/half the pixels) cpu, game | calls, triangles'];
  for (const run of R.runs) {
    out.push(`${run.name} [${run.id}]${run.way ? ` drawn by ${run.way}` : ''}, ${run.metres} m, ready ${r1(run.load.readyMs / 1000)} s, ${run.load.network.MB} MB (${run.load.network.fromCache} of ${run.load.network.files} files kept), shapes ${run.memory?.shapesMB} MB, pictures ${run.memory?.picturesMB} MB, ${run.stops[0]?.size}`);
    if (run.ride) out.push(` ride: ${run.ride.all.fps} fps, ms ${run.ride.all.ms?.median} ${run.ride.all.ms?.p95} ${run.ride.all.ms?.p99} ${run.ride.all.ms?.worst}, over 20 ms ${run.ride.all.over20ms} of ${run.ride.all.pictures}; slowest ${run.ride.slowest.slice(0, 5).map((s) => `${s.ms} at ${s.m} m`).join(', ')}`);
    for (const s of run.stops) out.push(` ${s.m} ${s.ms ?? '-'}${s.swing ? `±${r1(s.swing / 2)}` : ''} (${[...PARTS.map((p) => p[0]), 'clouds', 'half the pixels'].map((w) => s.without[w]?.ms ?? '-').join('/')}) ${s.cpu ?? '-'}, ${s.game ?? '-'} | ${s.calls}, ${k(s.triangles)}`);
  }
  const c = costs(R.runs), three = (v) => (v ? `${v.ms}±${r1((v.swing || 0) / 2)} ${v.cpu ?? '-'} ${v.chip ?? '-'} ${v.clouds ?? '-'}` : '-'); if (c.length) out.push('changed: WebGPU in a row, page code, chip, clouds drawn | today'); for (const l of c) out.push(` ${l.what}: ${three(l.webgpu)} | ${three(l.today)}`);
  for (const w of compared(R.runs)) out.push(`${w.name}: ${w.ms} ms a picture, ${w.inRow} in a row, page code ${w.cpu}`);
  for (const l of R.lost || []) out.push(`not measured: ${l.name}: ${l.why}`); return out.join('\n');
}
export function show(R, old = false) {
  const shaky = R.runs.reduce((n, run) => n + unsteady(run), 0), places = R.runs.reduce((n, run) => n + run.stops.length, 0);
  const note = el('p', { textContent: [shaky ? `At ${shaky} of ${places} places the rounds disagreed by more than a quarter, so small differences mean nothing there. A cool phone without low power mode is steadier.` : '', R.interrupted ? (R.way === 'full' ? 'The page was in the background or the phone was turned: the ride has a gap there.' : 'The page was in the background or the phone was turned. The place it was at was measured again.') : '', R.screenKeptOn === false ? 'This browser did not keep the screen on. If it went dark, set the phone\'s auto-lock to never and run it again.' : ''].filter(Boolean).join(' ') }), say = (t) => { note.textContent = t; }; note.setAttribute('role', 'status');
  const cells = (tag, list) => el('tr', {}, ...list.map((t) => el(tag, { textContent: t }))), label = (id) => (id === 'clouds' ? 'clouds' : (PARTS.find((p) => p[0] === id)?.[1] || '').toLowerCase());
  const ways = compared(R.runs), spent = costs(R.runs), f = (v) => (v ? `${v.ms} ms` : '–'), table = spent.length ? el('table', {}, cells('th', ['One thing changed', 'WebGPU', 'Today']), ...spent.map((l) => cells('td', [l.what, f(l.webgpu), f(l.today)]))) : ways.length ? el('table', {}, cells('th', ['', 'A picture', 'In a row', 'Page code']), ...ways.map((w) => cells('td', [w.name, ...[w.ms, w.inRow, w.cpu].map((v) => (v == null ? '–' : `${v} ms`))]))) : el('table', {}, cells('th', ['', ...(R.way === 'full' ? ['Frames per second'] : []), 'Room for', 'Slowest place']), ...R.runs.map((run) => { const t = typical(run), s = slowest(run, 1)[0]; return cells('td', [run.name.replace(/ \(.*/, ''), ...(R.way === 'full' ? [run.ride?.all.fps ? String(Math.round(run.ride.all.fps)) : '–'] : []), t ? `${Math.round(1000 / t.median)} fps` : '–', s ? `${s.fps} fps at ${(s.m / 1000).toFixed(1)} km${s.most ? `, mostly ${label(s.most)}` : ''}` : '–']); }));
  const text = JSON.stringify(R), name = `deathfog-rides-${R.made.replace(/[-:Z]/g, '').replace('T', '-')}-${R.way}`; let file = null; try { const f = new File([text], name + '.txt', { type: 'text/plain' }); if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) file = f; } catch { /* no sharing here */ }
  const send = file ? button('Share results', () => navigator.share({ files: [file] }).then(() => say('Results shared'), (e) => { if (e.name !== 'AbortError') say('Sharing did not work here. Use Copy results.'); }), true) : button('Save results', async () => say(await createFileSaver({ what: 'Results' })(name + '.json', text)), true);
  const paste = button('Copy results', async () => { const t = brief(R); if (await copy(t)) return say('Copied. Paste it into the chat.'); say('Copying did not work here. Select this text instead:'); if (!c.querySelector('textarea')) note.after(el('textarea', { value: t, readOnly: true, rows: 6 })); });
  const c = card(old ? `Ride results, ${new Date(R.made).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Ride results', el('p', { textContent: spent.length ? 'The same place, 24 pictures in a row, with one thing changed at a time. What saves a lot is where the time goes.' : ways.length ? 'The same place, drawn in different ways, without clouds. Less is faster.' : '"Room for" is what this device could draw if the screen did not hold it back. Under 60 is where a run can stutter.' }), table, ...(R.lost?.length ? [el('p', { textContent: `Not measured: ${R.lost.map((l) => l.name).join(', ')}` })] : []), note,
    el('div', { className: 'row' }, send, paste, old ? button('Close', () => c.remove()) : button('Back to the map', () => go(R.back))));
}
