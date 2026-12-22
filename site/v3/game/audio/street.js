/* The city around the rider: a low hum, a distant foghorn now and then, and up to three passing cars placed left or right.
   Only reads traffic. */
const VOICES = 3, RANGE = 35, EVERY = 1 / 15; // m; seconds between looks at the traffic
const HUM = 0.07, CAR = 0.55, BUS = 2;        // traffic kind of a bus
const clamp = (v, lo, hi) => (v > hi ? hi : v > lo ? v : lo);

export function createStreet({ ac, out, noise, random = Math.random }) {
  const gain = (to) => { const g = ac.createGain(); g.gain.value = 0; g.connect(to); return g; };
  const filter = (type, f, q, to) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const source = (to) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(to); s.start(0, random()); };
  const set = (p, v) => p.setTargetAtTime(v, ac.currentTime, 0.08);

  const hum = gain(out); source(filter('lowpass', 260, 0.3, hum));
  const voices = Array.from({ length: VOICES }, () => {
    let to = out, pan = null;
    if (ac.createStereoPanner) { pan = ac.createStereoPanner(); pan.connect(out); to = pan; }
    const g = gain(to), f = filter('bandpass', 700, 0.7, g); source(f);
    return { g, f, pan, id: -1, d: 0 };
  });

  const ids = [], seen = {};
  let looked = -1, horn = -1;

  function foghorn(t) {
    const g = gain(out), l = filter('lowpass', 420, 0.7, g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.5); g.gain.setValueAtTime(0.07, t + 1.6); g.gain.exponentialRampToValueAtTime(0.001, t + 2.8);
    for (const f of [87.3, 87.9]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(l); o.start(t); o.stop(t + 2.9); o.onended = () => g.disconnect(); }
  }

  /* the nearest moving cars, each kept on the voice it already has */
  function cars(s, traffic, dt) {
    traffic.near(s.x, s.z, RANGE, ids);
    const near = [];
    for (const id of ids) {
      traffic.view(id, 1, seen); const dx = seen.x - s.x, dz = seen.z - s.z;
      if (Math.abs((seen.y || 0) - (s.y || 0)) > 6) continue; // on a bridge or under one
      near.push({ id, d: Math.sqrt(dx * dx + dz * dz), dx, dz, speed: seen.speed, kind: seen.kind });
    }
    near.sort((a, b) => a.d - b.d); near.length = Math.min(near.length, VOICES);
    const free = voices.filter((v) => !near.some((c) => c.id === v.id));
    const h = s.yaw ?? s.h ?? 0, rx = -Math.sin(h), rz = Math.cos(h); // right of the rider
    for (const c of near) {
      let v = voices.find((w) => w.id === c.id);
      if (!v) { v = free.pop(); v.id = c.id; v.d = c.d; }
      const closing = clamp((v.d - c.d) / dt, -25, 25); v.d = c.d;
      const k = 1 - c.d / RANGE, bus = c.kind === BUS;
      set(v.g.gain, CAR * k * k * (bus ? 1.5 : 1) * clamp(0.2 + c.speed / 12, 0, 1)); // a stopped car still ticks over
      set(v.f.frequency, (bus ? 260 : 650) * (1 + closing * 0.012) + c.speed * (bus ? 6 : 22)); // higher coming than going
      if (v.pan) set(v.pan.pan, clamp((c.dx * rx + c.dz * rz) / (c.d + 3), -0.9, 0.9));
    }
    for (const v of free) { v.id = -1; set(v.g.gain, 0); }
  }

  return {
    /* call once a frame; s is the rider, traffic may be missing */
    update(s, traffic) {
      const t = ac.currentTime;
      if (horn < 0) { horn = t + 8 + random() * 10; set(hum.gain, HUM); }
      else if (t > horn) { foghorn(t + 0.05); horn = t + 20 + random() * 20; }
      if (looked >= 0 && t - looked < EVERY) return;
      const dt = looked < 0 ? EVERY : clamp(t - looked, EVERY, 0.5); looked = t;
      if (traffic && s.x !== undefined) cars(s, traffic, dt);
    },
    quiet() { set(hum.gain, 0); for (const v of voices) { v.id = -1; set(v.g.gain, 0); } horn = -1; looked = -1; },
  };
}
