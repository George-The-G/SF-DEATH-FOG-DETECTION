/* Gear that George knows well, with what makers print, and what he and the makers report about how it rides. The models are checked against the reports.
   Lengths in m. Measured (maker's page, `source`): dia, width, patch, duroA, and `set` where a page gives millimetres.
   Guessed, on every wheel: rebound (no maker prints it; "very high" is read as 0.88, SSF Pro as 0.84, "lower" as 0.6), tail, lip radius from the lip's name, core size (wheelOf's 40 x 30 mm), and `set` where marked. */
const PP = 'https://powell-peralta.com/';
export const WHEELS = {
  snakes75: { name: 'Powell Peralta Snakes 69 mm 75A (SSF)', dia: 0.069, width: 0.048, patch: 0.044, lip: 'round', duroA: 75, rebound: 0.88, tail: 0.5, set: 0.6 /* guess */, source: `${PP}powell-peralta-snakes-skateboard-wheels-69mm-75a-4pk-white-14201` },
  /* the maker: "a totally new SSF formula in 82a", "will be grippier than the 75a SSF". So the same rebound as the 75A is a doubtful guess: see OPEN in README.md */
  snakes82: { name: 'Powell Peralta Snakes 69 mm 82A (SSF)', dia: 0.069, width: 0.048, patch: 0.044, lip: 'round', duroA: 82, rebound: 0.88, tail: 0.5, set: 0.6 /* guess */, source: `${PP}powell-peralta-snakes-skateboard-wheels-69mm-82a-4pk-yellow` },
  grippy82: { name: 'An 82A wheel of the same shape with lower rebound', dia: 0.069, width: 0.048, patch: 0.044, lip: 'round', duroA: 82, rebound: 0.6, tail: 0.5, set: 0.6 },
  /* "2mm offset with new H5 core"; contact 36 mm of 48 */
  essert72: { name: 'Powell Peralta Byron Essert 72 mm 75A (SSF Pro)', dia: 0.072, width: 0.048, patch: 0.036, lip: 'round', duroA: 75, rebound: 0.84, tail: 0.5, set: 0.002 / 0.009, source: `${PP}powell-peralta-byron-essert-skateboard-wheels-72mm-75a-4pk-white` },
  /* both Reimers: contact as wide as the wheel, square or "sharp" edges */
  reimer72: { name: 'Powell Peralta Kevin Reimer 72 mm 75A purple (SSF)', dia: 0.072, width: 0.0575, patch: 0.0575, lip: 'square', duroA: 75, rebound: 0.88, tail: 0.5, set: 0.6 /* guess */, source: `${PP}powell-peralta-pro-kevin-reimer-skateboard-wheels-72mm-75a-4pk-purple` },
  /* "2mm inset", "sharp" edges that "offer extra flex for grip" */
  reimer72pro: { name: 'Powell Peralta Kevin Reimer 72 mm 75A green (SSF Pro)', dia: 0.072, width: 0.0575, patch: 0.0575, lip: 'square', duroA: 75, rebound: 0.84, tail: 0.5, set: -0.002 / 0.01375, source: `${PP}powell-peralta-pro-kevin-reimer-skateboard-wheels-72mm-75a-4pk-green` },
  /* the wheel the live game's grip was tuned with on recorded runs: what calibrate.mjs holds on to */
  usual: { name: 'The game\'s usual wheel: 72 mm 78A, beveled', dia: 0.072, patch: 0.052, lip: 'beveled', duroA: 78, rebound: 0.75, tail: 0.5 },
};
/** What the live game gives for the usual wheel at 10 m/s under a quarter of a 95 kg rider and board (compileWheel and urethaneMu in site/v3/game/skater). */
export const LIVE = { load: 233, speed: 10, peak: 1.08, slide: 0.53 };

/** How much a report that holds is worth. Only `predicted` ones test the model. */
export const KINDS = {
  fitted: 'The calibration was set to this.',
  calibrated: 'Follows from the calibrated share of grip that grows with loss, and from rebounds we guessed. Not independent of the fitted one.',
  hardness: 'Follows at once from a higher durometer being stiffer.',
  predicted: 'Comes out of shape, material and heat without being put in.',
};
/* What George reports (2026-12-29) and what the maker says, each as something the model's numbers can be asked. s(x): summary of wheel x (summary.mjs). */
export const REPORTS = [
  { kind: 'predicted', says: '75A Snakes slide easily and stay controlled: little is lost between breaking loose and sliding', ask: (s) => s('snakes75').ratio < s('snakes82').ratio && s('snakes75').ratio < s('grippy82').ratio },
  { kind: 'predicted', says: '82A Snakes are icy: they resist far less while sliding than it takes to break them loose, more so than 75A Snakes', ask: (s) => s('snakes82').ratio > s('snakes75').ratio && s('snakes82').slide < s('snakes75').slide },
  { kind: 'predicted', says: 'Round lips sometimes let go unexpectedly: against square lips of the same contact patch they hold less', ask: (s) => s('usualRound').peak < 0.97 * s('usualSquare').peak },
  { kind: 'predicted', says: '82A Snakes have a bit more edge grip than 75A Snakes, read as holding more at the limit (the maker also says "grippier")', ask: (s) => s('snakes82').peak > s('snakes75').peak },
  { kind: 'fitted', says: 'An 82A wheel of lower rebound and like shape is notably grippy, more so than 75A Snakes', ask: (s) => s('grippy82').peak > 1.05 * s('snakes75').peak },
  { kind: 'calibrated', says: 'It also grips more than 82A Snakes', ask: (s) => s('grippy82').peak > 1.1 * s('snakes82').peak && s('grippy82').slide > s('snakes82').slide },
  { kind: 'calibrated', says: 'SSF Pro grips marginally more than SSF (George; the maker says 30 % more)', ask: (s) => { const r = s('reimer72pro').peak / s('reimer72').peak; return r > 1.01 && r < 1.3; } },
  { kind: 'hardness', says: '82A Snakes pass on more vibration than 75A Snakes', ask: (s) => s('snakes82').spring > 1.1 * s('snakes75').spring },
  { kind: 'hardness', says: '82A Snakes have a bit more edge grip than 75A Snakes, read as holding a line more firmly before the limit', ask: (s) => s('snakes82').stiff > s('snakes75').stiff },
];
WHEELS.usualRound = { ...WHEELS.usual, name: 'The usual wheel with round lips', lip: 'round', width: 0.066 };
WHEELS.usualSquare = { ...WHEELS.usual, name: 'The usual wheel with square lips', lip: 'square', width: 0.066 };
