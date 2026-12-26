# Spike: leave out hidden buildings, and check street widths. Not for merging

Asked by George, 2026-12-26: which techniques of github.com/asadbekdev/ride-around-sf could help this game. Kept as a record on this branch only.

- `site/v3/city/hide.js`: a skyline of nearby walls and hills around the eye; groups of buildings (62.5 m) below it, or outside the view, are not drawn. The idea is from that project's `src/core/unseen.ts` (MIT). On with `?hide=1`.
- `site/v3/play/spike.js` (`?bench=1&spike=1&hide=1`): same picture with and without, pixel by pixel, at skater height. `site/v3/play/hidetest.js` (`&spike=phone`): times it on a device.
- `wid.py`, `curb.py`: our street widths against that project's and against the city's curb lines (data.sf.gov emxt-b6yg, public domain).
- `collect.py`, `pack2.py`, `try.cjs`: made the private test page. The scripts hold paths of the machine they ran on.

Result, 60 places on the six runs: building triangles 453,000 to 71,000 (84 % fewer), whole picture 27 % fewer triangles and 37 % fewer draw calls; at most 0.001 % of the pixels differ.
Widths, 963 streets in four neighborhoods: ours are off by more than 2 m on 46 %, nearly always too narrow; Potrero Hill by 4.2 m in the middle.
Known gaps: parts that stand across a street (passages) count as walls down to the ground; trees are not hidden yet; the work per picture is not tuned for a phone.

**Dropped, 2026-12-26.** On George's iPhone (12 places, 550x1050) it is slower: 10.2 ms a picture today, 12.0 with hidden buildings left out, 7.1 with none. The page's own work rises by 1.9 ms; 30 % fewer triangles win back only 0.15 ms.
