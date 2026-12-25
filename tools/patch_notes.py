#!/usr/bin/env python3
"""Patch notes for players, written by a small model from the merged pull requests. One file holds them: site/v3/notes.json.

    python tools/patch_notes.py ask > ask.txt      the instructions and the pull requests not covered yet: give this to Haiku
    python tools/patch_notes.py add reply.json     check what it wrote and put it at the top of the notes file

Needs git and `gh` signed in. The release does not depend on this: when it fails, release without notes, and the next ones cover the gap (docs/runbooks/RELEASE.md)."""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NOTES = ROOT / "site" / "v3" / "notes.json"
REPO = "George-The-G/SF-DEATH-FOG-DETECTION"
SIDE = "origin/claude/project-thread-3tee9c"
MAX_LINES, MAX_CHARS, BODY_CHARS = 6, 140, 2500

ASK = f"""Write patch notes for the players of Death Fog, a San Francisco fog map with a skating game in it.
Only summarise what the pull requests below say. Add nothing, promise nothing, and leave out what a player cannot see (tests, docs, agent rules, tools, refactoring).
Keep two lists apart. "everyone": changes on the normal page. "beta": changes that only show on the beta page (?beta=1). When a pull request does not say which, read its
title and text for "beta"; a change with no such limit is for everyone. If something listed below as "noted for beta earlier" now reaches everyone, write it under "everyone".
Fixes a player can see count. The reader may never have seen the beta page, so say what a thing does, not "as on beta", and do not write the word beta in a line. Never say that something is unchanged.
Plain words, one change per line, at most {MAX_LINES} lines per list and {MAX_CHARS} characters per line, the most noticeable first. No pull request numbers, no code names.
"fog": one short line only if the way fog or clouds are computed or drawn changed for everyone, else "".
Answer with JSON only: {{"everyone": ["..."], "beta": ["..."], "fog": ""}}
"""


def run(*cmd) -> str:
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", check=True).stdout


def load() -> list[dict]:
    return json.loads(NOTES.read_text(encoding="utf-8"))["notes"] if NOTES.exists() else []


def merged(since: str, head: str) -> list[int]:
    """Numbers of the pull requests merged after `since`, up to `head`, oldest first."""
    log = run("git", "log", "--merges", "--reverse", "--format=%s", f"{since}..{head}")
    return [int(n) for n in re.findall(r"^Merge pull request #(\d+)", log, re.M)]


def ask(a) -> None:
    notes = load()
    since = a.since or (notes[0]["upto"] if notes else "")
    if not since:
        sys.exit("No notes yet: give --since <commit>.")
    numbers = merged(since, a.head)
    if not numbers:
        sys.exit(f"Nothing merged since {since}.")
    print(ASK)
    for title, key in (("Noted for beta earlier", "beta"), ("Already told to everyone", "everyone")):
        lines = [line for n in notes[:8] for line in n.get(key, [])]
        print(f"{title}:\n" + ("".join(f"- {line}\n" for line in lines) or "- nothing\n"))
    for n in numbers:
        pr = json.loads(run("gh", "api", f"repos/{REPO}/pulls/{n}"))
        body = re.split(r"\r?\n---\r?\n_Generated", pr["body"] or "")[0]                     # drop the footer and the attribution lines
        body = re.sub(r"^(<!--|_Requested by|https://claude\.ai/|🤖).*$", "", body, flags=re.M)
        print(f"## {pr['title']}\n{body.strip()[:BODY_CHARS]}\n")


def lines(value) -> list[str]:
    """The model's list, held to the limits; anything that is not a line of text is dropped."""
    return [" ".join(v.split())[:MAX_CHARS] for v in value if isinstance(v, str) and v.strip()][:MAX_LINES] if isinstance(value, list) else []


def add(a) -> None:
    text = Path(a.reply).read_text(encoding="utf-8-sig")
    reply = json.loads(text[text.index("{"):text.rindex("}") + 1])     # a model may wrap its JSON in words or a code fence
    entry = {"date": a.date or date.today().isoformat(), "upto": run("git", "rev-parse", "--short=9", a.head).strip(),
             "everyone": lines(reply.get("everyone")), "beta": lines(reply.get("beta"))}
    if isinstance(reply.get("fog"), str) and reply["fog"].strip():
        entry["fog"] = " ".join(reply["fog"].split())[:MAX_CHARS]
    if not entry["everyone"] and not entry["beta"]:
        sys.exit("The reply holds no notes; nothing written.")
    notes = [entry, *load()]                                             # read before the file is opened, which empties it
    with NOTES.open("w", encoding="utf-8", newline="\n") as f:
        json.dump({"notes": notes}, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print(json.dumps(entry, indent=1, ensure_ascii=False))


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(required=True)
    q = sub.add_parser("ask")
    q.add_argument("--since", help="commit the notes start after (default: where the newest notes end)")
    q.set_defaults(fn=ask)
    w = sub.add_parser("add")
    w.add_argument("reply", help="file with the model's JSON answer")
    w.add_argument("--date", help="YYYY-MM-DD the changes went out (default: today on this computer)")
    w.set_defaults(fn=add)
    for x in (q, w):
        x.add_argument("--head", default=SIDE, help="commit the notes cover up to")
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
