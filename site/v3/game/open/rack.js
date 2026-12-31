/* The clothes editor: everything an outfit is made of, one garment at a time, tied to the figure beside it. Point at a part of him and its settings open; touch a setting and that part lights up and the picture goes there.
   Used by the skater page (wardrobe.js) and by the clothes playground. The rows are those of gear.js, the outfits those of outfits.js.
     rack = createRack({ get, choose, stars, F, storage, redraw })   get(key), choose(key, v) -> false when refused; redraw(focus): put rack.html() on the page again
     rack.html(); rack.click(button), rack.input(element, final), rack.key(event) -> true when it was meant for it; rack.over(element) on pointer moves
     rack.tap(spot), rack.hover(spot): what entities.hit() found, or null; every picture: rack.frame(dt) -> { names, amount } for entities.glow; rack.aim: { joints, tall, lift } what to look at, or null for all of him
   CSS: .df-rack in ui/game.css. */
import { TABS, shownAs } from './gear.js';
import { READY, createCloset, codeOf, fromCode, lookOf, putOn, same, shuffled } from './outfits.js';
import { effectOf } from './effects.js';
import { J } from '../render/rig.js';

const ROWS = Object.fromEntries(TABS[0].rows.map((r) => [r.key, r]));
const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${d.split('|').map((p) => `<path d="${p}"/>`).join('')}</svg>`;
/* the garments, and under which heading each row stands there: [heading, [row, its name there]...] */
export const PARTS = [
  { id: 'outfit', name: 'Outfits', icon: icon('M12 9V7.5a2 2 0 1 0-2-2|M12 9 3 16.5h18Z'), rows: [] },
  { id: 'top', name: 'Top', icon: icon('M8.5 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5.5-3a3.5 3.5 0 0 1-7 0Z'), rows: [['', ['top', 'Kind'], ['jacket', 'Colour']], ['Shape', ['fit', 'Fit'], ['neck', 'Neckline'], ['sleeves', 'Sleeve length'], ['toplen', 'Length']], ['Edges', ['cuffs', 'Cuffs'], ['hem', 'Bottom edge']]] },
  { id: 'bottoms', name: 'Bottoms', icon: icon('M7 3h10l1.5 18h-5L12 10l-1.5 11h-5Z|M7 6.5h10'), rows: [['', ['legs', 'Kind'], ['pants', 'Colour']], ['Shape', ['legfit', 'Fit'], ['rise', 'Waistline'], ['leglen', 'Leg length'], ['shape', 'Leg shape']], ['Edges', ['ankles', 'Leg ends']]] },
  { id: 'head', name: 'Head', icon: icon('M4 14a8 8 0 0 1 16 0v2H4Z|M12 6v10'), rows: [['', ['helmet', 'Helmet'], ['hat', 'Helmet colour'], ['hair', 'Hair'], ['glasses', 'Glasses'], ['skin', 'Skin']]] },
  { id: 'gear', name: 'Shoes, pads', icon: icon('M3 7v10h18v-2.5c-5 0-7-3-9-7.5H8.5Z|M3 14h9'), rows: [['', ['shoes', 'Shoes'], ['gloves', 'Slide gloves'], ['pads', 'Knee pads']]] },
];
const partOf = (key) => PARTS.find((p) => p.rows.some(([, ...l]) => l.some((r) => r[0] === key)));
/* what lights up for a row (SPOTS in render/garments.js), and where the picture goes: the middle of these joints, so many metres of him high, moved up by lift */
const TOP = ['body', 'neck', 'hem', 'sleeves', 'cuffs'], LEGS = ['seat', 'rise', 'legs', 'ankles'], ARMS = [J.SHN, J.SHT, J.HANDN, J.HANDT], KNEES = [J.KNEEN, J.KNEET], FEET = [J.ANKN, J.ANKT];
const at = (joints, tall, lift = 0) => ({ joints, tall, lift }), UPPER = at([J.CHEST, J.HIPS], 1.35, 0.02), LOWER = at([J.HIPS, ...FEET], 1.45, 0.1);
const SHOW = {
  top: [TOP, UPPER], jacket: [TOP, UPPER], fit: [TOP, UPPER], neck: [['neck'], at([J.CHEST, J.HEAD], 0.85, -0.03)], sleeves: [['sleeves', 'cuffs'], at(ARMS, 1.25)], toplen: [['hem'], at([J.HIPS], 1.25, 0.08)], cuffs: [['cuffs'], at([J.HANDN, J.HANDT], 1.15)], hem: [['hem'], at([J.HIPS], 0.95, 0.02)],
  legs: [LEGS, LOWER], pants: [LEGS, LOWER], legfit: [LEGS, LOWER], rise: [['rise'], at([J.HIPS], 0.95, 0.08)], leglen: [['ankles'], at(KNEES, 1.25, -0.05)], shape: [['legs', 'ankles'], at(KNEES, 1.25, -0.05)], ankles: [['ankles'], at(FEET, 0.8, 0.1)],
  helmet: [[], at([J.HEAD], 0.8)], hat: [[], at([J.HEAD], 0.8)], hair: [[], at([J.HEAD], 0.8)], glasses: [[], at([J.HEAD], 0.8)], skin: [[], at([J.HEAD], 0.8)], shoes: [[], at(FEET, 0.8, 0.05)], gloves: [[], at([J.HANDN, J.HANDT], 1.15)], pads: [[], at(KNEES, 0.95)],
  fabric: [[...TOP, ...LEGS], null],
};
/* a part of him that was pointed at: the row it opens, and its name */
const FOUND = { body: 'top', neck: 'neck', hem: 'toplen', sleeves: 'sleeves', cuffs: 'cuffs', seat: 'legs', rise: 'rise', legs: 'shape', ankles: 'leglen', head: 'helmet', hands: 'gloves', feet: 'shoes' }, CALLED = { body: 'Top', neck: 'Neckline', hem: 'Bottom edge', sleeves: 'Sleeves', cuffs: 'Cuffs', seat: 'Bottoms', rise: 'Waistline', legs: 'Legs', ankles: 'Leg ends', head: 'Head', hands: 'Gloves', feet: 'Shoes' };
const css = (c) => `#${c.toString(16).padStart(6, '0')}`, esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), hexOf = (key, id) => ROWS[key].list.find((c) => c[0] === id)?.[2] ?? 0;

export function createRack({ get, choose, stars = () => 99, F = { cloth: true }, storage = null, redraw = () => {}, clip = globalThis.navigator?.clipboard }) {
  const closet = createCloset(storage), gear = () => new Proxy({}, { get: (_, k) => get(k) }); let part = 'outfit', row = null, say = '', asking = '', flash = 0, over = null, pointed = null, lit = [];
  const shown = (r) => (!r.only || F?.[r.only]) && (!r.when || r.when(gear())), light = (key) => { row = key; lit = SHOW[key]?.[0] || []; flash = 1; };
  // @sec: what stands on the page
  const pick = (r) => `<div class="df-ward-picks" role="group" aria-label="${r.name}">${r.list.filter((q) => !q[3] || F?.[q[3]]).map(([id, name]) => `<button type="button" data-key="${r.key}" data-v="${id}" aria-pressed="${shownAs(gear(), r) === id}">${name}</button>`).join('')}</div>`;
  const colours = (r) => { const have = stars(); return `<div class="df-ward-colours" role="group" aria-label="${r.name}">${r.list.map(([id, name, c, need = 0]) => { const no = need > have; return `<button type="button" data-key="${r.key}" data-v="${id}" aria-pressed="${get(r.key) === id}" aria-label="${name}${no ? `, needs ${need} stars` : ''}" title="${name}"${no ? ' disabled' : ''}><i class="${c === null ? 'none' : ''}"${c === null ? '' : ` style="background:${css(c)}"`}></i>${no ? `<small>★${need}</small>` : ''}</button>`; }).join('')}</div>`; };
  const range = (r) => `<div class="df-wheels"><small>${r.ends[0]}</small><input type="range" data-key="${r.key}" min="0" max="100" step="5" value="${Math.round(shownAs(gear(), r) * 100)}" aria-label="${r.name}, from ${r.ends[0].toLowerCase()} to ${r.ends[1].toLowerCase()}"><small>${r.ends[1]}</small></div>`;
  const does = (r) => { const t = F?.sim2 && effectOf(`gear.${r.key}`); return t && !/stays the same/.test(t) ? `<p class="does">${t}</p>` : ''; };
  const one = (r, name) => `<div class="df-ward-row ${r.kind}${row === r.key ? ' at' : ''}" data-row="${r.key}"><h3>${name}${r.usual ? `<button type="button" class="df-rack-cut" data-cut="${r.key}"${get(r.key) === null ? ' hidden' : ''}>As cut</button>` : ''}</h3>${r.kind === 'range' ? range(r) : r.kind === 'color' ? colours(r) : pick(r)}${r.say ? `<p>${r.say(gear())}</p>` : ''}${does(r)}</div>`;
  const group = ([head, ...list]) => { const l = list.filter(([k]) => shown(ROWS[k])); return l.length ? `<section class="df-rack-group">${head ? `<h4>${head}</h4>` : ''}${l.map(([k, name]) => one(ROWS[k], name)).join('')}</section>` : ''; };
  const swatch = (l) => `<i style="background:linear-gradient(${css(hexOf('jacket', l.jacket || 'orange'))} 50%, ${css(hexOf('pants', l.pants || 'blue'))} 50%)"></i>`;
  const card = (name, look, id, mine) => `<div class="df-rack-card${mine ? ' mine' : ''}"><button type="button" data-wear="${id}" aria-pressed="${same(look, now())}">${swatch(look)}<span>${esc(name)}</span></button>${mine ? `<button type="button" class="df-rack-drop" data-drop="${id.slice(1)}" aria-label="Delete ${esc(name)}">×</button>` : ''}</div>`;
  const now = () => lookOf(get);
  const outfits = () => `<section class="df-rack-group"><h4>Yours</h4>${closet.list.length ? `<div class="df-rack-cards">${closet.list.map((o, i) => card(o.name, o.look, `m${i}`, true)).join('')}</div>` : '<p class="df-rack-say">Change anything, then save it here under its own name.</p>'}
    ${asking ? `<form class="df-rack-ask"><input type="text" data-ask maxlength="${asking === 'name' ? closet.max : 1200}" placeholder="${asking === 'name' ? 'Name of this outfit' : 'Paste an outfit code'}" aria-label="${asking === 'name' ? 'Name of this outfit' : 'Outfit code'}" autocomplete="off" spellcheck="false" enterkeyhint="done"><button type="button" data-do="ok">${asking === 'name' ? 'Save' : 'Wear it'}</button><button type="button" data-do="no">Cancel</button></form>` : `<div class="df-ward-picks"><button type="button" data-do="name"${closet.full ? ' disabled' : ''}>Save this outfit</button><button type="button" data-do="mix">Surprise me</button><button type="button" data-do="copy">Copy code</button><button type="button" data-do="code">Use a code</button></div>`}
    <p class="df-rack-say" role="status">${esc(say)}</p></section><section class="df-rack-group"><h4>Ready-made</h4><div class="df-rack-cards">${READY.map(([name, look], i) => card(name, look, `r${i}`)).join('')}</div></section>${shown(ROWS.fabric) ? `<section class="df-rack-group"><h4>Cloth</h4>${one(ROWS.fabric, 'Fabric')}</section>` : ''}`;
  const html = () => { const p = PARTS.find((q) => q.id === part), rows = p.rows.map(group).join(''); return `<div class="df-rack"><nav class="df-rack-parts" aria-label="Garment">${PARTS.map((q) => `<button type="button" data-part="${q.id}" aria-pressed="${q.id === part}">${q.icon}<span>${q.name}</span></button>`).join('')}</nav>${part === 'outfit' ? outfits() : rows || '<p class="df-rack-say">Race leathers are one piece. Choose another top to change the bottoms.</p>'}</div>`; };

  // @sec: what is done with it
  const open = (id, key = null) => { part = id; asking = say = ''; row = null; if (key) light(key); else { const p = PARTS.find((q) => q.id === id), k = p.rows[0]?.[1][0]; lit = k ? SHOW[k][0] : []; flash = 1; } };
  const wear = (look) => { const no = putOn(look, choose); say = no.length ? 'One of its colours still needs stars, so you keep yours.' : ''; lit = [...TOP, ...LEGS]; flash = 0.7; };
  const done = (text) => { const kind = asking; if (kind === 'name') { const kept = closet.save(text, now()); asking = ''; say = kept ? 'Saved on this device.' : 'Kept until you close this page: storage is blocked here.'; } else if (kind === 'code') { const l = fromCode(text); if (l) { asking = ''; wear(l); } else say = 'That is no outfit code.'; } redraw(asking ? '[data-ask]' : '[data-do="name"]'); };
  return {
    html, closet, get code() { return codeOf(now()); }, get part() { return part; }, get row() { return row; },
    /** What the picture should show: null for all of him. */
    get aim() { return row ? SHOW[row]?.[1] ?? null : part === 'outfit' ? null : SHOW[PARTS.find((p) => p.id === part).rows[0][1][0]][1]; },
    click(b) {
      const d = b.dataset; if (d.part) { open(d.part); redraw(`[data-part="${d.part}"]`, true); return true; }
      if (d.cut) { choose(d.cut, null); light(d.cut); redraw(`[data-key="${d.cut}"]`); return true; }
      if (d.wear) { wear(d.wear[0] === 'm' ? closet.list[+d.wear.slice(1)].look : READY[+d.wear.slice(1)][1]); redraw(`[data-wear="${d.wear}"]`); return true; }
      if (d.drop) { const [o] = closet.list.slice(+d.drop); closet.drop(+d.drop); say = `${o.name} is deleted.`; redraw('[data-do="name"]'); return true; }
      if (d.do) { if (d.do === 'ok') done(b.closest('.df-rack-ask').querySelector('input').value); else if (d.do === 'no') { asking = say = ''; redraw('[data-do="name"]'); } else if (d.do === 'mix') { wear(shuffled(stars())); redraw('[data-do="mix"]'); } else if (d.do === 'copy') { const c = codeOf(now()), told = (t) => { say = t; redraw('[data-do="copy"]'); }; if (clip?.writeText) clip.writeText(c).then(() => told('Copied. Whoever gets it can paste it under Use a code.'), () => told(c)); else told(c); } else { asking = d.do; say = ''; redraw('[data-ask]'); } return true; }
      if (d.key && ROWS[d.key]) { const v = d.v; if (choose(d.key, v) !== false) { light(d.key); redraw(`[data-key="${d.key}"][data-v="${v}"]`); } return true; } return false;
    },
    /** A slider moves: the page is not drawn again, so that the handle stays under the finger. */
    input(e, final) { const k = e.dataset?.key; if (!k || !ROWS[k] || e.type !== 'range') return false; choose(k, e.value / 100); const c = e.closest('.df-ward-row')?.querySelector('[data-cut]'); if (c) c.hidden = false; const was = row; light(k); if (was !== k) for (const x of e.closest('.df-rack')?.querySelectorAll('.df-ward-row') || []) x.classList.toggle('at', x.dataset.row === k); return true; },
    /** Enter and Escape while a name or a code is typed. */
    key(e) { if (e.target?.dataset?.ask === undefined) return false; if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(e.target.value); } else if (e.key === 'Escape') { e.preventDefault(); asking = say = ''; redraw('[data-do="name"]'); } return true; },
    over(e) { const k = e?.closest?.('.df-ward-row')?.dataset.row; over = k && SHOW[k] ? SHOW[k][0] : null; },
    tap(spot) { const k = spot && FOUND[spot], p = k && partOf(k); if (!p || !shown(ROWS[k])) return false; open(p.id, k); redraw(`[data-row="${k}"]`); return true; },
    hover(spot) { pointed = spot; return spot ? CALLED[spot] : ''; },
    frame(dt) { flash = Math.max(0, flash - dt / 1.1); const same1 = pointed && FOUND[pointed]; if (flash > 0) return { names: lit, amount: 0.5 * flash * flash * (3 - 2 * flash) }; return { names: same1 ? (pointed === 'body' ? TOP : pointed === 'seat' ? LEGS : [...TOP, ...LEGS].includes(pointed) ? [pointed] : []) : over || [], amount: same1 || over ? 0.2 : 0 }; },
    /** Where the picture looks, from his joints in metres (17 x 3) and his size: { x, y, z, tall }. */
    look(joints, K = 1) { const a = this.aim; if (!a || !joints) return null; const m = [0, 0, 0]; for (const j of a.joints) for (let k = 0; k < 3; k++) m[k] += (joints[3 * j + k] * K) / a.joints.length; return { x: m[0], y: m[1] + a.lift * K, z: m[2], tall: a.tall * K }; },
  };
}
