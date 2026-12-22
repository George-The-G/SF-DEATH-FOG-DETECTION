/* Roof detail for the map's box buildings. Paste ROOF_GLSL above main() of a fragment shader and, on roof faces, call
     albedo = roofDetail(albedo, p, size, seed);
   albedo  roof colour before lighting, linear
   p       position on the roof in metres from its middle, p.x along the width, p.y along the depth
   size    width, depth, height of the building in metres
   seed    0..1, one fixed value per building (round it in the shader: interpolation noise would flicker)
   Adds a rim, a roofing material, and plant boxes, stair huts and skylights. Fades to a plain tone when a detail is smaller than a pixel.
   Needs derivatives (WebGL 2). */
export const ROOF_GLSL = `
  float rHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float rBox(vec2 p, vec2 c, vec2 half_, float aa){ vec2 d = abs(p - c) - half_; return 1. - smoothstep(-aa, aa, max(d.x, d.y)); }
  vec3 roofDetail(vec3 albedo, vec2 p, vec3 size, float seed){
    float aa = max(max(fwidth(p.x), fwidth(p.y)), .02);
    vec2 half_ = size.xy * .5;
    float kind = fract(seed * 13.37);
    vec3 tint = kind < .45 ? vec3(.82, .82, .86)          // tar
              : kind < .8 ? vec3(1.08, 1.06, 1.0)         // gravel
              : kind < .92 ? vec3(1.3, 1.32, 1.36)        // white membrane
              : vec3(1.25, .82, .68);                     // tile red
    vec3 col = albedo * tint;
    float fine = 1. - smoothstep(.8, 2.5, aa);
    if (fine <= 0.) return col;
    col *= 1. + (rHash(floor(p * 1.3 + seed * 91.)) - .5) * .16 * (1. - smoothstep(.3, .9, aa));
    // rim: a bright coping with its shadow just inside
    float edge = min(half_.x - abs(p.x), half_.y - abs(p.y));
    col = mix(col, albedo * 1.45, (1. - smoothstep(.35 - aa * .5, .35 + aa * .5, edge)) * fine);
    col *= 1. - .28 * fine * smoothstep(.35, .5, edge) * (1. - smoothstep(.6, 1.3, edge));
    // boxes on a grid, a few cells filled; none where the roof is too small to hold one
    if (min(size.x, size.y) > 6.) {
      float cell = size.z > 25. ? 6. : 4.5;
      vec2 id = floor((p + half_) / cell), mid = (id + .5) * cell - half_;
      float r = rHash(id + seed * 57.);
      vec2 b = vec2(.6 + rHash(id + seed * 3.) * 1.1, .6 + rHash(id + seed * 7.) * 1.1);
      float inside = step(abs(mid.x) + b.x, half_.x - .8) * step(abs(mid.y) + b.y, half_.y - .8);
      float n = size.z > 25. ? .45 : .24;
      if (r < n && inside > 0.) {
        col *= 1. - .45 * rBox(p, mid + vec2(.55, .7), b, aa) * fine;                                 // its shadow
        vec3 top = r < n * .2 ? vec3(.22, .34, .46) : albedo * (1.15 + rHash(id) * .4);             // skylight, or plant
        col = mix(col, top, rBox(p, mid, b, aa) * fine);
      }
    }
    return col;
  }`;
