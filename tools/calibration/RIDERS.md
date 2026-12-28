# Runs from any rider (RaceBox CSV)

Recordings, and everything made from them, stay in the git-ignored `data/calibration/`. Riders' names, dates and tracks don't go in the repository either.

1. `node tools/calibration/racebox.mjs <out folder> <rider> <files.csv ...>` finds every descent in the files, leaves out lifts back up, matches it to a
   level by position, and works out the board's angle. A road the game lacks gets a makeshift one from the rides themselves: GPS height, no camber.
2. Before looking at any result, put one run per road in `exam.json` beside the runs: `{ "runs": ["<id>"] }`. They are left out until `--exam` is given.
3. `node tools/calibration/predict_rider.mjs <runs.json> --wind <file>` rides each clean tuck and each slide in sim2 with that rider's gear, and compares
   the speed lost with the recording and with how much the rider differs from himself.
4. `riders.mjs` splits a run into slide, tuck, carve, push and stop for other tools.

**Slide angle.** Gyro against the GPS path. The box's mounting and delay are fitted where the board grips. In a slide the gyro is counted from both ends;
`slipMiss` says how far the two disagree. Over about 10 degrees, don't use that slide's angle.

## A second rider, only the gear changed (2026-12-28, 6 runs, 52 slides, 3 more runs kept for the exam)
- ZM-1 trucks, 20 inch wheelbase, 78 mm 76A race wheels with a 70 mm patch. Weight, bushings, stance and wheel rebound are assumed.
- Grip: slide force 0.59 to 0.63 g in sim2, 0.64 to 0.70 g recorded, by road. The wheel table alone gave the new wheel 5 % more peak grip and 3 % more
  sliding friction than Ryan's. No constant was changed.
- Speed lost in a slide, asked for 40 degrees as in Ryan's test: off by 5.8, 7.0 and 8.7 km/h rms on three roads. The same slide in two of this rider's
  own runs differs by 4.8, 2.9 and 8.8. So one road of three is within the bar.
- What is off is timing, not grip. An average real slide is out to 52 degrees in 0.4 s and gripping again 1.4 s after the braking starts. With the learned
  controller sim2 breaks loose 0.2 s early, goes 10 to 15 degrees further, and is still at 20 to 30 degrees when the rider is already rolling.
- Drag: sim2 gains 1 to 3 km/h too much in 3 s of tuck. Drag over weight is what a recording shows, so the rider's weight has to be known first.
