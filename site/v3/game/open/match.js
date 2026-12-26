/* Any event together with your crew: offer it, join one, start on the same moment, see how the others are doing, and how it ended.
   It is one path for every event, whatever is added to world/activities.js; what is special about one is in modes/together.js.
   The relay keeps the list of who is in (server/relay/match.mjs); this file is what the player sees of it.
   go = { net(), names(id) -> string, start({ modeId, route, match }), ride(route) boards the bus up, free() -> the player can be moved now, roaming(), live() -> being played, mode() -> the mode of the game now on } */
import { RIDE, rulesOf, seatOf, bestShot, verdict } from '../modes/together.js';
import { TICK_HZ } from '../core/const.js';
import { PEER_ID } from '../net/client.js';
import { shortName } from '../world/activities.js';

const LATE = 10 * TICK_HZ, LOOK = 0.4; // whoever can't be moved by this long after the start is left behind; seconds between looks at who is where
const LEVEL = new Set(['run', 'race', 'group']); // ridden from the top of a route to the bottom, so there is a first and a last
const SHOTS = ['', 'Drift shot', 'Side shot', 'Close up', 'Action cam', 'Rolling'];
const nth = (n) => ['', '1st', '2nd', '3rd'][n] || `${n}th`;

/// routes: as the game has them. title(mode): what an event is called.
export function createMatch({ menu, hud, world, routes, title, go }) {
  let M = null, on = null, begun = 0, own = null, words = '', since = LOOK, last = '', wrapped = false; const pr = {}, along = new Map(); // on: the event we are playing in, { id, k, n, mode, route }; begun: the last one we started; own: how we did, until the relay has it
  const net = () => go.net(), me = () => net()?.player, say = (o) => net()?.say(o), mine = () => M && M.who.find((q) => q.id === me()), routeOf = (id) => routes.find((r) => r.id === id);
  const nameOf = (id) => (M && M.who.find((q) => q.id === id)?.name) || go.names(id), what = (m) => (m.mode === RIDE ? 'Bus ride up' : title(m.mode)), where = (m) => shortName(routeOf(m.route)?.name || '');
  const offer = (mode, route) => { if (net()) say({ t: 'match', mode, route }); };
  const left = () => (M ? Math.max(0, Math.ceil((M.at - net().target()) / TICK_HZ)) : 0), waiting = () => !!(M && M.state === 'wait' && mine() && net());

  const joinIt = (id) => { if (M && M.n === id && M.state === 'wait') say({ t: 'match_in', n: id }); else hud.toast('They have left already'); };
  function invite() { const id = M.n; menu.showNotice(`${what(M)}, ${where(M)}`, `${nameOf(M.by)} starts in ${left()} s`, 'Join', () => joinIt(id), left() * 1000); }
  function ended() {
    const v = verdict(M.mode, M.who, M.team, me()), { mode, route } = M; last = `${what(M)}: ${v.title}. ${v.words}`;
    if (M.mode !== RIDE && (mode === 'film' || M.who.some((q) => q.state === 'done'))) menu.showNotice(v.title, v.words, mode === 'film' ? 'Swap and film again' : 'Go again', () => offer(mode, route));
  }
  /* time to go: everyone gets here within a frame or two of the same tick */
  function due() {
    if (!M || M.state !== 'on' || begun === M.n || !net()) return; const q = mine(), t = net().target(); if (!q || q.state !== 'ride' || t < M.at) return; if (!go.free()) { if (t > M.at + LATE) { begun = M.n; say({ t: 'match_out', n: M.n }); } return; }
    begun = M.n; const route = routeOf(M.route), k = M.who.indexOf(q); menu.endPassing(); words = ''; along.clear(); own = null; wrapped = false;
    if (M.mode === RIDE) { go.ride(route); return; } on = { id: M.n, k, n: M.who.length, mode: M.mode, route }; go.start({ modeId: seatOf(M.mode, k), route, match: on });
  }
  /* what the others are doing, in a few words under the score */
  function standing(s, peers) {
    const r = on.route, rest = M.who.filter((q) => q.id !== me()), at = (key, x, z) => { const was = along.get(key) || 0; r.project(x, z, Math.max(0, was - 30), Math.min(r.length, was + 150), pr); if (pr.d < 40 && pr.s > was) along.set(key, pr.s); return along.get(key) || 0; };
    if (on.mode === 'film' && on.k > 0) { const [shot, mult] = M.now || [0, 1]; return `${SHOTS[shot] || 'Out of the shot'}${mult > 1 ? ` ×${mult}` : ''} · ${M.team.toLocaleString('en-US')}`; }
    if (on.mode === 'group') { const [near, sliding] = M.now || [0, 0]; return `${sliding ? 'Sliding together' : near > 1 ? `${near} riding together` : 'Find your friends'} · +${M.team.toLocaleString('en-US')}`; }
    if (!LEVEL.has(on.mode)) { const d = rest.filter((q) => q.state === 'done').sort((a, b) => b.score - a.score)[0]; return d ? `${d.name}: ${d.score.toLocaleString('en-US')} to beat` : ''; }
    const here = at(me(), s.x, s.z), gaps = rest.filter((q) => q.state !== 'out').map((q) => { const p = peers.find((o) => o.id === PEER_ID + q.id); return { q, gap: (q.state === 'done' ? r.length : p ? at(q.id, p.x, p.z) : along.get(q.id) || 0) - here }; });
    if (on.mode === 'race') return gaps.length ? `${nth(1 + gaps.filter((g) => g.gap > 0).length)} of ${gaps.length + 1}` : '';
    const g = gaps.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap))[0]; return !g ? '' : g.q.state === 'done' ? `${g.q.name} is down` : `${g.q.name} ${Math.round(Math.abs(g.gap) / 5) * 5} m ${g.gap > 0 ? 'ahead' : 'behind'}`;
  }
  /* the driver sees at once whether a friend is in the picture; the points come from the relay */
  function lens(s, peers) {
    const m = go.mode(); if (!m?.show) return; const stars = []; for (const q of M.who) if (q.id !== me() && q.state === 'ride') { const p = peers.find((o) => o.id === PEER_ID + q.id); if (p) stars.push({ pose: p }); }
    const o = stars.length ? bestShot(world, s, stars) : null, star = o && (o.who || stars[0]); m.show(star ? star.pose : null, !!(o && o.shot)); words = o && o.shot ? `${SHOTS[o.shot]}${M.now && M.now[1] > 1 ? ` ×${M.now[1]}` : ''} · ${M.team.toLocaleString('en-US')}` : `Get them in the shot · ${M.team.toLocaleString('en-US')}`;
  }

  return {
    /// Is there a crew to do something with?
    get ready() { return !!(net() && net().up && net().party.who.size); },
    /// Which event of the relay's we are playing in, or 0. What the last one came to, in words.
    get playing() { return on ? on.id : 0; }, get last() { return last; }, offer,
    /// One we could still join, for the crew list under Pause: { name, words, join() }, or null.
    get open() { return M && M.state === 'wait' && net() && !mine() ? { name: what(M), words: `${nameOf(M.by)}, ${where(M)}, in ${left()} s`, join: ((id) => () => joinIt(id))(M.n) } : null; },
    /// For the button in the street while friends are joining: its words, or ''.
    get label() { if (!waiting()) return ''; return M.by === me() ? `Start now · ${M.who.length} in · ${left()} s` : `Not now · starts in ${left()} s`; },
    press() { if (waiting()) say({ t: M.by === me() ? 'match_go' : 'match_out', n: M.n }); },
    /// From the relay.
    news(kind, m) {
      if (kind === 'match_now') { if (M && M.n === m.n) { M.team = m.team; M.now = m.now; } return; }
      if (kind === 'match_no') { hud.toast('Your crew is still in the middle of something'); return; }
      const old = M && M.n === m.n ? M : null, was = old && mine(); M = { ...m, now: old?.now, who: m.who.map(([id, name, state, score, timeMs, ok]) => ({ id, name, state, score, timeMs, ok })) }; M.who.forEach((q, k) => { q.k = k; });
      const q = mine(); if (own && q && q.state === 'done') own = null; if (own && M.state === 'on' && q && q.state === 'ride') say({ t: 'match_done', n: M.n, ...own }); // the line was down when we got there
      if (M.state === 'wait') { if (!old && M.by !== me()) invite(); else if (old) for (const o of M.who) if (o.id !== me() && !old.who.some((x) => x.id === o.id)) hud.toast(`${o.name} is in`, 'good'); return; }
      if (M.state === 'on') { if (old && old.state === 'wait') { if (!q && M.by !== me()) menu.endPassing(); } else if (old) for (const o of M.who) { const b = old.who.find((x) => x.id === o.id); if (o.id !== me() && b && b.state === 'ride' && o.state !== 'ride') hud.toast(o.state === 'done' ? `${o.name} is done` : `${o.name} dropped out`); } return; }
      if (M.why === 'off') { if (old?.state === 'wait') { menu.endPassing(); if (M.by !== me()) hud.toast(`${nameOf(M.by)} called it off`); } return; }
      if (M.why === 'alone') { if (q && old?.state === 'wait') { begun = M.n; hud.toast('Nobody joined. You ride alone.'); if (M.mode === RIDE) go.ride(routeOf(M.route)); else go.start({ modeId: M.mode, route: routeOf(M.route) }); } return; }
      if (old && old.state === 'on' && (was || q)) { if (on && on.id === M.n) { const f = go.mode(); if (f?.wrap && !wrapped) { wrapped = true; f.wrap(); } } ended(); }
    },
    /// Our own part is over: result as the mode gave it. True when the crew's result is what to show, not ours.
    done(r) {
      if (!on) return false; if (!net()) { on = null; return false; } const over = !M || M.n !== on.id || M.state !== 'on'; if (over) { on = null; words = ''; return !!r.unchecked; } // the others did not wait for this
      own = { score: Math.round(r.score || 0), timeMs: Math.round(r.timeMs || 0) }; const id = on.id, others = M.who.filter((q) => q.id !== me() && q.state === 'ride').map((q) => q.name); on = null; words = ''; say({ t: 'match_done', n: id, ...own }); if (others.length && !r.unchecked) menu.showNotice(r.title || 'Finished', `${(r.score || 0).toLocaleString('en-US')} points · waiting for ${others.join(' and ')}`, '', null); return true;
    },
    /// Another game was started instead: mode is what.
    quit(mode) { if (waiting() && mode !== 'roam') say({ t: 'match_out', n: M.n }); if (!on) return; say({ t: 'match_out', n: on.id }); on = null; words = ''; },
    /// Another session of the relay, or none: whatever was going on is gone.
    clear() { M = on = own = null; words = ''; begun = 0; },
    /// Once a frame, whatever is on the screen.
    tick: due,
    /// Once a frame while playing. s = the player's body, peers = the players as they are drawn. Returns what to say about the others, or ''.
    frame(s, peers, dt) { if (!on || !M || M.n !== on.id) return ''; if (on.mode === 'film' && on.k === 0) lens(s, peers); else if ((since += dt) >= LOOK) { since = 0; words = standing(s, peers); } return words; },
  };
}
