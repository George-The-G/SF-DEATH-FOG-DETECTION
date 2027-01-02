/* A level whose graphics chip was taken away while it draws with gpu= in the address: it starts itself again and says so, but not for ever. San Francisco does the same in ../app.js, and counts in the same place.
   Being online and the crew are kept by the browser (game/net/switch.js, invite.js), so the page comes back to both. */
import { mayReload } from '../city/trail.js'; import { fallBack } from './index.js';
const SAID = 'deathfog.gpuLost', WAIT = 1500;

/** o: { canvas, box: the page's starting screen, say(text) on it, unseen() -> whether the level only waits under the map, gone() for that case }. */
export function watchLost({ canvas, box, say, unseen = () => false, gone = () => {} }) {
  let back = false, note = null; try { back = !!sessionStorage.getItem(SAID); sessionStorage.removeItem(SAID); } catch { /* blocked */ } if (back) note = tell('Your phone took the picture away, so the page started again.');
  const stuck = () => {
    note?.remove(); for (const p of box.querySelectorAll('p')) p.textContent = ''; box.hidden = false; box.classList.add('bad'); say('This device keeps losing the picture. Closing other apps or tabs can help.'); if (box.querySelector('button')) return;
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Try again', onclick: () => location.reload() }); b.style.cssText = 'justify-self:center;font:inherit;padding:12px 20px;min-height:44px'; box.append(b); b.focus();
  };
  const again = () => { if (!mayReload(() => localStorage)) { if (!fallBack('the picture was lost again and again')) stuck(); return; } try { sessionStorage.setItem(SAID, '1'); } catch { /* then without a word */ } location.reload(); };
  const lost = () => { if (canvas.given) return; /* by the page itself (game/main.js) */ if (unseen()) { gone(); return; } setTimeout(() => { if (!document.hidden) again(); else document.addEventListener('visibilitychange', again, { once: true }); }, WAIT); }; if (canvas.gpuLost) lost(); /* before this script was here */ else canvas.addEventListener('webglcontextlost', lost, { once: true });
}

/// One line at the top for some seconds, over whatever the game says meanwhile.
function tell(text) {
  const p = Object.assign(document.createElement('p'), { textContent: text }); p.setAttribute('role', 'status'); p.style.cssText = 'position:fixed;z-index:60;left:50%;top:34%;transform:translateX(-50%);width:max-content;max-width:min(88vw,420px);box-sizing:border-box;margin:0;padding:10px 16px;border-radius:12px;background:#0b1020e6;color:#fff;font:500 15px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none';
  document.body.append(p); setTimeout(() => p.remove(), 9000); return p;
}
