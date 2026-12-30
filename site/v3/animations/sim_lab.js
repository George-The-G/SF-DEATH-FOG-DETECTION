/** Physics, Hardware & Real-Telemetry Workbench (sim_lab.js) for site/v3/animations.html.
    Drives live 4-wheel board_sim + 10-DOF biomech (sim2.js) with Riot DB hardware presets & simple sliders,
    and replays Ryan Murata's real 25 Hz Metcalf Road telemetry (san-jose-r4w/replay_8630e531.json) with
    synchronized real-vs-sim canvas sparklines. */
import { createSim2 } from '../game/skater/sim2.js';
import { ZERO_INTENT } from '../game/skater/biomech.js';
import { PRESETS, applySliders, mountBoard } from '../game/skater/hardware.js';
import { createPose } from '../game/render/pose.js';
import { STATE } from '../game/core/const.js';

const PRESET_LIST = [
  ['ryan_zm1', 'Ryan Murata · Shangang 254 / ZM-1 55-20 / La Paulade 76mm'],
  ['adrien_ap1', 'Adrien Paynel · Madrid 34x9 / AP1 55-20 / Delta 78.5mm'],
  ['freeride', 'Freeride · Single-Kick 44/44 / 72mm 78a'],
  ['cruiser', 'Cruiser · Longboard 50/50 / 70mm 78a'],
];

const REPLAY_LIST = [
  ['metcalf', 'Metcalf Rd · 8630e531 (Glove-Down Drifts)', './game/tracks/san-jose-r4w/replay_8630e531.json'],
  ['hwy35', 'HWY 35 Skyline · dfaf23e0 (Zero-Slide Carve)', './game/tracks/hwy35-skyline-r4w/replay_dfaf23e0.json'],
];

export function createSimLab() {
  const lab = {
    active: false,
    mode: 'live',          // 'live' | 'replay'
    presetId: 'ryan_zm1',
    replayId: 'metcalf',
    sliders: { trucks: 0.5, rebound: 0.72, slick: 0.25, useSliders: false },
    intent: { ...ZERO_INTENT, leanTarget: 0.55, heightTarget: 0.32, foreAftTarget: 0.25 },
    speed0: 14.0,          // m/s target speed in live treadmill mode
    grade: -0.09,
    bank: 0.0,
    replay: null,
    replayCache: {},
    replayErr: null,
    loadingReplay: false,
    pose: createPose(),
    frame: {},
    lastTel: null,
  };

  const course = {
    y: () => 0,
    at: () => ({ y: 0, gx: lab.grade, gz: Math.tan(lab.bank * Math.PI / 180), lift: 0 }),
    slope: () => lab.grade,
    halfW: 1e6,
  };

  let sim = createSim2(course, { hardware: PRESETS.ryan_zm1 });
  let simTickAcc = 0;

  function activeSpec() {
    const base = PRESETS[lab.presetId] || PRESETS.ryan_zm1;
    return lab.sliders.useSliders ? applySliders(base, lab.sliders) : base;
  }

  function rebuildHardware() {
    sim.setHardware(activeSpec());
    return sim.hw;
  }

  function resetLive() {
    rebuildHardware();
    sim.place(0, 0, 0, lab.speed0, 0.65);
    simTickAcc = 0;
  }
  resetLive();

  async function ensureReplay(id = lab.replayId) {
    lab.replayId = id;
    if (lab.replayCache[id]) {
      lab.replay = lab.replayCache[id];
      lab.replayErr = null;
      return lab.replay;
    }
    if (lab.loadingReplay) return lab.replay;
    const entry = REPLAY_LIST.find((r) => r[0] === id) || REPLAY_LIST[0];
    lab.loadingReplay = true;
    try {
      const r = await fetch(entry[2]);
      if (r.status === 404) throw new Error('recorded runs are private and not part of this site'); // git ignores them, see .gitignore
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      lab.replayCache[id] = data;
      lab.replay = data;
      lab.replayErr = null;
    } catch (e) {
      lab.replay = null;
      lab.replayErr = String(e.message || e);
    } finally {
      lab.loadingReplay = false;
    }
    return lab.replay;
  }

  function duration() {
    if (lab.mode === 'replay' && lab.replay) return lab.replay.durationS || 114;
    return 12;
  }

  /** Step live sim2 (or sample Metcalf Rd replay at time `t`) and return render frame `p` with `p.body = lab.pose` & `p.bio`. */
  function sample(t, dt, stance = 1) {
    sim.bio.cfg.stance = stance;
    if (lab.mode === 'replay' && lab.replay && lab.replay.trace?.length) {
      const tr = lab.replay.trace;
      let lo = 0, hi = tr.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (tr[mid].t <= t) lo = mid; else hi = mid;
      }
      const a = tr[lo], b = tr[hi];
      const f = hi > lo ? Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t))) : 0;
      const mix = (k) => a[k] + (b[k] - a[k]) * f;
      const deg = Math.PI / 180;
      const spdMs = mix('spdSim') / 3.6;
      const slipRad = mix('slipSim') * deg;
      const rollRad = mix('deckRoll') * deg;
      const bankRad = mix('bankDeg') * deg;
      const thetaRad = mix('thetaLatDeg') * deg;
      const hCom = mix('hCom');
      const gloveN = mix('gloveN');
      const latG = mix('latGSim');
      const lonG = mix('lonGSim');
      const u = a.u || [0, 0.5, 0.1, 0, 0, 0];
      const hNorm = Math.max(0, Math.min(1, (hCom - 0.44) / (0.98 - 0.44)));

      lab.lastTel = {
        mode: 'replay',
        t,
        spdSim: mix('spdSim'), spdReal: mix('spdReal'),
        latGSim: latG, latGReal: mix('latGReal'),
        lonGSim: lonG, lonGReal: mix('lonGReal'),
        slipSim: mix('slipSim'), slipReal: mix('slipReal'),
        tiltSim: mix('tiltSim'), tiltReal: mix('tiltReal'),
        bankDeg: mix('bankDeg'), deckRoll: mix('deckRoll'),
        hCom, thetaLatDeg: mix('thetaLatDeg'), gloveN, cda: mix('cda'),
      };

      const p = {
        id: 2, x: 0, y: 0, z: 0, h: 0, yaw: slipRad,
        vx: spdMs, vz: 0, speed: spdMs,
        slide: slipRad, fakie: false, stance,
        tilt: rollRad, bank: bankRad, pitch: 0.10,
        lean: thetaRad, low: Math.max(-0.45, Math.min(1, 1 - hNorm * 1.45)),
        deep: Math.max(0, Math.min(1, 1 - hNorm)),
        push: latG, hand: gloveN > 5 ? (thetaRad >= 0 ? 1 : -1) * Math.min(1, gloveN / 150) : 0,
        state: Math.abs(slipRad) > 0.18 ? STATE.SLIDE : STATE.RIDE,
        rawSlide: true,
        body: lab.pose,
        bio: {
          hCom, hComV: 0, thetaLat: thetaRad, thetaLatV: 0,
          xCop: 0.04 + (1 - hNorm) * 0.05,
          psiPelvis: u[3] * 0.25, psiUpper: u[3] * 0.65, wUpper: 0,
          armSpread: Math.max(0.06, Math.min(1, hNorm > 0.7 ? 0.9 : Math.abs(slipRad) > 0.2 ? 0.75 : 0.15)),
          gloveLoad: gloveN, gloveSide: thetaRad >= 0 ? 1 : -1, gloveX: 0.18, gloveY: (thetaRad >= 0 ? 1 : -1) * 0.56,
          legForceN: Math.max(200, 75 * 9.81 - gloveN), cda: mix('cda'),
        },
      };
      return { p, pRef: { ...p, body: null, bio: null, rawSlide: true, slide: mix('slipReal') * deg, yaw: mix('slipReal') * deg, tilt: (mix('tiltReal') + mix('bankDeg')) * deg } };
    }

    // Live treadmill sim2 mode: step deterministic 60 Hz ticks, re-centering world (x,z) & keeping speed near lab.speed0
    simTickAcc += Math.max(0, Math.min(0.05, dt));
    const DT = 1 / 60;
    while (simTickAcc >= DT) {
      simTickAcc -= DT;
      // Gently pull speed toward workbench target so user can inspect steady carves & slides endlessly
      const sp = sim.s.speed;
      if (sp > 0.5) {
        const spNew = sp + (lab.speed0 - sp) * 0.025;
        const sc = spNew / sp;
        sim.s.vx *= sc; sim.s.vz *= sc; sim.s.speed = spNew;
      } else {
        sim.place(0, 0, 0, lab.speed0, 0.65);
      }
      sim.stepIntent(lab.intent);
      // Keep board centered on studio pad while preserving true velocity heading & slip
      sim.s.x = 0; sim.s.z = 0; sim.s.y = 0;
    }
    sim.show(lab.frame);
    lab.lastTel = { mode: 'live', ...sim.telemetry(), hw: sim.hw };
    const relSlip = lab.frame.slide;
    const p = {
      ...lab.frame,
      id: 2, x: 0, y: 0, z: 0, h: 0, yaw: relSlip,
      body: lab.pose,
    };
    const pClassic = { ...p, id: 1, body: null, bio: null };
    return { p, pRef: pClassic };
  }

  /** Draw synchronized real-vs-sim sparklines (cyan = Sim2, amber = Ryan real IMU) with current playhead t. */
  function drawCharts(canvasEl, t) {
    if (!canvasEl || !lab.replay?.trace?.length) return;
    const ctx = canvasEl.getContext('2d');
    const W = canvasEl.width, H = canvasEl.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0e141d';
    ctx.fillRect(0, 0, W, H);
    const tr = lab.replay.trace;
    const dur = lab.replay.durationS || tr[tr.length - 1].t;
    const panels = [
      { label: 'Speed (km/h)', kS: 'spdSim', kR: 'spdReal', min: 0, max: 65 },
      { label: 'Lat G', kS: 'latGSim', kR: 'latGReal', min: -1.3, max: 1.3 },
      { label: 'Slip (deg)', kS: 'slipSim', kR: 'slipReal', min: -90, max: 90 },
      { label: 'World Tilt (deg)', kS: 'tiltSim', kR: 'tiltReal', min: -18, max: 18 },
    ];
    const ph = H / panels.length;
    for (let idx = 0; idx < panels.length; idx++) {
      const pn = panels[idx], y0 = idx * ph, pad = 12;
      ctx.strokeStyle = '#253142'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, y0 + ph - 0.5); ctx.lineTo(W, y0 + ph - 0.5); ctx.stroke();
      const mapY = (v) => y0 + ph - pad - ((Math.max(pn.min, Math.min(pn.max, v)) - pn.min) / (pn.max - pn.min)) * (ph - pad * 1.6);
      // Zero line
      if (pn.min < 0 && pn.max > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath(); ctx.moveTo(0, mapY(0)); ctx.lineTo(W, mapY(0)); ctx.stroke();
      }
      const strokeSeries = (key, color) => {
        ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.beginPath();
        for (let i = 0; i < tr.length; i += 2) {
          const x = (tr[i].t / dur) * W, y = mapY(tr[i][key]);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      strokeSeries(pn.kR, '#ff9d4d'); // Ryan real IMU
      strokeSeries(pn.kS, '#5ef2ff'); // Sim2 open-loop
      ctx.fillStyle = '#c8d6e8'; ctx.font = '10px system-ui,sans-serif';
      ctx.fillText(pn.label, 6, y0 + 11);
    }
    // Playhead cursor
    const px = (Math.max(0, Math.min(dur, t)) / dur) * W;
    ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke();
  }

  return {
    lab,
    PRESET_LIST,
    REPLAY_LIST,
    activeSpec,
    rebuildHardware,
    resetLive,
    ensureReplay,
    duration,
    sample,
    drawCharts,
    get hw() { return sim.hw; },
  };
}
