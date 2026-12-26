/* Riding with friends: the crew you are in online, the link that brings a friend into it, asking someone you meet, and "Go to".
   Who is in a crew is the relay's to say (server/relay/room.mjs, `party`); this file is what the player sees of it.
   go = { net() -> the online connection or null, online() turns Online on, ready() -> the player can be moved, to(spot) puts them there, resume(), base() -> this page's address } */
import { PARTY_MAX } from '../net/protocol.js';
import { readCrew, keepCrew, newCrew, crewLink } from '../net/invite.js';
import { besideOf } from '../world/beside.js';
import { PEER_ID } from '../net/client.js';

const NEAR = 22, SETTLE = 1, AGAIN = 45;      // someone this near (m), for this long (s), can be asked; the same person again after (s)
const CLOSE = 60, AT_ONCE = 20;                           // after joining by a link you are taken to your friend by yourself within this many seconds; later you are asked, unless they are CLOSE (m)
export const farWords = (m) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

export function createCrew({ win = window, menu, hud, world, go, storage = () => win.sessionStorage }) {
  /* fresh: a friend's link brought the player here, and they have not been taken to them yet */
  let { code, fresh } = readCrew(storage), since = 0, clock = 0, near = null, nearFor = 0, me = { x: 0, z: 0 }, due = null, told = false, city = null; const asked = new Map(), known = new Set(); // known: friends we have already been told of
  const net = () => go.net(), who = () => net()?.party.who || new Map(), nameOf = (id) => net()?.names.get(id) || 'Your friend';
  const keep = (c) => { code = c; keepCrew(storage, c); };
  /* another session of the relay counts its players from 1 again */
  const renew = () => { const s = net()?.session?.seed; if (s !== city) { city = s; known.clear(); asked.clear(); due = null; } };
  const distance = (id) => { const p = net()?.where(id); return p ? Math.hypot(p.x - me.x, p.z - me.z) : null; };

  /// Next to a friend: a little uphill of them, rolling down to them.
  function goTo(id) { const at = net()?.where(id); if (!at) { hud.toast('No sign of them on the street yet'); return false; } go.to(besideOf(world, at)); hud.toast(`${nameOf(id)} is just ahead`, 'good'); return true; }
  const offerGo = (id, words) => menu.showNotice(nameOf(id), words, 'Go to', () => goTo(id));

  // @sec: the link
  /* call inside a tap: a phone opens its share sheet only then. Resolves to what to tell the player, '' when they thought better of it */
  async function share() {
    const c = code || newCrew(), url = crewLink(go.base(), c), nav = win.navigator, touch = !!win.matchMedia?.('(pointer: coarse)').matches; let said = '';
    try { if (touch && nav.share) { await nav.share({ title: 'Death Fog', text: 'Skate San Francisco with me', url }); said = 'Link sent'; } else { await nav.clipboard.writeText(url); said = 'Link copied. Send it to a friend.'; } }
    catch (e) { if (e && e.name === 'AbortError') return ''; win.prompt?.('Send this link to a friend', url); said = 'Send the link to a friend'; }
    if (code !== c) { keep(c); net()?.joinParty(c); } return said;
  }

  /// The crew, from Pause. back() puts up what was there before.
  function show(back, note = '') {
    const list = [...who().keys()], full = list.length >= PARTY_MAX - 1;
    const cards = list.map((id) => { const d = distance(id); return { id, name: nameOf(id), blurb: d === null ? 'Not on the street yet' : `${farWords(d)} away`, note: d === null ? '' : 'Go to' }; });
    menu.showPanel({ head: 'Your crew', tag: note || (list.length ? 'Pick a friend to go to them.' : code ? 'Nobody else is here yet. A friend who opens your link lands next to you.' : 'Send a friend a link. They land next to you, on the same street.'),
      sections: list.length ? [{ kind: 'mate', cards }] : [], buttons: [...(full ? [] : [{ id: 'link', label: 'Invite a friend', primary: true }]), ...(code ? [{ id: 'leave', label: 'Leave the crew' }] : []), { id: 'back', label: 'Back' }],
      onBack: back, onPick: (_, id) => { if (net()?.where(+id)) { menu.hide(); goTo(+id); } },
      onButton(id) {
        if (id === 'back') back(); else if (id === 'leave') { keep(null); fresh = false; known.clear(); net()?.joinParty(null); show(back, 'You left the crew.'); }
        else share().then((said) => { if (!said) return; show(back, said); if (!net()) go.online(); });
      } });
  }

  // @sec: news from the relay
  function came(ids) {
    ids = ids.filter((i) => !known.has(i)); if (!ids.length) return; ids.forEach((i) => known.add(i));
    const id = ids.find((i) => net().where(i)) ?? ids[0], d = distance(id); hud.toast(ids.length > 1 ? `${ids.length} friends are in your crew` : `${nameOf(id)} is in your crew`, 'good');
    if (fresh && clock < since) due = id; else if (d !== null && d > CLOSE) offerGo(id, `is in your crew, ${farWords(d)} away`);
  }
  return {
    get size() { return who().size; }, get code() { return code; }, show, goTo, share,
    /// Is this drawn player (its drawing id) in the crew?
    has: (drawn) => who().has(drawn - PEER_ID),
    /// The connection is there: say which crew we belong to.
    connected() { near = null; renew(); if (code) { net().joinParty(code); since = clock + AT_ONCE; told = false; } },
    news(what, m) {
      renew();
      if (what === 'party_ask') { menu.showNotice(m.name || 'A skater', 'wants to ride with you', 'Join', () => { net()?.acceptParty(m.id); }); return; }
      const now = net().party.code;
      if (m.why === 'full') { hud.toast(`That crew is full. ${PARTY_MAX} can ride together.`, 'bad'); fresh = false; } else if (m.why === 'gone') hud.toast('That invitation is over');
      if (now !== code) keep(now);
      for (const id of m.left) if (net().names.has(id)) hud.toast(`${nameOf(id)} left your crew`);
      if (m.came.length) came(m.came); else if (code && !who().size && fresh && !told) { told = true; hud.toast('You are in the crew. Your friend is not online right now.'); }
    },
    /// Someone nearby who can be asked: { id, name }, or null.
    get near() { return near; },
    ask() {
      if (!near) return; const { id, name } = near, n = net(); near = null; nearFor = 0; if (!n) return; asked.set(id, clock);
      if (!code) { keep(newCrew()); n.joinParty(code); } n.askParty(id); hud.toast(`Asked ${name}`, 'good');
    },
    /// Once a frame while playing. s = the player's body, peers = the players as they are drawn.
    frame(s, peers, dt) {
      clock += dt; me = s; if (due !== null && go.ready()) { const id = due; if (!who().has(id)) due = null; else if (net().where(id)) { due = null; goTo(id); fresh = false; since = 0; keepCrew(storage, code); } }
      let best = null, bd = NEAR; if (who().size < PARTY_MAX - 1) for (const p of peers) { const id = p.id - PEER_ID, d = Math.hypot(p.x - s.x, p.z - s.z); if (d < bd && p.kind === 'skater' && p.name && !who().has(id) && !(clock - asked.get(id) < AGAIN)) { bd = d; best = { id, name: p.name }; } }
      nearFor = best ? nearFor + dt : 0; near = best && nearFor > SETTLE ? best : null;
    },
  };
}
