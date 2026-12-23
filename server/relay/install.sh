#!/usr/bin/env bash
# Puts the Death Fog multiplayer relay on a machine that also does something more important, such as a Raspberry Pi with Home Assistant.
#   bash server/relay/install.sh             looks only: says what it finds and whether installing would be safe. Changes nothing.
#   bash server/relay/install.sh --install   the same look, then installs if nothing stands in the way
#   bash server/relay/install.sh --remove    takes everything away again
# With --install: --port 8787 --density 0..3 --players 20 --tod 0..1439 --no-check   passed to the relay
#   --local      this machine only, for use behind a tunnel or proxy
#   --at-boot    also start after a reboot (otherwise: sudo systemctl start deathfog-relay)
#   --ha-port N  where Home Assistant answers, if not 8123        --no-home-assistant  there is none on this machine
# It adds two things: the folder /opt/deathfog-relay and one systemd service. It never touches packages, Docker, the firewall, the network
# settings, a proxy, the kernel settings, or the system's own Node.js, and never restarts anything but its own service.
set -euo pipefail

NAME=deathfog-relay; DIR=/opt/$NAME; UNIT=/etc/systemd/system/$NAME.service; MARK="# made by server/relay/install.sh (Death Fog)"
NODE=v24.24.0
# shellcheck disable=SC2034  # read as SHA_$arch below
SHA_arm64=b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8
# shellcheck disable=SC2034
SHA_x64=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937
MEMORY=600; NEED_RAM=1200; NEED_DISK=1500     # MB: the relay stops itself above the first; free memory and disk wanted before installing
# ports Home Assistant and its usual companions use, refused even when nothing listens on them right now
TAKEN=" 1400 1880 1883 1884 1984 3000 4357 5353 5580 6052 8080 8086 8091 8095 8097 8099 8123 8485 8554 8555 8883 8884 8971 9001 10200 10300 10400 18554 18555 21063 21064 40000 "

mode=check; port=8787; host=0.0.0.0; ha=8123; boot=0; args=(); players=20
number() { [[ "${2:-}" =~ ^[0-9]{1,5}$ ]] || { echo "$1 needs a number" >&2; exit 2; }; }
while [ $# -gt 0 ]; do
  case "$1" in
    --check) mode=check; shift;; --install) mode=install; shift;; --remove) mode=remove; shift;;
    --port) number "$@"; port=$((10#$2)); shift 2;; --ha-port) number "$@"; ha=$((10#$2)); shift 2;; --players) number "$@"; players=$2; shift 2;;
    --density|--tod) number "$@"; args+=("$1" "$2"); shift 2;;
    --no-check) args+=("$1"); shift;; --local) host=127.0.0.1; shift;; --at-boot) boot=1; shift;; --no-home-assistant) ha=0; shift;;
    *) echo "unknown option $1" >&2; exit 2;;
  esac
done
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; repo="$(cd "$here/../.." && pwd)"

# @sec: looking. Nothing in this part writes anything.
stops=0; stop() { echo "  STOP  $*"; stops=$((stops + 1)); }; note() { echo "  note  $*"; }; fine() { echo "  ok    $*"; }
ours() { [ -f "$UNIT" ] && grep -qF "$MARK" "$UNIT"; }
running() { [ "$(systemctl is-active "$NAME" 2>/dev/null)" = active ]; }
listening() { local hex; hex=$(printf '%04X' "$1"); { cat /proc/net/tcp /proc/net/tcp6 2>/dev/null || true; } | awk -v p=":$hex\$" '$4 == "0A" && $2 ~ p { f = 1 } END { exit !f }'; }
published() { grep -Eq "(^|[^0-9])$1->" <<<"$ports"; }       # Docker can publish a port without a listener
process() { local f; for f in /proc/[0-9]*/cmdline; do if grep -Eq '(-m homeassistant|/hass( |$)|hass --config)' <<<"$(tr '\0' ' ' 2>/dev/null < "$f")"; then return 0; fi; done 2>/dev/null; return 1; }
ports=""
look() {
  local id="" ram disk kind=""; [ -r /etc/os-release ] && id=$(. /etc/os-release; echo "${ID:-}")
  echo "Looking at this machine. Nothing is changed."
  if [ "$id" = haos ] || [ "$id" = hassos ]; then kind=os; stop "This is Home Assistant OS. It is not made for extra programs. Run the relay on another machine."
  elif [ -n "${SUPERVISOR_TOKEN:-}${HASSIO_TOKEN:-}" ]; then kind=os; stop "This shell belongs to a Home Assistant add-on, so this is Home Assistant OS or Supervised. Run the relay on another machine."
  elif [ -e /etc/hassio.json ] || [ -e /usr/sbin/hassio-supervisor ] || [ -e /etc/systemd/system/hassio-supervisor.service ] || [ -e /usr/lib/systemd/system/hassio-supervisor.service ]; then kind=os; stop "This is a Home Assistant Supervised system, which expects to have the machine to itself. Run the relay on another machine."
  elif [ -e /.dockerenv ] || [ -e /run/.containerenv ]; then stop "This shell is inside a container. Log in to the machine itself."
  elif [ ! -d /run/systemd/system ]; then stop "This system does not use systemd, so the relay cannot be fenced in."; fi
  case "$(uname -m)" in aarch64) arch=arm64;; x86_64) arch=x64;; *) arch=""; stop "Processor type $(uname -m) is not supported. A 64-bit system is needed.";; esac
  [ "$(getconf LONG_BIT)" = 64 ] || stop "This is a 32-bit system. A 64-bit one is needed."

  if command -v docker >/dev/null; then ports=$(docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null) || note "Docker is here, but this user may not list its containers. Look yourself: sudo docker ps -a, and make sure none uses port $port."; fi

  if [ "$ha" = 0 ]; then
    if process || listening 8123; then stop "--no-home-assistant was given, but Home Assistant seems to run here."; else fine "No Home Assistant expected, and none seen."; fi
  elif listening "$ha" || published "$ha"; then fine "Something answers on Home Assistant's port $ha. It is checked before and after installing."
  elif [ -z "$kind" ]; then stop "Nothing answers on port $ha, where Home Assistant was expected. Give its port with --ha-port N, or --no-home-assistant if there is none."; fi

  if [ "$port" -lt 1024 ] || [ "$port" -gt 65535 ]; then stop "Port $port cannot be used. Pick one from 1024 to 65535."
  elif [ "$port" = "$ha" ] || [[ "$TAKEN" == *" $port "* ]]; then stop "Port $port belongs to Home Assistant or something often used with it. Pick another with --port."
  elif ours && running && grep -q -- "--port $port " "$UNIT"; then fine "Port $port is in use by the relay itself."
  elif listening "$port" || published "$port"; then stop "Port $port is already in use. Pick another with --port."
  else fine "Port $port is free now."; fi

  ram=$(awk '/^MemAvailable/ { print int($2 / 1024) }' /proc/meminfo); disk=$(df -Pm /opt 2>/dev/null | awk 'NR == 2 { print $4 }')
  if [ "${ram:-0}" -lt $NEED_RAM ]; then stop "Only ${ram:-0} MB of memory is free. $NEED_RAM MB is wanted, so Home Assistant keeps room to spare."; else fine "$ram MB of memory is free."; fi
  if [ "${disk:-0}" -lt $NEED_DISK ]; then stop "Only ${disk:-0} MB of disk is free. $NEED_DISK MB is wanted."; else fine "$disk MB of disk is free."; fi
  if ! grep -qw memory /sys/fs/cgroup/cgroup.controllers 2>/dev/null; then note "The system's own memory limits are switched off, as Raspberry Pi OS does by default. The relay watches its own memory instead."; fi
  if { [ -e "$UNIT" ] || [ -e "$DIR" ]; } && ! ours; then stop "$UNIT or $DIR exists and was not made by this script."; elif ours; then note "The relay is already installed. Installing again replaces it."; fi
  for t in tar gzip sha256sum curl sudo; do command -v $t >/dev/null || stop "$t is missing. This script does not install packages."; done
  if [ $stops -gt 0 ]; then echo "Not safe to install: $stops reason(s) above. Nothing was changed."; return 1; fi
  echo "Nothing found that stands in the way."
}

# @sec: removing
# The folder goes before the unit, whose mark says that both are ours: cut short anywhere, --remove can still finish the job.
GONE="systemctl disable --now $NAME >/dev/null 2>&1; rm -rf $DIR && rm -f $UNIT && systemctl daemon-reload || exit 1; systemctl reset-failed $NAME >/dev/null 2>&1; systemctl stop $NAME-undo.timer >/dev/null 2>&1; exit 0"
take_away() { sudo "$@" sh -c "$GONE"; }
if [ $mode = remove ]; then
  if ! ours; then if [ -e "$UNIT" ] || [ -e "$DIR" ]; then echo "$UNIT or $DIR was not made by this script. Left alone." >&2; exit 1; fi; echo "The relay is not installed."; exit 0; fi
  take_away; echo "Removed: the service and $DIR. Nothing else was ever installed."; exit 0
fi
look || exit 1
if [ $mode = check ]; then echo "To install: bash server/relay/install.sh --install"; exit 0; fi
if [ "$(id -u)" = 0 ]; then echo "Run this as your normal user. It asks for your password when it needs it." >&2; exit 1; fi

# @sec: getting ready, in a temporary folder on disk (/tmp can be memory)
work=$(mktemp -d "/var/tmp/$NAME.XXXXXX"); trial=""; trap '[ -z "$trial" ] || kill "$trial" 2>/dev/null || true; rm -rf "$work"' EXIT
renice -n 15 $$ >/dev/null 2>&1 || true; ionice -c 3 -p $$ >/dev/null 2>&1 || true
echo "Fetching Node.js $NODE for the relay's own use"
sha="SHA_$arch"; curl -fsSL --retry 3 -o "$work/node.tgz" "https://nodejs.org/dist/$NODE/node-$NODE-linux-$arch.tar.gz"
echo "${!sha}  $work/node.tgz" | sha256sum -c --quiet - || { echo "The download does not match its checksum. Nothing was changed." >&2; exit 1; }
mkdir "$work/get" "$work/app" "$work/app/bin"; tar -xzf "$work/node.tgz" -C "$work/get" --strip-components=1 --no-same-owner; rm "$work/node.tgz"
cp "$work/get/bin/node" "$work/app/bin/node"; cp "$work/get/LICENSE" "$work/app/bin/LICENSE.node"; node="$work/app/bin/node"; "$node" -v >/dev/null
mkdir -p "$work/app/server/relay" "$work/app/site"; cp "$here"/{relay,room,validate,check,world,city}.mjs "$here"/package.json "$here"/package-lock.json "$work/app/server/relay/"
"$node" "$repo/tools/game/publish/build.mjs" "$work/app/site/v3" >/dev/null; mv "$work/app/site/v3/index.html" "$work/app/site/v3/game.html"
(cd "$work/app/server/relay" && PATH="$work/get/bin:$PATH" npm_config_cache="$work/npm" npm_config_update_notifier=false NODE_DISABLE_COMPILE_CACHE=1 npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error >/dev/null)
rm -rf "$work/get" "$work/npm"

# answers PORT PATH: does a web server reply there, over http or https?
answers() {
  "$1" -e 'const [port, path] = process.argv.slice(1), go = (m, next) => { const q = require(m).get({ host: "127.0.0.1", port, path, timeout: 4000, rejectUnauthorized: false }, (r) => process.exit(r.statusCode < 500 ? 0 : 1)); q.on("timeout", () => q.destroy(new Error("slow"))); q.on("error", next); }; go("http", () => go("https", () => process.exit(1)));' "$2" "$3"
}
pause() { sleep "$1" & wait $!; }          # bash acts on a signal at once in wait, but only after a plain sleep has ended
# is it the relay that answers there, and not some other program?
relay_answers() { curl -fs --noproxy '*' -m 4 "http://127.0.0.1:$1/status" 2>/dev/null | grep -c '"checking":.*"memoryMB"' >/dev/null; }
echo "Trying it out before installing"
for free in $(seq 47870 47899); do listening "$free" || break; done
"$node" "$work/app/server/relay/relay.mjs" --port "$free" --players "$players" --max-memory $MEMORY ${args[@]+"${args[@]}"} >"$work/trial.log" 2>&1 & trial=$!
ok=0; for _ in $(seq 30); do if relay_answers "$free" && answers "$node" "$free" /game.html; then ok=1; break; fi; pause 1; done
kill "$trial" 2>/dev/null || true; wait "$trial" 2>/dev/null || true; trial=""
if [ $ok = 0 ]; then cat "$work/trial.log" >&2; echo "The relay does not run here. Nothing was changed." >&2; exit 1; fi
if [ "$ha" != 0 ] && ! answers "$node" "$ha" /; then echo "Port $ha is open but does not answer like Home Assistant. Give its port with --ha-port N. Nothing was changed." >&2; exit 1; fi

# @sec: installing
cat > "$work/unit" <<UNITFILE
$MARK
[Unit]
Description=Death Fog multiplayer relay
After=network.target docker.service
StartLimitIntervalSec=600
StartLimitBurst=4

[Service]
ExecStart=$DIR/bin/node --max-old-space-size=384 $DIR/server/relay/relay.mjs --host $host --port $port --players $players --max-memory $MEMORY ${args[*]:-}
WorkingDirectory=$DIR
Restart=on-failure
RestartSec=20

# everything else on this machine goes first: a quarter or less of the processor's attention when it is busy, never more than one and a half
# cores, idle-only disk, and first to go if memory runs out
CPUWeight=20
CPUQuota=150%
Nice=10
IOWeight=10
IOSchedulingClass=idle
MemoryHigh=${MEMORY}M
MemoryMax=$((MEMORY + 100))M
MemorySwapMax=0
OOMScoreAdjust=900
TasksMax=64
LimitNOFILE=1024
LimitCORE=0
LogRateLimitIntervalSec=60
LogRateLimitBurst=60

# a user of its own with no rights: no home folders, no Docker, no devices, no writing, and only the local network
DynamicUser=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
ProtectProc=invisible
NoNewPrivileges=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_INET AF_INET6
RestrictNamespaces=yes
LockPersonality=yes
InaccessiblePaths=-/run/docker.sock -/run/containerd
IPAddressDeny=any
IPAddressAllow=localhost link-local 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 fc00::/7

[Install]
WantedBy=multi-user.target
UNITFILE
echo "Installing into $DIR (your password may be asked)"; sudo -v
# Signals are ignored while undoing, and the messages may fail: the terminal can be gone. Without it sudo may want a password it cannot ask
# for, so systemd holds the same undo on a timer that only a finished install calls off.
undo() {
  trap '' HUP INT TERM PIPE; trap - ERR; set +e; echo "$1 Taking the relay away again." >&2
  take_away -n || echo "That did not work from here. The system does it by itself within five minutes." >&2
  exit 1
}
listening "$port" && ! { ours && running; } && { echo "Port $port was taken meanwhile. Nothing was changed." >&2; exit 1; }
trap 'undo "Something went wrong."' ERR HUP INT TERM
sudo systemctl stop "$NAME-undo.timer" >/dev/null 2>&1 || true
sudo systemd-run --quiet --unit="$NAME-undo" --on-active=300 --timer-property=AccuracySec=1s /bin/sh -c "$GONE"
sudo install -m 644 "$work/unit" "$UNIT"                 # first, so that --remove knows the folder is ours
sudo systemctl stop "$NAME" >/dev/null 2>&1 || true; sudo rm -rf "$DIR"; sudo cp -r --no-preserve=ownership,mode "$work/app" "$DIR"; sudo chown -R root:root "$DIR"; sudo chmod -R u=rwX,go=rX "$DIR"; sudo chmod 755 "$DIR/bin/node"
sudo systemctl daemon-reload; sudo systemctl disable "$NAME" >/dev/null 2>&1 || true
sudo systemctl reset-failed "$NAME" >/dev/null 2>&1 || true; sudo systemctl start "$NAME"
ok=0; for _ in $(seq 40); do if relay_answers "$port"; then ok=1; break; fi; pause 1; done
if [ $ok = 0 ]; then sudo journalctl -u "$NAME" -n 20 --no-pager >&2 || true; undo "The relay did not start."; fi
if [ "$ha" != 0 ]; then
  echo "Watching Home Assistant for 30 seconds"
  for _ in 1 2 3; do pause 10; answers "$node" "$ha" / || { pause 5; answers "$node" "$ha" /; } || undo "Home Assistant stopped answering."; done; echo "Home Assistant still answers."
fi
sudo systemctl stop "$NAME-undo.timer" >/dev/null 2>&1 || undo "This took too long."
if [ $boot = 1 ]; then sudo systemctl enable "$NAME" >/dev/null 2>&1; fi     # last, so that a power cut before this point cannot bring it back
trap - ERR HUP INT TERM
if [ $host = 127.0.0.1 ]; then echo "Running, for this machine only: http://127.0.0.1:$port/"; else echo "Running. On the same Wi-Fi, open http://$(hostname -I | awk '{ print $1 }'):$port/"; fi
if [ $boot = 0 ]; then echo "It will not start by itself after a reboot. Start it with: sudo systemctl start $NAME"; fi
echo "To take it away: bash server/relay/install.sh --remove"
