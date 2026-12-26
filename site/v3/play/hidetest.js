/* SPIKE. How long a picture takes on this device with every building in view, with the hidden ones left out, and with none at all. */
const RUNS = ['potrero', 'ggh-red', 'ggh-yellow'], TRY = !!navigator.webdriver /* a machine without a graphics card: fewer pictures */, SPOTS = TRY ? 1 : 4, ROUNDS = 4, WARM = TRY ? 1 : 3, TIMED = TRY ? 2 : 8, STEP = .25 /* m the camera moves on with every picture, about 33 mph */;
const MODES = [['now', 'All buildings, as today'], ['hide', 'Hidden buildings left out'], ['none', 'No buildings at all']];
const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });
const card = (...kids) => { document.querySelector('.bench.card')?.remove(); const c = el('section', '', { className: 'bench card' }); c.append(...kids); document.body.append(c); return c; };
export default async function ({ host, say, real, aim, gl, renderer, picture, browser, quality, draw }) {
  const B = window.__city, H = B.userData.hider, world = (await host.view()).world, sf = {}, at = {}, px = new Uint8Array(4), size = host.vec2(), rows = [];
  const top = (x, z) => { world.surface(x, z, 0, 0, sf); return Math.max(host.heightAt(x, z), sf.y * host.EX); };
  const stand = (R, s) => { R.at(s, at); const x = at.x, z = at.z; R.at(Math.min(R.len, s + 18), at); aim.x = x; aim.z = z; aim.y = top(x, z) + 2.6 * host.EX; aim.lx = at.x; aim.lz = at.z; aim.ly = top(at.x, at.z) + 1.4 * host.EX; };
  const mode = (m) => { B.visible = m !== 'none'; H.set({ turn: m === 'hide', hide: m === 'hide' }); };
  const wait = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  host.hour = .5; stand(host.route(RUNS[0]), 60); mode('now'); await picture(); draw(); say.textContent = 'Ready';
  await new Promise((ok) => { const b = el('button', 'Start', { className: 'main', type: 'button', onclick: ok }); card(el('h2', 'Hidden buildings test'), el('p', 'The camera stands at skater height in 12 places on three hills and draws each view three ways: with all buildings, without the ones you cannot see, and with none. It takes about a minute.'), el('p', 'Turn off low power mode and leave the page open. Afterwards, copy the results into the chat.'), b); if (navigator.webdriver) ok(); });
  document.querySelector('.bench.card').remove(); let n = 0, away = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) away++; });
  for (const id of RUNS) { const R = host.route(id); for (let i = 0; i < SPOTS; i++) {
    const s0 = R.len * (i + .5) / SPOTS, got = MODES.map(([m]) => ({ m, ms: [], cpu: [], row: null })); say.textContent = `Place ${++n} of ${RUNS.length * SPOTS}`; mode('now'); for (let k = 0; k < (TRY ? 12 : 40); k++) { stand(R, s0); await picture(); draw(); }
    for (let k = 0; k < ROUNDS; k++) for (const g of k % 2 ? [...got].reverse() : got) {
      await picture(); mode(g.m); let s = s0; const shot = () => { stand(R, s += STEP); g.row = draw(); }; for (let j = 0; j < WARM; j++) { shot(); wait(); }
      const t0 = real(); let own = 0; for (let j = 0; j < TIMED; j++) { const a = real(); shot(); own += real() - a; wait(); } g.ms.push((real() - t0) / TIMED); g.cpu.push(own / TIMED);
    }
    renderer.getDrawingBufferSize(size); rows.push({ run: id, m: Math.round(s0), ...Object.fromEntries(got.map((g) => { const o = [...g.ms].sort((a, b) => a - b), c = [...g.cpu].sort((a, b) => a - b); return [g.m, { ms: +((o[1] + o[2]) / 2).toFixed(2), swing: +(o[3] - o[0]).toFixed(2), page: +((c[1] + c[2]) / 2).toFixed(2), calls: g.row.calls, tri: g.row.tri }]; })) });
  } }
  mode('hide'); say.textContent = 'Done'; const mean = (m, k) => rows.reduce((t, r) => t + r[m][k], 0) / rows.length, R = { what: 'Death Fog hidden buildings test 1', device: browser(), window: [innerWidth, innerHeight], ratio: devicePixelRatio, size: `${size.x}x${size.y}`, smoothEdges: quality.smoothEdges, away, mean: Object.fromEntries(MODES.map(([m]) => [m, { ms: +mean(m, 'ms').toFixed(2), page: +mean(m, 'page').toFixed(2), tri: Math.round(mean(m, 'tri')), calls: Math.round(mean(m, 'calls')) }])), rows };
  window.__phone = R; const t = el('table', ''), tr = (a, h) => { const r = el('tr', ''); for (const x of a) r.append(el(h ? 'th' : 'td', x)); t.append(r); }; tr(['', 'Time for one picture', 'Triangles'], true); for (const [m, name] of MODES) tr([name, `${R.mean[m].ms.toFixed(1)} ms`, `${Math.round(R.mean[m].tri / 1000)}k`]);
  const text = JSON.stringify(R), note = el('p', away ? 'The page was in the background for a while, so run it again for good numbers.' : ''), area = el('textarea', '', { value: text, readOnly: true, rows: 4 }), row = el('div', '', { className: 'row' });
  row.append(el('button', 'Copy results', { className: 'main', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text); note.textContent = 'Copied. Paste it into the chat.'; } catch (e) { area.focus(); area.select(); note.textContent = 'Copying did not work here. Copy the selected text.'; } } }), el('button', 'Run again', { type: 'button', onclick: () => location.reload() })); card(el('h2', 'Results'), t, note, area, row);
}
