/* The small drawings beside the text. Every number comes from facts.json or from the example night; each chart returns { html, on, tick }. */
const F = (n) => n.toFixed(1), path = (p) => 'M' + p.map(([x, y]) => `${F(x)} ${F(y)}`).join('L');
const svg = (w, h, inner, cls = '', label = '') => `<svg class="chart ${cls}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${inner}</svg>`;
/// "9 October, 21:00" style clock of an example night at hour h.
export function clock(H, h) { const t = new Date(new Date(H[0].t).getTime() + h * 36e5); return t.toLocaleTimeString('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit' }); }
const bar = (stops, a, b) => `<div class="ramp" style="background:linear-gradient(90deg,${stops})"></div><div class="ends"><span>${a}</span><span>${b}</span></div>`;
export const LEGENDS = {
  speed: bar('rgb(26,33,87),rgb(31,115,158) 33%,rgb(115,217,168) 66%,rgb(252,242,158)', 'Still air', '1.2 times the free wind'),
  wet: bar('#3a8696,#6fb09f 18%,#f4e04d 24%,#f2c230 50%,#ee8a2c 65%,#d9531e 80%,#b3202f 90%,#7a0f3b', 'Dry', 'Wet')
};
const NODES = { city: [46, 40, 'City'], wind: [160, 40, 'Wind'], height: [296, 40, 'Fog by height'], readings: [46, 128, 'Readings'], satellite: [160, 128, 'Satellite'], top: [296, 128, 'Top and base'], cityfog: [230, 196, 'City fog'], streets: [84, 196, 'Streets'], sky: [230, 278, 'One sky'] };
const LINKS = [['city', 'wind'], ['wind', 'height'], ['height', 'cityfog', 1], ['readings', 'streets'], ['readings', 'satellite'], ['satellite', 'top'], ['satellite', 'cityfog'], ['top', 'cityfog'], ['cityfog', 'sky'], ['satellite', 'sky', 2], ['wind', 'streets', 3]];
export const CHARTS = {
  /// The whole pipeline; every name leads to its chapter.
  map() {
    const wide = (n) => NODES[n][2].length * 3.6 + 10, link = ([a, b, bend]) => { const [x, y] = NODES[a], [u, v] = NODES[b]; if (y === v) return `M${x + wide(a)} ${y - 5}H${u - wide(b)}`; const s = `M${x} ${y + 5}`; return bend === 1 ? `${s}C${x + 74} ${y + 60} ${u + 90} ${v - 20} ${u + wide(b)} ${v - 6}` : bend === 2 ? `${s}C${x} ${y + 90} ${u - 60} ${v - 40} ${u - 14} ${v - 18}` : bend === 3 ? `${s}C${x - 50} ${y + 60} ${u + 40} ${v - 70} ${u + 8} ${v - 18}` : `${s}C${x} ${y + 40} ${u} ${v - 45} ${u} ${v - 18}`; };
    const row = (y, t) => `<path class="ax" d="M0 ${y}H380"/><text class="s" x="0" y="${y + 15}">${t}</text>`;
    return { html: svg(380, 296, row(0, 'Once, on one PC') + row(76, 'Every half hour, on GitHub') + row(230, 'All the time, in your browser') + LINKS.map((l) => `<path d="${link(l)}" fill="none" stroke="#7fe3f0" stroke-opacity=".38" stroke-width="1.2"/><path d="${link(l)}" fill="none" stroke="#d9fbff" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 26"><animate attributeName="stroke-dashoffset" from="27" to="0" dur="1.6s" repeatCount="indefinite"/></path>`).join('') +
      Object.entries(NODES).map(([k, [x, y, t]]) => `<g class="node" data-go="${k}" tabindex="0" role="link" aria-label="${t}"><rect x="${x - 50}" y="${y - 24}" width="100" height="38" fill="transparent"/><text class="b" x="${x}" y="${y}" text-anchor="middle">${t}</text></g>`).join(''), 'tall', 'How the parts feed each other'), on(el) { el.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.closest('[data-go]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); if (matchMedia('(prefers-reduced-motion: reduce)').matches) el.firstChild.pauseAnimations?.(); } };
  },
  /// Which part of the stored table is in use.
  table({ model, facts }) {
    const E = facts.values['T.BAND_EDGES'].split(', '), D = [180, 202.5, 225, 247.5, 270, 292.5, 315, 337.5, 360], cell = (i, j) => `<rect data-b="${j}" data-d="${i}" x="${70 + i * 34}" y="${(10 - j) * 11 + 2}" width="32" height="9" fill="#7fe3f0"/>`;
    const draw = (el, b) => el.querySelectorAll('rect').forEach((r) => r.setAttribute('fill-opacity', r.dataset.d === '4' && +r.dataset.b <= b ? 1 : .16));
    return { html: svg(380, 142, D.map((_, i) => E.slice(0, -1).map((__, j) => cell(i, j)).join('')).join('') + `<text class="s" x="62" y="121" text-anchor="end">sea level</text><text class="s" x="62" y="11" text-anchor="end">${E[11]} m</text>` + D.map((d, i) => (i % 2 ? '' : `<text class="s" x="${86 + i * 34}" y="139" text-anchor="middle">${d}°</text>`)).join(''), '', 'Table of wind directions and height layers'), on(el, slot) { draw(el, 5); slot.addEventListener('band', (e) => draw(el, e.detail)); } };
  },
  /// Forecast, observation and the blend used, over the example night.
  source({ model }) {
    const H = model.info.night.hours, n = H.length - 1, X = (i) => 30 + i / n * 346, Yy = (v) => 104 - v * 92, l = (k, c) => `<path class="l ${c}" d="${path(H.map((h, i) => [X(i), Yy(h[k])]))}"/>`;
    return { html: svg(380, 126, `<path class="ax" d="M30 12H376M30 58H376M30 104H376"/><text class="s" x="0" y="16">full</text><text class="s" x="0" y="108">none</text>` + l('model', 'a') + l('seen', 'b2') + l('used', '') + `<path class="cur" d="M0 8V104"/>` + [0, 6, 12, 18].map((i) => `<text class="s" x="${X(i)}" y="123" text-anchor="${i ? i === n ? 'end' : 'middle' : 'start'}">${clock(H, i)}</text>`).join(''), '', 'Fog source over the night') + '<div class="keys"><span class="a"><i></i><b>Forecast</b></span><span class="b2"><i></i><b>Seen by satellite</b></span><span class="c"><i></i><b>Used</b></span></div>', tick(el) { el.querySelector('.cur').setAttribute('transform', `translate(${X(Math.min(model.hour, n))} 0)`); } };
  },
  /// Night: difference between two heat bands to the whiteness the same cloud has by day.
  night({ facts }) {
    const [k, a] = facts.charts.night, X = (v) => 34 + v / 4.5 * 340, Yy = (v) => 100 - v * 100;
    return { html: svg(380, 142, `<path class="ax" d="M34 100H376M34 50H376M34 0H376"/><text class="s" x="0" y="104">0%</text><text class="s" x="0" y="54">50%</text>` + `<path class="l a" d="${path(k.map((v, i) => [X(v), Yy(a[i])]))}"/>` + k.map((v, i) => `<circle cx="${X(v)}" cy="${Yy(a[i])}" r="4" fill="#fff"/>`).join('') + [0, 1, 2, 3, 4].map((v) => `<text class="s" x="${X(v)}" y="118" text-anchor="middle">${v}°</text>`).join('') + `<text x="376" y="138" text-anchor="end">Night: difference between the heat bands</text><text x="42" y="14">Day: whiteness</text>`, '', 'Night reading against day reading') };
  },
  /// How the newest picture gives way to the forecast.
  hold({ facts }) {
    const h = facts.charts.hold_h, X = (v) => 4 + v / 12 * 372, Yy = (v) => 84 - v * 78, p = Array.from({ length: 49 }, (_, i) => [X(i / 4), Yy(Math.exp(-i / 4 / h))]);
    return { html: svg(380, 106, `<path d="${path(p)}L${X(12)} 84L${X(0)} 84Z" fill="#f3c96b" fill-opacity=".55"/><path d="${path(p)}L${X(12)} 6L${X(0)} 6Z" fill="#7fe3f0" fill-opacity=".3"/><text x="14" y="76">Satellite picture</text><text x="366" y="30" text-anchor="end">Forecast</text>` + [0, 3, 6, 12].map((v) => `<text class="s" x="${X(v)}" y="102" text-anchor="${v ? v === 12 ? 'end' : 'middle' : 'start'}">${v ? '+' + v + ' h' : 'newest picture'}</text>`).join(''), '', 'Share of picture and forecast by hour') };
  },
  /// How far each source may be off: a short bar counts for more.
  trust({ facts }) {
    const [m, s, per, max, ceil, goes] = facts.charts.trust, rows = [['Oakland balloon', s, s + per * max], ['Forecast profile', m], ['Airport ceiling', ceil], ['Satellite', goes]], X = (v) => 246 + v / 340 * 130;
    return { html: svg(380, 132, rows.map(([n, a, b], i) => { const y = 12 + i * 28; return `<text x="0" y="${y + 5}">${n}</text>` + (b ? `<path d="M${X(-b)} ${y}H${X(b)}" stroke="#7fe3f0" stroke-opacity=".3" stroke-width="7"/>` : '') + `<path d="M${X(-a)} ${y}H${X(a)}" stroke="#7fe3f0" stroke-width="7"/><circle cx="${X(0)}" cy="${y}" r="5" fill="#fff"/>`; }).join('') + `<text class="s" x="${X(0)}" y="128" text-anchor="middle">typical error, up to ±${goes} m. Pale: a balloon ${max} hours old</text>`, '', 'How far each source may be off') };
  },
  /// Air and dew point meet at the cloud base.
  gap({ facts, model }) {
    const L = facts.charts.lcl, X = (t) => 120 + t * 30, Yy = (z) => 124 - z / 640 * 118;
    return { html: svg(380, 146, '<path class="ax" d="M60 124H376"/><path class="l b2"/><path class="l a"/><circle r="5" fill="#fff"/><text class="z"></text><text class="s" x="0" y="128">street</text><text class="s" x="376" y="142" text-anchor="end">warmer</text><text class="s" x="120" y="142" text-anchor="middle">dew point</text><text class="s ta" y="142" text-anchor="middle">air</text>', '', 'Air temperature and dew point with height'),
      tick(el) { const b = Math.max(model.floor, 0), g = b / L, q = (s) => el.querySelector(s); q('.b2').setAttribute('d', `M${X(g)} ${Yy(0)}L${X(-.6)} ${Yy(b)}`); q('.a').setAttribute('d', `M${X(0)} ${Yy(0)}L${X(-.6)} ${Yy(b)}`); q('circle').setAttribute('cx', X(-.6)); q('circle').setAttribute('cy', Yy(b)); q('.z').textContent = 'cloud starts here'; q('.z').setAttribute('x', X(-.6) + 12); q('.z').setAttribute('y', Math.max(12, Yy(b) - 4)); q('.ta').setAttribute('x', Math.max(X(g), 172)); } };
  },
  /// What wets and dries a street.
  budget({ facts }) {
    const arrow = (x, up, c) => `<path d="M${x} ${up ? 84 : 30}V${up ? 34 : 80}m-5 ${up ? 7 : -7}l5 ${up ? -7 : 7}l5 ${up ? 7 : -7}" fill="none" stroke="${c}" stroke-width="2"/>`;
    return { html: svg(380, 124, ['Fog', 'Dew', 'Drizzle', 'Rain'].map((t, i) => `<text x="${18 + i * 52}" y="20" text-anchor="middle">${t}</text>${arrow(18 + i * 52, 0, '#7fe3f0')}`).join('') + ['Sun', 'Dry air', 'Wind'].map((t, i) => `<text x="${248 + i * 56}" y="20" text-anchor="middle">${t}</text>${arrow(248 + i * 56, 1, '#f3c96b')}`).join('') + `<rect x="0" y="88" width="380" height="7" fill="#7fe3f0"/><rect x="0" y="95" width="380" height="5" fill="#fff" fill-opacity=".3"/><text class="s" x="0" y="118">Film of water, at most ${facts.charts.cap} mm on flat asphalt</text>`, '', 'What adds and removes water') };
  },
  /// What the two scales tell each other.
  exchange() {
    return { html: svg(380, 112, `<text class="b" x="0" y="50">Wide clouds</text><text class="s" x="0" y="67">138 km, 480 m cells</text><text class="b" x="380" y="50" text-anchor="end">City fog</text><text class="s" x="380" y="67" text-anchor="end">17 km, 80 m cells</text><path class="l a" d="M130 40C170 18 220 18 258 40m-9 -10l9 10l-13 2"/><path class="l b2" d="M258 66C220 88 170 88 130 66m9 10l-9 -10l13 -2"/><text x="194" y="12" text-anchor="middle">how much water</text><text x="194" y="104" text-anchor="middle">what the hills do to it</text>`, '', 'What wide clouds and city fog tell each other') };
  }
};
