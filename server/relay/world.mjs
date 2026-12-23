/* The city for the relay and the run checker, loaded from site/v3 exactly as the page loads it, so both compute the same worldId and weatherId. */
import { readFile } from 'node:fs/promises';
import { loadParts } from '../../site/v3/game/wire.js';
import { buildCity } from './city.mjs';

export const SITE = new URL('../../site/v3/', import.meta.url);
const DRAWING = ['city', 'roads', 'sky', 'fx', 'entities', 'trafficView', 'camera', 'input', 'menu', 'hud', 'audio']; // stand-ins: nothing here draws
const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

/// The city of city.mjs, from disk. town = the small made-up map, for tests.
export async function loadCity({ town = false } = {}) { return buildCity({ F: await loadParts({ stub: town ? ['world', ...DRAWING] : DRAWING }), base: SITE.href, read, town }); }
