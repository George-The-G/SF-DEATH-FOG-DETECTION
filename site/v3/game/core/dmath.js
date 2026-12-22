/* Deterministic maths. Browsers may round Math.sin, exp and friends differently, so simulation code uses these instead.
   Only + - * / and Math.sqrt/abs/min/max/floor/round are used, which IEEE 754 fixes bit for bit. Coefficients are from fdlibm (public domain, Sun Microsystems). */
export const PI = 3.141592653589793, TAU = 6.283185307179586, HALF_PI = 1.5707963267948966;
const INV_PIO2 = 0.6366197723675814, PIO2_1 = 1.5707963267341256, PIO2_1T = 6.077100506506192e-11;
const LN2_HI = 0.6931471803691238, LN2_LO = 1.9082149292705877e-10, INV_LN2 = 1.4426950408889634;

const kSin = (r) => { const z = r * r; return r + r * z * (-0.16666666666666632 + z * (0.00833333333332249 + z * (-0.0001984126982985795 + z * (0.0000027557313707070068 + z * (-2.5050760253406863e-8 + z * 1.58969099521155e-10))))); };
const kCos = (r) => { const z = r * r; return 1 - 0.5 * z + z * z * (0.0416666666666666 + z * (-0.001388888888887411 + z * (0.00002480158728947673 + z * (-2.7557314351390663e-7 + z * (2.087572321298175e-9 + z * -1.1359647557788195e-11))))); };

/// Sine, accurate to about 1e-15 for |x| under 1e5 radians.
export function sin(x) {
  const k = Math.round(x * INV_PIO2), r = x - k * PIO2_1 - k * PIO2_1T, q = k - 4 * Math.floor(k / 4);
  return q === 0 ? kSin(r) : q === 1 ? kCos(r) : q === 2 ? -kSin(r) : -kCos(r);
}
/// Cosine, same range as sin.
export function cos(x) {
  const k = Math.round(x * INV_PIO2), r = x - k * PIO2_1 - k * PIO2_1T, q = k - 4 * Math.floor(k / 4);
  return q === 0 ? kCos(r) : q === 1 ? -kSin(r) : q === 2 ? -kCos(r) : kSin(r);
}
export const tan = (x) => sin(x) / cos(x);

const AT_HI = [0.4636476090008061, 0.7853981633974483, 0.982793723247329, 1.5707963267948966];
const AT_LO = [2.2698777452961687e-17, 3.061616997868383e-17, 1.3903311031230998e-17, 6.123233995736766e-17];
/// Arctangent.
export function atan(x) {
  if (x !== x) return x;
  const neg = x < 0; let a = neg ? -x : x, id = -1;
  if (a > 1e17) return neg ? -HALF_PI : HALF_PI;
  if (a >= 0.4375) {
    if (a < 0.6875) { id = 0; a = (2 * a - 1) / (2 + a); }
    else if (a < 1.1875) { id = 1; a = (a - 1) / (a + 1); }
    else if (a < 2.4375) { id = 2; a = (a - 1.5) / (1 + 1.5 * a); }
    else { id = 3; a = -1 / a; }
  }
  const z = a * a, w = z * z;
  const s1 = z * (0.3333333333333293 + w * (0.14285714272503466 + w * (0.09090887133436507 + w * (0.06661073137387531 + w * (0.049768779946159324 + w * 0.016285820115365782)))));
  const s2 = w * (-0.19999999999876483 + w * (-0.11111110405462356 + w * (-0.0769187620504483 + w * (-0.058335701337905735 + w * -0.036531572744216916))));
  const r = id < 0 ? a - a * (s1 + s2) : AT_HI[id] - ((a * (s1 + s2) - AT_LO[id]) - a);
  return neg ? -r : r;
}
/// Angle of (x, y) in -PI..PI, same argument order as Math.atan2.
export function atan2(y, x) {
  if (x === 0 && y === 0) return 0;
  if (Math.abs(x) >= Math.abs(y)) { const a = atan(y / x); return x > 0 ? a : (y >= 0 ? a + PI : a - PI); }
  const a = atan(x / y); return y > 0 ? HALF_PI - a : -HALF_PI - a;
}

/// 2 to an integer power, exact.
function pow2(k) { let r = 1, b = k < 0 ? 0.5 : 2, n = k < 0 ? -k : k; while (n > 0) { if (n & 1) r *= b; b *= b; n >>= 1; } return r; }
/// e to the x. Under about -700 gives 0.
export function exp(x) {
  if (x !== x) return x;
  if (x > 709.7) return Infinity; if (x < -700) return 0;
  const k = Math.round(x * INV_LN2), hi = x - k * LN2_HI, lo = k * LN2_LO, r = hi - lo, t = r * r;
  const c = r - t * (0.16666666666666602 + t * (-0.0027777777777015593 + t * (0.00006613756321437934 + t * (-0.0000016533902205465252 + t * 4.1381367970572385e-8))));
  const y = 1 - ((lo - (r * c) / (2 - c)) - hi);
  return k > 1000 ? y * pow2(k - 100) * pow2(100) : y * pow2(k);
}
/// Natural logarithm.
export function log(x) {
  if (x !== x || x < 0) return NaN; if (x === 0) return -Infinity; if (x === Infinity) return x;
  let k = 0, m = x;
  while (m >= 4294967296) { m /= 4294967296; k += 32; } while (m < 2.3283064365386963e-10) { m *= 4294967296; k -= 32; }
  while (m > 1.4142135623730951) { m *= 0.5; k++; } while (m < 0.7071067811865476) { m *= 2; k--; }
  const f = m - 1, s = f / (2 + f), z = s * s, w = z * z, h = 0.5 * f * f;
  const R = w * (0.3999999999940942 + w * (0.22222198432149784 + w * 0.15313837699209373)) + z * (0.6666666666666735 + w * (0.2857142874366239 + w * (0.1818357216161805 + w * 0.14798198605116586)));
  return k * LN2_HI - ((h - (s * (h + R) + k * LN2_LO)) - f);
}
/// a to the b, for a >= 0.
export const pow = (a, b) => (b === 0 ? 1 : a === 0 ? (b > 0 ? 0 : Infinity) : exp(b * log(a)));
export const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/// Wrap an angle to -PI..PI.
export const wrap = (a) => a - TAU * Math.round(a / TAU);
/// Shortest turn from b to a.
export const angDiff = (a, b) => wrap(a - b);
