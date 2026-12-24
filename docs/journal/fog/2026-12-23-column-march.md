# 2026-12-23: column march against the classic march

Verdict: waiting for George (on beta; he sees faults in it)

**Question.** Can the clouds look fluffy instead of noisy, above all where thin, and cost less?

**Method.** Exact water per column instead of random samples; round domes from 2 km to 55 m instead of grain; redraw only when the clouds have moved most of a pixel; half resolution while moving.

**Measured** (software renderer, 900 x 560, 60 frames a second).
- Whole-screen cloud drawings a second: 60 to 10 at real speed, 60 to 15 at x60 and x600. Map pixels baked at x600: 337 to 57 million a second.
- One drawing takes about as long as before. Moving camera: about the same cost.
- Mean water of a column within 3 %, except wisps under about 5 % of full fog, which lose 15 %.
- Looking up from the street, one picture: column 0.75 s still and 0.14 s moving; classic 0.86 s and 0.07 s.

**Dropped on the way.** Steps that adapt to the distance from the top (edges between pixels); one pixel in 16 with reuse (stripes, smear); domes from 2 x 2 cells (grid shows).

**Faults found since.** Looks choppy because it redraws only 10 to 15 times a second. Flat from below because the detail sits on the tops. Clear holes over the city where the data has thin cloud, because rays start too low; creases near a low camera; brown afternoon overcast. The setting `close` (PR 165, off for beta) is for the last three.

**Reaction and decision.**
- George, 2026-12-23 7:29 PM Pacific: better from the top, all fidelity lost from streets and low angles, where the old technique was notably better; choppy; options missed. He had not seen how the technique was picked.
- Decision: no more beta cloud changes; compare techniques in a playground and pick together.

**Links.** PR 154, 162 (both on beta), 165. `?beta=1&oldclouds=1` shows the classic march. Pictures: project files `clouds/fluffy-before-after.jpg`.
