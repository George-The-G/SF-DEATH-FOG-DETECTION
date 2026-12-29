/* The background side of tryout.js: one board in, what its rides came to out. */
import { quick } from './rides.js';

globalThis.onmessage = ({ data: { key, build, lb, gear } }) => { let got = null; try { got = quick({ build, lb, gear }); } catch { /* the page shows no number for it */ } postMessage({ key, got }); };
