"""Pack the night sky into site/v3/nightsky.bin: stars, constellation figures and names, the Milky Way, and the towns whose light hides them.

Usage: python tools/pack_nightsky.py <folder> site/v3/nightsky.bin
The folder holds, from github.com/ofrohn/d3-celestial/data (BSD-3): stars.8.json (Hipparcos and Yale Bright Star catalogues, J2000), constellations.json,
constellations.lines.json, mw.json; and cities.json, rows of [lat, lon, people, name] of all places with 20,000 people or more, from GeoNames (CC BY 4.0; the npm package all-the-cities has them).
File, little endian: b"SKY1", uint32 length of a JSON header padded to a multiple of 4, the header, then
  stars   uint16 ra (0..360 deg), int16 dec (-90..90 deg), uint8 (magnitude + 2) * 25, int8 B-V * 60; brightest first
  lines   uint16 ra, int16 dec, twice: both ends of a line of a figure
  towns   int16 lat (-90..90), int16 lon (-180..180), uint16 people in thousands
  milky   width * height bytes, row 0 = dec +90, column 0 = ra 0
Header: {stars, lines, towns: how many, milky: [width, height], names: [[ra, dec, name, rank 1..3], ...]}."""
import json
import struct
import sys
from pathlib import Path

FAINTEST = 6.8  # the eye's own limit is about 6.5
W, H = 360, 180


def u16(ra):
    """Right ascension in degrees as uint16."""
    return round((ra % 360.0) / 360.0 * 65535)


def i16(v, full=90.0):
    """An angle of -full..full degrees as int16."""
    return round(v / full * 32767)


def number(v, other):
    """A number that may be missing or empty."""
    try:
        return float(v)
    except (TypeError, ValueError):
        return other


def milky(feats):
    """The five outlines of the Milky Way laid over each other and softened, one byte a degree."""
    from PIL import Image, ImageChops, ImageDraw, ImageFilter
    big, total = 4, None
    for f in feats:
        level = Image.new("1", (W * big, H * big), 0)
        for ring in (r for poly in f["geometry"]["coordinates"] for r in poly):
            xs = [ring[0][0]]
            for lon, _ in ring[1:]:  # follow the outline past the edge of the map instead of jumping across it
                xs.append(lon + 360 * round((xs[-1] - lon) / 360))
            pts = [(x, lat) for x, (_, lat) in zip(xs, ring)]
            if abs(xs[-1] - xs[0]) > 180:  # all the way round the sky: closed over the north pole, so that two of them leave the band between them
                pts += [(xs[-1], 91), (xs[0], 91)]
            one = Image.new("1", level.size, 0)
            for shift in range(-1080, 1081, 360):
                ImageDraw.Draw(one).polygon([((x + shift) * big, (90 - y) * big) for x, y in pts], fill=1)
            level = ImageChops.logical_xor(level, one)  # an outline inside another one is a hole
        level = level.convert("L").point(lambda v: 51 if v else 0)
        total = level if total is None else ImageChops.add(total, level)
    wide = Image.new("L", (3 * W * big, H * big))
    for k in range(3):
        wide.paste(total, (k * W * big, 0))
    total = wide
    total = total.filter(ImageFilter.GaussianBlur(1.6 * big)).crop((W * big, 0, 2 * W * big, H * big))
    return total.resize((W, H), Image.LANCZOS).tobytes()


def main(src, dst):
    """Read the sources in src and write dst."""
    src = Path(src)

    def feats(name):
        return json.loads((src / name).read_text(encoding="utf-8"))["features"]
    stars = sorted((f["properties"]["mag"], *f["geometry"]["coordinates"], number(f["properties"].get("bv"), 0.6)) for f in feats("stars.8.json") if f["properties"]["mag"] <= FAINTEST)
    a = b"".join(struct.pack("<HhBb", u16(ra), i16(de), max(0, min(255, round((m + 2) * 25))), max(-128, min(127, round(bv * 60)))) for m, ra, de, bv in stars)
    lines = [(p, q) for f in feats("constellations.lines.json") for part in f["geometry"]["coordinates"] for p, q in zip(part, part[1:])]
    b = b"".join(struct.pack("<HhHh", u16(p[0]), i16(p[1]), u16(q[0]), i16(q[1])) for p, q in lines)
    towns = sorted(json.loads((src / "cities.json").read_text(encoding="utf-8")), key=lambda c: -c[2])
    c = b"".join(struct.pack("<hhH", i16(la), i16(lo, 180.0), min(65535, round(n / 1000))) for la, lo, n, *_ in towns)
    names = [[round(f["geometry"]["coordinates"][0] % 360, 1), round(f["geometry"]["coordinates"][1], 1), f["properties"]["name"], int(f["properties"]["rank"])] for f in feats("constellations.json")]
    head = json.dumps({"stars": len(stars), "lines": len(lines), "towns": len(towns), "milky": [W, H], "names": names}, separators=(",", ":"), ensure_ascii=True).encode()
    head += b" " * (-len(head) % 4)
    out = b"SKY1" + struct.pack("<I", len(head)) + head + a + b + c + milky(feats("mw.json"))
    Path(dst).write_bytes(out)
    print(len(stars), "stars,", len(lines), "lines,", len(names), "names,", len(towns), "towns,", len(out), "bytes")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
