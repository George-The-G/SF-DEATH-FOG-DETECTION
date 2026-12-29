/* The form every model's results are kept in, and how they are read. One table is a block of numbers over a few axes:
     { model, version, made: { inputs... }, axes: [{ name, unit, values: [...], mirror? }], out: { name: { unit, odd?, data: [...] } } }
   data runs with the last axis fastest. A reader interpolates linearly between the grid's points and holds the edge value outside.
   A quantity with a sign, such as a slip angle: the axis holds zero and up and says `mirror: true`. Below zero the reader gives the value at the same size above, with its sign turned for an output marked `odd: true` (a side force), unchanged otherwise (a temperature).
   Values keep six significant digits. No file access here, so the game can use the same reader. */

/** Make a table by asking fn(...values) for every point of the grid. fn returns { name: number }. units: { name: unit }; odd: names whose sign turns with a mirrored axis. Throws on a value that is not a number, and on axes that don't rise. */
export function tabulate({ model, version = 1, made = {}, axes, units = {}, odd = [] }, fn) {
  for (const a of axes) { if (!a.values.length || a.values.some((v, i) => !Number.isFinite(v) || (i && v <= a.values[i - 1]))) throw new Error(`axis ${a.name} must rise`); if (a.mirror && a.values[0] !== 0) throw new Error(`mirrored axis ${a.name} must start at 0`); }
  const sizes = axes.map((a) => a.values.length), total = sizes.reduce((n, s) => n * s, 1), out = {}, at = new Array(axes.length).fill(0); let keys = null;
  for (let i = 0; i < total; i++) {
    let r = i; for (let k = axes.length - 1; k >= 0; k--) { at[k] = axes[k].values[r % sizes[k]]; r = Math.floor(r / sizes[k]); }
    const got = fn(...at), where = () => axes.map((a, k) => `${a.name} ${at[k]}`).join(', '); keys ||= Object.keys(got);
    for (const key of keys) { const v = got[key]; if (!Number.isFinite(v)) throw new Error(`${model}: ${key} is ${v} at ${where()}`); (out[key] ||= { unit: units[key] ?? '', ...(odd.includes(key) ? { odd: true } : {}), data: new Array(total) }).data[i] = Number(v.toPrecision(6)); }
  }
  return { model, version, made, axes, out };
}
/** read(table, 'name')(v0, v1, ...) gives the value there. */
export function read(table, name) {
  const axes = table.axes, o = table.out[name]; if (!o) throw new Error(`no ${name} in ${table.model}`); const data = o.data, n = axes.length, strides = new Array(n); let s = 1; for (let k = n - 1; k >= 0; k--) { strides[k] = s; s *= axes[k].values.length; }
  const lo = new Array(n), fr = new Array(n);
  return (...at) => {
    let sign = 1;
    for (let k = 0; k < n; k++) { const v = axes[k].values; let x = at[k]; if (axes[k].mirror && x < 0) { x = -x; if (o.odd) sign = -sign; } let i = 0; while (i < v.length - 2 && x > v[i + 1]) i++; lo[k] = i; fr[k] = v.length < 2 ? 0 : Math.min(1, Math.max(0, (x - v[i]) / (v[i + 1] - v[i]))); }
    let sum = 0; for (let c = 0; c < 1 << n; c++) { let w = 1, idx = 0; for (let k = 0; k < n; k++) { const up = (c >> k) & 1; if (up && axes[k].values.length < 2) { w = 0; break; } w *= up ? fr[k] : 1 - fr[k]; idx += (lo[k] + up) * strides[k]; } if (w) sum += w * data[idx]; }
    return sign * sum;
  };
}
