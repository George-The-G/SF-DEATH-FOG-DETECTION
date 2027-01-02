/* Everything that can be set, in one place (George, 2027-01-02: one Settings page, opened from Pause and from any map). menu.js draws it with ../../ui/parts.js and hands back what was changed.
   Something new that can be set goes in here and nowhere else: a line in parts(), and what it does in set(). What a device or a place does not have is left out. Rule: docs/DESIGN_LANGUAGE.md, "One Settings page". Tests: tests_js/game/settings_page.test.mjs. */
import { isMetric, setUnits } from '../core/units.js';

const PICTURE = [['auto', 'Automatic'], ['sharp', 'Sharpest'], ['saver', 'Save battery']];
/* camera = { get() -> { tilt, lens, reach } each -1 to 1, set(key, v), reset(), follow, feel }; feel, where there is one: the same three for render/feel.js, 0 to 1.5; follow: the preview that goes by the skater (their turn and head) instead of the road */
const VIEW = [['tilt', 'Camera angle', 'Low', 'High'], ['lens', 'Field of view', 'Narrow', 'Wide'], ['reach', 'Distance', 'Near', 'Far']];
const SPEED = [['ahead', 'Look ahead', 'Into a bend'], ['bank', 'Lean', 'Into turns'], ['slide', 'Slide zoom', 'Closer in a slide'], ['rush', 'Rush', 'Lower and wider with speed'], ['blur', 'Blur', 'At speed'], ['wind', 'Wind', 'Streaks at speed'], ['shake', 'Shake', 'On rough road and near the edge of grip']];
const TIMING = [['turnTime', 'Turn timing'], ['headTime', 'Height timing']];
const list = (all) => all.map(([id, name]) => ({ id, name }));

/** What there is, each left out where there is none: audio, input, lessons, camera (above), steering = { get(), set(v), range }, graphics = { get() -> 'auto' | 'sharp' | 'saver' | 'custom' or null, set(v) }, fps and people = { on(), set(v) },
    engine = { get() -> 'new' | 'old', set(v) }: the page starts again; bench(): the speed test; rideFile() -> a promise of what to say; thumb(): is the steering area in use; rides(): can the camera be seen behind the page. */
export function createSettings({ audio = null, input = null, lessons = null, camera = null, steering = null, graphics = null, fps = null, people = null, engine = null, bench = null, rideFile = null, rides = () => true, thumb = () => false } = {}) {
  const range = (id, label, sub, lo, hi, min, max, step, v) => ({ t: 'slide', id, label, sub, lo, hi, min, max, step, value: Math.round(v * 100) });
  const schemes = () => input?.schemes?.() || {};
  const pages = {
    game: () => [
      lessons && { t: 'switch', id: 'hints', label: 'Hints', sub: 'Help on the screen while you ride', on: lessons.hints },
      Object.keys(schemes()).length > 1 && { t: 'pick', id: 'scheme', label: 'Controls', sel: input.scheme(), of: list(Object.entries(schemes())) },
      steering && thumb() && range('steer', 'Steering area', '', 'Short', 'Tall', steering.range[0] * 100, steering.range[1] * 100, 2, steering.get()),
      typeof input?.rumble?.() === 'boolean' && { t: 'switch', id: 'rumble', label: 'Controller rumble', on: input.rumble() },
      audio && { t: 'switch', id: 'sound', label: 'Sound', on: !audio.muted() },
      audio?.setMusicMuted && { t: 'switch', id: 'music', label: 'Music', on: !audio.musicMuted() },
      { t: 'pick', id: 'units', label: 'Units', sel: isMetric() ? 'metric' : 'imperial', of: list([['imperial', 'Miles'], ['metric', 'Kilometers']]) },
      rideFile && { t: 'row', id: 'ride-file', label: 'Share ride file', sub: 'For a problem report' },
    ],
    camera: () => (!camera || !rides() ? [] : [
      ...VIEW.map(([k, name, lo, hi]) => range(`cam-${k}`, name, '', lo, hi, -100, 100, 5, camera.get()[k])),
      ...(camera.feel ? [{ t: 'head', label: 'With speed' }, ...SPEED.map(([k, name, sub]) => range(`feel-${k}`, name, sub, 'Off', 'Max', 0, 150, 5, camera.feel.get()[k]))] : []),
      camera.follow && { t: 'switch', id: 'follow', label: 'New camera preview', sub: 'Goes by the skater, not by the road', on: camera.follow.get() },
      ...(camera.follow?.get() ? TIMING.map(([k, name]) => range(`feel-${k}`, name, '', 'Quick', 'Slow', 0, 150, 5, camera.feel.get()[k])) : []),
      { t: 'row', id: 'cam-reset', label: 'Reset camera' },
    ]),
    picture: () => [
      graphics?.get() && { t: 'pick', id: 'picture', label: 'Picture quality', sel: graphics.get(), of: list(graphics.get() === 'custom' ? [...PICTURE, ['custom', 'Custom']] : PICTURE) },
      people && { t: 'switch', id: 'people', label: 'Lifelike skaters', sub: 'Everyone else on the street. Off is faster', on: people.on() },
      engine && { t: 'pick', id: 'engine', label: 'Graphics', sel: engine.get(), of: list([['new', 'New'], ['old', 'Classic']]) },
      fps && { t: 'switch', id: 'fps', label: 'Show frame rate', on: fps.on() },
      bench && { t: 'row', id: 'bench', label: 'Speed test', sub: 'Flies over a hill and gives you a file' },
    ],
  };
  const parts = (tab) => (pages[tab]?.() || []).filter(Boolean);
  const SET = {
    hints: (on) => lessons.setHints(on), scheme: (v) => input.setScheme(v), steer: (v) => steering.set(v / 100), rumble: (on) => input.setRumble(on), sound: (on) => audio.setMuted(!on), music: (on) => audio.setMusicMuted(!on), units: (v) => setUnits(v),
    follow: (on) => camera.follow.set(on), picture: (v) => graphics.set(v), people: (on) => people.set(on), engine: (v) => engine.set(v), fps: (on) => fps.set(on),
  };
  return {
    /// The pages that have something on them.
    tabs: () => [['game', 'Game'], ['camera', 'Camera'], ['picture', 'Picture']].filter(([id]) => parts(id).length).map(([id, name]) => ({ id, name })),
    parts,
    /// A switch, a choice or a slider let go. -> true when the page says something else now and is written again.
    set(id, v) { SET[id]?.(v); return ['scheme', 'follow', 'picture'].includes(id); },
    /// While a slider moves. -> true when it is the camera, to look at behind the panel.
    slide(id, v) { const k = id.slice(id.indexOf('-') + 1); if (id.startsWith('feel-')) camera.feel.set(k, v / 100); else if (id.startsWith('cam-')) camera.set(k, v / 100); else return false; return true; },
    /// A row was pressed. -> true: write the page again; a promise: of what the row says from then on.
    act(id) { if (id === 'cam-reset') { camera.reset(); camera.feel?.reset(); return true; } if (id === 'ride-file') return rideFile(); if (id === 'bench') bench(); return false; },
  };
}
