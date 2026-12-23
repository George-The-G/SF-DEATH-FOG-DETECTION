#!/usr/bin/env bash
# Live fog data step of the collect workflow (copied from the v3-dev branch like site/v3, so changes here need no PR to main).
#   bash live_ci/refresh.sh build   fetch the last published live output, build a fresh run, publish it only if the build succeeded
#   bash live_ci/refresh.sh reuse   only carry the last published live output into this deploy (v2 runs every 10 min, live builds every 30)
# After a successful build the run archive file (microclimate/live/archive.py; at most one per UTC hour, C.ARCHIVE_EVERY_H) is added to the `live-archive` branch with a normal commit
# (REMOTE_URL and contents: write come from the workflow job). Off when DEATHFOG_ARCHIVE=false (env or repo variable) or config.ARCHIVE = False.
# Never fails the workflow: the v2 page must always deploy. Run from the repository root.
set -uo pipefail
MODE="${1:-reuse}"
OUT=site/v3/live
NEW=live_new
STATIC=live_static
ARCH=archive_new
RC=1
# Cache-busting: stamp the viewer scripts and styles of this deploy with a content hash (before any early exit, both modes). Never fails the run.
# FETCH_HEAD is the v3-dev commit that the workflow has just copied from.
DEATHFOG_COMMIT="$(git log -1 --format='%H %cI' FETCH_HEAD 2>/dev/null)" python3 live_ci/stamp_version.py site/v3 || echo "viewer version stamp failed (ignored)"
PROMOTED_RUN=0     # 1 when the published public build of this run used the promoted settings
# Beta preview channel (config.BETA; opened with /v3/?beta=1): a second build of the same fetched inputs into its own folder, with its own state files, status.json and cloud
# score. It runs after everything of the public build is done, never writes the run archive, and any failure of it is logged and ignored.
OUTB=site/v3/live_beta
NEWB=live_beta_new
INPUTS=live_inputs/inputs.pkl
T_ALL=$(date +%s)
REPO="${GITHUB_REPOSITORY:-George-The-G/SF-DEATH-FOG-DETECTION}"
PAGES="https://${REPO%%/*}.github.io/${REPO#*/}/v3/live"
PAGESB="${PAGES}_beta"
mkdir -p "$OUT"

# Promoted settings (config.PROMOTED: clear-sky sun + station anchors, approved for the public page 2026-11-13). On only when DEATHFOG_LIVE_PROMOTE is true (the workflow sets it from the repo
# variable of the same name, default true; unset here = off, so the old settings). The public build then runs `build --promoted`; if that build fails for any reason other than missing
# inputs (RRFS / static tables) it is run again with the old settings, so the page keeps its old behaviour. Switch off: repo variable DEATHFOG_LIVE_PROMOTE = false.
promote_enabled() {
  [ "$(printf '%s' "${DEATHFOG_LIVE_PROMOTE:-false}" | tr 'A-Z' 'a-z')" = true ]
}

archive_enabled() {
  local v="${DEATHFOG_ARCHIVE:-}"
  if [ -z "$v" ] && [ -n "${GH_TOKEN:-}" ] && command -v gh >/dev/null 2>&1; then
    v=$(timeout 20 gh variable get DEATHFOG_ARCHIVE --repo "$REPO" 2>/dev/null || true)   # works only if the token may read variables
  fi
  if [ -z "$v" ]; then
    v=$(python3 -c "from microclimate.live import config as C; print('true' if C.ARCHIVE else 'false')" 2>/dev/null || echo true)
  fi
  [ "$(printf '%s' "$v" | tr 'A-Z' 'a-z')" != false ]
}

# Add the run file to branch live-archive (yyyy/mm/dd/), normal commit and normal push, weekly clean-up. Every failure is logged and ignored.
archive_push() {
  [ "$RC" -eq 0 ] || return 0
  ls "$ARCH"/run_*.npz >/dev/null 2>&1 || { echo "no archive file from this build"; return 0; }
  archive_enabled || { echo "archive is switched off"; return 0; }
  [ -n "${REMOTE_URL:-}" ] || { echo "REMOTE_URL is not set: archive not pushed"; return 0; }
  local W
  W=$(mktemp -d) || return 0
  (
    git init -q "$W" || exit 1
    git -C "$W" config user.name "deathfog-bot"
    git -C "$W" config user.email "deathfog-bot@users.noreply.github.com"
    if timeout 60 git ls-remote --exit-code --heads "$REMOTE_URL" live-archive >/dev/null 2>&1; then
      timeout 120 git -C "$W" fetch -q --depth=1 "$REMOTE_URL" live-archive || { echo "fetch of live-archive failed"; exit 1; }
      git -C "$W" checkout -q -B live-archive FETCH_HEAD || { echo "checkout of live-archive failed"; exit 1; }
    else
      git -C "$W" checkout -q --orphan live-archive || { echo "could not start live-archive"; exit 1; }
    fi
    python3 -m microclimate.live.archive place "$W" "$ARCH"/run_*.npz || { echo "could not place the run file"; exit 1; }
    python3 -m microclimate.live.archive prune "$W" --days 120 || echo "weekly clean-up failed (ignored)"
    git -C "$W" add -A || exit 1
    if git -C "$W" diff --cached --quiet; then
      echo "nothing new to archive"
    else
      git -C "$W" commit -q -m "run archive $(date -u +%Y-%m-%dT%H:%MZ)" || { echo "commit failed"; exit 1; }
      timeout 120 git -C "$W" push -q "$REMOTE_URL" live-archive || { echo "push to live-archive failed"; exit 1; }
      echo "archived $(ls "$ARCH" | tr '\n' ' ') on branch live-archive"
    fi
  ) 2>&1 | sed -E 's#(x-access-token:)[^@]*@#\1***@#g' || true
  rm -rf "$W"
  return 0
}

# Beta build of the same job (build mode, after the public build, archive and publish): shares the public build's fetched inputs ($INPUTS), builds with config.BETA into $NEWB
# and publishes into $OUTB only when it succeeded (finalize.py, like the public one). Returns 0 always.
beta_build() {
  [ "$RC" -eq 0 ] || { echo "public build failed: beta build skipped (the carried beta output stays)"; return 0; }
  if [ -s "$INPUTS" ]; then echo "beta build reuses the public build's fetched inputs ($(wc -c < "$INPUTS") bytes)"; else echo "no shared inputs file: the beta build fetches for itself"; fi
  rm -rf "$NEWB"
  mkdir -p "$NEWB"
  cp "$OUTB"/state_*.npz "$NEWB"/ 2>/dev/null && echo "carried beta state files: $(ls "$NEWB" | grep -c '^state_')" || echo "no carried beta state files: cold start"
  [ -d "$OUTB/goes5" ] && cp -r "$OUTB/goes5" "$NEWB/goes5" && echo "carried the 5-minute GOES store ($(du -sk "$NEWB/goes5" | cut -f1) kB)" || echo "no 5-minute GOES store carried (switch off or cold start)"   # multi-scale guide 07, switch goes5
  [ -s "$OUTB/sky/obs.npz" ] && mkdir -p "$NEWB/sky" && cp "$OUTB/sky/obs.npz" "$NEWB/sky/" && echo "carried the satellite scans of the sky" || echo "no satellite scans of the sky carried (the build reads a day of them again)"
  if [ "$PROMOTED_RUN" = 1 ] && cp "$OUT"/dsr_cache.json "$NEWB"/ 2>/dev/null; then echo "beta uses the GOES sunlight cache of the public build (same hours, one fetch)"
  else cp "$OUTB"/dsr_cache.json "$NEWB"/ 2>/dev/null && echo "carried the GOES sunlight cache" || echo "no GOES sunlight cache carried"; fi
  # walls wind (2026-11-16): the BETA build alone runs on the tables rebuilt from the new wind library. The *_walls.npz release assets are optional; this runs after the public build and its
  # finalize, so the public output of this job is never affected (a fresh runner downloads the tables again next time).
  for f in live_static station_wind live_east live_tracer3d; do
    if [ -s "$STATIC/${f}_walls.npz" ]; then cp "$STATIC/${f}_walls.npz" "$STATIC/$f.npz" && echo "beta uses $f from the walls wind (${f}_walls.npz)"; fi
  done
  local S0 RCB
  S0=$(date +%s)
  if [ -x /usr/bin/time ]; then
    DEATHFOG_CLOUDSCORE_PREV="$OUTB/cloud_score.json" timeout 300 /usr/bin/time -v python3 -m microclimate.live build --beta --inputs "$INPUTS" --out "$NEWB" --static "$STATIC/live_static.npz" 2> >(tee live_time_beta.log >&2)
  else
    DEATHFOG_CLOUDSCORE_PREV="$OUTB/cloud_score.json" timeout 300 python3 -m microclimate.live build --beta --inputs "$INPUTS" --out "$NEWB" --static "$STATIC/live_static.npz"
  fi
  RCB=$?
  echo "beta build exit code $RCB after $(( $(date +%s) - S0 )) s"
  grep -E "Maximum resident|Elapsed" live_time_beta.log 2>/dev/null || true
  for fn in roadnet_city.bin roadnet_meta.json; do
    if [ -s "$STATIC/$fn" ]; then cp "$STATIC/$fn" "$NEWB/$fn"; fi
  done
  python3 live_ci/finalize.py "$NEWB" "$OUTB" "$RCB" ""
  return 0
}

echo "::group::previous live output from $PAGES"
python3 live_ci/fetch_previous.py "$PAGES" "$OUT" --extras || echo "no previous live output could be fetched; keeping what is in $OUT"   # --extras: sun files, stations.json and the sunlight cache of a promoted output
echo "::endgroup::"

# >>> cloud score carry (guide 04): keep cloud_score.json and the sat*.png tiles of the last published output, in both modes; the build merges into the file named below
python3 live_ci/fetch_extras.py "$PAGES" "$OUT" || echo "no cloud score files carried"
export DEATHFOG_CLOUDSCORE_PREV="$OUT/cloud_score.json"
# <<< cloud score carry

# >>> beta channel carry (both modes): the last published live_beta output with its on-demand files, state files, GOES sunlight cache and cloud score. Own folder; never touches $OUT.
echo "::group::previous beta output from $PAGESB"
python3 live_ci/fetch_previous.py "$PAGESB" "$OUTB" --extras || echo "no previous beta output could be fetched"
[ -d "$OUTB" ] && { python3 live_ci/fetch_extras.py "$PAGESB" "$OUTB" || echo "no beta cloud score files carried"; }
echo "::endgroup::"
# <<< beta channel carry

[ "$MODE" = build ] || { echo "reuse mode: done"; exit 0; }

echo "::group::dependencies"
python3 -m pip install -q -r live_ci/requirements-live.txt || { echo "pip install failed"; python3 live_ci/finalize.py "$NEW" "$OUT" 90 "dependency install failed"; exit 0; }
echo "::endgroup::"

echo "::group::static tables (release live-static-v1)"
mkdir -p "$STATIC"
for f in live_static.npz live_ribbons.npz ribbons_city.bin ribbons_city_meta.json roadnet_city.bin roadnet_meta.json live_extra.npz station_wind.npz live_east.npz live_tracer3d.npz live_static_walls.npz station_wind_walls.npz live_east_walls.npz live_tracer3d_walls.npz; do   # live_extra.npz (guide 06): fetched when missing, also on a cache hit; a failed download only means flat asphalt streets. station_wind.npz (guide 03): optional, the wind anchors stay off without it. live_tracer3d.npz (guide 03): optional, only the beta build with fog3d reads it (no 3D fog files without it). live_east.npz (guide 14): optional, only the beta build with wind_east reads it (the old live_static.npz stays valid; the switch is simply not applied without it)
  [ -s "$STATIC/$f" ] || gh release download live-static-v1 -p "$f" -D "$STATIC" --repo "$REPO" --clobber || echo "download of $f failed (live_extra.npz: flat asphalt streets; station_wind.npz: the wind anchors stay off; live_east.npz: east wind not applied)"
done
ls -l "$STATIC"
echo "::endgroup::"
if [ ! -s "$STATIC/live_static.npz" ]; then
  python3 live_ci/finalize.py "$NEW" "$OUT" 91 "static table download failed"; exit 0
fi

# One public build: $1 = promoted (build --promoted, 420 s) or legacy (the old settings, 480 s). Sets RC; leaves the result in $NEW.
public_build() {
  local ARGS="" TO=480
  local TABLES="$STATIC"
  if [ "$1" = promoted ]; then
    ARGS="--promoted"; TO=420
    # PROMOTED["walls"]: the promoted build runs on the tables of the wind library with walls, in a folder of its own, so the fallback below still finds the old ones
    if [ "$(python3 -c "from microclimate.live import config as C; print(bool(C.PROMOTED.get('walls')))" 2>/dev/null)" = True ]; then
      TABLES="$STATIC/walls"; rm -rf "$TABLES"; mkdir -p "$TABLES"
      for f in "$STATIC"/*.npz "$STATIC"/*.bin "$STATIC"/*.json; do [ -f "$f" ] && ln -s "$(realpath "$f")" "$TABLES/"; done
      local all=1 WALLS="live_static live_tracer3d station_wind live_east"
      # street_wind_refined: the street wind stays the first tables', so their station winds stay too (they turn the stations' readings into the wind that goes into the streets)
      if [ "$(python3 -c "from microclimate.live import config as C; print(bool(C.PROMOTED.get('street_wind_refined')))" 2>/dev/null)" = True ]; then WALLS="live_static live_tracer3d"; fi
      for f in $WALLS; do
        if [ -s "$STATIC/${f}_walls.npz" ]; then ln -sf "$(realpath "$STATIC/${f}_walls.npz")" "$TABLES/$f.npz"; else all=0; fi
      done
      if [ "$all" = 1 ]; then echo "promoted build uses the walls wind"; else echo "walls tables incomplete: promoted build uses the old wind tables"; TABLES="$STATIC"; fi
    fi
  fi
  rm -rf "$NEW" "$ARCH" "$(dirname "$INPUTS")"
  mkdir -p "$NEW"
  cp "$OUT"/state_*.npz "$NEW"/ 2>/dev/null && echo "carried state files: $(ls "$NEW" | grep -c '^state_')" || echo "no carried state files: cold start"
  [ -d "$OUT/goes5" ] && cp -r "$OUT/goes5" "$NEW/goes5"   # multi-scale guide 07: only exists when the public goes5 switch has been on
  if [ "$1" = promoted ]; then   # the rolling GOES sunlight cache: the public one, else the beta one (a cold cache only means the first runs fetch the hours piece by piece)
    cp "$OUT"/dsr_cache.json "$NEW"/ 2>/dev/null && echo "carried the GOES sunlight cache" \
      || { cp "$OUTB"/dsr_cache.json "$NEW"/ 2>/dev/null && echo "seeded the GOES sunlight cache from the beta channel" || echo "no GOES sunlight cache carried"; }
  fi
  if [ "$1" = promoted ] && [ "$(python3 -c "from microclimate.live import config as C; print(bool(C.PROMOTED.get('sky')))" 2>/dev/null)" = True ]; then   # PROMOTED["sky"]: the satellite scans of the one sky, of this channel or else of the beta one (the build adds what is missing)
    local obs="$OUT/sky/obs.npz"; [ -s "$obs" ] || obs="$OUTB/sky/obs.npz"
    [ -s "$obs" ] && mkdir -p "$NEW/sky" && cp "$obs" "$NEW/sky/" && echo "carried the satellite scans of the sky"
  fi
  local START
  START=$(date +%s)
  if [ -x /usr/bin/time ]; then
    timeout "$TO" /usr/bin/time -v python3 -m microclimate.live build $ARGS --out "$NEW" --static "$TABLES/live_static.npz" --archive "$ARCH" --save-inputs "$INPUTS" 2> >(tee live_time.log >&2)
  else
    timeout "$TO" python3 -m microclimate.live build $ARGS --out "$NEW" --static "$TABLES/live_static.npz" --archive "$ARCH" --save-inputs "$INPUTS"
  fi
  RC=$?
  echo "$1 build exit code $RC after $(( $(date +%s) - START )) s"
  grep -E "Maximum resident|Elapsed" live_time.log 2>/dev/null || true
}

echo "::group::build"
if promote_enabled; then
  echo "promoted settings: on"
  public_build promoted
  if [ "$RC" -eq 0 ]; then
    PROMOTED_RUN=1
  elif grep -qE "RRFS unavailable|static table" "$NEW/status.json" 2>/dev/null; then
    echo "promoted build failed because an input is missing (the old settings would fail the same way): no fallback"
  else
    echo "promoted build failed (exit $RC): running the old settings instead"
    public_build legacy
  fi
else
  echo "promoted settings: off (DEATHFOG_LIVE_PROMOTE is not true): old settings"
  public_build legacy
fi
echo "::endgroup::"
python3 live_ci/finalize.py "$NEW" "$OUT" "$RC" ""
echo "::group::run archive"
archive_push || echo "archive step failed (ignored)"
echo "::endgroup::"
echo "::group::beta build"
beta_build || echo "beta step failed (ignored)"
echo "::endgroup::"
echo "live step total: $(( $(date +%s) - T_ALL )) s"
exit 0
