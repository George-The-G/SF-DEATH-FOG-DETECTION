/* Reasons to go again: the best rank on each hill, the gap to the next rank, and three goals per hill.
   No DOM. Storage may be missing or blocked; then nothing is kept. */
const ORDER = 'DCBAS';
export const GOAL_MODE = 'run'; // the goals are earned on the timed hill run

/** How many gates in a row the chain goal asks for. */
export const chainTarget = (gates) => Math.max(3, Math.ceil((gates || 0) / 3));

/** The three goals. r = a hill-run result; r.stats = { gates, chain, drifts }. Without r only the text is used. */
export const goals = (r) => [
  { text: 'Finish with rank B or better', met: !!r && ORDER.indexOf(r.rank) >= ORDER.indexOf('B') },
  { text: r?.stats ? `Chain ${chainTarget(r.stats.gates)} gates in a row` : 'Chain a third of the gates in a row', met: !!r?.stats && r.stats.gates >= 3 && r.stats.chain >= chainTarget(r.stats.gates) },
  { text: 'Land 8 drifts in one run', met: !!r?.stats && r.stats.drifts >= 8 },
];

const read = (storage, key) => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };
const write = (storage, key, v) => { try { storage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };

/** Which goals this hill has earned: [bool, bool, bool]. */
export function earned(storage, routeId) {
  const a = read(storage, `deathfog.goals.${routeId}`);
  return [0, 1, 2].map((i) => !!a?.[i]);
}
/** Store a finished run's goals. Returns them with `fresh` true for the ones earned just now. */
export function recordGoals(storage, routeId, result) {
  const had = earned(storage, routeId);
  const list = goals(result).map((g, i) => ({ text: g.text, done: had[i] || (!result.failed && g.met), fresh: !had[i] && !result.failed && g.met }));
  write(storage, `deathfog.goals.${routeId}`, list.map((g) => g.done));
  return list;
}

/** ranks = [[least score, letter], ...] highest first, as a mode puts it in result.ranks. Null at the top rank. */
export function nextRank(ranks, score) {
  let next = null;
  for (const [min, letter] of ranks || []) { if (score >= min) break; next = { letter, need: Math.ceil(min - score) }; }
  return next;
}
export const betterRank = (a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) || !a ? b || a : a);
