/* The form every model's results are kept in, and how they are read. One table is a block of numbers over a few axes:
     { model, version, made: { inputs... }, axes: [{ name, unit, values: [...] }], out: { name: { unit, data: [...] } } }
   data runs with the last axis fastest. A reader interpolates linearly between the grid's points and holds the edge value outside. No file access here, so the game can use the same reader. */

/** Make a table by asking fn(...values) for every point of the grid. fn returns { name: number }. units: { name: unit }. */
export function tabulate({ model, version = 1, made = {}, axes, units = {} }, fn) {
  const sizes = axes.map((a) => a.values.length), total = sizes.reduce((n, s) => n * s, 1), out = {}, at = new Array(axes.length).fill(0);
  for (let i = 0; i < total; i++) { let r = i; for (let k = axes.length - 1; k >= 0; k--) { at[k] = axes[k].values[r % sizes[k]]; r = Math.floor(r / sizes[k]); } const got = fn(...at); for (const key in got) (out[key] ||= { unit: units[key] ?? '', data: new Array(total) }).data[i] = Math.round(got[key] * 1e5) / 1e5; }
  return { model, version, made, axes, out };
}
/** read(table, 'name')(v0, v1, ...) gives the value there. */
export function read(table, name) {
  const axes = table.axes, data = table.out[name].data, n = axes.length, strides = new Array(n); let s = 1; for (let k = n - 1; k >= 0; k--) { strides[k] = s; s *= axes[k].values.length; }
  const lo = new Array(n), fr = new Array(n);
  return (...at) => {
    for (let k = 0; k < n; k++) { const v = axes[k].values, x = at[k]; let i = 0; while (i < v.length - 2 && x > v[i + 1]) i++; lo[k] = i; fr[k] = v.length < 2 ? 0 : Math.min(1, Math.max(0, (x - v[i]) / (v[i + 1] - v[i]))); }
    let sum = 0; for (let c = 0; c < 1 << n; c++) { let w = 1, idx = 0; for (let k = 0; k < n; k++) { const up = (c >> k) & 1; if (up && axes[k].values.length < 2) { w = 0; break; } w *= up ? fr[k] : 1 - fr[k]; idx += (lo[k] + up) * strides[k]; } if (w) sum += w * data[idx]; }
    return sum;
  };
}
