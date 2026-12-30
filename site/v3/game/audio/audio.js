/* All sound is generated with WebAudio, so there is nothing to download. Silent until unlock() runs inside a tap or key press.
   update() drives the rolling, wind and slide loops, the beat (music.js), the street (street.js) and the count-in beeps;
   event() plays one-shots for the EV names in core/const.js. */
import { createMusic, levelFor } from './music.js';
import { createStreet } from './street.js';

const AIR = 1, SLIDE = 2, BAIL = 4; // body.s.state, STATE in core/const.js
const KEY = 'deathfog.muted', MUSIC_KEY = 'deathfog.music';

export function createAudio({ win = window, unseen = () => false } = {}) { // unseen(): the game waits under the map, where nobody expects to hear it
  const Ctx = win.AudioContext || win.webkitAudioContext;
  let ac = null, out = null, noise = null, loops = null, muted = false, level = 0;
  let music = null, street = null, musicOn = true, count = '';
  try { muted = win.localStorage.getItem(KEY) === '1'; musicOn = win.localStorage.getItem(MUSIC_KEY) !== '0'; } catch { /* blocked */ }

  const clamp01 = (v) => (v > 1 ? 1 : v > 0 ? v : 0);
  const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type, freq, q, to) => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(to); return f; };
  const source = (to) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(to); return s; };
  const loop = (type, freq, q) => { const g = gain(0, out), f = filter(type, freq, q, g); source(f).start(); return { g, f }; };

  function build() {
    const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
    out = gain(muted ? 0 : 0.8, comp);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0); let brown = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; brown = (brown + 0.02 * w) / 1.02; d[i] = w * 0.6 + brown * 2; }
    loops = { wind: loop('lowpass', 400, 0.5), wheels: loop('bandpass', 200, 1.2), hiss: loop('highpass', 3000, 0.5), slide: loop('bandpass', 2200, 4), scrub: loop('bandpass', 700, 1.5), rumble: loop('lowpass', 90, 2.5), stones: loop('bandpass', 1500, 0.7) };
  }

  /* a pitched blip from f0 to f1 */
  const tone = (f0, f1, dur, vol, type = 'sine', at = 0) => {
    const t = ac.currentTime + at, o = ac.createOscillator(), g = gain(0, out);
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); o.start(t); o.stop(t + dur + 0.02); o.onended = () => g.disconnect();
  };
  /* a burst of filtered noise */
  const burst = (type, freq, dur, vol) => {
    const t = ac.currentTime, g = gain(0, out), f = filter(type, freq, 1, g), s = source(f);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.start(t, Math.random()); s.stop(t + dur + 0.02); s.onended = () => g.disconnect();
  };

  const SOUNDS = {
    pop: () => { burst('highpass', 1500, 0.07, 0.5); tone(220, 90, 0.09, 0.3, 'triangle'); },
    land: (k = 0.5) => { burst('lowpass', 500, 0.16, 0.35 + 0.5 * k); tone(130, 50, 0.14, 0.3 + 0.3 * k); burst('bandpass', 2500, 0.05, 0.25); },
    bail: () => { burst('lowpass', 900, 0.5, 0.8); tone(180, 40, 0.45, 0.4, 'sawtooth'); },
    trick: () => tone(660, 990, 0.09, 0.14, 'square'),
    bank: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.18, 0.18, 'triangle', i * 0.06)),
    finish: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.45, 0.22, 'triangle', i * 0.12)),
    block: () => [392, 587].forEach((f, i) => tone(f, f, 0.2, 0.2, 'square', i * 0.08)),
    charge: (n = 1) => tone(500 + n * 220, 700 + n * 300, 0.14, 0.22, 'square'),
    // two notes, a semitone higher for each gate in the chain, up to an octave
    gate: (chain = 1) => { const f = 660 * 2 ** (Math.max(0, Math.min(12, chain - 1)) / 12); tone(f, f, 0.12, 0.2, 'triangle'); tone(f * 1.5, f * 1.5, 0.22, 0.18, 'triangle', 0.07); },
    lost: () => tone(300, 110, 0.3, 0.2, 'square'),
    start: () => tone(440, 880, 0.25, 0.22, 'triangle'),
    thud: (k = 0.5) => { burst('lowpass', 350, 0.18, 0.2 + 0.6 * k); tone(100, 45, 0.15, 0.15 + 0.35 * k); },
    push: () => burst('bandpass', 600, 0.12, 0.15),
    horn: () => { tone(415, 415, 0.4, 0.2, 'sawtooth'); tone(330, 330, 0.4, 0.2, 'sawtooth'); },
    boost: () => { burst('bandpass', 900, 0.5, 0.4); tone(160, 520, 0.4, 0.12, 'sawtooth'); },
    ui: () => tone(700, 500, 0.05, 0.12, 'triangle'),
    count: () => tone(587, 587, 0.16, 0.5, 'square'), // 3, 2, 1; "go" is the higher, rising start sound
    // doors, then three notes going up for riders getting on
    pickup: () => { burst('highpass', 2500, 0.3, 0.18); [392, 494, 587].forEach((f, i) => tone(f, f, 0.14, 0.2, 'triangle', 0.08 + i * 0.07)); },
    // a till bell for a fare delivered, after the pickup notes if both happen at one stop
    dropoff: () => [1319, 1760, 1319, 2093].forEach((f, i) => tone(f, f, 0.2, 0.14, 'sine', 0.3 + i * 0.06)),
  };
  /* EV name to [sound, strength from the event's a and b] */
  const EVENTS = {
    jump: ['pop'], land: ['land', (a) => clamp01(a / 8)], bail: ['bail'], trick: ['trick'], combo_bank: ['bank'], combo_lost: ['lost'], finish: ['finish'],
    block_on: ['block'], block_score: ['bank'], pass_score: ['bank'], checkpoint: ['bank'], start: ['start'], horn: ['horn'], boost_on: ['boost'],
    gate: ['gate', (a, b) => b], gate_miss: ['lost'],
    wall_hit: ['thud', (a) => clamp01(a / 8)], pickup: ['pickup'], dropoff: ['dropoff'], car_hit: ['thud', (a) => clamp01(a / 8)], respawn: ['ui'], push: ['push'],
  };

  const ready = () => !!ac && ac.state === 'running';
  const to = (param, v) => param.setTargetAtTime(v, ac.currentTime, 0.05);
  const play = (name, k) => { if (ready() && !muted && Object.hasOwn(SOUNDS, name)) SOUNDS[name](k); };
  const quiet = () => { if (loops) for (const l of Object.values(loops)) to(l.g.gain, 0); street?.quiet(); music?.stop(); };

  return {
    unlock() {
      if (unseen()) return;
      if (!Ctx) return;
      if (!ac) { ac = new Ctx(); build(); }
      if (ac.state !== 'running' && ac.state !== 'closed') ac.resume()?.catch(() => {}); // iOS also reports 'interrupted'
    },
    /* once per frame with the rider's speed m/s, state, onRoad, wet 0..100, slide (drift angle, rad), chargeLvl 0..3 and x, y, z, yaw;
       the mode's HUD status (goal, combo, pot) for the count-in beeps and the beat; and traffic for passing cars */
    update(s = {}, status = null, traffic = null) {
      if (!ready()) return;
      const v = Math.abs(s.speed || 0), state = s.state | 0, airborne = state === AIR, down = !airborne && state !== BAIL && !s.move; // s.move: on foot (skater/rider.js), where no wheels turn
      const roll = down ? clamp01(v / 18) : 0, wet = clamp01((s.wet || 0) / 100);
      to(loops.wind.g.gain, 0.5 * clamp01(v / 22) ** 2); to(loops.wind.f.frequency, 250 + v * 55);
      to(loops.wheels.g.gain, roll * (s.onRoad === false || s.onRoad === 0 ? 0.9 : 0.6)); to(loops.wheels.f.frequency, 110 + v * 22);
      const rough = s.onRoad === false || s.onRoad === 0 ? 0 : clamp01(s.rough || 0); // bad pavement rumbles, dirt also crunches: s.pave as in world/pave.js
      to(loops.rumble.g.gain, 1.6 * rough * Math.sqrt(roll)); to(loops.rumble.f.frequency, 55 + v * 7); to(loops.stones.g.gain, s.pave === 2 ? 0.34 * roll : 0); to(loops.stones.f.frequency, 900 + v * 70);
      to(loops.hiss.g.gain, 0.18 * roll * wet);
      // the drift is the loudest thing on the road: a screech that rises with angle and speed, over a low scrub
      const angle = clamp01(Math.abs(s.slide ?? 0.6)), grip = state === SLIDE ? clamp01(v / 10) : 0, near = down && state !== SLIDE ? clamp01(((s.load || 0) - 0.8) * 5) * clamp01(v / 10) : 0; // near: a carve about to let go chirps
      to(loops.slide.g.gain, s.edging ? grip * (0.2 + 0.55 * angle) : grip * (0.3 + 0.45 * angle) + near * 0.16); to(loops.slide.f.frequency, 1400 + v * 50 + angle * 900);
      to(loops.scrub.g.gain, grip * 0.6 * (s.edging ? clamp01(angle * 3) : 1) + near * 0.12);
      const next = state === SLIDE ? s.chargeLvl | 0 : 0;
      if (next > level) play('charge', next); // one chime per charge colour
      level = next;
      const digit = /^[1-3]$/.test(status?.goal) ? status.goal : '';
      if (digit && digit !== count) play('count');
      count = digit;
      if (!muted) {
        (street ||= createStreet({ ac, out, noise })).update(s, traffic);
        if (musicOn) (music ||= createMusic({ ac, out, noise })).pump(digit ? 0 : levelFor(status?.pot > 0 ? status.combo : 0, state === SLIDE));
        else music?.stop();
      } else music?.stop();
    },
    event(type, a, b) { if (Object.hasOwn(EVENTS, type)) { const [name, k] = EVENTS[type]; play(name, k?.(a || 0, b || 0)); } },
    play,
    muted: () => muted,
    setMuted(m) {
      muted = !!m;
      try { win.localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* blocked */ }
      if (out) out.gain.value = muted ? 0 : 0.8;
      if (muted) { street?.quiet(); music?.stop(); }
    },
    /* the music setting; muted() silences the music too */
    musicMuted: () => !musicOn,
    setMusicMuted(m) {
      musicOn = !m;
      try { win.localStorage.setItem(MUSIC_KEY, musicOn ? '1' : '0'); } catch { /* blocked */ }
      if (!musicOn) music?.stop();
    },
    /* pause: stop the running loops but keep menu sounds */
    suspend() { if (ac) quiet(); },
    resume() { count = ''; this.unlock(); },
    destroy() { ac?.close().catch(() => {}); ac = null; loops = null; music = null; street = null; },
  };
}
