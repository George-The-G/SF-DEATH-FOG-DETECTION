/* Gear that George knows well, with what makers print [MEASURED where a size is given, the rest as marked], and what he reports about how it rides [RIDER]. The models are checked against the reports, not fitted to them, with one exception that calibrate.mjs names.
   Lengths in m. rebound is not printed by any maker: the values are our reading of "very high" and "lower" [GUESS]. */
const PP = 'https://powell-peralta.com/';
export const WHEELS = {
  snakes75: { name: 'Powell Peralta Snakes 69 mm 75A (SSF)', dia: 0.069, width: 0.048, patch: 0.044, lip: 'round', duroA: 75, rebound: 0.88, tail: 0.5, set: 0.6, source: `${PP}powell-peralta-snakes-skateboard-wheels-69mm-75a-4pk-white-14201` },
  snakes82: { name: 'Powell Peralta Snakes 69 mm 82A (SSF)', dia: 0.069, width: 0.048, patch: 0.044, lip: 'round', duroA: 82, rebound: 0.88, tail: 0.5, set: 0.6, source: `${PP}powell-peralta-snakes-skateboard-wheels-69mm-82a-4pk-yellow` },
  grippy82: { name: 'An 82A wheel of the same shape with lower rebound', dia: 0.069, width: 0.048, patch: 0.044, lip: 'round', duroA: 82, rebound: 0.6, tail: 0.5, set: 0.6 },
  essert72: { name: 'Powell Peralta Byron Essert 72 mm 75A (SSF Pro)', dia: 0.072, width: 0.048, patch: 0.036, lip: 'round', duroA: 75, rebound: 0.84, tail: 0.5, set: 0.15, source: `${PP}powell-peralta-byron-essert-skateboard-wheels-72mm-75a-4pk-white` },
  reimer72: { name: 'Powell Peralta Kevin Reimer 72 mm 75A purple (SSF)', dia: 0.072, width: 0.0575, patch: 0.0535, lip: 'square', duroA: 75, rebound: 0.88, tail: 0.5, set: 0.6, source: `${PP}powell-peralta-pro-kevin-reimer-skateboard-wheels-72mm-75a-4pk-purple` },
  reimer72pro: { name: 'Powell Peralta Kevin Reimer 72 mm 75A green (SSF Pro)', dia: 0.072, width: 0.0575, patch: 0.0535, lip: 'square', duroA: 75, rebound: 0.84, tail: 0.5, set: 0.6 },
  /* the wheel the live game's grip was tuned with on recorded runs: what calibrate.mjs holds on to */
  usual: { name: 'The game\'s usual wheel: 72 mm 78A, beveled', dia: 0.072, patch: 0.052, lip: 'beveled', duroA: 78, rebound: 0.75, tail: 0.5 },
};
/** What the live game gives for the usual wheel at 10 m/s under a quarter of a 95 kg rider and board (compileWheel and urethaneMu in site/v3/game/skater). */
export const LIVE = { load: 233, speed: 10, peak: 1.08, slide: 0.53 };

/* What George reports (2026-12-29), each as something the model's numbers can be asked. `fitted: true` marks the one calibrate.mjs uses. s(x): summary of wheel x (lab.mjs). */
export const REPORTS = [
  { says: '75A Snakes slide easily and stay controlled: little is lost between breaking loose and sliding', ask: (s) => s('snakes75').ratio < s('snakes82').ratio && s('snakes75').ratio < s('grippy82').ratio },
  { says: 'An 82A wheel of lower rebound and like shape is notably grippy, more so than 75A Snakes', fitted: true, ask: (s) => s('grippy82').peak > 1.05 * s('snakes75').peak },
  { says: 'It also grips more than 82A Snakes', ask: (s) => s('grippy82').peak > 1.1 * s('snakes82').peak && s('grippy82').slide > s('snakes82').slide },
  { says: '82A Snakes pass on more vibration than 75A Snakes', ask: (s) => s('snakes82').spring > 1.1 * s('snakes75').spring },
  { says: '82A Snakes have a bit more edge grip than 75A Snakes (read as: they hold a line more firmly before the limit)', ask: (s) => s('snakes82').stiff > s('snakes75').stiff },
  { says: '82A Snakes have a bit more edge grip than 75A Snakes (read as: they hold more at the limit)', ask: (s) => s('snakes82').peak > s('snakes75').peak },
  { says: '82A Snakes are icy: they resist far less while sliding than it takes to break them loose, more so than 75A Snakes', ask: (s) => s('snakes82').ratio > s('snakes75').ratio && s('snakes82').slide < s('snakes75').slide },
  { says: 'SSF Pro grips marginally more than SSF (the maker says 30 % more)', ask: (s) => { const r = s('reimer72pro').peak / s('reimer72').peak; return r > 1.01 && r < 1.3; } },
];
