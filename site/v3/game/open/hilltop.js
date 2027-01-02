/* The top of a run, in San Francisco and on every level: one panel (George, 2027-01-02). What one can ride from here, where from and where to (sections, from open/street.js), and behind one line what it is like there: how many cars come up the hill, how many people are on it, the weather and the hour.
   Chosen where one drops in and kept until it is changed there again. One plain object, { traffic, crowd }, holds the choice, so that a host can give a crew the same one.
   The cars are traffic/climb.js, the people npc/crowd.js; both take a new number while they run, out of the player's sight. */
import { MOST } from '../traffic/climb.js';
import { FULL } from '../npc/crowd.js';

const KEY = 'deathfog.hilltop';
export const FIRST = Object.freeze({ traffic: 0, crowd: 'medium', company: 'none' }); // until something is chosen: an empty road, and less than half of the people there used to be
export const CROWDS = [['none', 'None', 'Just you'], ['light', 'Light', 'A few, now and then'], ['medium', 'Medium', 'A group every few turns'], ['large', 'Large', 'Somebody round most turns'], ['event', 'Skate event', 'Everyone came']];

/* the streets of the city are full until one wants them quieter */
export const CITY_CROWDS = CROWDS.map((c) => (c[0] === 'event' ? ['event', 'Full', 'As many as the city has'] : c[0] === 'light' ? ['light', 'Light', 'A few on the street'] : c[0] === 'medium' ? ['medium', 'Medium', 'Some on every street'] : c[0] === 'large' ? ['large', 'Large', 'Groups at many corners'] : c));

export const COMPANY = [['none', 'Nobody', 'Just you'], ['rider', 'A good rider', 'Comes down with you']]; // partner/index.js

/** Any object as a choice that can be used: from storage, or from a host. */
export function hilltopOf(o) {
  const t = Number(o?.traffic); return { traffic: Number.isFinite(t) ? Math.min(MOST, Math.max(0, Math.round(t))) : FIRST.traffic, crowd: Object.hasOwn(FULL, o?.crowd ?? '') ? o.crowd : FIRST.crowd, company: COMPANY.some((c) => c[0] === o?.company) ? o.company : FIRST.company };
}
/** The number on the slider in words. */
export function trafficWords(n) { if (!n) return 'Off'; const s = 300 / n; return `${n} ${n === 1 ? 'car' : 'cars'} in 5 minutes, about one every ${s >= 90 ? `${Math.round(s / 60)} minutes` : s < 10 ? `${Math.round(s)} seconds` : `${Math.round(s / 5) * 5} seconds`}`; }

/** go = { parts() -> the running city's parts or null, at() -> { x, z } of the player, hold(), resume(), changed() after the city was changed,
    company() -> can somebody come down with the player here (partner/index.js); shared() -> null, or online { id of the session, alone, cars(n) for everybody }: the crowd is always one's own, the traffic is everybody's }.
    outlook (outlook.js) or null: the weather and the hour, chosen in the same panel. city: San Francisco, which keeps a choice of its own, full until it is changed; its cars are the city's own and always real weather. */
export function createHilltop({ storage = null, menu, go, outlook = null, city = false }) {
  const key = city ? `${KEY}.city` : KEY, crowds = city ? CITY_CROWDS : CROWDS;
  let sent = null, slid = false, value, kept = null; try { kept = JSON.parse(storage?.getItem(key)); } catch { /* none */ } value = hilltopOf(kept || (city ? { crowd: 'event' } : null));
  /** The city as chosen. A city that is so already stays as it is. */
  function apply(at = go.at()) {
    const p = go.parts(); if (!p) return; const o = go.shared?.() || null; if (o && (slid || (sent !== o.id && o.alone))) o.cars(value.traffic); sent = o && o.id; slid = false; // whoever is there first brings their own; after that it changes only when somebody moves the slider
    const cars = !o && p.traffic.set && p.traffic.per5 !== value.traffic, people = p.crowd && p.crowd.full !== value.crowd;
    if (cars) p.traffic.set(value.traffic, at); if (people) p.crowd.set(value.crowd); if (cars || people) go.changed();
  }
  const closed = () => city || !!go.parts()?.traffic.closed; // a road closed to traffic: none is offered, and the choice made elsewhere is kept
  const api = {
    get value() { return { ...value }; }, apply, /** cars on the road now: everybody's when online */ get cars() { if (closed()) return 0; const p = go.shared?.() && !slid ? go.parts() : null; return p && p.traffic.set ? p.traffic.per5 : value.traffic; },
    /// Take another choice, whole or in part.
    set(o) { value = hilltopOf({ ...value, ...o }); try { storage?.setItem(key, JSON.stringify(value)); } catch { /* blocked: kept for this visit */ } },
    /// In a few words, for the button that opens the panel, and for the line in it.
    get label() { const n = api.cars, name = crowds.find((c) => c[0] === value.crowd)[1]; return [city ? '' : closed() ? 'Road closed to traffic' : n ? `${n} cars` : 'No traffic', value.crowd === 'none' ? 'No crowd' : value.crowd === 'event' && !city ? name : `${name} crowd`, outlook?.words].filter(Boolean).join(' · '); },
    /// The panel. before: a small line over the heading, tag: one under it; sections: shown first, as in menu.showPanel; plain: nothing to set here, only a way back; key: where it is, so that what is unfolded stays so; onPick(kind, id) comes once the panel is closed and the game goes on, with the choice in place. focus: selector of where a controller begins, left out: at Drop in.
    open({ key: at = '', before = '', head, tag = '', sections = [], plain = false, onPick = () => {}, focus: begin = '' }) {
      const done = () => { menu.hide(); go.resume(); apply(); }, again = (kind, id) => show(`[data-pick="${kind}"][data-id="${id}"]`);
      const show = (focus) => {
        const own = go.shared?.() ? ', just for you' : '', fold = { id: 'like', label: 'Conditions', value: api.label }, pickOf = (all) => all.map(([id, name, blurb]) => ({ id, name, blurb }));
        const like = plain ? [] : [...(closed() ? [] : [{ title: go.shared?.() ? 'Uphill traffic, for everyone here' : 'Uphill traffic', slide: { id: 'traffic', lo: 'Off', hi: String(MOST), min: 0, max: MOST, step: 5, value: api.cars, words: trafficWords } }]), { title: `Crowd${own}`, kind: 'hilltop-crowd', choice: true, sel: value.crowd, cards: pickOf(crowds) },
          ...(go.company?.() ? [{ title: 'Skate with', kind: 'hilltop-company', choice: true, sel: value.company, cards: pickOf(COMPANY) }] : []), ...(outlook ? outlook.sections(!!own) : [])].map((q) => ({ ...q, fold }));
        menu.showPanel({ key: at || head, before, head, tag, sections: [...sections, ...like], buttons: plain ? [{ id: 'back', label: 'Back' }] : [{ id: 'go', label: 'Drop in', primary: true }], onButton: done, onBack: done,
          onSlide: (_, v) => { slid = true; api.set({ traffic: v }); },
          onPick: (kind, id) => { if (kind === 'hilltop-crowd') { api.set({ crowd: id }); again(kind, id); } else if (kind === 'hilltop-company') { api.set({ company: id }); again(kind, id); } else if (outlook?.picked(kind, id)) again(kind, id); else { done(); onPick(kind, id); } } }, focus);
      };
      go.hold(); show(begin);
    },
  };
  return api;
}
