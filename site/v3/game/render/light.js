/* The light of an hour, for the game's sky (sky.js) and for the map on its way into a level (../../overworld_flyover.js). No three.js. */
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Colours and levels for a sun elevation (degrees), fog amount 0..1 and low cloud cover 0..1. Colours are sRGB triples. bright: the clear mountain air of a level, a bluer sky and a stronger sun when there is no fog. */
export function lightFor(sunEl, fog, cloud = 0, bright = false) {
  const night = 1 - smooth(-8, 4, sunEl), dusk = smooth(-10, 0, sunEl) * (1 - smooth(2, 16, sunEl)), clear = bright ? 1 - smooth(0.12, 0.35, fog) : 0;
  const day = mix3(mix3([0.66, 0.72, 0.79], [0.56, 0.72, 0.90], clear), [0.80, 0.82, 0.84], fog), dark = mix3([0.07, 0.085, 0.15], [0.34, 0.325, 0.37], fog); // lit from below by the city: fog reads as fog at night
  const keyBase = mix3([0.95, 0.9, 0.8], [1.14, 1.04, 0.88], clear);
  const skyBase = mix3([0.85, 0.9, 1.0], [0.76, 0.86, 1.02], clear);
  const gndBase = mix3([0.5, 0.47, 0.43], [0.44, 0.40, 0.34], clear);
  return {
    night,
    fogColor: mix3(mix3(day, dark, night), [0.55, 0.38, 0.34], dusk * 0.6),
    skyLight: mix3(mix3(skyBase, [0.8, 0.81, 0.83], cloud), [0.42, 0.47, 0.66], night),
    ground: mix3(gndBase, [0.24, 0.18, 0.16], night),
    keyColor: mix3(mix3(keyBase, [0.26, 0.32, 0.48], night), [0.95, 0.55, 0.3], dusk).map((v) => v * (1 - 0.6 * fog) * (1 - 0.7 * cloud)),
  };
}
