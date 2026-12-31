/* Rides for the phone's speed tests: the game runs in its own loop at the screen's own pace, as in play, and every picture is written down. Only the skater's way is given (play/bench_ride.js, rideAlong), so two tests see the same road.
   A level's page (game.html) starts it by itself; San Francisco's hands over its host through play/bench.js, whose place this file's city() takes in the built page (build.mjs).
   spec: from (m), seconds (longest a pass takes), passes (the second one over the same metres: what is slow only once is then gone), hour (San Francisco: of the recorded weather), start (a level: from its first picture on), look (San Francisco: seconds on the map before going down), drop (come down through the air as a player does, not by a jump), cold (a number not used before: shaders the phone has never seen, as on a first visit) */
import { rideAlong } from '../play/bench_ride.js';

const P = window.__phone, spec = P?.spec || {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), clock = performance.now.bind(performance), r1 = (v) => Math.round(v * 10) / 10;
export const COLUMNS = ['at', 'gap', 'late', 'cpu', 'game', 'draw', 'm', 'calls', 'triangles', 'made', 'pulse']; // of a row: when (ms), since the picture before, how late the page's code began, what it took, of which physics and traffic, of which drawing; metres; draws; thousands of triangles; what was made for the chip; with spec.pulse the longest the page was stuck since the picture before (ms): as long as the gap, and the page held the picture up; short, and the phone showed it late
let told = 'opening the page'; const say = (t) => { told = t; P.post({ say: t }); };
/* trace: every stall from the opening of the page on, not only on the ride: [when, how long, what was going on, shaders made meanwhile] */
const stalls = []; if (spec.trace) { let made = 0, last = clock(); for (const k of ['createRenderPipeline', 'createRenderPipelineAsync']) if (window.GPUDevice) { const was = GPUDevice.prototype[k]; GPUDevice.prototype[k] = function (d) { made++; return was.call(this, d); }; } const f = () => { const t = clock(); if (t - last > 45 && stalls.length < 300) stalls.push([Math.round(last), Math.round(t - last), told, made]); made = t - last > 45 ? 0 : made; last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); }
/* A phone keeps what it once made of a shader, also for the next visit. cold changes one number in each by a millionth part, so it has to make it again */
/* litter: KB of small lists thrown away in every picture, to see whether a hitch is the memory being cleaned up: then it comes more often. idle: once the ride begins nothing is done at all; blind: the game runs but nothing is drawn. What still hitches then is the phone, the browser or this file */
const kept = new Array(256), litter = () => { for (let i = 0, n = spec.litter * 8; i < n; i++) kept[i & 255] = [i, i + 1, i + 2, i + 3, i + 4, i + 5, i + 6, i + 7, i + 8, i + 9, i + 10, i + 11, i + 12, i + 13]; };
if (spec.cold && window.GPUDevice) { const was = GPUDevice.prototype.createShaderModule; GPUDevice.prototype.createShaderModule = function (d) { return was.call(this, { ...d, code: d.code.replace(/\b\d+\.\d+\b(?![\s\S]{0,3}\bu\b)/, (v) => (+v ? (+v * (1 + spec.cold * 1e-6)).toFixed(9) : v)) }); }; }

/* mute: once the ride begins the chip is sent no numbers ('send') or given nothing to draw ('draw'), while the page's own work stays: which part of drawing a hitch comes with */
const mute = (on) => { if (!spec.mute || !window.GPUDevice) return; const swap = (C, k) => { const was = C.prototype[k]; C.prototype[k] = function (...a) { return on() ? undefined : was.apply(this, a); }; }; if (spec.mute === 'send') swap(GPUQueue, 'writeBuffer'); else { swap(GPURenderPassEncoder, 'draw'); swap(GPURenderPassEncoder, 'drawIndexed'); } };
let beat = 0, stuck = 0; if (spec.pulse) { const C = new MessageChannel(); C.port1.onmessage = () => { const t = clock(); if (beat) stuck = Math.max(stuck, t - beat); beat = t; setTimeout(() => C.port2.postMessage(0), 1); }; C.port2.postMessage(0); }
/// Writes down every call of draw(now).
function recorder(app, renderer, ride) {
  const rows = [], info = renderer.info; let last = 0, drawing = 0, on = false; info.autoReset = false; // a picture is drawn in several steps
  const render = renderer.render; renderer.render = function (...a) { if (on && spec.blind) return; const t = clock(); try { return render.apply(this, a); } finally { drawing += clock() - t; } };
  mute(() => on); return {
    rows, start() { on = true; last = 0; P.take(); ride.took(); }, stop() { on = false; },
    around(draw, now) {
      const t0 = clock(); drawing = 0; info.reset(); if (spec.litter) litter(); if (!(on && spec.idle)) draw(); if (!on) { last = 0; return; }
      const cpu = clock() - t0, made = P.take(), n = Object.keys(made).filter((k) => !/^(send|submit)/.test(k)).length || made.sendB > 2e5 ? made : 0;
      if (last) rows.push([r1(now), r1(now - last), r1(t0 - now), r1(cpu), r1(ride.took()), r1(drawing), Math.round(ride.m), info.render.drawCalls ?? info.render.calls, Math.round(info.render.triangles / 1000), n, ...(spec.pulse ? [r1(Math.max(stuck, t0 - beat))] : [])]); else ride.took(); last = now; stuck = 0;
    },
  };
}
export function summary(rows, usual = 1000 / 60) {
  const gaps = rows.map((r) => r[1]).sort((a, b) => a - b), q = (p) => gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))], secs = gaps.reduce((s, v) => s + v, 0) / 1000, over = (ms) => gaps.filter((g) => g > ms).length, cpu = rows.map((r) => r[3]).sort((a, b) => a - b);
  return { pictures: rows.length, seconds: r1(secs), fps: r1(rows.length / secs), median: q(.5), p99: q(.99), worst: gaps[gaps.length - 1], over25: over(25), over42: over(42), over100: over(100), lost: r1(gaps.reduce((s, g) => s + Math.max(0, g - usual * 1.5), 0)), cpu: cpu[cpu.length >> 1], cpu99: cpu[Math.floor(cpu.length * .99)] };
}
async function passes(app, renderer, route, load) {
  const ride = rideAlong(app, route), rec = recorder(app, renderer, ride), from = spec.from || 0, out = [], rows = []; P.rec = rec;
  for (let p = 0; p < (spec.passes || 2); p++) {
    ride.put(from); say(`pass ${p + 1}`); await wait(p ? 1500 : 0); ride.put(from, false); rec.start(); const t0 = clock(), much = (spec.seconds || 90) * 1000; let was = 0;
    while (!ride.done && clock() - t0 < much) { await wait(500); if (app.phase === 'pause') app.resume(); if (rec.rows.length === was && clock() - t0 > 20000) throw new Error('no pictures for a while'); was = rec.rows.length; if (rec.rows.length % 5 === 0) say(`pass ${p + 1}, ${Math.round(ride.m)} m`); }
    rec.stop(); const mine = rec.rows.splice(0); out.push(summary(mine)); rows.push(mine);
  }
  ride.free(); const size = renderer.domElement, i = renderer.info.memory;
  P.post({ result: { sum: out, rows, columns: COLUMNS, load: spec.trace ? { ...load, stalls } : load, way: renderer.gpu?.name || 'today', shared: P.shared, noAddress: P.noAddress, code: P.code, size: [size.width, size.height], window: [innerWidth, innerHeight, devicePixelRatio], metres: Math.round(route.length), memory: { shapes: i.geometries, pictures: i.textures } } });
}
const failed = (e) => { console.error(e); P.post({ failed: String(e?.message || e) }); };

/// San Francisco: stands in for start() of play/bench.js, with the same host.
export async function city(host) {
  try {
    let rec = null; host.drive((ts, draw) => { rec = P.rec; if (rec) rec.around(() => draw(ts), ts); else draw(ts); });
    say('loading the city'); while (!window.__ready || !window.__liveFull) await wait(100);
    const V = await host.view(); if (!V) throw new Error('the city did not load'); await V.laid; const load = Math.round(clock()); host.hour = spec.hour ?? 2.5; host.setPlaying(false);
    const route = V.levels.map((L) => L.route).find((r) => r.id === spec.route); if (!route) throw new Error(`no such run; there are ${V.levels.map((L) => L.route.id).join(', ')}`);
    if (spec.look) { say('looking at the map'); await wait(spec.look * 1000); } say('going down'); await V.join({ modeId: 'roam', route, at: route.start, cut: !spec.drop }); const app = V.app; if (!spec.drop) app.start({ modeId: 'roam', route }); say('on the street'); await wait(1500); await passes(app, host.renderer, route, { ready: load });
  } catch (e) { failed(e); }
}
async function level() {
  try {
    say('loading the road'); const t = clock(); while (window.__game?.state() !== 'run') { if (clock() - t > 120000) throw new Error('the road did not open: ' + (document.getElementById('loaderr')?.textContent || document.getElementById('loadmsg')?.textContent)); await wait(10); }
    const load = Math.round(clock()), app = window.__game.app, frame = app.frame; app.frame = (now) => (P.rec ? P.rec.around(() => frame(now), now) : frame(now));
    if (!spec.start) await wait(1500); await passes(app, app.renderer, app.game.route || app.routes[0], { ready: load, ...(window.__opening && { opening: window.__opening.slice(0, 400) }) });
  } catch (e) { failed(e); }
}
if (P && spec.page !== 'index.html') level();
