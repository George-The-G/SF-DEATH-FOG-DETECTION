/* The fog night whose wetness every device uses: 10-minute frames from 18:00 for both districts. The relay loads the same file, so the ids match. */
import { hashBytes } from '../core/hash.js';
import { RULES } from '../core/const.js';

export const NIGHT = Object.freeze({ id: '2026-09-20', file: 'replay/2026-09-20/streets_r.u8', frames: 97, cols: 19444, stepMin: 10, startMin: 1080 });
/// While the weather changes nothing about the ride, devices with different weather can share a city: the weather app's is live, game.html's is this night.
export const weatherIdOf = (buffer) => (!RULES.weather ? 'any' : buffer ? `${NIGHT.id}-${hashBytes(buffer)}` : 'none');
/// What world.setWet takes.
export const wetOf = (buffer) => ({ data: new Uint8Array(buffer), frames: NIGHT.frames, cols: NIGHT.cols, stepMin: NIGHT.stepMin, startMin: NIGHT.startMin });
