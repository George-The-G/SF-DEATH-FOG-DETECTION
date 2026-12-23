/* The game's own beat, made from oscillators and noise: a four-bar loop at 108 BPM in A minor. Layers come in as the drift combo
   grows (level 0..4) and leave one per bar when it closes. Notes are booked a little ahead from pump(), which runs once a frame,
   so there is no timer of its own. */
export const BPM = 108;
export const STEP = 60 / BPM / 4;              // one sixteenth, s
const AHEAD = 0.18;                            // book this far ahead: a frame may be late by this much without a gap
const VOL = 0.55;                              // the whole beat sits under the drift screech and the cues
const volume = (level) => VOL * (0.8 + 0.12 * level); // and swells as layers come in
const hz = (n) => 440 * 2 ** ((n - 69) / 12);  // MIDI note to Hz
const BARS = [ // bass root and four chord notes: Am, F, Dm, E
  [33, [57, 60, 64, 69]], [29, [53, 57, 60, 65]], [38, [57, 62, 65, 69]], [40, [56, 59, 64, 68]],
];
const BASS = { 0: 0, 3: 0, 6: 12, 8: 0, 11: 7, 14: 12 };          // step: semitones above the root
const ARP = [0, 2, 1, 3, 2, 1, 3, 2];                             // chord note on each eighth
const LEAD = [[81, -1, -1, 79, -1, 76, -1, -1], [77, -1, 76, -1, 72, -1, -1, -1], [74, -1, 77, -1, 81, -1, 79, -1], [80, -1, -1, 76, -1, 71, 74, -1]];

/** combo = score multiplier of the open combo (0 when nothing is open) */
export const levelFor = (combo, sliding) => (combo >= 6 ? 4 : combo >= 4 ? 3 : combo >= 2 ? 2 : combo >= 1 || sliding ? 1 : 0);

export function createMusic({ ac, out, noise }) {
  const bus = ac.createGain(); bus.gain.value = 0; bus.connect(out);
  let next = 0, step = 0, level = 0, want = 0, on = false;

  const env = (t, vol, dur, to = bus, attack = 0.004) => {
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur); g.connect(to); return g;
  };
  const note = (t, type, f, vol, dur, { to = f, cut = 0 } = {}) => {
    const o = ac.createOscillator(), g = env(t, vol, dur);
    o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
    if (cut) { const l = ac.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l); l.connect(g); } else o.connect(g);
    o.start(t); o.stop(t + dur + 0.02); o.onended = () => g.disconnect();
  };
  const hit = (t, type, f, vol, dur) => {
    const s = ac.createBufferSource(), l = ac.createBiquadFilter(), g = env(t, vol, dur, bus, 0.002);
    s.buffer = noise; l.type = type; l.frequency.value = f; l.Q.value = 0.8; s.connect(l); l.connect(g);
    s.start(t, (step % 13) * 0.11); s.stop(t + dur + 0.02); s.onended = () => g.disconnect();
  };
  const kick = (t) => note(t, 'sine', 150, 0.5, 0.22, { to: 45 });

  function book(t) {
    const i = step % 16, bar = (step >> 4) % 4, [root, chord] = BARS[bar];
    if (i === 0) { // one layer at a time on the way down, straight up on the way up
      level = want > level ? want : want < level ? level - 1 : level;
      fade(volume(level));
      for (const n of chord.slice(0, 3)) note(t, 'triangle', hz(n), 0.05, STEP * 15);
    }
    if (i === 0 || i === 10 || (level >= 2 && i === 7)) kick(t);
    if (level >= 1 && i % 2 === 0) hit(t, 'highpass', 7000, i % 4 === 2 ? 0.16 : 0.09, 0.045);
    if (level >= 2) {
      if (i === 4 || i === 12) { hit(t, 'bandpass', 1800, 0.34, 0.16); note(t, 'triangle', 190, 0.14, 0.09, { to: 120 }); }
      if (Object.hasOwn(BASS, i)) note(t, 'sawtooth', hz(root + BASS[i]), 0.2, STEP * 2.2, { cut: 420 });
    } else if (i === 0) note(t, 'sine', hz(root), 0.22, STEP * 7);
    if (level >= 3 && i % 2 === 0) note(t, 'square', hz(chord[ARP[i / 2]] + 12), 0.035, STEP * 1.6, { cut: 2600 });
    if (level >= 4) {
      if (i % 2 === 0 && LEAD[bar][i / 2] > 0) note(t, 'sawtooth', hz(LEAD[bar][i / 2]), 0.06, STEP * 3.5, { cut: 3200 });
      if (i % 4 === 2) hit(t, 'highpass', 5000, 0.12, 0.18); // open hat
      if (i === 15) kick(t);
    }
  }

  const fade = (v) => bus.gain.setTargetAtTime(v, ac.currentTime, 0.06);
  return {
    /* call once a frame while playing */
    pump(target) {
      want = target;
      const now = ac.currentTime;
      if (!on) { on = true; fade(volume(0)); next = now + 0.05; step = 0; level = 0; }
      else if (next < now) next = now + 0.02; // the page stalled: carry on from here rather than play the missed notes at once
      while (next < now + AHEAD) { book(next); next += STEP; step++; }
    },
    stop() { if (on) { on = false; fade(0); } },
    get level() { return level; },
  };
}
