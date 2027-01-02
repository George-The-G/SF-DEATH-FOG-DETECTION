/* What becomes of a build, on George's own computer: a bar over the list, on every page of the level tool and after a reload. It says at once that a build began, which step it is on, how it ended, why one failed
   and what he can do about it, and what comes next. From here a finished level also goes in line for review ("Ready for beta", tools/tracks/to_beta.py), once he has read what is sent and where.
   The computer keeps the list (tools/tracks/batch.py), this only shows it. Loaded by overworld.js where the page comes from `python tools/preview.py --serve`. */
import { pack, read } from './overworld_asked.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SAY = 'Tell Claude in the project chat that it is there, so that the review starts.'; // the button itself tells nobody
const SOON = 3000, LATER = 30000; // ms between two looks: while something is built, and else
const and = (names) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`), minutes = (s) => (s < 60 ? 'less than a minute' : `${Math.round(s / 60)} min`), size = (b) => `${(b / 1e6).toFixed(1)} MB`;
const button = (act, words, kind = '') => `<button type="button" class="ow-btn${kind}" data-do="${act}">${words}</button>`, chip = (act, words) => `<button type="button" class="ow-chip" data-do="${act}">${words}</button>`;

/// The roads of a level that could not be built, as the list that the page for asking opens.
export const askAgain = (roads) => read({ v: 1, r: roads.map((r) => { const at = (ll, kind, name = '') => [...ll.split(',').map(Number), kind, name]; return { n: r.name, p: [at(r.ways[0], 0, r.top), ...r.ways.slice(1, -1).map((w) => at(w, 2)), ...r.spots.map((s) => at(s.at, 1, s.name)), at(r.ways.at(-1), 0, r.bottom)] }; }) });

/// What there is to say about one road or level of the list: { kind, head, text: [sentence], bar: [step, steps] or none, acts: [what its buttons do] }.
/// b: the whole answer of the computer; sent: what was sent for review about this level, or nothing.
export function tell(j, b, sent = null) {
  const made = j.say ? `${j.say}.` : '';
  if (j.state === 'building') {
    const s = j.step, so = b.now && j.began ? `${minutes(b.now - j.began)} so far` : '', usual = b.took?.length ? `builds here took ${b.took[0] === b.took[1] ? b.took[0] : `${b.took[0]} to ${b.took[1]}`} min` : '', time = [so, usual].filter(Boolean).join(', ');
    return { kind: 'busy', head: `Building ${j.name}`, text: [s?.at ? `Step ${s.at} of ${s.of}: ${s.say}.` : s ? `${s.say}.` : 'It has started.', time && `${time[0].toUpperCase()}${time.slice(1)}.`, 'You can close this page, but not the tool.'], bar: s?.at ? [s.at, s.of] : [0, 9], acts: [] };
  }
  if (j.state === 'built') return b.testing ? { kind: 'busy', head: `Testing ${and(b.jobs.filter((q) => q.state === 'built').map((q) => q.name))}`, text: ['Last step: the game rides every level once, to see that nothing broke.'], bar: [9, 9], acts: [] } : b.running ? { kind: 'wait', head: `${j.name} is built`, text: ['It is tested with the others at the end.'], acts: [] } : { kind: 'wait', head: `${j.name} is built, but not tested yet`, text: [made], acts: ['start'] };
  if (j.state === 'waiting' && b.running && !b.testing && j === b.jobs.find((q) => q.state === 'waiting') && !b.jobs.some((q) => q.state === 'building')) return { kind: 'busy', head: `${j.name} is starting`, text: ['The build has begun. Its first step shows here in a moment.'], bar: [0, 9], acts: [] };
  if (j.state === 'waiting') return { kind: 'wait', head: `${j.name} waits for its build`, text: [b.running ? 'It is next, or soon.' : j.cut ? 'Its build was cut off because the tool was closed. Nothing is lost.' : ''], acts: b.running ? ['remove'] : ['start', 'remove'] };
  if (j.state === 'failed') return { kind: 'bad', head: `${j.name} was not built`, text: [j.say, j.do || ''], acts: [...(j.acts || ['again']).filter((a) => a !== 'ask' || j.roads?.length), ...(j.acts?.includes('ask') && !j.roads?.length ? ['manage'] : []), 'remove'] };
  const next = { OPEN: `It waits for its review, and goes to beta after that. ${SAY}`, '': `It was sent for review. ${SAY}`, MERGED: 'Its review is done. Beta has it a few minutes after that.', CLOSED: 'Its review ended without putting it on beta. Ask Claude in the project why.' };
  return sent && sent.at > (j.ended || 0) ? { kind: 'good', head: sent.state === 'MERGED' ? `${j.name} goes to beta` : `${j.name} is sent`, text: [next[sent.state || '']], acts: ['manage', 'review', 'remove'] } : { kind: 'good', head: `${j.name} is ready`, text: ['Only on this computer so far.', made, 'Next: look at it and ride it. If it is good, press "Ready for beta".'], acts: ['beta', 'manage', 'skate', 'remove'] };
}
/// What to say about a tool that is not the newest one, or nothing.
export function oldTool(t) {
  if (t?.behind) return `This level tool is out of date: ${t.behind === 1 ? 'one change' : `${t.behind} changes`} to it ${t.behind === 1 ? 'is' : 'are'} missing here, so a build may fail on something that is fixed already. Tell Claude in the project: "Update my level tool."`;
  return t?.restart ? 'This level tool was updated while it was running. Close it and start it again, or builds still use the old version.' : '';
}

/** go = { el, post(url, body), openLevel(id) or nothing on the page for asking, play(id) -> address, levels() when the levels there are have changed }. */
export function createBuilds(go) {
  const { el, post } = go; let b = null, sent = [], tool = null, gone = false, timer = 0, open = null, ready = null, beta = null, said = '', busy = false, hidden = ''; // gone: the tool does not answer; open: the one whose lines are unfolded, null: the page's choice; beta: { id, name, say, look } while he reads what would be sent; hidden: the word on an old tool he has closed
  const title = document.title, sentOf = (id) => sent.find((s) => s.id === id) || null, ORDER = ['building', 'built', 'failed', 'ready', 'waiting'];
  const WORDS = { again: 'Try again', maps: 'Build it from maps', ask: 'Change it in Ask', claude: 'Copy it for Claude', start: 'Build now', remove: 'Close', manage: 'Look at it', skate: 'Skate it', beta: 'Ready for beta', review: 'See the review' };
  function act(a, j, first) {
    if (a === 'remove') return chip(a, j.state === 'waiting' ? 'Take off' : WORDS[a]);
    if (a === 'skate') return `<a class="ow-chip" href="${esc(go.play(j.id))}">${WORDS[a]}</a>`; if (a === 'review') return `<a class="ow-chip" href="${esc(sentOf(j.id).url)}" target="_blank" rel="noopener noreferrer">${WORDS[a]}</a>`;
    if (a === 'manage') return `<a class="ow-${first ? 'btn' : 'chip'}" data-do="manage" href="overworld.html?beta=1&amp;manage=${esc(j.id)}">${WORDS[a]}</a>`; return first ? button(a, WORDS[a]) : chip(a, WORDS[a]);
  }
  function card(j, wide) {
    const t = tell(j, b, sentOf(j.id)), steps = t.bar && `<div class="bd-steps" aria-hidden="true">${Array.from({ length: t.bar[1] }, (_, i) => `<i class="${i + 1 < t.bar[0] ? 'done' : i + 1 === t.bar[0] ? 'now' : ''}"></i>`).join('')}</div>`;
    return `<section class="bd ${t.kind}" data-id="${esc(j.id)}">${t.kind === 'busy' ? `<b>${esc(t.head)}</b>` : `<button type="button" class="lv-fold" data-read data-do="fold" aria-expanded="${wide}">${esc(t.head)}</button>`}${wide || t.kind === 'busy' ? `<p>${esc(t.text.filter(Boolean).join(' '))}</p>${steps || ''}${j.detail && j.state === 'failed' ? `<p class="bd-small">The program said: ${esc(j.detail)}</p>` : ''}${t.acts.length ? `<div class="lv-acts">${t.acts.map((a, i) => act(a, j, i === 0)).join('')}</div>` : ''}` : ''}</section>`;
  }
  /* what "Ready for beta" sends, to be read before it goes */
  function asking() {
    const l = beta.look; if (beta.url) return `<section class="bd good"><b>${esc(beta.name)} is sent</b><p>${SAY} It goes to beta after the review.</p><div class="lv-acts"><a class="ow-chip" href="${esc(beta.url)}" target="_blank" rel="noopener noreferrer">See the review</a>${chip('no', 'Close')}</div></section>`; if (!l) return `<section class="bd ${beta.bad ? 'bad' : ''}"><b>Ready for beta: ${esc(beta.name)}</b><p>${esc(beta.say)}</p><div class="lv-acts">${beta.bad ? chip('no', 'Close') : ''}</div></section>`;
    return `<section class="bd"><b>Send ${esc(beta.name)} for review?</b>
      <p>This puts the level on GitHub, in the game's project (${esc(l.where)}), through the sign-in this computer has already. Everybody can read it there. Claude reviews it once you say in the project chat that it is there, and it goes to beta after that, not by itself.</p>
      <ul><li>What goes: the built level, ${l.files} file${l.files === 1 ? '' : 's'}, ${size(l.bytes)}, with where its road is, and the list of its sources.</li><li>Names in it: ${esc(l.names.join(', '))}.</li>${l.address ? `<li class="bad">Its address has "${esc(l.address)}" in it, which looks like the real road. A nickname there needs a new build.</li>` : ''}${l.extra.length ? `<li class="bad">Files that no level on beta has. Look whether they belong here: ${esc(l.extra.join(', '))}.</li>` : ''}<li>${l.sources.length ? `The list of your own sources goes, and everybody can read this: ${esc(l.sources.join('. '))}.` : 'None of your own sources are in it.'} Your videos, photos, recorded rides and the laser scans stay on this computer.</li></ul>
      ${beta.say ? `<p>${esc(beta.say)}</p>` : ''}<div class="lv-acts">${button('send', busy ? 'Sending…' : 'Send it for review', ' primary')}${button('no', 'Not now', ' ghost')}</div></section>`;
  }
  function show() {
    if (!b) return; const jobs = b.jobs.slice().sort((p, q) => ORDER.indexOf(p.state) - ORDER.indexOf(q.state) || (q.ended || 0) - (p.ended || 0)), first = jobs.find((j) => ['failed', 'ready'].includes(j.state)) || (b.running ? null : jobs[0]), wide = open === null ? first?.id : open, old = oldTool(tool), top = el.scrollTop, had = document.activeElement, back = el.contains(had) && had.dataset.do ? [had.dataset.do, had.closest('[data-id]')?.dataset.id || ''] : null;
    el.innerHTML = `${gone ? `<section class="bd bad"><b>The level tool has stopped</b><p>${b.running ? 'So has the build, and nothing is lost. ' : ''}Start the tool again; this page goes on by itself.</p></section>` : ''}${said ? `<section class="bd bad"><p>${esc(said)}</p></section>` : ''}${old && old !== hidden ? `<section class="bd"><b>A newer tool is there</b><p>${esc(old)}</p><div class="lv-acts">${chip('later', 'Close')}</div></section>` : ''}
      ${beta ? asking() : ''}${b.problem ? `<section class="bd bad"><b>Something needs a look</b><p>${esc(b.problem)}</p></section>` : ''}${jobs.filter((j) => !(b.testing && j.state === 'built' && j !== jobs.find((q) => q.state === 'built'))).map((j) => card(j, j.id === wide)).join('')}`;
    el.hidden = !el.querySelector('.bd'); el.scrollTop = top; if (back) [...el.querySelectorAll(`[data-do="${back[0]}"]`)].find((q) => (q.closest('[data-id]')?.dataset.id || '') === back[1])?.focus({ preventScroll: true });
    const now = jobs.find((j) => j.state === 'building'); document.title = now ? `${now.step?.at ? `${now.step.at}/${now.step.of} ` : ''}Building ${now.name}` : b.testing ? 'Testing levels' : title;
  }
  /** A newer state of the list, from any answer of the computer. */
  function take(o) {
    b = { ...o, took: o.took || b?.took }; if (o.sent) sent = o.sent; gone = false; clearTimeout(timer); timer = setTimeout(look, b.running ? (b.jobs.some((j) => j.state === 'building') || b.testing ? SOON : 700) : LATER);
    const levels = b.jobs.filter((j) => ['ready', 'built'].includes(j.state)).map((j) => j.id + j.state).join(); if (ready !== null && ready !== levels) go.levels(); ready = levels; show();
  }
  async function look() {
    try { const o = await (await fetch('/api/batch', { cache: 'no-store' })).json(); if (!o.ok) throw new Error(o.error); take(o); fetch('/api/tool', { cache: 'no-store' }).then((r) => r.json()).then((t) => { const was = oldTool(tool); tool = t; if (oldTool(t) !== was) show(); }).catch(() => {}); }
    catch { gone = true; b ||= { jobs: [] }; clearTimeout(timer); timer = setTimeout(look, SOON); show(); }
  }
  async function tellIt(body) { said = ''; try { take(await post('/api/batch', body)); return true; } catch (e) { said = e.message; show(); return false; } }
  const jobOf = (e) => b.jobs.find((j) => j.id === e.target.closest('[data-id]')?.dataset.id);
  async function startBeta(id, name) {
    beta = { id, name, say: 'Looking at what would be sent…' }; show(); el.scrollTop = 0; const mine = beta;
    try { const l = await post('/api/level', { id, do: 'beta' }); if (beta === mine) Object.assign(beta, { look: l, say: '' }); } catch (e) { Object.assign(mine, { bad: true, say: e.message }); } show();
  }
  const DO = {
    fold: (e) => { const j = jobOf(e), wide = e.target.closest('[aria-expanded]').getAttribute('aria-expanded') === 'true'; open = wide ? '' : j.id; show(); }, start: () => tellIt({ do: 'start' }), again: (e) => tellIt({ do: 'retry', id: jobOf(e).id }), maps: (e) => tellIt({ do: 'retry', id: jobOf(e).id, maps: true }), remove: (e) => tellIt({ do: 'remove', id: jobOf(e).id }),
    ask: async (e) => { location.href = `request.html#r=${await pack(askAgain(jobOf(e).roads))}`; }, manage: (e) => { if (!go.openLevel) return; e.preventDefault(); go.openLevel(jobOf(e).id); },
    claude: async (e) => { const j = jobOf(e), b_ = e.target; try { await navigator.clipboard.writeText(`The level "${j.name}" (${j.id}) was not built. ${j.say} ${j.detail || ''}`.trim()); b_.textContent = 'Copied'; } catch { b_.textContent = 'Could not copy'; } },
    beta: (e) => { const j = jobOf(e); startBeta(j.id, j.name); }, no: () => { beta = null; show(); }, later: () => { hidden = oldTool(tool); show(); },
    send: async () => { if (busy) return; busy = true; show(); const { id, name, look: l } = beta; try { const o = await post('/api/level', { id, do: 'beta', step: 'send', tree: l.tree }); sent = o.sent; beta = { id, name, url: o.url }; } catch (e) { beta.say = e.message; } busy = false; show(); },
  };
  el.addEventListener('click', (e) => { const q = e.target.closest('[data-do]'); if (q) DO[q.dataset.do](e); });
  look();
  return { take, look, beta: startBeta, start: () => tellIt({ do: 'start' }), /** The word on an old tool, beside a button that builds. */ get old() { return oldTool(tool); }, get state() { return b; } };
}
