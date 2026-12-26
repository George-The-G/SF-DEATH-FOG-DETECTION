/* Building fronts by rule. Every building has a style from the city's records (spikes/pointcloud/fronts.py: year, use, height, material), two bytes each; the
   wall shader below draws the style. No pictures are loaded: a front is worked out from its style, the width and height of the wall, and the building's own number.
     const F = await readFronts(read, squares);        F(square, building) -> [style + 32 * ground floor, direction, corner]
     dressFronts(material)                              puts the styles in the place of the one wall look of game/render/city.js
   Row houses: one front fitted to the width of the wall, on the side that faces the street; plain walls beside, simple windows behind.
   All others: a grid of windows whose size, frame and glass depend on the style. */
import { FRONTS, FRONTS_BYTES, FRONTS_FOR } from './fronts_file.js';

/// The order is that of STYLES in spikes/pointcloud/fronts.py.
export const STYLES = ['plain', 'victorian', 'edwardian', 'marina', 'sunset', 'modern_house', 'old_apartment', 'mid_apartment', 'condo', 'warehouse', 'masonry_office',
  'concrete_tower', 'band_office', 'glass_office', 'glass_homes', 'civic', 'church', 'shed', 'fins', 'pyramid', 'garage', 'store'];

/** The unpacked file -> for each square the four bytes of each building: style + 32 x ground floor, direction of the street (256 = once round), corner, 0. */
export function parseFronts(buffer, squares) {
  const u8 = new Uint8Array(buffer), n = squares.reduce((s, q) => s + q.foot.length, 0); if (u8.length !== n * 2) throw new Error('fronts: not for these buildings');
  let first = 0; return squares.map(({ parts: P, foot }) => {
    const out = new Uint8Array(foot.length * 4); let id = -1;
    for (let k = 0; k < P.length; k += 9) if (P[k + 8] !== id) { // the building's directions are those of its first part
      id = P[k + 8]; const side = u8[n + first + id], c = Math.cos(P[k + 2]), s = Math.sin(P[k + 2]), [x, z] = [[c, -s], [-s, -c], [-c, s], [s, c]][side & 3];
      out.set([u8[first + id], Math.round(Math.atan2(z, x) * 128 / Math.PI) & 255, side >> 2, 0], id * 4);
    }
    first += foot.length; return out;
  });
}
/// get(file, bytes) -> the unpacked file. city: the file of buildings in use; null when the fronts are not for it.
export const loadFronts = async (get, city, squares) => (city === FRONTS_FOR ? parseFronts(await get(FRONTS, FRONTS_BYTES), squares) : null);

const c = (hex) => `vec3(${[16, 8, 0].map((s) => (((hex >> s & 255) / 255) ** 2.2).toFixed(4)).join()})`;
const pick = (...hex) => `pick(r1, ${hex.map(c).join(', ')})`; // four colours to choose from

// @sec: vertex
const VS_HEAD = `attribute vec4 aFront; varying vec4 vF; // along the wall and its width (m), style + 32 x ground floor, 1 = faces a street, .5 = the back, 0 = a side
`;
/// After everything else: \`n\` is the wall's direction in the scene, \`sc\` the size of the part.
const VS_END = (solid) => `
      { vec3 t = vec3(normal.z, 0., -normal.x); float wide, along;
        ${solid ? `if (normal.z > 1.5) { wide = (sc.x + sc.z) * 1.5708; along = normal.x * (sc.x + sc.z) * .25; }
        else { t = abs(normal.x) > .5 ? vec3(0., 0., -sign(normal.x)) : vec3(sign(normal.z), 0., 0.); wide = dot(abs(t), sc); along = dot(position * t, sc) * .5 + wide * .5; }`
    : `float l = length(t); t /= max(l, .001); wide = abs(t.x) > .02 && abs(t.z) > .02 ? .2588 * sc.x : dot(abs(t), sc); along = dot(position * t, sc) + wide * .5;`}
        ${solid ? 'mat3 turn = mat3(instanceMatrix[0].xyz / sc.x, vec3(0., 1., 0.), instanceMatrix[2].xyz / sc.z); n = normalize(turn * ((n * turn) / sc)); vN = n; vRoof = step(.6, abs(n.y)); // the slope as it is once the part is stretched: a steep one is a wall' : ''}
        vec2 out_ = normalize(n.xz + vec2(1e-5)), f = vec2(cos(aFront.y * .0245437), sin(aFront.y * .0245437)); float a = dot(out_, f), b = dot(out_, vec2(f.y, -f.x));
        float street = aFront.z > 2.5 || a > .6 || (aFront.z > .5 && aFront.z < 1.5 && b > .6) || (aFront.z > 1.5 && b < -.6) ? 1. : a < -.6 ? .5 : 0.;
        vF = vec4(along, wide, aFront.x, street); }
}`;

// @sec: fragment
const FS_HEAD = `varying vec4 vF;
  vec3 pick(float r, vec3 a, vec3 b, vec3 c, vec3 d){ return r < .25 ? a : r < .5 ? b : r < .75 ? c : d; }
  float span(float v, float a, float b, float w){ return smoothstep(a - w, a + w, v) - smoothstep(b - w, b + w, v); }
  float rect(vec2 p, vec2 a, vec2 b, vec2 w){ return span(p.x, a.x, b.x, w.x) * span(p.y, a.y, b.y, w.y); }
  float line(float v, float at, float half_, float w){ return span(v, at - half_, at + half_, w); }
  vec3 roofTone(float st, float seed){ float k = fract(seed * 5.13); // most roofs are grey (REPORT.md: 12% have a colour)
    if (st > 2.5 && st < 3.5 && k < .3) return ${c(0xa8623f)}; return mix(${c(0x6d6e72)}, ${c(0xa9a69e)}, fract(seed * 17.9)) * (st > 9.5 && st < 15.5 ? 1.1 : .9); }
`;

const WALL = `
      float st = floor(mod(vF.z + .5, 32.)), low = floor((vF.z + .5) / 32.), W = floor(vF.y * 20. + .5) / 20. + .003, H = floor(vTop * 20. + .5) / 20. + .003, /* exact per wall: noise in them would change the number of windows from one pixel to the next */ u = vF.x, y = vUv.y, r1 = fract(seed * 7.77), r2 = fract(seed * 13.31), r3 = fract(seed * 3.77);
      vec2 aa = clamp(vec2(fwidth(u), fwidth(y)), .004, 9.) * .7;
      bool gable = H > 900., street = vF.w > .75, house = st > .5 && st < 5.5;
      // what a style is made of: colour, trim, floor height, bay width, window (half width, foot, head as shares of its field), panes, how much the glass mirrors
      vec3 wall = own, trim = own * 1.25, tint = vec3(.8, .9, 1.); float fh = 3.1, bw = 3., hw = .24, wl = .3, wh = .78, edge = .5, gh = 0., top = .7, panes = 2., mirror = .25, lit = 1., rim = .09, arch = 0., bare = 0., pier = 0., cornice = .3;
      if (st < 1.5) { if (st > .5) { wall = ${pick(0xb9cbd3, 0xe3cf9f, 0xc58f86, 0x9fb39a)}; if (r2 < .3) wall = ${pick(0x7e93ab, 0xf0e8d8, 0x8c7396, 0xd9a066)}; trim = ${c(0xfaf5ea)}; fh = 3.5; cornice = .7; hw = .2; wl = .2; wh = .82; } }
      else if (st < 2.5) { wall = ${pick(0xe6dcc6, 0xc9cfcf, 0xd8bfa3, 0xb7c3b2)}; trim = ${c(0xf7f2e8)}; fh = 3.3; cornice = .6; hw = .22; wl = .22; wh = .8; }
      else if (st < 3.5) { wall = ${pick(0xf2e6cf, 0xe9cfae, 0xe3c3b4, 0xf4efe4)}; trim = ${c(0xfbf7ee)}; cornice = .35; }
      else if (st < 4.5) { wall = ${pick(0xe8dcc0, 0xc7d6d6, 0xe6c9bd, 0xcfd8bf)}; if (r2 < .25) wall = ${pick(0xf0d99b, 0xb8c6dc, 0xf3f0e6, 0xd8b8c4)}; trim = ${c(0xf6f3ea)}; cornice = .2; }
      else if (st < 5.5) { wall = ${pick(0xcfcac0, 0x9a8f82, 0xe7e4dc, 0x7f8a8c)}; trim = ${c(0x4a4a4c)}; cornice = .12; hw = .32; wl = .18; wh = .85; }
      else if (st < 6.5) { wall = ${pick(0xb98468, 0xe0d2b6, 0x9c6450, 0xd2c5ae)}; trim = ${c(0xefe6d2)}; fh = 3.2; bw = 2.7; hw = .21; wl = .24; wh = .78; cornice = .7; edge = .9; }
      else if (st < 7.5) { wall = ${pick(0xdcd5c6, 0xc9b99f, 0xb9c4c4, 0xe2d6c4)}; trim = mix(wall * .62, ${c(0x6f8f96)}, step(.5, r2)); fh = 2.8; bw = 3.6; hw = .36; wl = .36; wh = .84; rim = .05; cornice = .15; }
      else if (st < 8.5) { wall = ${pick(0xd9d6cf, 0xa9a49b, 0xc48b62, 0x70777c)}; trim = ${c(0x3c3f43)}; fh = 3.; bw = 3.3; hw = .36; wl = .1; wh = .88; rim = .06; mirror = .4; cornice = .1; }
      else if (st < 9.5) { wall = ${pick(0xc7bfb0, 0xa86e55, 0xb5b3ab, 0x8f6a58)}; trim = wall * .8; fh = 4.6; bw = 5.4; hw = .41; wl = .22; wh = .86; panes = 5.; rim = .05; cornice = .25; pier = .5; lit = .4; }
      else if (st < 10.5) { wall = ${pick(0xddd0b4, 0xc9b594, 0xe6dfd0, 0xb08a6c)}; trim = wall * 1.18; fh = 3.7; bw = 2.7; hw = .25; wl = .2; wh = .8; cornice = 1.; edge = .8; rim = .1; pier = .35; }
      else if (st < 11.5) { wall = ${pick(0xd8d2c4, 0xb9b2a4, 0x7d6a5e, 0xe5e1d8)}; trim = wall; fh = 3.8; bw = 1.9; hw = .3; wl = .06; wh = .8; panes = 1.; rim = 0.; mirror = .35; pier = .9; cornice = .1; tint = vec3(.62, .66, .7); }
      else if (st < 12.5) { wall = ${pick(0xd5d0c4, 0xb7a68e, 0xc4c8c8, 0xe4e0d6)}; trim = wall; fh = 3.8; bw = 1.6; hw = .47; wl = .4; wh = .9; panes = 1.; rim = 0.; mirror = .45; cornice = .1; tint = vec3(.5, .56, .6); }
      else if (st < 13.5) { wall = ${pick(0x6f8796, 0x5f7f86, 0x7c8288, 0x5d6f86)}; trim = ${c(0xaab4ba)}; fh = 3.9; bw = 1.5; hw = .47; wl = .26; wh = .985; panes = 1.; rim = 0.; mirror = .85; edge = 0.; cornice = 0.; tint = r2 < .3 ? vec3(.62, .86, .84) : r2 < .7 ? vec3(.66, .82, 1.) : vec3(.78, .84, .9); }
      else if (st < 14.5) { wall = ${pick(0xe6e7e6, 0xcfd3d4, 0xe9e4da, 0xbfc7cb)}; trim = wall; fh = 3.1; bw = 1.7; hw = .465; wl = .13; wh = .99; panes = 1.; rim = 0.; mirror = .7; edge = 0.; cornice = 0.; tint = r2 < .5 ? vec3(.66, .84, .94) : vec3(.6, .8, .82); }
      else if (st < 15.5) { wall = ${pick(0xe0dac9, 0xd6cdb8, 0xc9c3b4, 0xe8e3d6)}; trim = wall * 1.15; fh = H > 14. ? 5.2 : 4.; bw = 4.2; hw = .19; wl = .14; wh = .82; cornice = .9; edge = 1.; pier = .45; lit = .5; arch = step(.5, r2); }
      else if (st < 16.5) { wall = ${pick(0xeee7d8, 0xd9c7a8, 0xa9654c, 0xd6d2c8)}; trim = wall * 1.15; fh = max(H - 1.5, 4.); bw = 4.6; hw = .13; wl = .22; wh = .72; arch = 1.; panes = 3.; cornice = .4; edge = 1.2; lit = .3; }
      else if (st < 17.5) { wall = ${pick(0xb9b8b2, 0x98a0a2, 0xc9c2b2, 0x8a857c)}; trim = wall; bare = 1.; }
      else if (st < 18.5) { wall = ${c(0xeef1f3)}; trim = wall; fh = 4.5; bw = 1.52; hw = .42; wl = .2; wh = .93; panes = 1.; rim = 0.; mirror = .75; edge = 0.; cornice = 0.; top = 0.; tint = vec3(.68, .86, 1.); }
      else if (st < 19.5) { wall = ${c(0xf1eee6)}; trim = wall; fh = 3.8; bw = 2.1; hw = .37; wl = .36; wh = .82; panes = 1.; rim = 0.; cornice = 0.; edge = 1.; top = 0.; }
      else if (st < 20.5) { wall = ${pick(0xc4c0b6, 0xaeaca6, 0xd3cdbf, 0x9d9a94)}; trim = wall; fh = 3.; bw = 7.5; hw = .46; wl = .38; wh = .95; panes = 0.; rim = 0.; mirror = 0.; lit = 0.; }
      else { wall = ${pick(0xe4dac4, 0xc4a58c, 0xb9c1bd, 0xd9cfbe)}; trim = ${pick(0x7d4a3c, 0x3d5a5e, 0x4b4b50, 0x8a6b3a)}; fh = 3.4; bw = 3.2; cornice = .35; }
      wall = mix(vec3(dot(wall, vec3(.2126, .7152, .0722))), wall, .82) * (.86 + .22 * r3); if (house && !street) trim = wall; own = wall;

      float open_ = 0., frame = 0., deep = 0., on = 0., room = 1., shade = 1., tilt = 0., warmth = 0.; vec2 id = vec2(0.), f = vec2(.5); // the opening here, its frame, shadow in it, lit or not
      vec3 paintOver = own; float over = 0., light_ = 0.; // doors, awnings and signs lie over the wall
      float inWall = step(0., y) * step(y, H - .05), far = 0.;
      #define PUT(col_, amount_) { float k_ = (amount_); paintOver = mix(paintOver, col_, k_); over = max(over, k_); }
      if (gable || bare > .5 || W < 1.1) { if (bare > .5 && !gable) shade *= .94 + .06 * step(.5, fract(u * 1.6)) * (1. - smoothstep(.1, .4, aa.x)); }
      else if (house && street && W < 13.5 && H < 19.) {
        // ---- one house front, fitted to the wall. m: mirrored for every other house
        bool raised = st < 2.5; float m = r2 < .5 ? u : W - u, gar = low > .5 && low < 1.5 ? 1. : 0.; gh = low > 1.5 ? 3.9 : gar > .5 ? 2.7 : raised ? (H > 8. ? 1.3 : .6) : .5; if (H < 5.) gh = min(gh, .5);
        float floors = max(1., floor((H - gh - cornice) / fh + .35)), each_ = (H - gh - cornice) / floors, v = (y - gh) / each_, fl = floor(v); f.y = fract(v); far = clamp(max(aa.x / 1.3, aa.y / 1.6) - .25, 0., 1.);
        float above = step(gh, y) * step(y, H - cornice), b0, b1; // the bay, or the wide window
        if (st < 1.5) { b0 = .05 * W; b1 = .6 * W; } else if (st < 2.5) { b0 = .06 * W; b1 = .56 * W; } else if (st < 3.5) { b0 = .14 * W; b1 = .72 * W; } else if (st < 4.5) { b0 = .1 * W; b1 = .62 * W; } else { b0 = .06 * W; b1 = .66 * W; }
        float t = (m - b0) / (b1 - b0), wa = aa.x / (b1 - b0), ya = aa.y / each_, inBay = step(0., t) * step(t, 1.), bay = raised ? 1. : st < 3.5 ? step(.45, r3) : 0.;
        if (raised && W > 6.8 && st > 1.5 && t > 1.) { t = (W - .06 * W - m) / (.32 * W); wa = aa.x / (.32 * W); inBay = step(0., t) * step(t, 1.); id.x = 4.; } // flats have a bay on both sides
        if (bay > .5) { tilt = inBay * above * (t < .24 ? -1. : t > .76 ? 1. : 0.); shade *= 1. - .3 * above * (span(m, b1, b1 + .35, aa.x) + span(m, b0 - .3, b0, aa.x)) * (1. - far); }
        if (inBay > .5) {
          if (raised) { open_ = max(rect(vec2(t, f.y), vec2(.31, wl), vec2(.69, wh), vec2(wa, ya)), max(rect(vec2(t, f.y), vec2(.06, wl), vec2(.19, wh), vec2(wa, ya)), rect(vec2(t, f.y), vec2(.81, wl), vec2(.94, wh), vec2(wa, ya))));
            frame = max(rect(vec2(t, f.y), vec2(.27, wl - .05), vec2(.73, wh + .06), vec2(wa, ya)), max(rect(vec2(t, f.y), vec2(.03, wl - .05), vec2(.22, wh + .06), vec2(wa, ya)), rect(vec2(t, f.y), vec2(.78, wl - .05), vec2(.97, wh + .06), vec2(wa, ya))));
            f.x = t; id.x += t < .25 ? 1. : t < .75 ? 2. : 3.; deep = smoothstep(wh - .12, wh, f.y); open_ *= 1. - .8 * line(f.y, .5 * (wl + wh), .012, ya) * (1. - far); }
          else { float lo = st > 4.5 ? .12 : .26, hi = st < 3.5 && fl < .5 ? .82 - .55 * pow(abs(t - .5), 2.) * step(r1, .6) : .82; vec2 a = vec2(.06, lo), b = vec2(.94, hi); open_ = rect(vec2(t, f.y), a, b, vec2(wa, ya)); frame = rect(vec2(t, f.y), a - vec2(.035, .05), b + vec2(.035, .04), vec2(wa, ya)); f.x = t; id.x = 1.; deep = smoothstep(hi - .1, hi, f.y);
            float bar = st > 4.5 ? line(t, .5, .012, wa) : max(line(t, .27, .014, wa), line(t, .73, .014, wa)); open_ *= 1. - .85 * bar * (1. - far); }
        } else if (id.x < .5 && t > 1.) { // the narrow part beside it: a window over the entry
          float s = (m - b1) / (W - b1), sa = aa.x / (W - b1); open_ = rect(vec2(s, f.y), vec2(.3, wl), vec2(.7, wh), vec2(sa, ya)); frame = rect(vec2(s, f.y), vec2(.24, wl - .05), vec2(.76, wh + .05), vec2(sa, ya)); id.x = 7.; f.x = s; deep = smoothstep(wh - .12, wh, f.y);
          if (raised && fl < .5) { float door = rect(vec2(s, y - gh), vec2(.26, 0.), vec2(.74, 2.5), vec2(sa, aa.y)); open_ *= 0.; frame = rect(vec2(s, y - gh), vec2(.16, 0.), vec2(.84, 2.8), vec2(sa, aa.y)); PUT(${pick(0x6b3a2c, 0x2f4a52, 0x7a5a34, 0x3b3b40)}, door) light_ = door * smoothstep(1.9, 2.1, y - gh) * step(.4, r3); }
        }
        id.y = fl; open_ *= above; frame *= above; open_ = mix(open_, .3 * above, far); frame = mix(frame, .4 * above, far);
        if (y < gh) { open_ = 0.; frame = 0.; float g0 = .08 * W, g1 = min(g0 + (W > 9. ? 4.8 : 2.7), .62 * W);
          if (low > 1.5) { open_ = span(u, .35, W - .35, aa.x) * span(y, .6, 2.9, aa.y) * step(.07, abs(fract(u / 1.6) - .5)); lit = 3.; id = vec2(floor(u / 4.), -1.); f = vec2(.5, y / 3.); deep = 0.; PUT(trim * mix(vec3(1.), ${pick(0x9c3b32, 0x2f5d50, 0x31486b, 0xc58b2d)}, .85), span(y, 3., 3.6, aa.y)) warmth = 1.; }
          else if (gar > .5) { float d = rect(vec2(m, y), vec2(g0, .05), vec2(g1, 2.25), aa), panel = 1. - .16 * step(.86, fract(y / .56)) * (1. - far); PUT(mix(trim, wall * .7, step(.55, r1)) * .92 * panel, d) shade *= 1. - .35 * rect(vec2(m, y), vec2(g0, 2.08), vec2(g1, 2.25), aa) * (1. - far);
            float e0 = max(g1 + .5, .7 * W), door = rect(vec2(m, y), vec2(e0, 0.), vec2(min(e0 + 1.15, W - .3), 2.3), aa); PUT(${c(0x4a3a30)}, door) if (st > 3.5) shade *= 1. - .3 * rect(vec2(m, y), vec2(e0 - .3, 0.), vec2(W - .15, 2.5), aa); }
          else { float s = step(b1, m); shade *= 1. - .16 * s * step(.5, fract(y / .19)) * (1. - smoothstep(.04, .12, aa.y)); PUT(${c(0xa39c90)}, s * .7) } }
        // cornice, brackets, a belt between the floors; Marina houses may carry a strip of tiles
        float crown = step(H - cornice, y); PUT(st > 2.5 && st < 3.5 && r2 < .55 ? ${c(0xb0613f)} * (.8 + .3 * step(.5, fract(u * 3.2))) : trim, crown) if (raised) { shade *= 1. - .4 * step(.62, fract(u / .55)) * span(y, H - cornice, H - cornice * .45, aa.y) * (1. - far); PUT(trim, above * line(f.y, .035, .03, ya) * .85) }
        shade *= 1. - .3 * span(y, H - cornice - .3, H - cornice, aa.y);
      } else {
        // ---- a grid of windows. A house's side is nearly blank, its back plain
        if (house) { bw = 3.2; hw = .17; edge = .8; rim = .04; if (!street && vF.w < .25) bw = 5.; }
        if (low > 1.5 && street) gh = st > 9.5 ? 5. : 4.1;
        float tall = H > 26. ? 1. : 0., usable = H - gh - max(top, cornice), fy = tall > .5 ? fh * (.96 + .08 * r2) : usable / max(1., floor(usable / fh + .4)), nx = max(1., floor((W - 2. * edge) / bw + .5)), bx = (W - 2. * edge) / nx;
        vec2 g = vec2((u - edge) / bx, (y - gh) / fy), ga = aa / vec2(bx, fy); id = floor(g); f = fract(g); far = clamp(max(ga.x, ga.y) * 2.6 - .35, 0., 1.);
        float inside = step(0., g.x) * step(g.x, nx) * step(0., g.y) * step(y, H - max(top, cornice)), head = wh;
        if (pier > 0. && st > 9.5 && st < 10.5) { float cap = step(H - cornice - fy * 1.05, y), foot_ = step(y, gh + fy); arch = max(arch, cap); hw += .07 * foot_; }
        if (arch > .5) head = wh - 1.6 * (f.x - .5) * (f.x - .5) * bx / fy * (st > 15.5 ? 9. : 1.6);
        open_ = rect(f, vec2(.5 - hw, wl), vec2(.5 + hw, head), ga); frame = rim > 0. ? rect(f, vec2(.5 - hw - rim, wl - rim), vec2(.5 + hw + rim, head + rim * .8), ga) : 0.;
        float bars = 0.; if (panes > 1.5) { float q = (f.x - .5 + hw) / (2. * hw) * panes; bars = 1. - smoothstep(.03, .03 + ga.x * panes / hw, abs(fract(q + .5) - .5)); if (panes > 2.5) bars = max(bars, line(fract((f.y - wl) / (wh - wl) * 4. + .5), .5, .04, ga.y * 6.)); }
        open_ *= 1. - .8 * bars * (1. - smoothstep(0., .5, far)); deep = rim > 0. || pier > 0. ? smoothstep(head - .1, head, f.y) : 0.;
        float share = 2. * hw * (wh - wl);
        if (house) { float some = vF.w < .25 ? .3 : .75; float has = step(h12(id + seed * 37.), some); open_ *= has; frame *= has; share *= some; }
        // what sets a style apart
        if (st > 5.5 && st < 6.5 && street && r3 < .55 && H > 10.) { float q = abs(u - W * .5), e = step(q, 1.7) * step(gh + fy, y) * step(y, H - fy * .7); PUT(${c(0x2a2a2c)}, e * max(line(f.y, .1, .022, ga.y), line(abs(fract((u - W * .5) / 1.7 + f.y * (mod(id.y, 2.) < .5 ? 1. : -1.)) - .5), .0, .025, aa.x)) * (1. - far) * .85) } // fire escape
        if (st > 6.5 && st < 7.5) { PUT(trim, span(f.x, .5 - hw, .5 + hw, ga.x) * span(f.y, .04, wl, ga.y) * inside * .8 * (1. - far * .5)) }
        if (st > 7.5 && st < 8.5) { float stack = step(.5, h12(vec2(floor(id.x / 2.), seed * 31.))); PUT(mix(wall * .5, ${c(0xb5794c)}, step(.5, r2)), stack * inside * .8) }
        if (st > 8.5 && st < 9.5 && street && id.y < .5) { float d = step(.6, h12(vec2(id.x, seed * 53.))); PUT(${c(0x7e8488)} * (.85 + .15 * step(.5, fract(y * 3.))), d * rect(f, vec2(.14, 0.), vec2(.86, .74), ga)) if (d > .5) { open_ = 0.; frame = 0.; } }
        if (st > 13.5 && st < 14.5) { float deck = step(.62, h12(vec2(floor(id.x / 3.), seed * 71.))); shade *= 1. - .35 * deck * span(f.y, .55, 1., ga.y) * (1. - far); PUT(wall, deck * span(f.y, .02, .3, ga.y) * .6 * (1. - far)) }
        if (pier > 0.) { shade *= 1. + .12 * pier * (step(hw, abs(f.x - .5)) - .4) * (1. - far); if (st > 14.5 && st < 15.5) shade *= 1. - .14 * span(abs(f.x - .5), hw + .06, hw + .12, ga.x) * (1. - far); }
        if (st > 17.5 && st < 18.5) { float crown = smoothstep(262., 263., y); // fins and sunshades stand before the glass; the crown is an open lattice that glows at night
          float fin = line(abs(f.x - .5), .5, .06, ga.x), shadeBar = line(f.y, .1, .09, ga.y); PUT(${c(0xf6f8fa)}, max(mix(fin, .12, far), mix(shadeBar, .18, far)) * .95) open_ = mix(open_, .55, crown); lit *= 1. - crown; light_ = crown * (.25 + .5 * h12(floor(vec2(u / 3., y / 4.5 + 9.)))); shade *= 1. - .25 * span(f.y, .8, 1., ga.y) * (1. - far); }
        if (st > 18.5 && st < 19.5) { float solidTop = step(212., y); inside *= 1. - solidTop; PUT(${c(0xc9ced2)}, solidTop) }
        if (st > 19.5 && st < 20.5) { deep = .6; }
        open_ = mix(open_, share, far) * inside; frame = mix(frame, share * .5 * step(.001, rim), far) * inside;
        if (y < gh) { // shops
          float q = fract(u / 4.2), n_ = floor(u / 4.2); open_ = span(q, .06, .94, aa.x / 4.2) * span(y, .5, gh - 1.2, aa.y); open_ *= 1. - .8 * line(q, .36, .008, aa.x / 4.2) * (1. - far); frame = 0.; deep = 0.; id = vec2(n_, -1.); f = vec2(q, y / gh); lit = 3.; warmth = 1.;
          vec3 sign_ = h12(vec2(n_, seed * 19.)) < .5 ? ${pick(0x9c3b32, 0x2f5d50, 0x31486b, 0xc58b2d)} : ${pick(0xe6dcc4, 0x3a3a3e, 0x6b2f45, 0x4c6f7f)}; PUT(sign_, span(y, gh - 1.05, gh - .4, aa.y) * step(.04, q) * step(q, .96)) }
        if (cornice > .2) { PUT(trim, step(H - cornice, y)) shade *= 1. - .32 * span(y, H - cornice - .5, H - cornice, aa.y); }
        if (st > 9.5 && st < 10.5) { PUT(trim, line(y, gh + fy, .22, aa.y)) PUT(trim, line(y, H - cornice - fy * 1.05, .2, aa.y)) }
      }
      open_ *= inWall * uDetail; frame *= inWall * (1. - open_);

      // ---- light: walls turned by a bay, sky and neighbours in the glass, lit rooms
      vec3 bent = n; if (tilt != 0.) { vec3 along = vec3(n.z, 0., -n.x); if (house && r2 >= .5) along = -along; bent = normalize(n + along * tilt * .85); }
      vec3 fall = mix(uGround, uSkyLight, .5) + uKey * max(dot(bent, uKeyDir), 0.);
      vec3 skin = mix(mix(own, trim, frame), paintOver, over);
      col = skin * fall * shade;
      vec3 eye = normalize(cameraPosition - vW), back = reflect(-eye, n); float graze = pow(1. - clamp(dot(eye, n), 0., 1.), 4.), up = smoothstep(-.25, .5, back.y + .06 * (h12(id + seed * 7.) - .5) * (1. - far));
      vec3 seen = mix(uGround * .5 + uSkyLight * .16, uSkyLight * .62, up) * tint, dark = mix(uSkyLight * mix(.06, .2, f.y), vec3(.012, .017, .028), uNight);
      vec3 glass = mix(dark, seen, clamp(mirror + graze * .7, 0., 1.)) + uKey * tint * .35 * mirror * pow(max(dot(back, uKeyDir), 0.), 24.); glass *= 1. - .55 * deep;
      col = mix(col, glass, open_);
      float whim = h12(id + seed * 91.7), business = step(9.5, st) * step(st, 13.5) + step(17.5, st) * step(st, 19.5); if (business > .5) lit *= .7; if (business > .5) whim = mix(whim, h12(vec2(floor(id.x / 6.), id.y) + seed * 17.), .7); // offices are lit by the floor
      on = step(1. - min(uLit * lit, .95), whim); on = mix(on, min(uLit * lit, .95), far);
      vec3 lamp = mix(mix(vec3(1., .55, .2), vec3(1., .82, .5), h12(id.yx + 3.1)), vec3(.95, .92, .82), business * .7 + (1. - business) * step(.92, h12(id + 7.7))); if (warmth > .5) lamp = vec3(1., .74, .42);
      glow += lamp * on * open_ * (.62 + .5 * smoothstep(.3, .82, f.y) * (1. - far)) * uNight * (.42 + .4 * h12(id + 1.3)) + vec3(1., .8, .5) * light_ * uNight * inWall * (st > 17.5 ? vec3(.7, .9, 1.3) : vec3(.8));
      glow += vec3(.16, .085, .03) * uNight * (1. - smoothstep(0., 7., y));
      col *= 1. - .35 * (1. - smoothstep(0., 2.2, y)); // contact shade
      face = (1. - mix(.34, .12, uNight) * open_) * (.86 + .24 * smoothstep(0., max(min(H, 400.), 4.), y)) * shade;
      #ifdef HOSTED
      onMap *= mix(vec3(1.), skin / max(dot(skin, vec3(.2126, .7152, .0722)), .02) * (.75 + .5 * dot(skin, vec3(.2126, .7152, .0722))), .45); // from high up the map stays blue, but glass, brick and paint can still be told apart
      #endif
`;

/** m: a copy of the app's wall material (city/laser.js, together()). solid: for the tapered and rounded shapes. */
export function dressFronts(m, solid = false) {
  const a = m.fragmentShader.indexOf('/*WALL*/'), b = m.fragmentShader.indexOf('/*WALL END*/'), roof = 'vec3 onMap = vMapCol;'; if (a < 0 || b < a || !m.fragmentShader.includes(roof)) throw new Error('fronts: the wall shader has changed');
  m.fragmentShader = FS_HEAD_IN(m.fragmentShader.slice(0, a) + WALL + m.fragmentShader.slice(b)).replace(roof, `if (vRoof > .5) own = roofTone(floor(mod(vF.z + .5, 32.)), seed) * .8;\n    ${roof}`);
  m.vertexShader = VS_HEAD + m.vertexShader.replace(/\}\s*$/, VS_END(solid));
  return m;
}
const FS_HEAD_IN = (fs) => fs.replace('void main(){', `${FS_HEAD}  void main(){`);
