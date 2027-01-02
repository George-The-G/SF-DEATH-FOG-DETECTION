/* Riding with friends: the crew you are in online, the link that brings a friend into it, asking someone you meet, and teleporting to a friend.
   Who is in a crew is the relay's to say (server/relay/room.mjs, `party`); this file is what the player sees of it.
   go = { net() -> the online connection or null, online() turns Online on, travel: other levels to go to together, null without: { here: the id of this one, places() -> Promise of net/places.js's list, open(id, code) leaves for it }, ready() -> the player can be moved, paused() -> a menu is up, to(spot) puts them there, base() -> this page's address, place: where this is, in the words of an invitation } */
import { PARTY_MAX } from '../net/protocol.js';
import { readCrew, keepCrew, newCrew, crewLink } from '../net/invite.js';
import { besideOf } from '../world/beside.js';
import { PEER_ID } from '../net/client.js';
import { away } from '../core/units.js';

const NEAR = 22, SETTLE = 1, AGAIN = 45;      // someone this near (m), for this long (s), can be asked; the same person again after (s)
const CLOSE = 60, AT_ONCE = 20;               // whoever came by a link is taken to their friend by themselves in their first seconds; later, or if they already ride, "Teleport" is offered, unless the friend is CLOSE (m)
const CALLED = 60e3, OLD = 600e3;             // ms a call to regroup can be answered once the player is free to come, and at most since it was made
const QUIET = 15e3, SENT = 3e3;               // ms before one can call again, longer than the relay asks for, and until a call the relay has not confirmed counts as not made
const TELLS = 1500;                           // ms a crew's departure waits for the relay to pass it on
const STANDS = 55e3;                          // ms an invitation can be accepted, a little less than the relay allows
const SPOT = 15, GAP = 4;                      // metres up the street from a friend, and more for each other friend who may be coming too
export const farWords = (m) => away(m);

const SIDE = 0.15; // how far across dead ahead or dead behind (share of the distance) before a name changes edges
/** Where a friend is on the screen. v = them in the camera's own axes (x right, y up, -z ahead), p = their place in the picture (-1..1), was = the edge they were at: 'left', 'right' or ''.
    -> { edge: '' in the picture or 'left' | 'right', turn: which way to look (radians, 0 ahead, + to the right) } */
export function findMate(v, p, was = '') {
  if (v.z < -0.1 && Math.abs(p.x) <= 0.96 && Math.abs(p.y) <= 0.96) return { edge: '', turn: 0 };
  const d = Math.hypot(v.x, v.z), edge = was && Math.abs(v.x) < SIDE * d ? was : v.x < 0 ? 'left' : 'right'; return { edge, turn: Math.atan2(v.x, -v.z) };
}


/// last(): what the last event with the crew came to. event(): one a friend has offered and that is about to begin (open/match.js), or null. link: the code of the link this page was opened with, when the browser would not keep it.
export function createCrew({ win = window, menu, hud, world, go, last = () => '', event = () => null, link = null, storage = () => win.sessionStorage, now = Date.now }) {
  /* fresh: a friend's link brought the player here, and they have not been taken to them yet */
  let { code, fresh } = link ? { code: link, fresh: true } : readCrew(storage), clock = 0, until = 0, near = null, nearFor = 0, me = { x: 0, z: 0 }, told = false, dialled = false, city = null, open = null, calledAt = -1e9, calling = 0, trip = null, gone = null; // trip: a friend went to another level, { to, place, name, at, shown }; gone: called when the relay has passed on that we go
  const asked = new Map(), known = new Set(), late = new Set(), asks = new Map(), calls = new Map(); // calls: who called us together, id -> { at, free: since when the player could have come (0 not yet), shown }; known: friends already announced; late: those still to be offered; asks: who wants us in their crew, id -> { name, at, shown }
  const net = () => go.net(), who = () => net()?.party.who || new Map(), nameOf = (id) => net()?.names.get(id) || 'Your friend';
  const keep = (c) => { code = c; keepCrew(storage, c); };
  /* another session of the relay counts its players from 1 again */
  const renew = () => { const s = net()?.session?.seed; if (s !== city) { city = s; for (const m of [known, asked, late, asks, calls]) m.clear(); } };
  /* where a friend is on the street. null: not there yet, or looking at the map */
  const there = (id) => (net()?.onMap(id) ? null : net()?.where(id) || null);
  const distance = (id) => { const p = there(id); return p ? Math.hypot(p.x - me.x, p.z - me.z) : null; };
  const standing = () => { for (const [id, a] of asks) if (now() - a.at > STANDS || who().has(id) || !net()?.names.has(id)) asks.delete(id); return asks; };

  const called = () => { for (const [id, c] of calls) if (now() - c.at > OLD || (c.free && now() - c.free > CALLED) || !who().has(id)) calls.delete(id); return calls; };

  /// Next to a friend: a little uphill of them, rolling down to them. When several come, they do not land in one another; those on one screen (party.js) come at the same moment, before they know of each other, so they go by their seats.
  const spot = (id) => { const at = there(id); return at ? besideOf(world, at, SPOT + GAP * (win.__seat ? win.__seat.n - 1 : [...who().keys()].filter((o) => o !== id && o < net().player).length)) : null; };
  function goTo(id) { const q = spot(id); if (!q) { hud.toast(net()?.onMap(id) ? `${nameOf(id)} is looking at the map` : 'No sign of them on the street yet'); return false; } late.delete(id); go.to(q); calls.delete(id); hud.toast(`${nameOf(id)} is just ahead`, 'good'); return true; }
  /* friends one can teleport to right now */
  const reachable = () => [...who().keys()].filter(there);
  /// From Pause, on the street and in the middle of a run: to the one friend there is, or to the one picked. back() puts up what was there before.
  function teleport(back) {
    const ids = reachable(), land = (id) => { if (!there(id)) { hud.toast(`No sign of ${nameOf(id)} on the street right now`); back(); return; } menu.hide(); goTo(id); };
    if (ids.length === 1) { land(ids[0]); return; } if (!ids.length) { hud.toast('None of your crew is on the street right now'); back(); return; }
    menu.showPanel({ head: 'Teleport to', sections: [{ kind: 'mate', list: true, cards: ids.map((id) => ({ id, name: nameOf(id), blurb: `${farWords(distance(id))} away` })) }], buttons: [{ id: 'back', label: 'Back' }], onBack: back, onButton: back, onPick: (_, id) => land(+id) });
  }

  // @sec: to another level
  const seat = win.__seat, going = () => { if (trip && now() - trip.at > OLD) trip = null; return trip; };
  /// Tell the crew where we go. Resolves when they have heard, or soon after, for a relay from before knows nothing of this: true, or false when we are not online to say it.
  const tell = (to) => new Promise((ok) => { if (!net()?.up || !code) { ok(false); return; } gone = () => ok(true); net().travel(to); setTimeout(gone, TELLS); });
  /// Off to a level. told: the crew knows already, because one of them went first. On a split screen all of it goes (party.js).
  async function leave(to, told = false) { trip = null; if (seat?.travel) { seat.travel(to, told ? null : tell); return; } if (!told) await tell(to); go.travel.open(to, code); }
  if (seat) seat.tell = tell;
  function pickLevel(back) {
    open = null; go.travel.places().then((list) => menu.showPanel({ head: 'Change level', tag: seat ? 'Everyone on this screen goes. Friends elsewhere are asked to come along.' : who().size ? 'You go there now. Your crew is asked to come along.' : 'You go there now. Your crew stays the same.',
      sections: [{ kind: 'level', sel: go.travel.here, cards: list.map((p) => ({ id: p.id, name: p.name, blurb: p.area, note: p.id === go.travel.here ? 'You are here' : '' })) }], buttons: [{ id: 'back', label: 'Back' }], onBack: back, onButton: back,
      onPick: (_, id) => { if (id === go.travel.here) { back(); return; } menu.hide(); hud.toast(`Off to ${list.find((p) => p.id === id).name}`, 'good'); leave(id); } }), () => { hud.toast('The list of levels did not load. Try again', 'bad'); back(); });
  }
  /// Change level, straight from the pause menu (street.js): on a split screen, where nobody looks for it under Crew, and with friends there.
  const level = () => (go.travel && (seat || (code && who().size)) ? pickLevel : null);
  async function heardOf(m) { // a friend goes to another level; one this page does not know is none
    if (m.id === net()?.player) { gone?.(); gone = null; return; } if (!go.travel || seat?.moving?.()) return; const name = nameOf(m.id), at = now(), mine = code, p = (await go.travel.places().catch(() => [])).find((q) => q.id === m.to); if (p && p.id !== go.travel.here && code === mine) { trip = { to: p.id, place: p.name, name, at, shown: false }; redraw(); }
  }

  const accept = (id) => { asks.delete(id); fresh = false; net()?.acceptParty(id); };

  // @sec: the link
  /* call inside a tap: a phone opens its share sheet only then, and may drop this page behind it, so the crew is kept first. Resolves to what to tell the player, '' when they thought better of it */
  async function share() {
    const old = code, c = old || newCrew(), url = crewLink(go.base(), c), nav = win.navigator, touch = !!win.matchMedia?.('(pointer: coarse)').matches; if (!old) { keep(c); net()?.joinParty(c); }
    try { if (touch && nav.share) { await nav.share({ title: 'Death Fog', text: `Skate ${go.place || 'San Francisco'} with me`, url }); return 'Link sent'; } await nav.clipboard.writeText(url); return 'Link copied. Send it to a friend.'; }
    catch (e) { if (e && e.name === 'AbortError') { if (!old && code === c && !who().size) { keep(null); net()?.joinParty(null); } return ''; } win.prompt?.('Send this link to a friend', url); return 'Send the link to a friend'; }
  }

  /// The crew, from Pause. back() puts up what was there before.
  function show(back, note = '') {
    open = { back, note }; const list = [...who().keys()], full = list.length >= PARTY_MAX - 1, off = code && !net();
    const cards = list.map((id) => { const d = distance(id); return { id, name: nameOf(id), blurb: d === null ? (net().onMap(id) ? 'Looking at the map' : 'Not on the street yet') : `${farWords(d)} away`, note: d === null ? '' : 'Teleport', ...(d !== null && called().has(id) ? { blurb: `Wants you to come, ${farWords(d)} away` } : {}) }; }), on = going(), wants = [...standing()].map(([id, a]) => ({ id, name: a.name, blurb: 'Wants to ride with you', note: 'Join' }));
    const words = off ? 'You are not online. Go online to ride with your crew.' : list.length ? 'Pick a friend to teleport to them.' : code ? 'Nobody else is here yet. A friend who opens your link lands next to you.' : 'Send a friend a link. They land next to you, on the same street.';
    const ev = event();
    menu.showPanel({ head: 'Friends', online: true, tag: note || [last(), words].filter(Boolean).join(' '), sections: [...(ev ? [{ kind: 'event', cards: [{ id: 'event', name: ev.name, blurb: ev.words, note: ev.note }] }] : []), ...(on ? [{ kind: 'trip', cards: [{ id: on.to, name: on.place, blurb: `${on.name} went there`, note: 'Join' }] }] : []), ...(wants.length ? [{ kind: 'ask', cards: wants }] : []), ...(list.length ? [{ kind: 'mate', cards }] : [])],
      buttons: [...(off ? [{ id: 'online', label: 'Go online', primary: true }] : []), ...(full ? [] : [{ id: 'link', label: 'Invite a friend', primary: !off }]), ...(go.travel && code && net() ? [{ id: 'level', label: 'Change level' }] : []), ...(code ? [{ id: 'leave', label: 'Leave the crew' }] : []), { id: 'back', label: 'Back' }],
      onBack: () => { open = null; back(); }, onPick: (kind, id) => { if (kind === 'event') { ev.act(); open = null; back(); } else if (kind === 'trip') { open = null; menu.hide(); leave(id, true); } else if (kind === 'ask') accept(+id); else if (there(+id)) { open = null; menu.hide(); goTo(+id); } },
      onButton(id) {
        if (id === 'back') { open = null; back(); } else if (id === 'online') go.online(); else if (id === 'level') pickLevel(() => show(back)); else if (id === 'leave') { keep(null); trip = null; fresh = false; known.clear(); late.clear(); net()?.joinParty(null); show(back, 'You left the crew.'); }
        else share().then((said) => { if (!said || !open) return; show(back, said); if (!net()) go.online(); });
      } });
  }
  /* what is on the screen, brought up to date */
  const redraw = () => { if (open && go.paused()) show(open.back); };

  return {
    get size() { return who().size; }, get code() { return code; }, show, goTo, share, teleport, get level() { return level(); },
    /// What the button for it under Pause says, '' while there is nobody to teleport to.
    get teleportLabel() { const ids = reachable(); return ids.length > 1 ? 'Teleport to a friend' : ids.length ? `Teleport to ${nameOf(ids[0])}` : ''; },
    /// What the button under Pause says.
    get label() { const ev = event(); if (ev && ev.note === 'Join') return `Join: ${ev.name}`; const a = standing().values().next().value; return a ? `Join ${a.name}` : going() ? `Go to ${trip.place}` : who().size ? `Crew: ${who().size + 1}` : 'Friends'; },
    /// Is this drawn player (its drawing id) in the crew?
    has: (drawn) => who().has(drawn - PEER_ID),
    /// The connection is there: say which crew we belong to.
    connected() { near = null; renew(); if (code) net().joinParty(code); if (fresh && !until) until = clock + AT_ONCE; redraw(); },
    /// News of the crew from the relay.
    news(what, m) {
      renew(); if (what === 'travel') { heardOf(m); return; } if (what === 'regroup') { if (m.id !== net().player) { calls.set(m.id, { at: now(), free: 0, shown: false }); redraw(); } else { calling = 0; calledAt = now(); hud.toast(who().size > 1 ? 'Called your crew' : `Called ${nameOf([...who().keys()][0])}`, 'good'); } return; }
      if (what === 'party_ask') { asks.set(m.id, { name: m.name || 'A skater', at: now(), shown: false }); redraw(); return; }
      const mine = net().party.code;
      if (m.why === 'full') { hud.toast(`That crew is full. ${PARTY_MAX} can ride together.`, 'bad'); fresh = false; } else if (m.why === 'gone') hud.toast('That invitation is over');
      if (mine !== code) { keep(mine); trip = null; }
      for (const id of m.left) { late.delete(id); if (net().names.has(id)) { known.delete(id); hud.toast(`${nameOf(id)} left your crew`); } } // not in names: their line dropped, which was said already, and they may be back
      const came = m.came.filter((id) => !known.has(id)); for (const id of came) { known.add(id); late.add(id); if (trip?.name === nameOf(id)) trip = null; } // back from there
      if (came.length) hud.toast(came.length > 1 ? `${came.length} friends are in your crew` : `${nameOf(came[0])} is in your crew`, 'good');
      else if (code && !who().size && fresh && !told) { told = true; hud.toast('Nobody else from your crew is online here yet'); }
      redraw();
    },
    /// Friends and where they are, for the names on the screen: [{ id, name, p, map }], those with a place only. map: they look at the map, and p is where they left the street.
    get mates() { const out = []; for (const id of who().keys()) { const p = net().where(id); if (p) out.push({ id, name: nameOf(id), p, map: net().onMap(id) }); } return out; },
    /// For the map (city/guide.js): the place to land next to a friend, or null; someone who calls and has not been answered, { id, name }, or null; and that this was seen.
    spot(id) { const q = spot(id); if (q) { late.delete(id); calls.delete(id); } return q; },
    get caller() { for (const [id, c] of called()) if (!c.shown && there(id)) return { id, name: nameOf(id) }; return null; }, heard(id) { calls.delete(id); },
    /// Call everyone to where the player is. canCall: connected, and not just done.
    regroup() { calling = now(); net()?.regroup(); }, get canCall() { return !!net()?.up && !calling && now() - calledAt > QUIET; },
    /// Someone nearby who can be asked: { id, name }, or null.
    get near() { return near; },
    ask() {
      if (!near) return; const { id, name } = near, n = net(); near = null; nearFor = 0; if (!n) return; if (standing().has(id)) { accept(id); return; } asked.set(id, clock); // they asked first: that is a yes
      if (!code) { keep(newCrew()); n.joinParty(code); } n.askParty(id); hud.toast(`Asked ${name}`, 'good');
    },
    /// Once a frame while playing. s = the player's body, peers = the players as they are drawn.
    frame(s, peers, dt) {
      clock += dt; me = s; open = null; if (calling && now() - calling > SENT) { calling = 0; hud.toast('Your call did not go out. Try again', 'bad'); } if (fresh && !net() && !dialled) { dialled = true; go.online(true); }
      const first = [...who().keys()].find((id) => id < net().player && there(id)); // whoever was here first: two who open the same link at once must not swap places
      if (fresh && until && clock < until) { if (first !== undefined && go.ready()) { fresh = false; keepCrew(storage, code); goTo(first); } } // whoever can't be moved just now waits
      else if (!menu.passing) {
        const a = [...standing()].find(([, q]) => !q.shown), id = [...late].find((i) => who().has(i) && there(i)), c = go.ready() ? [...called()].find(([i, q]) => (q.free ||= now()) && !q.shown && there(i)) : null; // who is in a run or on the bus hears of a call afterwards
        if (a) { a[1].shown = true; menu.showNotice(a[1].name, 'wants to ride with you', 'Join', () => accept(a[0])); }
        else if (going() && !trip.shown && go.ready()) { const t = trip; t.shown = true; menu.showNotice(t.place, `${t.name} went there`, 'Join', () => leave(t.to, true), 20000, () => { t.shown = false; }); }
        else if (c) { c[1].shown = true; const i = c[0]; if (distance(i) > CLOSE) menu.showNotice(`${nameOf(i)} calls you`, `${farWords(distance(i))} away`, 'Join', () => goTo(i), 12000, () => { c[1].shown = false; }); else calls.delete(i); }
        else if (id !== undefined) { late.delete(id); const d = distance(id); if (fresh) { fresh = false; keepCrew(storage, code); } if (d > CLOSE) menu.showNotice(nameOf(id), `is in your crew, ${farWords(d)} away`, 'Teleport', () => goTo(id)); }
      }
      let best = null, bd = NEAR; if (who().size < PARTY_MAX - 1) for (const p of peers) { const id = p.id - PEER_ID, d = Math.hypot(p.x - s.x, p.z - s.z); if (d < bd && p.kind === 'skater' && p.name && !who().has(id) && !(clock - asked.get(id) < AGAIN)) { bd = d; best = { id, name: p.name }; } }
      nearFor = best ? nearFor + dt : 0; near = best && nearFor > SETTLE ? best : null;
    },
  };
}
