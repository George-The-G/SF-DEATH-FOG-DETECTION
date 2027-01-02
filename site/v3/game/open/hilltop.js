/* The top of a level: what the next runs are like, chosen where one drops in and kept until it is changed there again. How many cars come up the hill, how many people are on it,
   and whatever else belongs there (sections, from open/street.js: the events). One plain object, { traffic, crowd }, holds the choice, so that a host can give a crew the same one.
   The cars are traffic/climb.js, the people npc/crowd.js; both take a new number while they run, out of the player's sight. */
import { MOST } from '../traffic/climb.js';
import { FULL } from '../npc/crowd.js';

const KEY = 'deathfog.hilltop';
export const FIRST = Object.freeze({ traffic: 0, crowd: 'medium', company: 'none' }); // until something is chosen: an empty road, and less than half of the people there used to be
export const CROWDS = [['none', 'None', 'Just you'], ['light', 'Light', 'A few, now and then'], ['medium', 'Medium', 'A group every few turns'], ['large', 'Large', 'Somebody round most turns'], ['event', 'Skate event', 'Everyone came']];

export const COMPANY = [['none', 'Nobody', 'Just you'], ['rider', 'A good rider', 'Comes down with you']]; // partner/index.js

/** Any object as a choice that can be used: from storage, or from a host. */
export function hilltopOf(o) {
  const t = Number(o?.traffic); return { traffic: Number.isFinite(t) ? Math.min(MOST, Math.max(0, Math.round(t))) : FIRST.traffic, crowd: Object.hasOwn(FULL, o?.crowd ?? '') ? o.crowd : FIRST.crowd, company: COMPANY.some((c) => c[0] === o?.company) ? o.company : FIRST.company };
}
/** The number on the slider in words. */
export function trafficWords(n) { if (!n) return 'Off'; const s = 300 / n; return `${n} ${n === 1 ? 'car' : 'cars'} in 5 minutes, about one every ${s >= 90 ? `${Math.round(s / 60)} minutes` : s < 10 ? `${Math.round(s)} seconds` : `${Math.round(s / 5) * 5} seconds`}`; }

/** go = { parts() -> the running city's parts or null, at() -> { x, z } of the player, hold(), resume(), changed() after the city was changed,
    company() -> can somebody come down with the player here (partner/index.js); shared() -> null, or online { id of the session, alone, cars(n) for everybody, on: the road they are on, if it is not the one you are on }: the crowd is always one's own, the traffic is everybody's }.
    outlook (outlook.js) or null: the weather and the hour, chosen in the same panel. */
export function createHilltop({ storage = null, menu, go, outlook = null }) {
  let sent = null, slid = false, value; try { value = hilltopOf(JSON.parse(storage?.getItem(KEY))); } catch { value = hilltopOf(null); }
  /** The city as chosen. A city that is so already stays as it is. */
  function apply(at = go.at()) {
    const p = go.parts(); if (!p) return; const o = go.shared?.() || null; if (o && (slid || (sent !== o.id && o.alone))) o.cars(value.traffic); sent = o && o.id; slid = false; // whoever is there first brings their own; after that it changes only when somebody moves the slider
    const cars = !o && p.traffic.set && p.traffic.per5 !== value.traffic, people = p.crowd && p.crowd.full !== value.crowd;
    if (cars) p.traffic.set(value.traffic, at); if (people) p.crowd.set(value.crowd); if (cars || people) go.changed();
  }
  const closed = () => !!go.parts()?.traffic.closed; // a road closed to traffic: none is offered, and the choice made elsewhere is kept
  const api = {
    get value() { return { ...value }; }, apply, /** cars on the road now: everybody's when online */ get cars() { if (closed()) return 0; const p = go.shared?.() && !slid ? go.parts() : null; return p && p.traffic.set ? p.traffic.per5 : value.traffic; },
    /// Take another choice, whole or in part.
    set(o) { value = hilltopOf({ ...value, ...o }); try { storage?.setItem(KEY, JSON.stringify(value)); } catch { /* blocked: kept for this visit */ } },
    /// In a few words, for the button that opens the panel.
    get label() { const n = api.cars; return `${closed() ? 'Road closed to traffic' : n ? `${n} cars` : 'No traffic'} · ${value.crowd === 'none' ? 'No' : CROWDS.find((c) => c[0] === value.crowd)[1]}${value.crowd === 'event' ? '' : ' crowd'}${outlook?.words ? ` · ${outlook.words}` : ''}`; },
    /// The panel. sections: shown first, as in menu.showPanel; onPick(kind, id) comes once the panel is closed and the game goes on, with the choice in place. focus: selector of where a controller begins, left out: at Drop in.
    open({ head, sections = [], onPick = () => {}, focus: begin = '' }) {
      const done = () => { menu.hide(); go.resume(); apply(); };
      const show = (focus) => menu.showPanel({ head, buttons: [{ id: 'go', label: 'Drop in', primary: true }], onButton: done, onBack: done,
        sections: [...sections, ...(closed() ? [] : [{ title: go.shared?.() ? `Uphill traffic${go.shared().on ? ` on ${go.shared().on}` : ''}, for everyone here` : 'Uphill traffic', slide: { id: 'traffic', lo: 'Off', hi: String(MOST), min: 0, max: MOST, step: 5, value: api.cars, words: trafficWords } }]), { title: 'Crowd', kind: 'hilltop-crowd', sel: value.crowd, cards: CROWDS.map(([id, name, blurb]) => ({ id, name, blurb })) }, ...(go.company?.() ? [{ title: 'Skate with', kind: 'hilltop-company', sel: value.company, cards: COMPANY.map(([id, name, blurb]) => ({ id, name, blurb })) }] : []), ...(outlook ? outlook.sections(!!go.shared?.()) : [])],
        onSlide: (_, v) => { slid = true; api.set({ traffic: v }); },
        onPick: (kind, id) => { if (kind === 'hilltop-crowd') { api.set({ crowd: id }); show(`[data-pick="${kind}"][data-id="${id}"]`); } else if (kind === 'hilltop-company') { api.set({ company: id }); show(`[data-pick="${kind}"][data-id="${id}"]`); } else if (outlook?.picked(kind, id)) show(`[data-pick="${kind}"][data-id="${id}"]`); else { done(); onPick(kind, id); } } }, focus);
      go.hold(); show(begin);
    },
  };
  return api;
}
