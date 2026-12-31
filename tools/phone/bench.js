/* The page that stays open on the phone. It takes the next test from the page's own store, opens the game in a frame, waits for the numbers, files them, rests, and goes on. How to use it: README.md.
   Store: jobs/<id> { n, state: new | running | done | failed, spec }   results/<id>  results/<id>-<k> { rows } the single pictures   code/<id> { path, text } changed scripts to try without a new version of this page   phone/state what the phone says about itself */
const $ = (id) => document.getElementById(id), wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => new Date().toISOString();
const REST = 5, SLOWER = 1.08, LIMIT = 600, PART = 180000; // seconds between two tests, how much slower than at its best a phone may be for the next one, seconds a test may take, letters in one document of the store
const say = (t) => { $('say').textContent = t; }, note = (t) => { $('note').textContent = t; $('note').hidden = !t; }, head = (t) => { $('head').textContent = t; };
const error = (e) => String((e && (e.message || e.code)) || e).slice(0, 500);
const PHONE = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // the desktop app opens this page by itself: there it takes only jobs with spec.anywhere
let db = null, touched = false, lock = null, done = 0, hidden = 0, asked = 0, cool = 1e9;

/* A frame of another site gets half the screen's pictures from Safari until it was touched, and so does each new frame in it. So the game's frame asks this page, which was touched. */
window.__screen = (f) => { asked++; return requestAnimationFrame(f); };
document.addEventListener('visibilitychange', () => { if (document.hidden) hidden++; else awake(); });
async function awake() { try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; } }

/// Pictures a second the screen gives an empty page; 0: hardly any, as in the background.
const rhythm = () => new Promise((r) => { const T = []; setTimeout(() => r(0), 3000); const f = (t) => { T.push(t); if (T.length < 62) requestAnimationFrame(f); else { const d = T.slice(1).map((v, i) => v - T[i]).sort((a, b) => a - b); r(Math.round(10000 / d[30]) / 10); } }; requestAnimationFrame(f); });
/// How long the same sum takes now: a hot phone needs longer. Milliseconds.
export function heat() { const once = () => { const t = performance.now(); let x = 1; for (let i = 0; i < 6e6; i++) x = (x * 16807 + i) % 2147483647; return x ? performance.now() - t : 0; }; once(); return Math.min(once(), once(), once()); }

/// The game's files, loaded once: names(), bytes(path), text(path).
async function files() {
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r; }, P = await (await get('pack.json')).json(), all = new Uint8Array(P.bytes);
  for (let k = 0; k < P.pieces; k++) { say(`Loading the game, part ${k + 1} of ${P.pieces}`); all.set(new Uint8Array(await (await get(`pack${k}.bin`)).arrayBuffer()), k * P.piece); }
  const bytes = (f) => (Object.hasOwn(P.list, f) ? all.subarray(P.list[f][0], P.list[f][0] + P.list[f][1]) : null), D = new TextDecoder(); window.__files = { made: P.made, names: () => Object.keys(P.list), bytes, text: (f) => D.decode(bytes(f)) };
}
async function state(more = {}) {
  const c = navigator.gpu ? 'yes' : 'no';
  await db.doc('phone/state').set({ at: now(), touched, awake: !!lock, screen: await rhythm(), heat: heat(), gpu: c, size: [innerWidth, innerHeight, devicePixelRatio], agent: navigator.userAgent, hidden, done, build: window.__files?.made || null, ...more }).catch(() => {});
}

/// One test in a frame of its own. -> what the frame posts at its end
function run(id, spec, code) {
  return new Promise((ok, no) => {
    const f = document.createElement('iframe'), log = []; let last = 'opened', over = false;
    const end = (fn, v) => { if (over) return; over = true; clearTimeout(t); removeEventListener('message', hear); try { f.contentWindow.__phone.close(); } catch { /* never got that far */ } f.src = 'about:blank'; setTimeout(() => f.remove(), 300); fn(v); };
    const t = setTimeout(() => end(no, new Error(`took too long; last: ${last}; ${log.slice(-5).join(' | ')}`)), (spec.limit || LIMIT) * 1000);
    const hear = (e) => { const m = e.data; if (e.source !== f.contentWindow || !m || m.of !== id) return; if (m.log) { log.push(m.log); if (log.length > 40) log.shift(); } if (m.say) last = m.say; if (m.failed) end(no, new Error(`${m.failed}; ${log.slice(-5).join(' | ')}`)); if (m.result) end(ok, { ...m.result, log }); };
    addEventListener('message', hear);
    f.name = JSON.stringify({ id, spec, code }); f.allow = 'screen-wake-lock; autoplay'; f.title = 'The game'; f.src = `site/${spec.page || 'game.html'}?${spec.q}`; document.body.append(f);
  });
}
async function file(id, spec, R) {
  const { rows, ...sum } = R, text = JSON.stringify(rows || []); let k = 0;
  for (let i = 0; i < text.length; i += PART) await db.doc(`results/${id}-${k++}`).set({ of: id, part: text.slice(i, i + PART) });
  await db.doc(`results/${id}`).set({ spec, parts: k, ...sum });
}
async function next() {
  const all = (await db.collection('jobs').where('state', 'in', ['new', 'running']).get()).docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.n - b.n);
  for (const j of all) { if (!PHONE && !j.spec.anywhere) continue; if (j.state === 'running' && (j.tries || 0) >= 2) { await db.doc(`jobs/${j.id}`).update({ state: 'failed', why: 'the page closed itself twice in this test' }); continue; } return j; }
  return null;
}
async function loop() {
  for (let quiet = 0; ;) {
    let j; try { j = await next(); } catch (e) { note(`No answer from the store (${error(e)}). Trying again.`); await wait(20000); continue; }
    note(document.hidden ? 'The page is in the background.' : '');
    if (!j) { head('Waiting for the next test'); say(`${done} done so far. Leave this page open.`); if (quiet++ % 12 === 0 && PHONE) await state({ doing: 'waiting' }); await wait(10000); shift(); continue; }
    quiet = 0; if (document.hidden) { await wait(3000); continue; } const spec = j.spec, was = asked, before = { left: await wait(1000).then(() => asked - was), heat: heat(), screen: await rhythm(), hidden, at: now() };
    await db.doc(`jobs/${j.id}`).update({ state: 'running', tries: (j.tries || 0) + 1, started: now() });
    try {
      const code = {}; for (const c of spec.code || []) { const d = await db.doc(`code/${c}`).get(); if (!d.exists) throw new Error(`no code ${c}`); const { path, text } = d.data(); code[path] = text; }
      $('panel').hidden = true; const R = await run(j.id, spec, code); $('panel').hidden = false;
      await file(j.id, spec, { ...R, before, after: { heat: heat(), hidden, at: now() } }); await db.doc(`jobs/${j.id}`).update({ state: 'done', ended: now() }); done++;
    } catch (e) { await db.doc(`jobs/${j.id}`).update(hidden > before.hidden ? { state: 'new', tries: j.tries || 0, why: 'the page was in the background; once more' } : { state: 'failed', why: error(e), ended: now() }).catch(() => {}); }
    $('panel').hidden = false; head('Resting'); await state({ doing: 'resting', after: j.id });
    cool = Math.min(cool, before.heat); say(`${done} tests done. The next one starts in a moment.`); await wait(1000 * (spec.rest ?? REST));
    for (let k = 0; k < 24 && heat() > cool * SLOWER; k++) { say(`${done} tests done. The phone is warm and slower: a short break.`); await wait(5000); } shift(); // a rest only when it is measurably slower
  }
}
/// The same words in the same place all day would mark the screen.
function shift() { $('panel').style.transform = `translateY(${Math.round(Math.random() * 40 - 20)}vh)`; }

let going = false;
async function begin(byHand) {
  touched ||= byHand; if (byHand) { await awake(); $('start').hidden = true; } if (going) return; going = true; // nothing more here: a sum or a write now would be a stutter in the test that is on
  head('Phone speed tests'); say('Connecting…');
  db = await Promise.race([window.claude.use('db'), wait(90000)]); if (!db) { going = false; $('start').hidden = false; say('The page could not reach its store. Reload it, and sign in to Claude if it asks.'); return; }
  try { await files(); } catch (e) { going = false; $('start').hidden = false; await state({ doing: 'the files did not load: ' + error(e) }); say(`The game's files did not load (${error(e)}). Press Start to try again.`); return; }
  if (PHONE) await state({ doing: 'started' }); loop();
}
$('start').onclick = () => begin(true);
setTimeout(() => begin(false), 15000); // after a reload nobody may be there to press it: goes on, at whatever rhythm the browser gives
