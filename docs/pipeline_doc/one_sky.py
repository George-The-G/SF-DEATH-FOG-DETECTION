"""Writes the section "The new cloud system" (one_sky/section.html and its pictures) into the finished page.
Run from anywhere: python3 docs/pipeline_doc/one_sky.py  ->  docs/fog_pipeline.html and site/v3/pipeline.html (the same bytes). Running it again replaces the section.
The rest of the page comes from build.py, whose inputs (assets/, beta_snapshot/) are on George's PC; run this after it."""
import base64
import html
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
PAGES = (ROOT / "docs/fog_pipeline.html", ROOT / "site/v3/pipeline.html")
BEGIN, END = "<!--one-sky-->", "<!--/one-sky-->"
NAV = '<a href="#onesky">New cloud system (beta)</a>'
# what the new system means for a stage, and the entries of "Where the code and the guides disagree" that no longer hold (docs/STATUS.md)
STAGES = dict(b2="on beta its 5-minute store is only the fallback", b8="on beta only the fallback", b9="on beta fed by the new system", c1="on beta drawn by the new system", c2="on beta drawn by the new system")
FIXED = ("Wind solver walls.", "Tracer diffusivity.", "TRACER_REF.", "fog5 tiles vs hourly tiles.", "fog5 wind.")


def picture(m):
    name, alt, cap = m.group(1).split("|")
    b = base64.b64encode((HERE / "one_sky" / f"{name}.webp").read_bytes()).decode()
    return f'<figure class="fig wide" id="fig-{name}"><img src="data:image/webp;base64,{b}" alt="{html.escape(alt)}"><figcaption>{cap}</figcaption></figure>'


def once(s, old, new):
    assert s.count(old) == 1, (s.count(old), old)
    return s.replace(old, new)


def apply(s):
    s = re.sub(re.escape(BEGIN) + ".*?" + re.escape(END), "", s, flags=re.S)
    sec = re.sub(r"<!--IMG (.*?)-->", picture, (HERE / "one_sky/section.html").read_text(encoding="utf-8"), flags=re.S)
    wrap = lambda t: BEGIN + t + END      # noqa: E731
    s = once(s, '<h2 id="tiers">', wrap(sec) + '<h2 id="tiers">')
    s = once(s, '<a href="#tiers">', wrap(NAV) + '<a href="#tiers">')
    for sid, text in STAGES.items():
        s, n = re.subn(rf'(<section class="stage" id="{sid}".*?</h3>)', lambda m, text=text: m.group(1) + wrap(f'<a class="menu" href="#onesky">{text}</a>'), s, count=1, flags=re.S)
        assert n == 1, sid
    for t in FIXED:
        s = once(s, f"<li><b>{t}</b>", f"<li><b>{t}</b>" + wrap(' <span class="menu">fixed since</span>'))
    return s


if __name__ == "__main__":
    page = apply(PAGES[0].read_text(encoding="utf-8"))
    assert apply(page) == page
    for p in PAGES:
        p.write_text(page, encoding="utf-8", newline="\n")
    print(len(page), "bytes")
