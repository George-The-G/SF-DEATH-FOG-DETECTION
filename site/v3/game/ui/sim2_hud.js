/* Compact translucent live telemetry & real-gear preset HUD pill shown only with the realistic skater (sim2).
   Displays live 4-wheel normal loads & slip utilization, deck roll vs road bank, glove load sharing, CdA, power,
   and 1-click real hardware presets without stealing keyboard focus from driving. */

const PRESET_BTNS = [
  ['ryan_zm1', 'Race ZM-1'],
  ['adrien_ap1', 'Race AP1'],
  ['freeride', 'Freeride'],
  ['cruiser', 'Cruiser'],
  ['', 'Sliders'],
];

const RAD_TO_DEG = 180 / Math.PI;

/** createSim2Hud({ doc, root, defaultPreset, onPreset }): collapsible 4-wheel + biomech telemetry overlay. */
export function createSim2Hud({ doc, root, defaultPreset = 'ryan_zm1', onPreset = () => {}, onSwipes = () => {} }) {
  const touch = !!doc.defaultView?.matchMedia?.('(pointer: coarse)').matches; // on a phone: folded, small, under the speed: the score has the middle of the top
  const el = doc.createElement('div');
  el.className = 'df-sim2-hud';
  el.hidden = true;
  el.style.cssText = [
    'position:fixed', touch ? 'top:76px' : 'top:88px', touch ? 'left:14px' : 'left:12px', 'z-index:26', touch ? 'max-width:200px' : 'width:252px',
    'font:11px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    'color:#e6f0f8', 'background:rgba(10,16,26,0.78)', 'backdrop-filter:blur(8px)',
    'border:1px solid rgba(94,242,255,0.28)', 'border-radius:10px', 'padding:8px 10px',
    'box-shadow:0 8px 24px rgba(0,0,0,0.38)', 'user-select:none', 'pointer-events:auto',
  ].join(';');

  let open = !touch;
  let selected = defaultPreset;

  const head = doc.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;cursor:pointer;';
  const title = doc.createElement('span');
  title.style.cssText = 'font-weight:700;letter-spacing:0.04em;color:#5ef2ff;';
  title.textContent = touch ? 'BOARD' : 'BOARD AND PHYSICS';
  const toggle = doc.createElement('span');
  toggle.style.cssText = 'opacity:0.75;font-size:10px;';
  toggle.textContent = open ? '▾' : '▸';
  head.append(title, toggle);

  const body = doc.createElement('div');
  body.style.cssText = `margin-top:6px;display:${open ? 'flex' : 'none'};flex-direction:column;gap:6px;`;

  // Hardware preset switcher row
  const rowBtns = doc.createElement('div');
  rowBtns.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;';
  const btnMap = new Map();
  const paintBtns = () => {
    for (const [id, b] of btnMap) {
      const active = id === selected;
      b.style.background = active ? 'rgba(94,242,255,0.22)' : 'rgba(255,255,255,0.06)';
      b.style.borderColor = active ? '#5ef2ff' : 'rgba(255,255,255,0.16)';
      b.style.color = active ? '#ffffff' : '#b7c7d9';
    }
  };
  for (const [id, label] of PRESET_BTNS) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'font:inherit;font-size:10px;padding:2px 6px;border-radius:5px;border:1px solid rgba(255,255,255,0.16);cursor:pointer;';
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep keyboard focus on driving
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      selected = id;
      paintBtns();
      onPreset(id || null);
      b.blur();
    });
    btnMap.set(id, b);
    rowBtns.appendChild(b);
  }
  paintBtns();

  // Two ways a swipe can work, to compare by feel (skater/slide_sense.js)
  const swipeBtn = doc.createElement('button');
  let bodySwipes = false;
  const paintSwipe = () => { swipeBtn.textContent = bodySwipes ? 'Swipes: move his body (new)' : 'Swipes: ask for an angle'; swipeBtn.style.color = bodySwipes ? '#ffffff' : '#b7c7d9'; swipeBtn.style.background = bodySwipes ? 'rgba(94,242,255,0.22)' : 'rgba(255,255,255,0.06)'; };
  swipeBtn.type = 'button';
  swipeBtn.style.cssText = 'font:inherit;font-size:10px;padding:4px 6px;border-radius:5px;border:1px solid rgba(255,255,255,0.16);cursor:pointer;';
  swipeBtn.addEventListener('mousedown', (e) => e.preventDefault());
  swipeBtn.addEventListener('click', (e) => { e.stopPropagation(); bodySwipes = !bodySwipes; paintSwipe(); onSwipes(bodySwipes ? 'body' : 'angle'); swipeBtn.blur(); });
  paintSwipe();

  const hwLine = doc.createElement('div');
  hwLine.style.cssText = 'font-size:10px;color:#9cb4cb;';

  const metrics = doc.createElement('div');
  metrics.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;font-variant-numeric:tabular-nums;';

  // 4-wheel grip utilization mini-bars
  const wheelBox = doc.createElement('div');
  wheelBox.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;margin-top:2px;';
  const wheels = {};
  for (const w of ['FL', 'FR', 'RL', 'RR']) {
    const cell = doc.createElement('div');
    const lbl = doc.createElement('div');
    lbl.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;color:#c3d4e6;';
    const barBg = doc.createElement('div');
    barBg.style.cssText = 'height:4px;border-radius:2px;background:rgba(255,255,255,0.12);overflow:hidden;margin-top:2px;';
    const bar = doc.createElement('div');
    bar.style.cssText = 'height:100%;width:0%;background:#46e89b;transition:width 40ms linear;';
    barBg.appendChild(bar);
    cell.append(lbl, barBg);
    wheelBox.appendChild(cell);
    wheels[w] = { lbl, bar };
  }

  const hint = doc.createElement('div');
  hint.style.cssText = 'font-size:9.5px;color:#7e97b0;border-top:1px solid rgba(255,255,255,0.09);padding-top:4px;';
  hint.hidden = touch;
  hint.textContent = 'W push/tuck · A/D carve · S brake · Space slide · J ollie · R reset';

  body.append(rowBtns, swipeBtn, hwLine, metrics, wheelBox, hint);
  el.append(head, body);
  root.appendChild(el);

  head.addEventListener('mousedown', (e) => e.preventDefault());
  head.addEventListener('click', () => {
    open = !open;
    body.style.display = open ? 'flex' : 'none';
    toggle.textContent = open ? '▾' : '▸';
  });

  function show(v) {
    el.hidden = !v;
  }

  function update(bodyObj) {
    if (el.hidden || !open || !bodyObj || !bodyObj.s || !bodyObj.s.bio) return;
    const s = bodyObj.s;
    const b = s.bio;
    const hw = bodyObj.sim?.board?.hw;
    if (hw) {
      hwLine.textContent = `${hw.spec.name || hw.spec.id} · WB ${(hw.wheelbaseAxle * 1000).toFixed(0)}mm · ${hw.spec.front.angleDeg}°/${hw.spec.rear.angleDeg}°`;
    }
    const kmh = (s.speed || 0) * 3.6;
    const slipDeg = (s.slide || 0) * RAD_TO_DEG;
    const rollDeg = (s.tilt || 0) * RAD_TO_DEG;
    const bankDeg = (s.bank || 0) * RAD_TO_DEG;
    const latG = b.latG || 0;
    const glovePct = (b.gloveLoad || 0) / ((bodyObj.sim?.bio?.cfg?.mass || 75) * 9.81) * 100;
    metrics.innerHTML =
      `<span>Spd <b>${kmh.toFixed(1)}</b> km/h</span>` +
      `<span>Slip <b>${slipDeg >= 0 ? '+' : ''}${slipDeg.toFixed(1)}°</b></span>` +
      `<span>Roll <b>${rollDeg >= 0 ? '+' : ''}${rollDeg.toFixed(1)}°</b></span>` +
      `<span>Bank <b>${bankDeg >= 0 ? '+' : ''}${bankDeg.toFixed(1)}°</b></span>` +
      `<span>LatG <b>${latG >= 0 ? '+' : ''}${latG.toFixed(2)}g</b></span>` +
      `<span>COM <b>${(b.hCom || 0).toFixed(2)}m</b></span>` +
      `<span>Glove <b>${glovePct.toFixed(0)}%</b> BW</span>` +
      `<span>CdA <b>${(b.cda || 0).toFixed(2)}</b> m²</span>` +
      `<span>Pwr <b>${Math.round(b.powerW || 0)}W</b></span>` +
      `<span>Stam <b>${Math.round((b.energy || 1) * 100)}%</b></span>`;

    const loads = b.wheelLoads;
    const utils = b.wheelUtil;
    const temps = b.wheelTemps;
    if (loads && utils) {
      const names = ['FL', 'FR', 'RL', 'RR'];
      for (let i = 0; i < 4; i++) {
        const w = names[i];
        const fz = loads[i] || 0;
        const u = utils[i] || 0;
        const tc = temps ? (temps[i] || 0) : 0;
        const pct = Math.min(100, Math.round(u * 100));
        const tStr = tc >= 0.5 ? ` +${tc.toFixed(0)}°` : '';
        wheels[w].lbl.innerHTML = `<span>${w}${tStr}</span><span>${Math.round(fz)}N · ${pct}%</span>`;
        wheels[w].bar.style.width = `${pct}%`;
        wheels[w].bar.style.background = u > 1.05 ? '#ff5ec8' : u > 0.78 ? '#ffc83d' : '#46e89b';
      }
    }
  }

  return {
    show,
    update,
    setSelected(id) { selected = id || ''; paintBtns(); },
    destroy() { el.remove(); },
  };
}
