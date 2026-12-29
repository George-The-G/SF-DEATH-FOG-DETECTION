/* Reads the game's shaders (GLSL, as three.js' WebGLRenderer takes them) into a tree, for gpu/wgsl.js to write them again for WebGPU.
     preprocess(text, defines, chunks) -> plain text: #include, #define, #if and three's unrolled loops are worked out
     parse(text) -> { globals, functions, structs }
   Only what the game's shaders use is known; anything else stops with a message that names it. */

// @sec: preprocessor
const HASH = /^\s*#\s*(\w+)\s*(.*)$/, WORD = /[A-Za-z_]\w*/g;
/// Text without comments and with the chunks put in.
function withChunks(text, chunks, seen = 0) {
  if (seen > 12) throw new Error('chunks include each other');
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '').replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, n) => { if (!(n in chunks)) throw new Error('no chunk ' + n); return withChunks(chunks[n], chunks, seen + 1); });
}
/// Is an #if true? Unknown words count as 0, as in C.
function truth(expr, defs) {
  const s = expr.replace(/\bdefined\s*(?:\(\s*(\w+)\s*\)|(\w+))/g, (_, a, b) => (defs.has(a || b) ? '1' : '0'));
  let left = s; for (let i = 0; i < 20; i++) { const next = left.replace(WORD, (w) => { const d = defs.get(w); return d && !d.args ? `(${d.body || 0})` : '0'; }); if (next === left) break; left = next; }
  const T = left.match(/\d+(?:\.\d+)?|&&|\|\||[=!<>]=|[-+*/%!<>()]/g) || []; let i = 0; const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
  const unit = () => { const t = T[i++]; if (t === '!') return unit() ? 0 : 1; if (t === '-') return -unit(); if (t === '(') { const v = level(0); i++; return v; } return Number(t); };
  const DO = { '||': (a, b) => +(a || b ? 1 : 0), '&&': (a, b) => (a && b ? 1 : 0), '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b), '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => Math.trunc(a / b), '%': (a, b) => a % b };
  const level = (n) => { if (n === LEVELS.length) return unit(); let v = level(n + 1); while (LEVELS[n].includes(T[i])) { const o = T[i++]; v = DO[o](v, level(n + 1)); } return v; };
  return !!level(0);
}
/// Put the macros of one line in.
function expand(line, defs, busy = []) {
  let out = '', at = 0; WORD.lastIndex = 0;
  for (let m; (m = WORD.exec(line));) {
    const d = defs.get(m[0]); if (!d || busy.includes(m[0]) || /[\w.]/.test(line[m.index - 1] || ' ')) continue; let end = m.index + m[0].length, body = d.body;
    if (d.args) {
      let k = end; while (/\s/.test(line[k])) k++; if (line[k] !== '(') continue; const vals = []; let depth = 0, from = k + 1; for (; k < line.length; k++) { const c = line[k]; if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') { if (--depth === 0) { vals.push(line.slice(from, k)); break; } } else if (c === ',' && depth === 1) { vals.push(line.slice(from, k)); from = k + 1; } }
      if (k >= line.length) throw new Error('macro over several lines: ' + m[0]); end = k + 1; const V = vals.map((v) => expand(v.trim(), defs, busy)); body = body.replace(WORD, (w) => { const j = d.args.indexOf(w); return j < 0 ? w : V[j]; });
    }
    out += line.slice(at, m.index) + expand(body, defs, [...busy, m[0]]); at = end; WORD.lastIndex = end; const next = WORD.lastIndex; WORD.lastIndex = next;
  }
  return out + line.slice(at);
}
const LOOP = /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;
export function preprocess(text, defines = {}, chunks = {}) {
  const defs = new Map(Object.entries(defines).filter(([, v]) => v !== false && v !== undefined).map(([k, v]) => [k, { body: v === true || v === '' ? '' : String(v) }]));
  let s = withChunks(text, chunks).replace(/\\\n/g, ' '); for (const [k, v] of defs) if (/^NUM_|^UNION_/.test(k)) s = s.replace(new RegExp(`\\b${k}\\b`, 'g'), v.body);
  s = s.replace(LOOP, (_, a, b, body) => { let r = ''; for (let i = +a; i < +b; i++) r += body.replace(/\[\s*i\s*\]/g, `[ ${i} ]`).replace(/UNROLLED_LOOP_INDEX/g, i); return r; });
  const out = [], on = []; // on: [is this branch taken, was one taken before, does the code around it count]
  const live = () => on.every((q) => q[0]);
  let held = '', depth = 0; // a macro's call may run over several lines: lines are joined while a bracket is open
  const flush = () => { if (held) { out.push(expand(held, defs)); held = ''; depth = 0; } };
  for (const line of s.split('\n')) {
    const m = HASH.exec(line);
    if (!m) { if (!live()) continue; held += (held ? ' ' : '') + line; for (const c of line) if (c === '(') depth++; else if (c === ')') depth--; if (depth <= 0) flush(); continue; }
    flush(); const [, word, rest] = m, was = on.length ? on[on.length - 1] : null;
    if (word === 'ifdef' || word === 'ifndef' || word === 'if') { const up = live(), yes = up && (word === 'if' ? truth(rest, defs) : defs.has(rest.trim().split(/\s/)[0]) === (word === 'ifdef')); on.push([yes, yes, up]); }
    else if (word === 'elif') { const yes = was[2] && !was[1] && truth(rest, defs); was[0] = yes; was[1] = was[1] || yes; }
    else if (word === 'else') { was[0] = was[2] && !was[1]; was[1] = true; }
    else if (word === 'endif') on.pop();
    else if (!live()) continue;
    else if (word === 'define') { const d = /^(\w+)(?:\(([^)]*)\))?\s*(.*)$/.exec(rest); defs.set(d[1], { args: d[2] === undefined ? null : d[2].split(',').map((a) => a.trim()), body: d[3].trim() }); }
    else if (word === 'undef') defs.delete(rest.trim());
    else if (word !== 'extension' && word !== 'pragma' && word !== 'version') throw new Error('directive #' + word);
  }
  flush(); if (on.length) throw new Error('#if without #endif'); return out.join('\n');
}

// @sec: words
const TOKEN = /\s+|(\d+\.\d*(?:[eE][-+]?\d+)?[fF]?|\.\d+(?:[eE][-+]?\d+)?[fF]?|\d+[eE][-+]?\d+[fF]?|0[xX][0-9a-fA-F]+[uU]?|\d+[uU]?)|([A-Za-z_]\w*)|(<<=|>>=|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||\^\^|[-+*/%&|^]=|[-+*/%<>=!~&|^?:;,.(){}[\]])/y;
export function words(text) {
  const T = []; TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) { const at = TOKEN.lastIndex, m = TOKEN.exec(text); if (!m) throw new Error('cannot read: ' + text.slice(at, at + 40)); if (m[1]) T.push({ k: 'num', s: m[1] }); else if (m[2]) T.push({ k: 'word', s: m[2] }); else if (m[3]) T.push({ k: 'op', s: m[3] }); }
  return T;
}

// @sec: tree
const BASIC = /^(void|bool|int|uint|float|[biu]?vec[234]|mat[234](x[234])?|[iu]?sampler(2D|3D|Cube|2DArray|2DShadow))$/, QUAL = new Set(['const', 'in', 'out', 'inout', 'uniform', 'varying', 'attribute', 'highp', 'mediump', 'lowp', 'flat', 'smooth', 'centroid', 'invariant', 'precise']);
const BINARY = [['||'], ['^^'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']], ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
/// from, to of each function and global are places in `tokens`, so that the text can be written out again as it is (the WebGL fallback).
export function parse(text) {
  const T = words(text), structs = {}, globals = [], functions = []; let i = 0;
  const is = (s) => T[i] && T[i].s === s, take = (s) => { if (!is(s)) throw new Error(`expected ${s} at: ${T.slice(Math.max(0, i - 8), i + 8).map((t) => t.s).join(' ')}`); return T[i++]; }, maybe = (s) => (is(s) ? (i++, true) : false), isType = (t) => t && t.k === 'word' && (BASIC.test(t.s) || t.s in structs);
  const quals = () => { const q = new Set(); for (;;) { if (is('layout')) { i++; take('('); let n = null; while (!is(')')) { if (T[i].s === 'location') n = +T[i + 2].s; i++; } i++; q.location = n; } else if (T[i] && QUAL.has(T[i].s)) q.add(T[i++].s); else return q; } };
  const size = () => { if (!maybe('[')) return ''; if (maybe(']')) return '[]'; const e = expr(); take(']'); const n = e.k === 'num' ? parseInt(e.v, 10) : fold(e); if (!(n > 0)) throw new Error('array length'); return `[${n}]`; };
  const consts = {}, fold = (e) => { if (e.k === 'num') return Number(e.v); if (e.k === 'id' && e.name in consts) return consts[e.name]; if (e.k === 'bin') { const a = fold(e.a), b = fold(e.b); return { '+': a + b, '-': a - b, '*': a * b, '/': Math.trunc(a / b) }[e.op]; } return NaN; };
  const typeName = () => { const t = T[i]; if (!isType(t)) throw new Error('type expected at ' + T.slice(i, i + 6).map((q) => q.s).join(' ')); i++; return t.s + size(); };
  // expressions
  const list = (end) => { const L = []; if (is(end)) return L; do L.push(assign()); while (maybe(',')); return L; };
  function atom() {
    const t = T[i++]; if (!t) throw new Error('text ends in the middle');
    if (t.k === 'num') return { k: 'num', v: t.s, t: /^0[xX]/.test(t.s) ? (/[uU]$/.test(t.s) ? 'uint' : 'int') : /[.eEfF]/.test(t.s) ? 'float' : /[uU]$/.test(t.s) ? 'uint' : 'int' };
    if (t.s === '(') { const e = expr(); take(')'); return e; }
    if (t.s === 'true' || t.s === 'false') return { k: 'bool', v: t.s };
    if (t.k !== 'word') throw new Error('unexpected ' + t.s + ' at: ' + T.slice(Math.max(0, i - 8), i + 8).map((q) => q.s).join(' '));
    if (isType(t)) { i--; const type = typeName(); take('('); const args = list(')'); take(')'); return { k: 'make', type, args }; }
    if (is('(')) { i++; const args = list(')'); take(')'); return { k: 'call', name: t.s, args }; }
    return { k: 'id', name: t.s };
  }
  function post() { let e = atom(); for (;;) { if (maybe('[')) { const at = expr(); take(']'); e = { k: 'at', of: e, at }; } else if (maybe('.')) { e = { k: 'dot', of: e, f: T[i++].s }; } else if (is('++') || is('--')) e = { k: 'step', op: T[i++].s, of: e, after: true }; else return e; } }
  function unary() { const t = T[i]; if (t && t.k === 'op' && ['-', '+', '!', '~'].includes(t.s)) { i++; return { k: 'un', op: t.s, of: unary() }; } if (is('++') || is('--')) { i++; return { k: 'step', op: t.s, of: unary(), after: false }; } return post(); }
  function binary(n) { if (n === BINARY.length) return unary(); let a = binary(n + 1); while (T[i] && T[i].k === 'op' && BINARY[n].includes(T[i].s)) { const op = T[i++].s; a = { k: 'bin', op, a, b: binary(n + 1) }; } return a; }
  function assign() { const a = binary(0); if (maybe('?')) { const b = assign(); take(':'); return { k: 'cond', c: a, a: b, b: assign() }; } if (T[i] && ASSIGN.has(T[i].s)) { const op = T[i++].s; return { k: 'set', op, to: a, v: assign() }; } return a; }
  function expr() { const a = assign(); if (!is(',')) return a; const L = [a]; while (maybe(',')) L.push(assign()); return { k: 'list', L }; }
  // statements
  const isDecl = () => { if (T[i].s === 'const' || QUAL.has(T[i].s)) return true; if (!isType(T[i])) return false; let k = i + 1; if (T[k].s === '[') { while (T[k].s !== ']') k++; k++; } return T[k].k === 'word'; };
  function decl() { const q = quals(), base = typeName(), vars = []; do { const name = T[i++].s, type = base + size(), v = maybe('=') ? assign() : null; vars.push({ name, type: type.endsWith('[]') && v ? type.replace('[]', `[${v.args.length}]`) : type, v }); } while (maybe(',')); return { k: 'decl', isConst: q.has('const'), vars }; }
  const block = () => { const L = []; take('{'); while (!is('}')) L.push(statement()); i++; return L; }, body = () => (is('{') ? block() : [statement()]);
  function statement() {
    const t = T[i].s; if (t === '{') return { k: 'block', body: block() }; if (maybe(';')) return { k: 'block', body: [] };
    if (t === 'if') { i++; take('('); const c = expr(); take(')'); const yes = body(), no = maybe('else') ? body() : null; return { k: 'if', c, yes, no }; }
    if (t === 'for') { i++; take('('); const a = is(';') ? (i++, null) : isDecl() ? decl() : { k: 'do', e: expr() }; if (a) take(';'); const c = is(';') ? null : expr(); take(';'); const u = is(')') ? null : expr(); take(')'); return { k: 'for', a, c, u, body: body() }; }
    if (t === 'while') { i++; take('('); const c = expr(); take(')'); return { k: 'for', a: null, c, u: null, body: body() }; }
    if (t === 'return') { i++; const v = is(';') ? null : expr(); take(';'); return { k: 'return', v }; }
    if (t === 'break' || t === 'continue' || t === 'discard') { i++; take(';'); return { k: t }; }
    if (t === 'do' || t === 'switch') throw new Error(t + ' is not known here');
    const s = isDecl() ? decl() : { k: 'do', e: expr() }; take(';'); return s;
  }
  // file
  while (i < T.length) {
    if (maybe(';')) continue; const from = i;
    if (is('precision')) { while (!is(';')) i++; continue; }
    if (maybe('struct')) { const name = T[i++].s, fields = []; take('{'); while (!is('}')) { quals(); const type = typeName(); do { const n = T[i++].s; fields.push({ name: n, type: type + size() }); } while (maybe(',')); take(';'); } i++; structs[name] = fields; if (!is(';')) throw new Error('struct with a variable'); i++; functions.push({ k: 'struct', name, from, to: i }); continue; }
    const q = quals(); if (is(';')) continue; const type = typeName(), name = T[i++].s;
    if (maybe('(')) {
      const params = []; if (is('void') && T[i + 1].s === ')') i++;
      if (!is(')')) do { const p = quals(), pt = typeName(), pn = T[i] && T[i].k === 'word' ? T[i++].s : '_none' + params.length; params.push({ name: pn, type: pt + size(), out: p.has('out') || p.has('inout'), given: !p.has('out') }); } while (maybe(','));
      take(')'); if (maybe(';')) continue; functions.push({ k: 'fn', name, type, params, body: block(), from, to: i }); continue;
    }
    i--; const kind = q.has('uniform') ? 'uniform' : q.has('varying') ? 'varying' : q.has('attribute') || q.has('in') ? 'attribute' : q.has('out') ? 'out' : q.has('const') ? 'const' : 'var';
    do { const n = T[i++].s; let full = type + size(); const v = maybe('=') ? assign() : null; if (full.endsWith('[]') && v) full = full.replace('[]', `[${v.args.length}]`); if (kind === 'const' && (type === 'int' || type === 'uint') && v) { const k = fold(v); if (Number.isFinite(k)) consts[n] = k; } globals.push({ kind, name: n, type: full, v, flat: q.has('flat'), location: q.location, from, to: i }); } while (maybe(',')); take(';'); for (const g of globals) if (g.from === from) g.to = i;
  }
  return { tokens: T, structs, globals, functions };
}
