/* Any event together with your crew: offer it, join one, start on the same moment, see how the others are doing, and how it ended.
   It is one path for every event, whatever is added to world/activities.js; what is special about one is in modes/together.js.
   The relay keeps the list of who is in (server/relay/match.mjs); this file is what the player sees of it.
   go = { net(), names(id) -> string, start({ modeId, route, match }), ride(route) boards the bus up, free() -> the player can be moved now, roaming(), live() -> being played, mode() -> the mode of the game now on } */
import { RIDE, COUNT, rulesOf, seatOf, bestShot, verdict } from '../modes/together.js';
import { TICK_HZ } from '../core/const.js';
import { PEER_ID } from '../net/client.js';
import { shortName } from '../world/activities.js';

const LATE = 10 * TICK_HZ, LOOK = 0.4; // whoever can't be moved by this long after the start is left behind; seconds between looks at who is where
const LEVEL = new Set(['run', 'race', 'group']), filmed = (id) => !!rulesOf(id).lead, lone = (id) => !!rulesOf(id).lone; // ridden from the top of a route to the bottom, so there is a first and a last
const SHOTS = ['', 'Drift shot', 'Side shot', 'Close up', 'Action cam', 'Rolling'];
const nth = (n) => ['', '1st', '2nd', '3rd'][n] || `${n}th`;

/// routes: as the game has them. title(mode): what an event is called.
export function createMatch({ menu, hud, world, routes, title, go }) {
  let M = null, on = null, begun = 0, own = null, words = '', since = LOOK, last = '', wrapped = false, solo = null, star = null, framed = false; const others = [], pr = {}, along = new Map(); // on: the event we are playing in, { id, k, n, mode, route }; begun: the last one we started; own: how we did, until the relay has it; solo: nobody joined, so { mode, route, at } to begin alone
  const net = () => go.net(), me = () => net()?.player, say = (o) => net()?.say(o), mine = () => M && M.who.find((q) => q.id === me()), routeOf = (id) => routes.find((r) => r.id === id);
  const nameOf = (id) => (M && M.who.find((q) => q.id === id)?.name) || go.names(id), what = (m) => (m.mode === RIDE ? 'Bus ride up' : title(m.mode)), where = (m) => shortName(routeOf(m.route)?.name || '');
  const offer = (mode, route) => { if (net()) say({ t: 'match', mode, route }); };
  const left = () => (M ? Math.max(0, Math.ceil((M.at - net().target()) / TICK_HZ)) : 0), lobby = () => !!(M && M.state === 'wait' && net() && net().target() < M.at + 2 * TICK_HZ), waiting = () => lobby() && !!mine();

  const forget = () => { M = on = own = solo = null; words = ''; };
  const joinIt = (id) => { if (M && M.n === id && M.state === 'wait') say({ t: 'match_in', n: id }); else hud.toast('They have left already'); };
  function invite() { const id = M.n; menu.showNotice(`${what(M)}, ${where(M)}`, `${nameOf(M.by)} wants you along`, 'Join', () => joinIt(id), left() * 1000); }
  function ended() {
    const v = verdict(M.mode, M.who, M.team, me()), { mode, route } = M; if (mode === RIDE || lone(mode)) return; last = [`${what(M)}: ${v.title}.`, v.words].join(' ').trim();
    if (filmed(mode) || M.who.some((q) => q.state === 'done')) menu.showNotice(v.title, v.words, filmed(mode) ? 'Swap and film again' : 'Go again', () => offer(mode, route));
  }
  /* time to go: everyone gets here within a frame or two of the same tick */
  function due() {
    if (solo) { const s = solo; if (!net() || net().target() > s.at + LATE) solo = null; else if (go.free()) { solo = null; if (s.mode === RIDE) go.ride(s.route); else go.start({ modeId: s.mode, route: s.route }); } return; }
    if (!M || M.state !== 'on' || begun === M.n || !net()) return; const q = mine(), t = net().target(); if (!q || q.state !== 'ride' || t < M.at) return; if (t > M.at + LATE) { begun = M.n; say({ t: 'match_out', n: M.n }); return; } if (!go.free()) return; // too late, also after a page that was out of sight: nobody starts long after the others
    begun = M.n; const route = routeOf(M.route), k = M.who.indexOf(q); menu.endPassing(); words = ''; along.clear(); own = null; wrapped = false;
    if (M.mode === RIDE) { go.ride(route); return; } on = { id: M.n, k, n: M.who.length, mode: M.mode, route, line: !lone(M.mode), real: M.real }; go.start({ modeId: seatOf(M.mode, k), route, match: on });
  }
  /* what the others are doing, in a few words under the score */
  function standing(s, peers) {
    const r = on.route, rest = M.who.filter((q) => q.id !== me()), at = (key, x, z) => { const was = along.get(key) || 0; r.project(x, z, Math.max(0, was - 30), Math.min(r.length, was + 150), pr); if (pr.d < 40 && pr.s > was) along.set(key, pr.s); return along.get(key) || 0; };
    if (lone(on.mode)) return ''; if (filmed(on.mode) && on.k > 0) { const [shot, mult] = M.now || [0, 1]; return `${SHOTS[shot] || 'Out of the shot'}${mult > 1 ? ` ×${mult}` : ''} · ${M.team.toLocaleString('en-US')}`; }
    if (on.mode === 'group') { const [near, sliding] = M.now || [0, 0]; return `${sliding ? 'Sliding together' : near > 1 ? `${near} riding together` : 'Find your friends'} · +${M.team.toLocaleString('en-US')}`; }
    if (!LEVEL.has(on.mode)) { const d = rest.filter((q) => q.state === 'done').sort((a, b) => b.score - a.score)[0]; return d ? `${d.name}: ${d.score.toLocaleString('en-US')} to beat` : ''; }
    const here = at(me(), s.x, s.z), gaps = rest.filter((q) => q.state !== 'out').map((q) => { const p = peers.find((o) => o.id === PEER_ID + q.id); return { q, gap: (q.state === 'done' ? r.length : p ? at(q.id, p.x, p.z) : along.get(q.id) || 0) - here }; });
    if (on.mode === 'race') return gaps.length ? `${nth(1 + gaps.filter((g) => g.gap > 0).length)} of ${gaps.length + 1}` : '';
    const g = gaps.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap))[0]; return !g ? '' : g.q.state === 'done' ? `${g.q.name} is down` : `${g.q.name} ${Math.round(Math.abs(g.gap) / 5) * 5} m ${g.gap > 0 ? 'ahead' : 'behind'}`;
  }
  /* the driver sees at once whether a friend is in the picture; the points come from the relay */
  function lens(s, peers) {
    star = null; const m = go.mode(); const stars = []; for (const q of M.who) if (q.id !== me() && q.state === 'ride') { const p = peers.find((o) => o.id === PEER_ID + q.id); if (p) stars.push({ pose: p }); }
    const o = stars.length ? bestShot(world, s, stars, rulesOf(on.mode).eye) : null, who = o && (o.who || stars[0]); m?.show?.(who ? who.pose : null, !!(o && o.shot)); star = who ? who.pose.id : null; framed = !!(o && o.shot); words = o && o.shot ? `${SHOTS[o.shot]}${M.now && M.now[1] > 1 ? ` ×${M.now[1]}` : ''} · ${M.team.toLocaleString('en-US')}` : `Get them in the shot · ${M.team.toLocaleString('en-US')}`;
  }

  return {
    /// Is there a crew to do something with?
    get ready() { return !!(net() && net().up && net().party.who.size); },
    /// Which event of the relay's we are playing in, or 0. What the last one came to, in words.
    get playing() { return on ? on.id : 0; }, /** the physics of the event we are in, 1 = real speeds: whoever offered it rides that way, and so does everybody. undefined: we are in none */ get real() { return on ? on.real || 0 : undefined; },
    /// Who sits in the car with us, as the ids they are drawn by, and the driver's when we are not driving; null when we are not in one.
    get aboard() { return on && M && lone(on.mode) ? { driver: on.k ? PEER_ID + (M.who[0] || {}).id : 0, all: M.who.filter((q) => q.state === 'ride').map((q) => PEER_ID + q.id) } : null; }, get last() { return last; }, offer,
    /// One about to begin, for the crew list under Pause and for the map: { name, words, note, act() }: join it, or take it back. Or null.
    get open() { if (!lobby()) return null; const id = M.n, in1 = !!mine(); return { id, name: what(M), words: `${M.by === me() ? 'Your idea' : nameOf(M.by)}, ${where(M)}, in ${left()} s`, note: in1 ? 'Call it off' : 'Join', act: () => (in1 ? say({ t: 'match_out', n: id }) : joinIt(id)) }; },
    /// For the button in the street while friends are joining: its words, or ''.
    get label() { if (!waiting()) return ''; return M.by === me() ? `Start now · ${M.who.length} in · ${left()} s` : `Not now · starts in ${left()} s`; },
    press() { if (waiting()) say({ t: M.by === me() ? 'match_go' : 'match_out', n: M.n }); },
    /// Whoever films a friend, for the clip (core/clip.js): who is in the picture comes from lens(), where they are from the connection at every tick. Reading only.
    camera: {
      get filming() { return !!(on && on.k === 0 && rulesOf(on.mode).lead && !go.mode()?.done); }, get worth() { return framed ? 1 : 0; },
      subject(out) { const n = net(); if (!n || star === null || n.target() < M?.at + COUNT) return false; const p = n.peers(go.tick(), others).find((q) => q.id === star); if (!p || (p.kind && p.kind !== 'skater')) return false; Object.assign(out, p); return true; },
    },
    /// From the relay.
    news(kind, m) {
      if (kind === 'match_now') { if (M && M.n === m.n) { M.team = m.team; M.now = m.now; } return; }
      if (kind === 'match_none') { if (M && M.state === 'wait' && !mine()) menu.endPassing(); forget(); return; } // not in a crew any more, or there is nothing going on in it
      if (kind === 'match_no') { hud.toast('Your crew is still in the middle of something'); return; }
      const old = M && M.n === m.n ? M : null, was = old && mine(); M = { ...m, now: old?.now, who: m.who.map(([id, name, state, score, timeMs, ok]) => ({ id, name, state, score, timeMs, ok })) }; M.who.forEach((q, k) => { q.k = k; });
      const q = mine(); if (own && q && q.state === 'done') own = null; if (M.state === 'on' && M.mode !== RIDE && q && q.state === 'ride' && begun === M.n && !on && !own) say({ t: 'match_out', n: M.n }); // we left while the line was down
      if (own && M.state === 'on' && q && q.state === 'ride') say({ t: 'match_done', n: M.n, ...own }); // the line was down when we got there
      if (M.state === 'wait') { if (!old && M.by !== me()) invite(); else if (old) for (const o of M.who) if (o.id !== me() && !old.who.some((x) => x.id === o.id)) hud.toast(`${o.name} is in`, 'good'); return; }
      if (M.state === 'on') { if (old && old.state === 'wait') { if (!q && M.by !== me()) menu.endPassing(); } else if (old && !lone(M.mode)) for (const o of M.who) { const b = old.who.find((x) => x.id === o.id); if (o.id !== me() && b && b.state === 'ride' && o.state !== 'ride') hud.toast(o.state === 'done' ? `${o.name} is done` : `${o.name} dropped out`); } return; }
      if (M.why === 'off') { if (old?.state === 'wait') { menu.endPassing(); if (M.by !== me()) hud.toast(`${nameOf(M.by)} called it off`); } return; }
      if (M.why === 'alone') { if (q && old?.state === 'wait') { begun = M.n; hud.toast('Nobody joined. You ride alone.'); solo = { mode: M.mode, route: routeOf(M.route), at: net().target() }; } else if (old?.state === 'wait') menu.endPassing(); return; }
      if (old && old.state === 'on' && (was || q)) { if (on && on.id === M.n) { const f = go.mode(); if (f?.wrap && !wrapped) { wrapped = true; f.wrap(); } } ended(); }
    },
    /// Our own part is over: result as the mode gave it. True when the crew's result is what to show, not ours.
    done(r) {
      if (!on) return false; if (!net()) { on = null; return false; } const over = !M || M.n !== on.id || M.state !== 'on'; if (mine()?.state === 'out') { on = null; words = ''; return false; } if (over) { on = null; words = ''; return !!r.unchecked; } // the others did not wait for this
      own = { score: Math.round(r.score || 0), timeMs: Math.round(r.timeMs || 0) };
      if (rulesOf(on.mode).order === 'time') { const real = (net().target() - M.at - COUNT) * 1000 / TICK_HZ; if (real > own.timeMs + 1000) own.timeMs = Math.round(real); } // a pause does not stop the race
      const id = on.id, others = M.who.filter((q) => q.id !== me() && q.state === 'ride').map((q) => q.name); on = null; words = ''; say({ t: 'match_done', n: id, ...own }); if (others.length && !r.unchecked) menu.showNotice(r.title || 'Finished', `${(r.score || 0).toLocaleString('en-US')} points · waiting for ${others.join(' and ')}`, '', null); return true;
    },
    /// Another game was started instead: mode is what.
    quit(mode) { if (mode !== 'roam') solo = null; if (waiting() && mode !== 'roam') say({ t: 'match_out', n: M.n }); if (!on) return; say({ t: 'match_out', n: on.id }); on = null; words = ''; },
    /// Another session of the relay, or none: whatever was going on is gone.
    clear() { forget(); begun = 0; },
    /// Once a frame, whatever is on the screen.
    tick: due,
    /// Once a frame while playing. s = the player's body, peers = the players as they are drawn. Returns what to say about the others, or ''.
    frame(s, peers, dt) { if (!on || !M || M.n !== on.id) return ''; if (filmed(on.mode) && on.k === 0) lens(s, peers); else if ((since += dt) >= LOOK) { since = 0; words = standing(s, peers); } return words; },
  };
}
