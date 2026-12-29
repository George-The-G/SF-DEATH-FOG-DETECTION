/* For the command line tools: the fast rider's settings if the command has --fast, else none. */
import { readFileSync } from 'node:fs';
import { createInstinct } from './instinct.mjs';

export const fast = () => (process.argv.includes('--fast') ? { instinct: createInstinct(JSON.parse(readFileSync(new URL('./instinct.json', import.meta.url), 'utf8'))), checks: 6 } : {});
