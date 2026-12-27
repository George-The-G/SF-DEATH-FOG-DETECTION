/* Shared constants. Values here are part of the network and replay format: append, never change. */
export const TICK_HZ = 60;
export const DT = 1 / 60;
export const SLOW_EVERY = 6;              // traffic and NPCs step every 6th tick (10 Hz)
export const SLOW_DT = 0.1;
export const EVENT_DELAY = 12;            // ticks between sending an ordered event and everyone applying it (200 ms)

/* weather: do wet streets change how things ride (grip, brakes, how cars stop, how many skaters are out)? Off, so every ride can be repeated exactly
   while the skating is tuned; rain, fog and wet streets are still drawn and heard. Everyone in a session, and a replay, must use the same value. */
export const RULES = { weather: false };

export const BTN = Object.freeze({ JUMP: 1, TRICK: 2, SLIDE: 4, BOOST: 8, GRAB: 16, RESPAWN: 32, HORN: 64, HOLD: 128 }); // HOLD: the new skater's hand on the board in a slide (skater/rider.js)
export const STATE = Object.freeze({ RIDE: 0, AIR: 1, SLIDE: 2, MANUAL: 3, BAIL: 4, STOPPED: 5, BLOCKING: 6 });
export const KIND = Object.freeze({ CAR: 0, WAYMO: 1, BUS: 2, VAN: 3 });              // traffic.view().kind
export const DENSITY = Object.freeze([0, 300, 900, 1800]);                             // cars per density setting
export const STREAM = Object.freeze({ TRIPS: 1, LOOKS: 2, NPC: 3, WEATHER: 4, MODE: 5, SIGNALS: 6 });

/* Local happenings a body, score or mode reports through emit(type, a, b). For HUD, sound and effects; they never change another sim. */
export const EV = Object.freeze({
  JUMP: 'jump',            // a = take-off speed up (m/s)
  LAND: 'land',            // a = impact (m/s), b = 1 clean, 0 sketchy
  BAIL: 'bail',            // a = speed, b = reason: 1 landing, 2 wobble, 3 wall, 4 car
  PUSH: 'push',
  TRICK: 'trick',           // a = trick id, b = points
  COMBO_BANK: 'combo_bank',      // a = points banked, b = multiplier
  COMBO_LOST: 'combo_lost',      // a = points lost
  SLIDE_ON: 'slide_on', SLIDE_OFF: 'slide_off',
  WALL_HIT: 'wall_hit',       // a = impact (m/s)
  CAR_HIT: 'car_hit',        // a = impact (m/s), b = car id
  BOOST_ON: 'boost_on', BOOST_OFF: 'boost_off',
  RESPAWN: 'respawn',
  HORN: 'horn',           // a = car id, or -1 for the player
  CHECKPOINT: 'checkpoint',     // a = index
  START: 'start', FINISH: 'finish', // FINISH: a = score, b = time in ms
  BLOCK_ON: 'block_on',       // a = node, b = 1 palm, 2 finger
  BLOCK_OFF: 'block_off',      // a = node
  BLOCK_SCORE: 'block_score',    // a = points, b = multiplier
  PASS_SCORE: 'pass_score',     // a = points
  MANUAL_ON: 'manual_on', MANUAL_OFF: 'manual_off',
  GATE: 'gate',             // drift gate scored: a = points, b = chain
  GATE_MISS: 'gate_miss',   // a = length of the chain that broke
  PICKUP: 'pickup', DROPOFF: 'dropoff', // bus modes: a = passengers, b = points
  BOARD: 'board', ARRIVE: 'arrive', // riding a bus as a passenger: a = index in traffic.lines
});

/* Ordered events that go through net.send and reach every device at the same tick. */
export const NET = Object.freeze({ OCCUPY: 'OCCUPY', VACATE: 'VACATE', BLOCK_ON: 'BLOCK_ON', BLOCK_OFF: 'BLOCK_OFF',
  PASS: 'PASS', CARS: 'CARS' }); // CARS: how much comes up the road of a level (traffic/climb.js), only ever said by the relay. // PASS: a skater rode through a blocked junction; traffic ignores it, modes/block.js scores it
