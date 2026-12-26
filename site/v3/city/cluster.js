/* Pins that would cover each other are gathered under one of them, so that none disappears without a trace. No DOM, no three.js. */
const WIDE = 74, HIGH = 34; // two pins closer than this on screen (px) would cover each other

/** pins = [{ x, y, solo }] in order of importance, y the foot of the pin on screen. solo: always stands on its own, such as your own skater.
    Fills in lead (the pin it stands for or is gathered under), size (how many a lead stands for) and y (moved up where a pin has to clear a solo one, or down where up would be over `top`). */
export function gather(pins, top = -Infinity) {
  const leads = [];
  for (const p of pins) {
    p.lead = p; p.size = 1; let step = -HIGH;
    for (let tries = 0; tries <= leads.length; tries++) {
      const hit = leads.find((q) => Math.abs(q.x - p.x) < WIDE && Math.abs(q.y - p.y) < HIGH); if (!hit) break;
      if (!hit.solo && !p.solo) { p.lead = hit; hit.size++; break; }
      if (hit.y + step < top) step = HIGH; p.y = hit.y + step;
    }
    if (p.lead === p) leads.push(p);
  }
  return leads;
}
