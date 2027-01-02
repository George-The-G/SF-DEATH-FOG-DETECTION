# Where a skate event puts bales and water walls

**Question.** George, 2027-01-02: can the generator dress a level for a skate event, with hay bales, similar safety features, and a start and a finish line?

**His rules**, after a first trial that put bales wherever a fall would be bad: bales only in corners, before guard rails. Water walls with bales where a cliff has no rail. No long rows on straights, "because no-one is going to fall there". A random post beside the road in a corner may get a bale or two. Lines small and homemade.

**Method.** `tools/tracks/course.mjs`, the last step of every build; nothing is set for one road.
- A good rider's speed is worked out down every road (slope, drag, at most 0.62 g in a corner, braking at 0.45 g).
- A corner is where that gives at least 0.25 g sideways and at least 20 degrees in all. In each, every 1.5 m, he loses it at three angles, from three places across the lane and at two speeds, and slides straight on.
- What he meets on the outside decides: a guard rail, stone wall or concrete barrier at over 5 m/s gets bales; a fall of 3 m within 8 m of the asphalt with no rail gets a water wall with bales before it; a post, pole or trunk within 3 m of the asphalt gets a bale, a thick one two, with at least 12 m between two such places.
- Fences and gates get nothing and hold nobody back at a cliff: many of them are a guess, and they are no guard rails.

**Result.**

| Road | Corners | Bales | Bales before rails | Water wall | Posts |
| --- | --- | --- | --- | --- | --- |
| HWY 35 | 7 | 171 | 139 m | 0 | 27 |
| Cowtown | 48 | 565 | 424 m | 69 m | 66 |
| Clare | 15 | 55 | 20 m | 0 | 22 |
| Jamison Creek | 37 | 417 | 227 m | 61 m | 92 |
| Metcalf | 12 | 113 | 46 m | 57 m | 11 |
| Montevina | 57 | 393 | 168 m | 150 m | 68 |
| Tepe & Tacos | 47 | 260 | 122 m | 60 m | 72 |
| Mount Hamilton | 108 | 713 | 405 m | 106 m | 190 |
| Old San Marcos | 45 | 79 | 0 | 20 m | 57 |
| Tuna Canyon | 146 | 362 | 116 m | 128 m | 116 |

Clare's guard rails are not in the level yet, so it has few bales.

**Sizes.** Bale 0.92 x 0.46 x 0.38 m. Water wall 1.83 x 0.61 x 1.07 m, orange and white (72 x 24 x 42 inches, a common product).

**Not checked.** The slide is simpler than the game's own falls. Nobody compared the places with a real event's. Bales stop nobody yet; George chose the look first. San Francisco has none: it needs rules for intersections and sidewalks.
