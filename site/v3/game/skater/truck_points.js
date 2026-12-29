/* Where the parts of a reverse kingpin truck sit, seen from the side: the one place that says so, for the picture (render/board.js) and the truck model (tools/gear-lab). No DOM, deterministic.
     truckPoints(truck)   a truck as the tuning page keeps it (skater/workshop.js), in mm and degrees
   x runs outward along the deck from the closest bolts, y down from the deck's underside; so the road is at large y, for the front truck and the rear one alike.
   Along the pivot line the order is axle, kingpin, pivot: from the bushings the pivot goes outward and UP into the baseplate, the axle inward and DOWN. That slope is what turns the wheels into the lean, and the kingpin, square to it, points outward and down with its nut.
   Heights and places add up as mountTruck in hardware.js adds them; tests_js/game/workshop.test.mjs holds the two together. */
import { sin, cos, PI } from '../core/dmath.js';

export function truckPoints(t) {
  const a = (t.angle * PI) / 180, s = sin(a), c = cos(a), pad = (t.riser || 0) * 3.175, out = [c, -s], down = [s, c]; // out: along the pivot line toward the pivot; down: along the kingpin toward the nut
  const hub = [t.kpo + t.kpb * s, pad + t.bpa + t.kpb * c], to = (n, m, from = hub) => [from[0] + n * out[0] + m * down[0], from[1] + n * out[1] + m * down[1]];
  return {
    pad, out, down, to, hub,                                    // hub: the middle between the bushings; to(n, m, from): n mm toward the pivot, m toward the nut
    foot: to(-t.offset, 0), axle: to(-t.offset, t.rake),        // foot: where the axle would be without rake
    tip: to(t.piv, 0), mouth: to(t.piv - t.cupDepth, 0),        // of the pivot, and of the cup it sits in
    seat: to(0, -(t.gap / 2 + t.bs.high)), nut: to(0, t.gap / 2 + t.rs.high), // the bushings' outer ends: on the baseplate, and under the washer at the nut
  };
}
