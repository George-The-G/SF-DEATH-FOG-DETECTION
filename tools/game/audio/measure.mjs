/* Renders the game's sound offline in Chromium and prints levels and timing. Nobody has to listen.
   Run from the repo root: node tools/game/audio/measure.mjs  (needs playwright) */
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(), page = await browser.newPage();
await page.route('http://game.test/**', async (route) => {
  const path = new URL(route.request().url()).pathname;
  if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
  return route.fulfill({ contentType: 'text/javascript', body: await readFile(`site/v3/game/audio${path}`, 'utf8') });
});
await page.goto('http://game.test/');

const out = await page.evaluate(async () => {
  const { createAudio } = await import('./audio.js'), RATE = 44100;
  /* seconds of game sound; frame(t, audio) runs `fps` times a second, as the page's loop would call it */
  async function render(seconds, frame, { fps = 60, music = true } = {}) {
    const ac = new OfflineAudioContext(2, seconds * RATE, RATE); Object.defineProperty(ac, 'state', { get: () => 'running' });
    const audio = createAudio({ win: { AudioContext: function () { return ac; } } }); audio.unlock(); audio.setMusicMuted(!music);
    const q = 128 / RATE; let last = -1, failed = null;
    for (let i = 0; i < seconds * fps; i++) {
      const t = Math.round(i / fps / q) * q; if (t <= last) continue; last = t;
      ac.suspend(t).then(() => { try { frame(ac.currentTime, audio); } catch (e) { failed = e; } ac.resume(); });
    }
    const buf = await ac.startRendering(); if (failed) throw failed; return [buf.getChannelData(0), buf.getChannelData(1)];
  }
  const db = (v) => (v > 0 ? Math.round(200 * Math.log10(v)) / 10 : -Infinity);
  const level = ([l, r], a = 0, b = l.length / RATE) => {
    let sum = 0, peak = 0, n = 0;
    for (let i = a * RATE | 0; i < (b * RATE | 0); i++) { sum += l[i] * l[i] + r[i] * r[i]; peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i])); n += 2; }
    return { rms: db(Math.sqrt(sum / n)), peak: db(peak) };
  };
  /* times where the signal jumps out of quiet */
  const onsets = ([l], floor, gap) => { const at = []; let quiet = gap * RATE; for (let i = 0; i < l.length; i++) { if (Math.abs(l[i]) > floor) { if (quiet >= gap * RATE) at.push(+(i / RATE).toFixed(3)); quiet = 0; } else quiet++; } return at; };
  const still = { speed: 0, state: 5, x: 0, y: 0, z: 0, yaw: 0 };
  const res = {};

  // the beat at each layer, rider standing still
  for (const [name, status] of [['intro', { combo: 0, pot: 0 }], ['combo x1', { combo: 1, pot: 1 }], ['x2', { combo: 2, pot: 1 }], ['x4', { combo: 4, pot: 1 }], ['x6', { combo: 6, pot: 1 }]]) {
    res[`beat ${name}`] = level(await render(10, (t, a) => a.update(still, status)), 2.3, 9.8);
  }
  // the effects the beat has to sit under, without it
  res['drift screech, 15 m/s'] = level(await render(4, (t, a) => a.update({ ...still, speed: 15, state: 2, slide: 0.7 }, {}), { music: false }), 1, 4);
  res['rolling, 12 m/s'] = level(await render(4, (t, a) => a.update({ ...still, speed: 12, state: 0 }, {}), { music: false }), 1, 4);
  res['street hum only'] = level(await render(4, (t, a) => a.update(still, {}), { music: false }), 1, 4);
  res['loudest mix: drift, x6 beat'] = level(await render(10, (t, a) => a.update({ ...still, speed: 18, state: 2, slide: 0.9 }, { combo: 6, pot: 1 })), 2.3, 9.8);
  for (const name of ['count', 'start', 'pickup', 'dropoff', 'bank', 'horn']) {
    let done = false; res[`cue ${name}`] = level(await render(2, (t, a) => { if (!done) { a.play(name); done = true; } }, { music: false }));
  }
  // one car driving past 4 m to the right at 10 m/s
  const traffic = { near: (x, z, r, out) => { out.length = 0; out.push(1); return out; }, view: (i, a, o) => Object.assign(o, { x: traffic.x, z: 4, y: 0, speed: 10, kind: 0 }), x: -35 };
  const pass = await render(7, (t, a) => { traffic.x = -35 + 10 * t; a.update(still, {}, traffic); }, { music: false });
  res['car pass, by second'] = [0, 1, 2, 3, 4, 5, 6].map((s) => level(pass, s, s + 1).rms);
  res['car pass, right minus left (dB)'] = +(db(Math.sqrt(pass[1].reduce((n, v) => n + v * v, 0))) - db(Math.sqrt(pass[0].reduce((n, v) => n + v * v, 0)))).toFixed(1);

  // timing: count-in beeps follow the HUD digits (3 s of count, then go)
  let went = false;
  const count = await render(4, (t, a) => { const goal = t < 3 ? String(3 - Math.floor(t)) : ''; a.update({ speed: 0, state: 5 }, { goal }); if (t >= 3 && !went) { went = true; a.event('start'); } }, { music: false });
  res['count-in onsets (s), want 0 1 2 3'] = onsets(count, 0.07, 0.3); // above the street hum
  // timing: kicks sit on the grid at 60 fps and at a stuttering 8 fps
  for (const fps of [60, 8]) {
    const y = await render(10, (t, a) => a.update(still, { combo: 0, pot: 0 }), { fps });
    const low = new OfflineAudioContext(1, y[0].length, RATE), src = low.createBufferSource(), f = low.createBiquadFilter(), buf = low.createBuffer(1, y[0].length, RATE);
    buf.copyToChannel(y[0], 0); src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 120; src.connect(f); f.connect(low.destination); src.start();
    const d = (await low.startRendering()).getChannelData(0), HOP = 441, env = [];
    for (let i = 0; i + HOP < d.length; i += HOP) { let m = 0; for (let k = i; k < i + HOP; k++) m = Math.max(m, Math.abs(d[k])); env.push(m); }
    const hits = []; for (let i = 3; i < env.length; i++) if (env[i] > 0.05 && env[i] > 2 * env[i - 3] && (!hits.length || i - hits[hits.length - 1] > 25)) hits.push(i);
    const step = 60 / 108 / 4, gaps = hits.slice(1).map((h, i) => (h - hits[i]) / 100 / step);
    res[`kick spacing at ${fps} fps: worst distance from a whole sixteenth (ms)`] = Math.round(Math.max(...gaps.map((g) => Math.abs(g - Math.round(g)))) * step * 1000);
  }
  // cost: how long 10 s of the fullest sound takes to render
  const t0 = performance.now(); await render(10, (t, a) => a.update({ ...still, speed: 15, state: 2 }, { combo: 6, pot: 1 }, traffic));
  res['render cost, % of real time on this machine'] = +((performance.now() - t0) / 100).toFixed(1);
  return res;
});
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(68), JSON.stringify(v));
await browser.close();
