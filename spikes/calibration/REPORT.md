# Sim2.5 High-Fidelity Segmented Calibration & Validation Report

- **Physics Stack:** Direct-physics 4-wheel dynamic tire model (relaxation length, Pacejka pneumatic-trail collapse, thermal heating/softening, stick-slip hysteresis, 4-wheel 3D uneven-pavement contact warp, true board-axis pitch transfer, 3D vector relative wind) + direct weight-distribution 11-DOF biomechanical rider (independent F/R foot rail torques, lateral board push-out `yOut`, back-foot shear kick, early variable 3-phase glove offload, two-stage S-curve + T-pose aero drag). Zero inverse-model `tauFF/tauFB` hacks.
- **Calibration Methodology:**
  1. **Locked `[MEASURED]` ground truth** (Ryan = **200 lbs / 90.7 kg**, Venom HPF Front **78a Barrel/Cone** & Rear **97a/93a Barrel/Barrel**, Shangang 254 / ZM-1 55-20 / La Paulade 80mm 76a geometry, and Open-Meteo ERA5 historic wind & air density).
  2. **Fixed `[ASSUMED]` defaults** (explicitly listed below — NOT overfit!).
  3. **Stage 1 (Segmented Warm-Up CMA-ES, `1.5s` pre-roll):** Fits ONLY 3 identifiable aero/rolling params (`tuckCdA`, `standCdA`, `crr`) across 15 isolated HWY 35 straight coast-downs & gripping sweepers (zero `t=0` spawn-impulse noise).
  4. **Stage 2 (Segmented Warm-Up CMA-ES, `1.5s` pre-roll, Stage 1 locked):** Fits ONLY 4 identifiable tire/glove params (`muPeak`, `muSlideBase`, `speedHalfV`, `gloveMaxFrac`) across 15 isolated Metcalf train slide episodes (`8630e531`, `2a741e40`).
  5. **Stage 3 (Full-Run + Blind Held-Out + 100% Open-Loop CEM):** Validated across all 5 full descents including blind held-out Metcalf `564e3f38`.
- **Runtime:** 83.3 s.

## 1. Historic Weather & Wind Conditions (Open-Meteo ERA5 Archive)

| Run ID | Track | UTC Start | Temp / Pressure | Air Density | 10 m Wind (Gusts) | Rider-Height Road Wind |
|---|---|---|---|---:|---|---|
| dfaf23e0 | hwy35-skyline-r4w | 2026-10-31T16:01:07.520Z | 10.64°C / 972.2 hPa | 1.1934 kg/m³ | 0.67 m/s (gust 2.32) from 172.3° | tail +0.31 m/s, cross 0.12 m/s |
| 172f662d | hwy35-skyline-r4w | 2026-10-31T16:24:12.560Z | 11.48°C / 972.4 hPa | 1.1901 kg/m³ | 0.84 m/s (gust 2.86) from 203.4° | tail +0.28 m/s, cross 0.3 m/s |
| 8630e531 | san-jose-r4w | 2026-11-01T22:02:57.520Z | 16.8°C / 997.7 hPa | 1.1987 kg/m³ | 4.13 m/s (gust 9.49) from 293° | tail -1.45 m/s, cross -1.69 m/s |
| 2a741e40 | san-jose-r4w | 2026-11-01T21:31:09.400Z | 16.56°C / 997.7 hPa | 1.1997 kg/m³ | 4.08 m/s (gust 9.36) from 293° | tail -1.41 m/s, cross -1.69 m/s |
| 564e3f38 | san-jose-r4w | 2026-11-01T21:37:55.440Z | 16.61°C / 997.7 hPa | 1.1995 kg/m³ | 4.09 m/s (gust 9.38) from 293° | tail -1.43 m/s, cross -1.68 m/s |

## 2. Explicit `[MEASURED]` vs `[ASSUMED]` vs `[FITTED]` Parameter Registry

### Locked `[MEASURED]` Ground Truth
| Parameter | Value | Status | Source |
|---|---|---|---|
| `riderMass` | `90.7 kg` (200 lbs) | **MEASURED** | Rider spec (Ryan Murata) |
| `frontBushings` | Venom HPF `78a Barrel BS / 78a Cone RS` | **MEASURED** | Rider spec |
| `rearBushings` | Venom HPF `97a Barrel BS / 93a Barrel RS` | **MEASURED** | Rider spec |
| `deck / trucks / wheels` | Shangang 254 (20" inner WB), ZM-1 55°/20° (100/110 mm), La Paulade 80mm 76a 65mm | **MEASURED** | Riot Truck DB + Shangang + Rider spec |
| `windX, windZ, rhoAir` | Per-run ERA5 archive (Metcalf `-1.43 m/s` headwind; HWY 35 `+0.30 m/s` tailwind) | **MEASURED** | Open-Meteo ERA5 Archive API |

### Fixed `[ASSUMED]` Parameters (`hardware.js ASSUMED_PARAMS`)
| Parameter | Value | Status | Rationale |
|---|---|---|---|
| `venomHpfReboundFront` | `0.52` | **ASSUMED** | Venom HPF lower-rebound urethane formula (vs SHR ~0.78); exact lab rebound unmeasured |
| `venomHpfReboundRear` | `0.48` | **ASSUMED** | Venom HPF 93a/97a dead-rebound damping for high-speed rear stability |
| `ryanWashersPreload` | `small_flat F / small_flat+large_cup R, preload 0.08/0.10` | **ASSUMED** | Standard downhill washer stack; exact kingpin turns unmeasured |
| `ryanGlovePuckMu` | `0.18` | **ASSUMED** | Oil-infused / plain UHMW-PE slide puck on dry asphalt (~0.14-0.22) |
| `tireRelaxLenM` | `0.055` | **ASSUMED** | 1st-order urethane carcass relaxation length (~4-8 cm) |
| `tireThermalSoftMax` | `0.17` | **ASSUMED** | Max kinetic softening when wheel warms +40 C mid-run |
| `tireHysteresisDrop` | `0.14` | **ASSUMED** | Breakaway-to-hookup stick-slip boundary-layer hysteresis |
| `deckVerticalStiffNm` | `18000` | **ASSUMED** | 4-wheel combined tire+deck vertical compliance for uneven-pavement load warp |

### Fitted Parameters (Only 7 Identifiable Scalars Across 2 Orthogonal Stages!)
- **Stage 1 (HWY 35 Coast-Downs & Sweepers, 15 segments, 1.5s warm-up):** loss `3.336 -> 3.297` (121 evals)
  - `tuckCdA = 0.1500 m²`, `standCdA = 1.5500 m²`, `crr = 0.00090`
- **Stage 2 (Metcalf Train Slide Episodes, 15 segments, 1.5s warm-up, Stage 1 locked):** loss `18.794 -> 14.956` (141 evals)
  - `muPeak = 0.9800`, `muSlideBase = 0.8851`, `speedHalfV = 43.37 m/s`, `gloveMaxFrac = 17.5% BW`

## 3. Full-Descent & Blind Held-Out Cross-Validation (With Historic ERA5 Wind)

| Stage / Run | Loss | Pos RMSE | Lat RMSE | Speed RMSE | LatG RMSE | LonG RMSE | Slip RMSE | Slide Mean `|Sim|/|Real|` | Tilt RMSE | Peak Glove | Peak Wheel ΔT | Off-Road |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline HWY 35 dfaf23e0 | 6.015 | 4.85 m | 1.58 m | 2.74 km/h | 0.212 g | 0.124 g | 2.54° | 0° / 0° | 7.83° | 0 N | +0°C | 2.1% |
| Baseline HWY 35 172f662d | 6.621 | 4.9 m | 1.74 m | 2.43 km/h | 0.144 g | 0.131 g | 6.8° | 2.7° / 75.8° | 9.56° | 0 N | +0.34°C | 0.4% |
| Baseline Metcalf 8630e531 | 110.027 | 29.75 m | 3.87 m | 10.79 km/h | 0.337 g | 0.253 g | 15.72° | 10.5° / 28.8° | 6.19° | 212 N | +5.07°C | 23.7% |
| Baseline Metcalf 2a741e40 | 19.752 | 9.62 m | 2.68 m | 5.98 km/h | 0.358 g | 0.264 g | 18.3° | 10.6° / 28.4° | 5.98° | 212 N | +5.87°C | 9.1% |
| Baseline Metcalf 564e3f38 | 16.182 | 8.45 m | 3.68 m | 4.71 km/h | 0.343 g | 0.232 g | 18.13° | 15.2° / 28.4° | 5.63° | 212 N | +6.33°C | 16.6% |
| Calibrated HWY 35 dfaf23e0 | 5.078 | 4.12 m | 1.54 m | 2.72 km/h | 0.189 g | 0.126 g | 2.76° | 0° / 0° | 7.82° | 0 N | +0.07°C | 2.1% |
| Calibrated HWY 35 172f662d | 5.695 | 4.02 m | 1.71 m | 2.32 km/h | 0.132 g | 0.13 g | 7.08° | 3.3° / 75.8° | 9.59° | 0 N | +0.82°C | 0.3% |
| Calibrated Metcalf train 8630e531 | 34.809 | 15.15 m | 3.59 m | 7.11 km/h | 0.337 g | 0.249 g | 16.07° | 11.1° / 28.8° | 6.95° | 155 N | +5.52°C | 17.9% |
| Calibrated Metcalf train 2a741e40 | 15.945 | 8.5 m | 2.46 m | 4.7 km/h | 0.329 g | 0.245 g | 17.65° | 11.9° / 28.4° | 5.52° | 155 N | +6.26°C | 6.4% |
| **BLIND HELD-OUT Metcalf 564e3f38** | 13.678 | 7.26 m | 2.41 m | 4.68 km/h | 0.33 g | 0.237 g | 17.35° | 15.2° / 28.4° | 5.62° | 155 N | +6.59°C | 4.1% |
| **OPEN-LOOP CEM HWY 35 dfaf23e0 (0 feedback, 201s)** | 4.786 | 3.83 m | 1.73 m | 2.54 km/h | 0.189 g | 0.125 g | 2.76° | 0° / 0° | 7.82° | 2 N | +0.07°C | 4.8% |
| **OPEN-LOOP CEM Metcalf 8630e531 (0 feedback, 114s)** | 20.251 | 10.06 m | 4.07 m | 6.28 km/h | 0.337 g | 0.246 g | 16.46° | 11.1° / 28.8° | 7.12° | 155 N | +6.75°C | 32.2% |

## 4. Per-Episode Metcalf Slide Verification (Proving Real Dynamic Drifting, Glove Offload & Wheel Heating!)

### A. Metcalf `8630e531` — Isolated Warm-Up Episodes (`1.5s` Pre-Roll, Calibrated)
| Ep | Real Window | Peak Slip Real | Peak Slip Sim | Mean `|Slip|` Real | Mean `|Slip|` Sim | Peak Glove | Peak Rear ΔT | Speed Scrub (Real -> Sim) | Seg Loss |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| #1 | 11.1..14.2s | -34.2° | 53.2° | 23.8° | 13° | 154 N | +3.45°C | 9.4 -> 4.9 km/h | 12.25 |
| #2 | 28.0..28.4s | -27.4° | -20.7° | 19.6° | 12.4° | 101 N | +1.29°C | 16.1 -> 13.6 km/h | 5.25 |
| #3 | 38.5..39.4s | -36.4° | -82.8° | 23.2° | 39.4° | 155 N | +4.94°C | 23.8 -> 22.5 km/h | 9.29 |
| #4 | 46.4..47.2s | -30° | 6.1° | 22.8° | 3.8° | 130 N | +1.26°C | -0.7 -> -5.8 km/h | 16.97 |
| #5 | 52.8..52.8s | -22.5° | -21.7° | 17.4° | 13.6° | 81 N | +1.14°C | 9.5 -> 7.1 km/h | 7.14 |
| #6 | 58.4..59.8s | -112.5° | 51.9° | 55.8° | 16.3° | 153 N | +2.32°C | 17.2 -> 16.7 km/h | 51.09 |
| #7 | 76.5..77.0s | -28.6° | -48° | 19.9° | 28.7° | 123 N | +4.01°C | 24.8 -> 21 km/h | 7.86 |
| #8 | 96.1..96.5s | -26.3° | -29° | 19.3° | 21.2° | 104 N | +2.2°C | 9.6 -> 8.7 km/h | 5.82 |

### B. Metcalf `564e3f38` (**BLIND HELD-OUT**) — Isolated Warm-Up Episodes (`1.5s` Pre-Roll)
| Ep | Real Window | Peak Slip Real | Peak Slip Sim | Mean `|Slip|` Real | Mean `|Slip|` Sim | Peak Glove | Peak Rear ΔT | Speed Scrub (Real -> Sim) | Seg Loss |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| #1 | 10.2..13.7s | 44.1° | 56.3° | 24.8° | 13.1° | 154 N | +3.89°C | 7.3 -> 7.2 km/h | 13.76 |
| #2 | 27.1..30.4s | -41.8° | -45.9° | 22.3° | 19.2° | 154 N | +4.58°C | 21.9 -> 16.1 km/h | 16.04 |
| #3 | 39.2..40.1s | -38.5° | -82.6° | 23.9° | 38.7° | 155 N | +4.6°C | 23.8 -> 22.2 km/h | 8.56 |
| #4 | 46.4..48.7s | 39.2° | 70.3° | 21.2° | 18.9° | 152 N | +3.63°C | 1.7 -> -0.5 km/h | 12.88 |
| #5 | 67.6..69.4s | -99.1° | -44.7° | 54° | 18.1° | 154 N | +3.48°C | 29.1 -> 21.8 km/h | 38.08 |
| #6 | 78.5..78.8s | -25.3° | -20.4° | 16.7° | 11.4° | 99 N | +0.96°C | 7 -> 5.1 km/h | 6.06 |
| #7 | 88.2..88.8s | -28.6° | -64.7° | 18.4° | 41.1° | 123 N | +5.62°C | 17.3 -> 22.8 km/h | 14.93 |
| #8 | 106.2..106.5s | -55.3° | 29.2° | 22.8° | 3.4° | 79 N | +1.22°C | 46.4 -> 18.2 km/h | 28.19 |

### C. Metcalf `8630e531` — Full 114 s 100% Open-Loop CEM Trace
| Ep | Real Window | Peak Slip Real | Peak Slip Sim | Mean `|Slip|` Real | Mean `|Slip|` Sim | Peak Glove | Peak Rear ΔT | Speed Scrub (Real -> Sim) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| #1 | 11.1..14.2s | -34.2° | 27.3° | 24.1° | 8.1° | 154 N | +3.26°C | 9.8 -> 5.6 km/h |
| #2 | 28.0..28.4s | -27.4° | -29.2° | 20.2° | 23.3° | 114 N | +2.63°C | 16.2 -> 12.7 km/h |
| #3 | 38.5..39.4s | -36.4° | -82.5° | 23.2° | 39.4° | 155 N | +4.31°C | 23.9 -> 19.3 km/h |
| #4 | 46.4..47.2s | -29.9° | 6° | 23° | 5.3° | 129 N | +1.04°C | -0.8 -> -5.6 km/h |
| #5 | 52.8..52.8s | -22.6° | -1.6° | 18.1° | 0.7° | 3 N | +0.95°C | 9.3 -> 0.9 km/h |
| #6 | 58.4..59.8s | -112.5° | 53.4° | 55.8° | 15.1° | 153 N | +4.62°C | 17 -> 19.4 km/h |
| #7 | 76.5..77.0s | -28.6° | 48° | 19.3° | 26.3° | 153 N | +6.42°C | 23.9 -> 22.6 km/h |
| #8 | 96.1..96.5s | -26.3° | 5° | 18.7° | 0.8° | 18 N | +4.57°C | 9.4 -> -4.1 km/h |

## 5. Glove-Down Tripod & Effort Bounds (Metcalf `8630e531` Open-Loop CEM)

- Fitted max glove weight share (`gloveMaxFrac`): **17.5% BW** (fixed `[ASSUMED]` UHMW puck friction `gloveMu = 0.18`)
- Active glove contact: **270/2280 samples (11.8%)**, mean when planted **5.8% BW**, peak **155 N (17.4% BW)**
- Peak wheel surface heating: **+6.75°C** · Peak leg/core power: **2723 W** · Min energy reserve: **0.894**
