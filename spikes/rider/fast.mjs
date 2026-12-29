/* For the command line tools: the fast rider's settings if the command has --fast, else none. */
import { createInstinct } from '../../site/v3/game/partner/instinct.js';
import { INSTINCT } from '../../site/v3/game/partner/instinct_weights.js';

export const fast = () => (process.argv.includes('--fast') ? { instinct: createInstinct(INSTINCT), checks: 6 } : {});
