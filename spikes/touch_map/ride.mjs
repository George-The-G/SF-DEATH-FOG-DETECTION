/* node spikes/touch_map/ride.mjs <out dir> <level id>: a private page with one level (tools/play/ride.mjs) and a switch between today's thumb in slides and the one being tried. */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const [out, id] = process.argv.slice(2); const files = execFileSync('node', ['tools/play/ride.mjs', out, id], { maxBuffer: 1e8 }).toString();
const edit = (f, a, b) => { const p = path.join(out, f), s = fs.readFileSync(p, 'utf8'); if (!s.includes(a)) throw new Error(`${f}: ${a}`); fs.writeFileSync(p, s.replace(a, b)); };
edit('game/ui/thumb_ui.js', '  el.setAttribute(\'aria-label\'', '  if (slides) { win.__reader = thumb; thumb.follow = win.__follow; }\n  el.setAttribute(\'aria-label\'');
const h = path.join(out, 'index.html'); let s = fs.readFileSync(h, 'utf8');
const i = s.indexOf("  addEventListener('DOMContentLoaded'"), j = s.indexOf('</scr' + 'ipt>', i); if (i < 0) throw new Error('ride.mjs has changed');
s = s.slice(0, i) + `  window.__follow = true;
  addEventListener('DOMContentLoaded', () => { const b = document.createElement('button'), o = document.createElement('output'), top = (n) => 'top:calc(' + n + 'px + env(safe-area-inset-top));right:8px;position:fixed;z-index:29;color:#fff;font:600 15px "Barlow Semi Condensed",system-ui,sans-serif;';
    b.style.cssText = top(150) + 'min-height:44px;padding:0 14px;border:0;border-radius:22px;background:rgba(11,16,32,.6)'; o.style.cssText = top(202) + 'padding:4px 10px;text-align:right;text-shadow:0 1px 3px #000;pointer-events:none;font-size:17px';
    const say = () => { b.textContent = window.__follow ? 'Slides: new idea' : 'Slides: today'; }; say();
    b.onclick = () => { window.__follow = !window.__follow; if (window.__reader) window.__reader.follow = window.__follow; say(); b.blur(); }; document.body.append(b, o);
    setInterval(() => { const m = window.__game?.body?.sim; if (!m) { o.textContent = ''; return; } const a = Math.max(m.s.round || 0, Math.abs(m.s.slide)) * 57.3; o.textContent = a > 13 && m.s.speed > 1 ? Math.round(a) + '°' + (m.bio.s.gloveLoad > 20 ? ' glove down' : '') : ''; }, 90); });
}` + s.slice(j);
s = s.replace(/(<meta name="claude:search" content=")[^"]*/, '$1A downhill skateboarding game in 3D on one mountain road, steered with one thumb. A button switches between two ways of controlling slides, and the slide angle is shown while sliding.').replace(/<title>[^<]*<\/title>/, '<title>Slide control ride</title>');
fs.writeFileSync(h, s); console.log(files);
