"""The one sky of the wide view and the city: satellite scans -> cloud water (skyobs), terrain-aware wind (flowwind), the field at any time (skyfield) and its switch in the build.
Synthetic scans and forcing, no network."""
import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

from microclimate import replay
from microclimate.live import build, config as C, flowwind, skyfield, skyobs
from microclimate.live import fog3d as f3
from microclimate.live import travel as T

UTC = dt.timezone.utc
NOW = dt.datetime(2026, 8, 8, 19, 0, tzinfo=UTC)
N = skyobs.N


def quiet(*a):
    pass


def scan(low, hi=None, conf=1.0, hitop=8000.0):
    z = np.zeros((N, N), np.float32)
    hi = z if hi is None else hi
    return skyobs.pack(dict(low=low, conf=z + conf, hi=hi, hitop=np.where(hi > 0, hitop, 0)))


def forcing(t0, hours=60, s=0.8, speed=5.0, direction=285.0, top=350.0, cover=0.0):
    n = hours * 60 // C.STEP_MIN + 1
    f = lambda v: np.full(n, float(v))      # noqa: E731
    return dict(ser=dict(wind_dir=f(direction), wind_speed_10m=f(speed), cloud_cover_low=f(cover), cloud_cover=f(cover)), s_series=f(s), fog_top=f(top))


def tracer(d):
    """Fog in the west of the city, less with an east wind."""
    c = np.linspace(1.0, 0.2, replay.FOG_W, dtype=np.float32)
    return np.broadcast_to(c * (1.0 if 200 < d < 340 else 0.5), (replay.FOG_H, replay.FOG_W)).astype(np.float32)


class TestObs(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.st = skyobs.load_static()

    def test_albedo_and_depth_are_inverse(self):
        a = np.linspace(0, 0.9, 10)
        np.testing.assert_allclose(skyobs.albedo_of_tau(skyobs.tau_of_albedo(a)), a, atol=1e-6)

    def test_static_fields(self):
        st = self.st
        sea, sierra = st["foot"][140, 100], st["foot"][60:70, 270:].mean()
        self.assertGreater(sea, 0.7)                                              # fog off Ocean Beach
        self.assertLess(sierra, 0.4)                                              # little of it far inland
        self.assertGreater(st["ground"].max(), 800)                               # Mount Diablo, Tamalpais
        self.assertLess(st["ground"][140, 60], 8)                                 # the ocean

    def test_day_scene(self):
        """A bright warm cloud is low cloud, a cold one with a height is high cloud, the clear ground is nothing."""
        t = dt.datetime(2026, 8, 8, 19, 30, tzinfo=UTC)
        el = 60.0
        c02, c13, ht = skyobs.background(self.st, t) * np.sin(np.radians(el)), np.full((N, N), 288.0), np.zeros((N, N))
        c02, c13 = c02.astype(np.float32).copy(), c13.astype(np.float32)
        c02[:, :90] = 0.6 * np.sin(np.radians(el))
        c02[:, 200:], c13[:, 200:], ht[:, 200:] = 0.6 * np.sin(np.radians(el)), 235.0, 9000.0
        f = skyobs.derive(self.st, t, el, c02=c02, c13=c13, ht=ht.astype(np.float32))
        self.assertGreater(f["low"][:, 5:85].min(), 0.5)
        self.assertLess(f["low"][:, 95:190].max(), 0.02)
        self.assertLess(f["hi"][:, :190].max(), 0.02)
        self.assertGreater(f["hi"][:, 210:].min(), 0.8)
        self.assertLess(f["conf"][:, 210:].max(), 0.05)                          # what is under it is not known
        self.assertGreater(f["conf"][:, :190].min(), 0.95)

    def test_night_and_twilight(self):
        t = dt.datetime(2026, 8, 8, 11, 0, tzinfo=UTC)
        c13 = np.full((N, N), 284.0, np.float32)
        c07 = c13 - np.where(np.arange(N) < 144, 3.0, 0.3).astype(np.float32)     # droplets in the west
        f = skyobs.derive(self.st, t, -30.0, c07=c07, c13=c13, ht=np.zeros((N, N), np.float32))
        self.assertGreater(f["low"][:, :140].min(), 0.5)
        self.assertEqual(f["low"][:, 150:].max(), 0.0)
        tw = skyobs.derive(self.st, t, 1.0, c13=c13, ht=np.zeros((N, N), np.float32))
        self.assertEqual(tw["conf"].max(), 0.0)

    def test_wanted_times(self):
        w = skyobs.wanted(NOW)
        self.assertEqual(w[0], int(NOW.timestamp()))
        self.assertEqual(w, sorted(w, reverse=True))
        self.assertEqual(len(w), len(set(w)))
        self.assertGreaterEqual(w[-1], NOW.timestamp() - skyobs.HOURLY_H * 3600)
        self.assertLess(len(w), 60)

    def test_update_fetches_once_keeps_the_rest_and_never_raises(self):
        good = scan(np.full((N, N), 0.5, np.float32))
        with tempfile.TemporaryDirectory() as tmp:
            p, calls = Path(tmp) / "sky" / "obs.npz", []

            def read_scan(st, sampler, t, keys, read=None):
                calls.append(t)
                if t.minute == 50:
                    raise OSError("network")
                return good
            with mock.patch.object(skyobs, "read_scan", read_scan):
                kw = dict(st=self.st, log=quiet, lister=lambda *a: [])
                s1, i1 = skyobs.update(p, NOW, **kw)
                n1 = len(calls)
                self.assertEqual(i1["new"] + sum(t.minute == 50 for t in calls), i1["wanted"])
                self.assertTrue(i1["errors"])
                s2, i2 = skyobs.update(p, NOW + dt.timedelta(minutes=20), **kw)
                self.assertEqual(i2["new"], 2 - 0)                                 # two new ten-minute scans ...
                self.assertGreater(i2["carried"], 30)                              # ... and the others from the file
                self.assertLess(len(calls) - n1, 12)
                np.testing.assert_array_equal(s2[max(s2)]["low"], good["low"])
                s3, i3 = skyobs.update(Path(tmp) / "x" / "obs.npz", NOW, deadline_s=-1.0, **kw)
                self.assertEqual((s3, i3["new"]), ({}, 0))
            p.write_bytes(b"broken")
            self.assertEqual(skyobs.load(p), {})

    def test_a_scan_without_its_cloud_height_waits_for_the_next_build(self):
        """2026-12-23: high cloud read in the minute before the height file was uploaded became fog over the whole city, on the live page."""
        t = dt.datetime(2026, 12, 23, 23, 30, tzinfo=dt.timezone.utc)
        read = lambda key, var, box: key      # noqa: E731
        band = dict(C02=np.full((N, N), 0.2, np.float32), C13=np.full((N, N), 230.0, np.float32), HT=np.full((N, N), 9000.0, np.float32))
        sampler = mock.Mock(side_effect=lambda b, h: band[b], box=None)
        for gone in band:
            with self.assertRaisesRegex(ValueError, "not complete"):
                skyobs.read_scan(self.st, sampler, t, {k: k for k in band if k != gone}, mock.Mock(side_effect=AssertionError("nothing to download yet")))
        f = skyobs.read_scan(self.st, sampler, t, {k: k for k in band}, read)
        self.assertGreater(f["hi"].mean(), 200)
        self.assertLess(f["conf"].mean(), 5)

    def test_scans_stored_without_height_are_read_again(self):
        z = np.zeros((N, N), np.float32)
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "obs.npz"
            skyobs.save(p, {600: scan(z + 0.3), 1200: scan(z, hi=z + 0.5)})
            self.assertEqual(sorted(skyobs.load(p)), [600, 1200])
            with mock.patch.object(skyobs, "SCHEMA", 1):
                skyobs.save(p, {600: scan(z + 0.3), 1200: scan(z, hi=z + 0.5)})
            self.assertEqual(sorted(skyobs.load(p)), [1200])


class TestFlow(unittest.TestCase):
    def test_flat_ground_keeps_the_wind(self):
        u, v = flowwind.solve(np.ones((20, 30)), 1.0, 0.0)
        np.testing.assert_allclose(u, 1.0, atol=1e-3)
        np.testing.assert_allclose(v, 0.0, atol=1e-3)

    def test_wind_goes_round_a_hill_and_speeds_up_in_a_gap(self):
        phi = np.ones((60, 60))
        phi[:, 30] = 0.0                                                          # a ridge across the wind ...
        phi[26:34, 30] = 1.0                                                      # ... with a gap
        u, v = flowwind.solve(phi, 1.0, 0.0)
        self.assertLess(abs(u[10, 30]), 1e-3)
        self.assertGreater(u[29, 30], 1.5)
        box = lambda w: w[1:-1].sum() + 0.5 * (w[0] + w[-1])                      # noqa: E731   flux through a side of the box between the cells 5 and 54
        into, out = box(u[5:55, 5]) + box(v[54, 5:55]), box(u[5:55, 54]) + box(v[5, 5:55])
        self.assertAlmostEqual(out / into, 1.0, delta=0.02)                       # what comes in goes out: nothing piles up at the ridge

    def test_the_golden_gate_lets_the_sea_wind_through(self):
        st = skyobs.load_static()
        u, v = flowwind.Flow(st["ground"]).wind(5.0, 270.0, 300.0)
        rc = lambda x, y: (int((skyobs.Y0 + skyobs.CELL * N - y) / skyobs.CELL), int((x - skyobs.X0) / skyobs.CELL))      # noqa: E731
        gate, tam = rc(545800, 4186000), rc(537500, 4197600)
        self.assertGreater(np.hypot(u, v)[gate[0] - 1:gate[0] + 2, gate[1] - 1:gate[1] + 2].max(), 4.5)
        self.assertLess(np.hypot(u, v)[tam], 1.0)


class Base:
    """Stands for fogbase.FogBase: the same cloud base everywhere."""

    def __init__(self, base):
        self.base, self.T = base, dict(ground_m=np.full((replay.FOG_H, replay.FOG_W), 20.0))

    def raw(self, f, amp):
        return np.full((replay.FOG_H, replay.FOG_W), self.base, np.float32)


T3 = dict(z_m=np.arange(24) * 25.0 + 12.5, fluid=np.ones((24, replay.FOG_H, replay.FOG_W), np.uint8),
          tr3d=np.broadcast_to(np.uint8(tracer(285.0) * 255 / 1.0), (1, len(f3.BAND_EDGES) - 1, 24, replay.FOG_H, replay.FOG_W)))


class TestField(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.st = skyobs.load_static()
        cls.t0 = NOW - dt.timedelta(hours=24)

    def make(self, scans, tr=tracer, **kw):
        fc = skyfield.Forcing(forcing(self.t0, **kw), self.t0)
        mover, box = skyfield.Mover(self.st["ground"], fc), skyfield.CityBox()
        return skyfield.Sky(scans, skyfield.Prior(self.st, fc, mover, box, tr), mover, NOW)

    def test_an_observed_time_is_the_scan(self):
        a = np.clip(np.random.default_rng(0).random((N, N)).astype(np.float32), 0, 1)
        sky = self.make({int(NOW.timestamp()): scan(a)})
        low, kind, synth, known = sky.low(NOW.timestamp())
        self.assertEqual((kind, known), ("observed", 1.0))
        self.assertLess(synth, 0.05)
        self.assertLess(np.abs(low - a).mean(), 0.03)                             # stored in steps of 1/100; the texture is capped where a field is mostly empty

    def test_after_the_scans_it_goes_over_to_the_forecast(self):
        sky = self.make({int(NOW.timestamp()): scan(np.zeros((N, N), np.float32))})
        t = NOW.timestamp()
        m = [float(sky.low(t + 3600 * h)[0].mean()) for h in (0, 1, 3, 12)]
        self.assertEqual(m, sorted(m))
        self.assertAlmostEqual(m[-1], float(sky.prior.low(t + 12 * 3600).mean()), delta=0.02)
        self.assertEqual(sky.low(t + 12 * 3600)[1], "forecast")

    def test_the_height_of_high_cloud_has_no_gaps(self):
        hi = np.zeros((N, N), np.float32)
        hi[100:140, 60:120] = 0.5
        o, h = self.make({int(NOW.timestamp()): scan(np.zeros((N, N), np.float32), hi)}).high(NOW.timestamp())
        self.assertAlmostEqual(float(o[120, 90]), 0.5, delta=0.02)
        self.assertGreater(float(h.min()), 7900.0)                                # clear sky next to a cloud has no height of its own to pull it down
        self.assertLess(float(h.max()), 8100.0)

    def test_a_bank_moves_with_the_wind(self):
        """West wind, open sea: the texture seen in the scan is further east half an hour later."""
        r, c = np.indices((N, N))
        a = (0.5 + 0.4 * np.exp(-((r - 200) ** 2 + (c - 40) ** 2) / 18.0)).astype(np.float32)
        sky = self.make({int(NOW.timestamp()): scan(a)}, direction=270.0, speed=8.0, s=0.5)
        low = sky.low(NOW.timestamp() + 1800)[0][170:230, 10:110]
        rr, cc = np.unravel_index(int(np.argmax(low - np.median(low, axis=0))), low.shape)
        want = 40 + 8.0 * skyfield.LAYER_SPEED * 1800 / skyobs.CELL
        self.assertAlmostEqual(cc + 10, want, delta=5)
        self.assertAlmostEqual(rr + 170, 200, delta=4)

    def test_no_scans_at_all(self):
        low, kind, synth, known = self.make({}).low(NOW.timestamp())
        self.assertEqual((kind, synth, known), ("forecast", 1.0, 0.0))
        self.assertTrue(np.isfinite(low).all())

    def city(self, sky, layer, h, rows=((0, 1.0),)):
        """(2 km mean of the water in the city's 3D fog, the wide field there, base, top) h hours after NOW, away from the rim."""
        t = NOW.timestamp() + 3600 * h
        res = skyfield.Result(sky, layer)
        vol, base, top, _, _ = res.city_volume(t, T3, list(rows))
        z = T3["z_m"]
        inside = np.clip((min(top, 600.0) + skyfield.CUT_ABOVE_M - z + 12.5) / 25.0, 0, 1)
        col = np.tensordot(inside, vol, axes=1) * 25.0 / max(min(top, 600.0) - base, 60.0)
        m = np.s_[30:-30, 30:-30]
        return T.box_mean(col)[m], skyfield._at(sky.low(t)[0], res.rc)[m], base, top, vol

    def test_city_and_wide_hold_the_same_water(self):
        """The two scales agree: the 2 km mean of the city's 3D fog is the wide field there, observed and forecast, with a low, a high and a contradicted fog top."""
        r, c = np.indices((N, N))
        a = np.clip(1.0 - c / 260.0, 0, 1).astype(np.float32)
        for top, base in ((350.0, None), (350.0, 120.0), (62.0, 500.0), (62.0, 20.0), (770.0, 220.0)):
            sky = self.make({int(NOW.timestamp()): scan(a)}, top=top)
            layer = skyfield.Layer(sky.prior.fc, None if base is None else Base(base), [np.zeros(1)] * 60)
            for h in (0, 9):
                city, wide, *_ = self.city(sky, layer, h)
                self.assertLess(np.abs(city - wide).mean() / wide.mean(), 0.1, (top, base, h))

    def test_a_wind_that_was_not_simulated_brings_the_wide_field(self):
        sky = self.make({int(NOW.timestamp()): scan(np.full((N, N), 0.5, np.float32))})
        city, wide, *_ = self.city(sky, skyfield.Layer(sky.prior.fc), 0, rows=())
        self.assertLess(np.abs(city - wide).max(), 0.05)

    def test_the_layer_is_where_the_air_is_saturated(self):
        at = lambda top, base: skyfield.Layer(skyfield.Forcing(forcing(self.t0, top=top), self.t0), Base(base), [np.zeros(1)] * 60).at(NOW.timestamp())      # noqa: E731
        self.assertEqual(at(400.0, 150.0), (150.0, 400.0))                        # no contradiction: both as given
        self.assertEqual(at(300.0, 200.0), (120.0, 300.0))                        # a small one: the measured top holds
        base, top = at(62.0, 500.0)                                               # a large one: no fog on the ground under dry air
        self.assertEqual((base, top), (350.0, 530.0))
        self.assertEqual(at(62.0, 1200.0), (420.0, 600.0))                        # but inside the city's grid
        sky = self.make({int(NOW.timestamp()): scan(np.full((N, N), 0.5, np.float32))}, top=62.0)
        _, _, _, _, vol = self.city(sky, skyfield.Layer(sky.prior.fc, Base(500.0), [np.zeros(1)] * 60), 0)
        self.assertEqual(vol[:8].max(), 0.0)
        self.assertGreater(vol[17].min(), 0.3)

    def test_cloud_above_the_hills_passes_the_city(self):
        t = NOW.timestamp() + 12 * 3600
        weight = skyfield.CityBox().weight > 0.9
        q = []
        for base in (0.0, 600.0):
            fc = skyfield.Forcing(forcing(self.t0, direction=90.0), self.t0)
            fc.layer = skyfield.Layer(fc, Base(base), [np.zeros(1)] * 60).at
            q.append(skyfield.Prior(self.st, fc, skyfield.Mover(self.st["ground"], fc), skyfield.CityBox(), tracer).anomaly(t)[weight].mean())
        self.assertLess(q[0], 0.6)
        self.assertGreater(q[1], 0.98)

    def test_the_wind_direction_of_the_simulation_reaches_the_wide_field(self):
        """East wind: the simulation has half the fog in the city, so the forecast has less there, also downwind of it, and the same far upwind."""
        t = NOW.timestamp() + 12 * 3600
        q = self.make({}, direction=90.0).prior.anomaly(t)
        box = skyfield.CityBox()
        self.assertLess(q[box.weight > 0.9].mean(), 0.6)
        rows = np.where(box.weight.max(axis=1) > 0.9)[0]
        cols = np.where(box.weight.max(axis=0) > 0.9)[0]
        self.assertLess(q[rows, cols[0] - 14].mean(), 0.93)                       # west of the city = downwind
        self.assertGreater(q[rows, min(cols[-1] + 40, N - 1)].mean(), 0.99)       # upwind

    def test_run_writes_a_consistent_folder(self):
        a = np.clip(np.random.default_rng(1).random((N, N)), 0, 1).astype(np.float32)
        scans = {int(NOW.timestamp()) - 600 * k: scan(a) for k in range(3)}
        with tempfile.TemporaryDirectory() as tmp:
            old = Path(tmp) / "sky"
            old.mkdir()
            (old / "s_20200101T0000_00000000.webp").write_bytes(b"old")
            res, info = skyfield.run(tmp, forcing(self.t0), self.t0, NOW, tracer, 48, log=quiet, scans=scans, st=self.st)
            idx = json.loads((old / "index.json").read_text())
            names = [f["file"] for f in idx["frames"]]
            self.assertEqual(sorted(names + ["index.json"]), sorted(p.name for p in old.iterdir()))
            ts = [f["t"] for f in idx["frames"]]
            self.assertEqual(ts, sorted(set(ts)))
            for k in range(48):                                                   # every hour the page can show has a frame at or around it
                t = (self.t0 + dt.timedelta(hours=k)).isoformat()
                self.assertTrue(ts[0] <= t <= ts[-1])
            self.assertEqual((idx["schema"], idx["n"]), (1, N))
            from PIL import Image
            im = np.asarray(Image.open(old / names[ts.index(NOW.isoformat())]).convert("L"), np.float32)
            self.assertEqual(im.shape, (N, N + N // 2))
            low = 2.0 * (im[:, :N] / 255.0) ** 2
            self.assertLess(np.abs(low - res.sky.low(NOW.timestamp())[0]).mean(), 0.06)
            self.assertTrue(all(np.isfinite(f["wind"]).all() and f["base"] <= f["top"] for f in idx["frames"]))


class TestSwitch(unittest.TestCase):
    def test_beta_and_the_promoted_public_build(self):
        self.assertTrue(C.BETA["sky"])
        self.assertFalse(C.SKY)
        self.assertTrue(C.PROMOTED["sky"])                                        # George, 2026-12-23
        self.assertTrue(build.sky_enabled(beta=True))
        self.assertFalse(build.sky_enabled(beta=False))
        self.assertTrue(build.sky_enabled(beta=False, promoted=True))

    def test_the_whole_set_goes_on_and_off_together(self):
        """With FOG_SET in PROMOTED the public build has the same fog switches as beta, and without it (the undo) none of them."""
        on = (build.fog3d_enabled, build.tile_from_3d_enabled, build.fog_base_2d_enabled, build.fog_lid_enabled, build.fog_travel_enabled, build.sky_enabled)
        self.assertTrue(all(f(False, True) for f in on))
        self.assertEqual(build.fog_base_switches(False, True), build.fog_base_switches(True))
        self.assertTrue(build.settings(False, promoted=True)["top_fusion"])
        self.assertFalse(any(f(False, False) for f in on))                        # the plain public build stays the old one
        with mock.patch.dict(C.PROMOTED):
            for k in C.FOG_SET:
                del C.PROMOTED[k]
            self.assertFalse(any(f(False, True) for f in on))
            self.assertFalse(build.settings(False, promoted=True)["top_fusion"])
        for k in set(C.FOG_SET) - {"walls"}:
            self.assertTrue(C.BETA[k], k)                                         # nothing goes public that beta has not shown

    def test_a_failing_sky_keeps_the_model_fog(self):
        res = {}
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(skyfield, "run", side_effect=RuntimeError("no satellite")):
            t0 = NOW - dt.timedelta(hours=2)
            hook = build._sky_hook(Path(tmp), forcing(t0), dict(tr80=np.zeros((1, replay.FOG_H, replay.FOG_W), np.float32), dirs=np.array([285.0])), t0, NOW, quiet, res)
            out = hook([np.ones((2, 2))], [np.ones(1)], [t0], None)
        self.assertIsNone(out)                                                    # outputs.write then fills the city from the model's own amps
        self.assertFalse(res["info"]["applied"])
        self.assertIsNone(res["sky"])


if __name__ == "__main__":
    unittest.main()
