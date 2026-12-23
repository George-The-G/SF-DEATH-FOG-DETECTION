"""Fill facts.json with every number content.json asks for, read from the code, so the page never has to be corrected by hand.

  python site/v3/story/tools/build_facts.py            write facts.json
  python site/v3/story/tools/build_facts.py --check    write nothing; exit 1 if a number, file, picture or credit in the text no longer exists, or facts.json is out of date

In the text, {C.FOG_E_FOLD_H} is that constant. After a bar comes the form: |, thousands  |% share in percent. NAMES below says which letter is which file.
Run by hand. Nothing in the live build, the release or the tests uses it."""
import ast
import json
import math
import re
import sys
import tomllib
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
ROOT = HERE.parents[2]
NAMES = dict(C="live/config.py", W="wetness.py", W2="wind.py", O="live/skyobs.py", F="live/skyfield.py", B="live/fogbase.py", T="live/tracer3d.py")
MARK = re.compile(r"\{([A-Za-z][A-Za-z0-9]*\.[^{}|]+)(?:\|([^{}]*))?\}")


def constants(path):
    """Top-level constants of a Python file, read without running it."""
    out = {}

    def value(node):
        if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "dict":
            return {k.arg: value(k.value) for k in node.keywords}
        if isinstance(node, ast.Dict):
            return {ast.literal_eval(k): value(v) for k, v in zip(node.keys, node.values)}
        if isinstance(node, ast.Tuple):
            return tuple(value(e) for e in node.elts)
        return ast.literal_eval(node)
    for n in ast.parse(path.read_text(encoding="utf-8")).body:
        if isinstance(n, ast.Assign):
            try:
                v, t = value(n.value), n.targets[0]
            except (ValueError, TypeError):
                continue
            pairs = zip(t.elts, v) if isinstance(t, ast.Tuple) else [(t, v)]
            out.update({a.id: b for a, b in pairs if isinstance(a, ast.Name)})
    return out


def km(lat, lon):
    """Kilometres east and south of the middle of the city box (UTM 10N, as the grids)."""
    from pyproj import Transformer
    x, y = Transformer.from_crs(4326, 32610, always_xy=True).transform(lon, lat)
    return [round((x - 540100) / 1000 - 8.55, 3), round(8.11 - (y - 4171500) / 1000, 3)]


def show(v, form=""):
    """A value as the reader sees it."""
    if isinstance(v, bool):
        return "on" if v else "off"
    if isinstance(v, (list, tuple)):
        return ", ".join(show(x, form) for x in v)
    if isinstance(v, (int, float)):
        if form == "%":
            return f"{v * 100:.2g}%"
        r = round(v) if abs(v) >= 100 else float(f"{v:.3g}")
        return f"{r:,}" if form == "," else f"{r:g}" if abs(r) < 1e5 else str(r)
    return str(v).replace("_", " ")


def find(space, path):
    """space['A']['b'][0] for the path A.b[0]."""
    v = space
    for key, idx in re.findall(r"([^.\[\]]+)|\[(\d+)\]", path):
        v = v[int(idx)] if idx else v[key]
    return v


def build():
    """All facts, and the list of what is wrong."""
    text = (HERE / "content.json").read_text(encoding="utf-8")
    page, wrong = json.loads(text), []
    space = {k: constants(ROOT / "microclimate" / f) for k, f in NAMES.items()}
    space["toml"] = tomllib.loads((ROOT / "microclimate.toml").read_text(encoding="utf-8"))
    space["A"] = json.loads((ROOT / "docs/pipeline_doc/facts.json").read_text(encoding="utf-8"))
    C, W = space["C"], space["W"]
    stations = [dict(id=k, name=s["name"], at=km(s["lat"], s["lon"]), h=s["elev_m"], hill=s.get("hill", False), buoy=s["kind"] == "ndbc", wind="wind" in s["vars"]) for k, s in C["STATIONS"].items()]
    for s in stations:
        s["anchor"] = s["wind"] and not s["hill"] and abs(s["at"][0]) < 8.55 and abs(s["at"][1]) < 8.11
    grid = [[r, n] for r, n in ((C["LAT_RANGE"], C["N_LAT"]), (C["LON_RANGE"], C["N_LON"]))]
    line = [[a + (b - a) * i / (n - 1) for i in range(n)] for (a, b), n in grid]
    cron = re.search(r'cron: "([\d,]+) \* \* \* \*"', (ROOT / ".github/workflows/collect.yml").read_text(encoding="utf-8"))
    space["S"] = dict(build_min=60 // len(cron[1].split(",")), lattice=C["N_LAT"] * C["N_LON"], stations=len(stations), yes_at=C["CLOUD_YES"],
                      sky_km=space["O"]["CELL"] * space["O"]["N"] / 1000, wet_step=C["STEP_MIN"], film_idx=round(100 * (1 - math.exp(-1))))
    values = {}
    asked = [m.groups() for m in MARK.finditer(text)]
    for ch in page["chapters"]:
        asked += [(k.partition("|")[0], k.partition("|")[2]) for k, _, _ in ch.get("settings", [])]
        wrong += [f"{ch['id']}: file {f} does not exist" for f in ch.get("files", []) if not (ROOT / f).exists()]
        pics = ch.get("pictures", []) + [s["picture"] for s in ch["steps"] if "picture" in s]
        wrong += [f"{ch['id']}: picture {p[0]} does not exist" for p in pics if not (HERE / "img" / (p[0] + ".webp")).exists()]
    for path, form in asked:
        key = path + ("|" + form if form else "")
        try:
            values[key] = show(find(space, path), form or "")
        except (KeyError, IndexError, TypeError):
            wrong.append(f"{{{key}}} is not in {NAMES.get(path.split('.')[0], 'the measured facts')} any more")
    tree = ast.parse((ROOT / "docs/pipeline_doc/build.py").read_text(encoding="utf-8"))
    links = next(n.value for n in tree.body if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "L")
    links = {k.arg: ast.literal_eval(k.value) for k in links.keywords}
    used = list(dict.fromkeys(c for ch in page["chapters"] for c in ch.get("credits", [])))
    wrong += [f"credit {c} is not in docs/pipeline_doc/build.py" for c in used if c not in links]
    O, F = space["O"], space["F"]
    return dict(values=dict(sorted(values.items())), credits={c: links[c] for c in used if c in links}, stations=stations,
                lattice=[km(a, o) for a in line[0] for o in line[1]], places={k: [*km(a, o), h, n] for k, (a, o, h, n) in page["places"].items()},
                charts=dict(night=[O["BTD_K"], O["BTD_A"]], hold_h=F["HOLD_H"], lcl=W["LCL_M_PER_K"], trust=[C["TF_SIGMA_MODEL_M"], C["TF_SIGMA_SND_M"], C["TF_SND_PER_H_M"], C["TF_SND_MAX_H"], C["TF_SIGMA_CEIL_M"], C["TF_SIGMA_GOES_M"]],
                            sky=[O["X0"], O["Y0"], O["CELL"], O["N"]], cap=W["CAP_MM"][0])), wrong


def main():
    facts, wrong = build()
    new, path = json.dumps(facts, ensure_ascii=False, indent=1), HERE / "facts.json"
    check = "--check" in sys.argv
    if check and (not path.exists() or path.read_text(encoding="utf-8") != new):
        wrong.append("facts.json is out of date: run build_facts.py")
    if not check and not wrong:
        path.write_text(new, encoding="utf-8", newline="\n")
    print("\n".join(wrong) or f"ok: {len(facts['values'])} numbers, {len(facts['credits'])} credits")
    sys.exit(bool(wrong))


if __name__ == "__main__":
    main()
