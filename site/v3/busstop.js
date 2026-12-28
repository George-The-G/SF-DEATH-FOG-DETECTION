/* Bus-stop shelter (low-poly covered bench with a line sign) and its pinned arrivals popup. Beta only, loaded by buses.js.
   - The shelter is a three.js group; an invisible, generous sphere is the click target, and a soft ring pulses until the popup is first opened.
   - The popup is an HTML card anchored to a 3-D point above the roof and re-placed every frame, so it stays attached as the camera moves.
     It only closes with its X. Several can be open at once. */
const CSS = `
.bspop{position:fixed;left:0;top:0;z-index:30;width:min(248px,calc(100vw - 20px));box-sizing:border-box;background:var(--ui-panel);color:var(--ui-ink);padding:10px 14px 9px;font:500 var(--ui-t2)/1.35 var(--ui-font);will-change:transform;touch-action:manipulation}
.bspop.off{display:none}.bspop.dim{opacity:.55}
.bspop .x{position:absolute;right:0;top:0;width:44px;height:44px;border:0;background:transparent;color:var(--ui-ink);font-size:26px;line-height:1;cursor:pointer}
.bspop .ln{display:flex;align-items:center;gap:8px;padding-right:30px}.bspop .nm{font-size:var(--ui-t3);font-weight:600}
.bspop .bd{font-size:var(--ui-t3);font-weight:600;box-shadow:inset 0 0 0 1.5px var(--c,#fff);border-radius:var(--ui-round);padding:0 7px}
.bspop .dv{margin-left:auto;font:600 var(--ui-t2) var(--ui-font);color:var(--ui-ink);background:none;border:0;border-bottom:var(--ui-rule);padding:4px 1px;min-height:32px;cursor:pointer}
.bspop .dr{color:var(--ui-soft);margin-top:2px}
.bspop .rw{display:grid;grid-template-columns:auto 1fr;gap:0 12px;align-items:baseline;margin:6px 0 4px}
.bspop .rw span{color:var(--ui-soft);max-width:110px}.bspop .rw b{font-size:var(--ui-t5);line-height:1.1;font-weight:500;font-variant-numeric:tabular-nums}.bspop .rw .b2{font-size:var(--ui-t4)}
.bspop .st{color:var(--ui-ink)}.bspop .st:is(.stale,.demo){color:var(--ui-warn)}.bspop .st.down{color:var(--ui-bad)}
.bspop .cr{font-size:var(--ui-t1);color:var(--ui-soft);margin-top:6px;border-top:1px solid var(--ui-line);padding-top:5px}.bspop .cr a{color:inherit}
.bsleader{position:fixed;left:0;top:0;width:2px;z-index:29;background:#fff;opacity:.8;transform-origin:top left;pointer-events:none;display:none}
@media (prefers-reduced-motion:reduce){.bspop{will-change:auto}}`;
let cssDone = false;
function addCss() { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }

export const STOP_SCALE = 1.1; // the model at life size: a roof 3.5 by 1.9 m, 2.6 m over the sidewalk
const AT_KERB = 1.7, BACK_STEP = 3, BACK_MAX = 120; // metres: shelter centre behind the kerb; steps back up the run while looking for room

/** Where a shelter stands on the street: on the sidewalk beside the run's bottom end, on the right of the way the run goes (the other side if there is no room there),
    clear of roadways and houses, its front to the street. world = the game's street world, poly = the run [[x, y, z]...]. -> { x, y, z, yaw } or null. */
export function curbSpot(world, poly) {
  const sf = {}, hit = {}, along = [0];
  for (let i = 1; i < poly.length; i++) along.push(along[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][2] - poly[i - 1][2]));
  const end = along[along.length - 1];
  for (let back = 0, i = poly.length - 2; back <= Math.min(BACK_MAX, end); back += BACK_STEP) {
    while (i > 0 && along[i] > end - back) i--;
    const a = poly[i], b = poly[i + 1], k = (end - back - along[i]) / (along[i + 1] - along[i] || 1);
    const r = world.nearestRoad(a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k, 15); if (!r) continue;
    const half = world.surface(r.x, r.z, r.tx, r.tz, sf).halfW, way = r.tx * (b[0] - a[0]) + r.tz * (b[2] - a[2]) < 0 ? -1 : 1;
    for (const side of [1, -1]) {
      const nx = -r.tz * way * side, nz = r.tx * way * side, x = r.x + nx * (half + AT_KERB), z = r.z + nz * (half + AT_KERB), yaw = Math.atan2(-nx, -nz), c = Math.cos(yaw), n = Math.sin(yaw);
      let clear = true, y = Infinity; // the lowest ground under it, so that no post hangs in the air
      for (const u of [-1.6, 0, 1.2, 2.35]) for (const v of [-.85, 0, .85]) {
        const px = x + (u * c + v * n) * STOP_SCALE, pz = z + (-u * n + v * c) * STOP_SCALE;
        world.surface(px, pz, 0, 0, sf); if (sf.onRoad || world.collide(px, pz, .3, hit).hits) clear = false; else y = Math.min(y, sf.y);
      }
      if (clear) return { x, y, z, yaw };
    }
  }
  return null;
}

export function createStop({ THREE, scene, canvas, camera, id, line, name, dirText, color, position, yaw, getScale, demo }) {
  addCss();
  const g = new THREE.Group(); g.position.copy(position); g.rotation.y = yaw; scene.add(g);
  const m = (c, e = .25) => new THREE.MeshLambertMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(e) });
  const box = (w, h, d, mat, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); return b; };
  const body = new THREE.Group(); g.add(body);
  const roof = m(0x2b3a4a, .15), post = m(0x8895a3, .2), bench = m(0xc98b3a, .3), sign = m(0x1560c0, .5), pole = m(0x9aa6b2, .2);
  const glass = new THREE.MeshLambertMaterial({ color: 0x9fd8e6, transparent: true, opacity: .35 });
  body.add(box(3.2, .14, 1.7, roof, 0, 2.3, 0));
  for (const [x, z] of [[-1.5, .75], [1.5, .75], [-1.5, -.75], [1.5, -.75]]) body.add(box(.1, 2.3, .1, post, x, 1.15, z));
  body.add(box(3, 1.7, .05, glass, 0, 1.3, -.78)); body.add(box(.05, 1.7, 1.4, glass, -1.5, 1.3, 0));
  body.add(box(2.2, .1, .5, bench, 0, .5, -.45)); body.add(box(2.2, .5, .08, bench, 0, .8, -.7));
  body.add(box(.1, 3.2, .1, pole, 2.3, 1.6, .7)); body.add(box(.6, .6, .08, sign, 2.3, 3, .7));
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.7, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .2; body.add(ring);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 2; body.add(hit);

  const pop = document.createElement('div'); pop.className = 'bspop off'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Next buses at ' + name);
  pop.style.setProperty('--c', '#' + new THREE.Color(color).getHexString());
  pop.innerHTML = `<button class="x" aria-label="Close bus times">&times;</button><div class="ln"><span class="bd"></span><b class="nm"></b></div><div class="dr"></div>
    <div class="rw"><span>Next bus</span><b class="n1">--</b><span>Then</span><b class="n2 b2">--</b></div><div class="st"></div>
    <div class="cr">Data provided by <a href="https://511.org" target="_blank" rel="noopener">511.org</a></div>`;
  const q = (s) => pop.querySelector(s);
  q('.bd').textContent = line; q('.nm').textContent = name; q('.dr').textContent = dirText;
  document.body.appendChild(pop);
  const leader = document.createElement('div'); leader.className = 'bsleader'; document.body.appendChild(leader);
  let open = false, pulsed = false, arr = null, t0 = performance.now();
  const setOpen = (v) => { open = v; pop.classList.toggle('off', !v); if (!v) leader.style.display = 'none'; if (v) pulsed = true; ring.visible = !pulsed; };
  q('.x').addEventListener('click', (e) => { e.stopPropagation(); setOpen(false); });
  pop.addEventListener('pointerdown', (e) => e.stopPropagation());

  const ray = new THREE.Raycaster(), mv = new THREE.Vector2(); let dn = null;
  canvas.addEventListener('pointerdown', (e) => { dn = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
  canvas.addEventListener('pointerup', (e) => {
    if (!dn) return; const moved = Math.hypot(e.clientX - dn.x, e.clientY - dn.y), dt = performance.now() - dn.t; dn = null;
    if (moved > 8 || dt > 600) return;
    const r = canvas.getBoundingClientRect(); mv.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mv, camera); if (ray.intersectObject(hit, false).length) setOpen(true);
  }, true);

  const fmt = (s) => (s < 60 ? 'due' : Math.round(s / 60) + ' min');
  const v = new THREE.Vector3();
  let k = STOP_SCALE;
  const size = (s) => { k = s; body.scale.setScalar(s); };
  size(k);
  return {
    /* Down on the street: life size, on the sidewalk, without the map's ring. spot is from curbSpot; null leaves it where it was. */
    street(spot) { if (spot) { g.position.set(spot.x, spot.y, spot.z); g.rotation.y = spot.yaw; } size(STOP_SCALE); ring.visible = false; if (open) setOpen(false); }, // no popup down here: nothing moves it with the camera
    id, group: g, isOpen: () => open, open: () => setOpen(true), close: () => setOpen(false),
    /* a = { next: [epoch s...], t: when the feed produced it (epoch s) } or null; status: 'live' | 'down' */
    setArrivals(a, status) { arr = a; this.status = status; },
    arrivals() { return arr ? arr.next : []; },
    update(now) { // now: epoch seconds
      size(Math.max(STOP_SCALE, 1.5 * getScale())); ring.visible = !pulsed; // bigger from far off, so it can be found and tapped
      const tt = (performance.now() - t0) / 1000; ring.scale.setScalar(1 + .08 * Math.sin(tt * 3)); ring.material.opacity = .45 + .35 * Math.sin(tt * 3);
      if (!open) return;
      const st = q('.st'), n1 = q('.n1'), n2 = q('.n2');
      const list = arr ? arr.next.filter((t) => t > now - 20).slice(0, 2) : [];
      if (this.status === 'down' || !arr) { n1.textContent = '--'; n2.textContent = '--'; st.textContent = 'Live times unavailable'; st.className = 'st down'; }
      else {
        n1.textContent = list[0] != null ? fmt(list[0] - now) : '--'; n2.textContent = list[1] != null ? fmt(list[1] - now) : '--';
        const age = now - arr.t;
        if (this.status === 'est') { st.textContent = 'Estimated from bus positions and schedule (not 511 predictions)'; st.className = 'st stale'; }
        else if (demo) { st.textContent = 'Mock data, not live'; st.className = 'st demo'; }
        else { st.textContent = 'Live, updated ' + Math.round(Math.max(0, age)) + ' s ago'; st.className = 'st' + (age > 300 ? ' stale' : ''); }
        if (!list.length) { st.textContent = 'No upcoming buses listed'; st.className = 'st stale'; }
      }
      v.set(0, 5.4 * k, 0); body.localToWorld(v); const wp = v.clone(); v.project(camera);
      const W = innerWidth, H = innerHeight, pw = pop.offsetWidth, ph = pop.offsetHeight, x = (v.x * .5 + .5) * W, y = (1 - (v.y * .5 + .5)) * H;
      const behind = v.z > 1; pop.classList.toggle('dim', behind);
      const px = Math.min(W - pw - 6, Math.max(6, x - pw / 2)), py = Math.min(H - ph - 6, Math.max(6, y - ph - 14));
      pop.style.transform = `translate(${px}px,${py}px)`;
      const x0 = Math.min(px + pw - 10, Math.max(px + 10, x)), y0 = py + ph, len = Math.hypot(x - x0, y - y0);
      if (behind || len < 6) leader.style.display = 'none';
      else { leader.style.display = 'block'; leader.style.left = x0 + 'px'; leader.style.top = y0 + 'px'; leader.style.height = len + 'px'; leader.style.transform = `rotate(${Math.atan2(-(x - x0), y - y0)}rad)`; }
    },
    dispose() { scene.remove(g); pop.remove(); leader.remove(); },
  };
}

/* Card for a tapped bus: hovers above it (anchored in 3-D like the stop popup) and stays until its X is pressed.
   info() is called every frame and returns { title, big, bigLabel, lines: [..], mood: 'ok'|'stale'|'down'|'' } for what to show. */
export function createBusCard({ THREE, camera, line, color, onClose, onDrive }) { // onDrive(true|false): small Drive button, hidden when not given
  addCss();
  const pop = document.createElement('div'); pop.className = 'bspop off'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Bus ' + line);
  pop.style.setProperty('--c', '#' + new THREE.Color(color).getHexString());
  pop.innerHTML = `<button class="x" aria-label="Close bus card and stop following">&times;</button><div class="ln"><span class="bd"></span><b class="nm"></b>${onDrive ? '<button class="dv" type="button" aria-pressed="false">Drive</button>' : ''}</div>
    <div class="rw"><span class="bl">To the bottom stop</span><b class="n1">--</b></div><div class="st"></div><div class="dr extra"></div>
    <div class="cr">Following this bus. Drag to look around, scroll or pinch to zoom.<br>Data provided by <a href="https://511.org" target="_blank" rel="noopener">511.org</a></div>`;
  const q = (s) => pop.querySelector(s);
  document.body.appendChild(pop);
  const leader = document.createElement('div'); leader.className = 'bsleader'; document.body.appendChild(leader);
  let open = false, driving = false, hidden = false;
  const setDriving = (on) => { driving = !!on; const b = q('.dv'); if (b) { b.textContent = driving ? 'Stop driving' : 'Drive'; b.classList.toggle('on', driving); b.setAttribute('aria-pressed', String(driving)); } q('.cr').firstChild.textContent = driving ? 'You are driving. Stick or WASD to steer, R for back on the street, Esc to stop.' : 'Following this bus. Drag to look around, scroll or pinch to zoom.'; };
  const close = () => { if (driving) setDriving(false); open = false; pop.classList.add('off'); leader.style.display = 'none'; if (onClose) onClose(); };
  if (onDrive) q('.dv').addEventListener('click', (e) => { e.stopPropagation(); onDrive(!driving); });
  q('.x').addEventListener('click', (e) => { e.stopPropagation(); close(); });
  pop.addEventListener('pointerdown', (e) => e.stopPropagation());
  const v = new THREE.Vector3();
  return {
    get isOpen() { return open; },
    show(title) { open = true; q('.nm').textContent = title; q('.bd').textContent = line; pop.classList.toggle('off', hidden); },
    close, setDriving, setHidden(h) { hidden = !!h; pop.classList.toggle('off', hidden || !open); if (hidden) leader.style.display = 'none'; }, // hidden while you drive: the stop button lives with the driving controls
 get driving() { return driving; },
    update(anchor, info) { // anchor: THREE.Vector3 world point above the bus
      if (!open || hidden) return;
      q('.n1').textContent = info.big; q('.bl').textContent = info.bigLabel; const st = q('.st'); st.textContent = info.status || ''; st.className = 'st ' + (info.mood || '');
      q('.extra').textContent = info.extra || '';
      v.copy(anchor).project(camera);
      const W = innerWidth, H = innerHeight, pw = pop.offsetWidth, ph = pop.offsetHeight, x = (v.x * .5 + .5) * W, y = (1 - (v.y * .5 + .5)) * H, behind = v.z > 1;
      pop.classList.toggle('dim', behind);
      const px = Math.min(W - pw - 6, Math.max(6, x - pw / 2)), py = Math.min(H - ph - 6, Math.max(6, y - ph - 14));
      pop.style.transform = `translate(${px}px,${py}px)`;
      const x0 = Math.min(px + pw - 10, Math.max(px + 10, x)), y0 = py + ph, len = Math.hypot(x - x0, y - y0);
      if (behind || len < 6) leader.style.display = 'none';
      else { leader.style.display = 'block'; leader.style.left = x0 + 'px'; leader.style.top = y0 + 'px'; leader.style.height = len + 'px'; leader.style.transform = `rotate(${Math.atan2(-(x - x0), y - y0)}rad)`; }
    },
    dispose() { pop.remove(); leader.remove(); },
  };
}
