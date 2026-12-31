/* Water and shoreline for the ground shader. Paste WATER_GLSL above main() of a fragment shader and call
     col = waterShade(col, worldPos, h, time, night);
   col      the lit ground colour, linear, before tone mapping and fog
   worldPos the fragment in scene units (cameraPosition is in the same space)
   h        true height in metres (scene y / VIEW_EX); the sea is at 0
   time     seconds, for the ripples; a constant gives still water
   night    0 (day) to 1
   Land comes back unchanged but for a pale strip along the shore. Needs derivatives (WebGL 2). */
export const WATER_GLSL = `
  float wHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(wHash(i), wHash(i + vec2(1., 0.)), f.x), mix(wHash(i + vec2(0., 1.)), wHash(i + vec2(1., 1.)), f.x), f.y); }
  vec3 waterShade(vec3 col, vec3 wp, float h, float time, float night){
    float wh = max(fwidth(h), .02);
    float edge = h + (wNoise(wp.xz / 23.) - .5) * .3 * (1. - smoothstep(4., 16., length(fwidth(wp.xz)))); // the shore is not the terrain's straight triangles
    float sea = 1. - smoothstep(.55 - wh, .55 + wh, edge);
    float shore = (1. - smoothstep(wh * .8, wh * 2.2, abs(edge - .7))) * (1. - smoothstep(.6, 2., wh));
    float dist = distance(wp, cameraPosition);
    vec3 view = (cameraPosition - wp) / max(dist, 1.);
    // ripples fade out where a wave is smaller than a few pixels, or they would sparkle
    float px = length(fwidth(wp.xz));
    vec2 p = wp.xz;
    float w1 = wNoise(p / 38. + vec2(time * .09, time * .05)) - .5;
    float w2 = wNoise(p / 11. - vec2(time * .16, -time * .11)) - .5;
    float ripple = w1 * (1. - smoothstep(8., 30., px)) + w2 * .6 * (1. - smoothstep(2., 8., px));
    float swell = wNoise(p / 420. + vec2(time * .012, 0.)) - .5;              // broad patches of wind on the bay, visible from high up
    float fres = pow(1. - clamp(view.y, 0., 1.), 3.);                         // flat views pick up the sky
    vec3 deep = mix(vec3(.022, .085, .13), vec3(.004, .012, .028), night);
    vec3 sky = mix(vec3(.30, .42, .55), vec3(.028, .045, .085), night);
    vec3 water = mix(deep, sky, clamp(fres * .85 + .06 + ripple * .28 + swell * .12, 0., 1.));
    float glint = smoothstep(.34, .62, ripple) * fres;                        // moon or sun off the wave tops
    water += mix(vec3(.55, .5, .4), vec3(.09, .11, .17), night) * glint;
    vec3 surf = mix(vec3(.45, .5, .52), vec3(.075, .1, .14), night);
    col = mix(col, water, sea);
    return mix(col, surf, shore * .45);
  }`;

/** The same water on a plain map ground (a lit material whose geometry is stretched ex times in height). wet(scene): call it before each picture. */
export function wetGround(mat, ex) {
  const night = { value: 1 }, time = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNightW: night, uTimeW: time });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWw = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWw; uniform float uNightW, uTimeW;\n${WATER_GLSL}`)
      .replace('#include <opaque_fragment>', `outgoingLight = waterShade(outgoingLight, vWw, max(vWw.y / ${ex.toFixed(3)}, 0.), uTimeW, uNightW);\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'wetground' + ex;
  return { wet({ userData: u }) { night.value = u.gameLight ? u.gameLight.night : u.waterNight ?? 1; time.value = u.waterTime || 0; } };
}
