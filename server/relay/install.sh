#!/usr/bin/env bash
# Installs the Death Fog multiplayer server on a Raspberry Pi (or any Debian or Ubuntu machine) and starts it at every boot.
# Run it from a copy of the repository, as your normal user:   bash server/relay/install.sh
# Run it again after updating the code. Remove everything with: bash server/relay/install.sh --remove
# Options are passed on to the server: bash server/relay/install.sh --port 8787 --density 1 --players 60
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; name=deathfog-relay; unit="/etc/systemd/system/$name.service"
if [ "$(id -u)" = 0 ]; then echo "Run this as your normal user, not as root. It asks for your password when it needs it." >&2; exit 1; fi
if [ "${1:-}" = "--remove" ]; then
  sudo systemctl disable --now "$name" 2>/dev/null || true; sudo rm -f "$unit"; sudo systemctl daemon-reload; echo "Removed. The repository copy is untouched."; exit 0
fi
host=0.0.0.0; port=8787; extra=()
while [ $# -gt 0 ]; do
  case "$1" in
    --port|--density|--players|--tod) if ! [[ "${2:-}" =~ ^[0-9]+$ ]]; then echo "$1 needs a number" >&2; exit 1; fi; if [ "$1" = --port ]; then port="$2"; else extra+=("$1" "$2"); fi; shift 2;;
    --local) host=127.0.0.1; shift;;   # only this machine, for use behind a tunnel or proxy
    --no-check) extra+=("$1"); shift;;
    *) echo "unknown option $1" >&2; exit 1;;
  esac
done
case "$here" in *[[:space:]%\"\\\$]*) echo "Move the repository to a folder without spaces or special characters: $here" >&2; exit 1;; esac

new_enough() { command -v node >/dev/null && node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 18 || (a === 18 && b >= 17) ? 0 : 1)'; }
if ! new_enough || ! command -v npm >/dev/null; then echo "Installing Node.js"; sudo apt-get update -qq; sudo apt-get install -y nodejs npm; fi
new_enough || { echo "This system's Node.js is older than 18.17. Install a newer one from https://nodejs.org and run this again." >&2; exit 1; }
(cd "$here" && npm ci --omit=dev --no-audit --no-fund)

sudo tee "$unit" >/dev/null <<UNIT
[Unit]
Description=Death Fog multiplayer relay
After=network-online.target
Wants=network-online.target

[Service]
User=$(id -un)
WorkingDirectory=$here
ExecStart=$(command -v node) $here/relay.mjs --host $host --port $port ${extra[*]:-}
Restart=on-failure
RestartSec=3
MemoryMax=1G
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload; sudo systemctl enable "$name" >/dev/null; sudo systemctl restart "$name"
for _ in $(seq 1 30); do if node -e "require('http').get('http://127.0.0.1:$port/status', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"; then ok=1; break; fi; sleep 1; done
if [ -z "${ok:-}" ]; then echo "The server did not start. See: journalctl -u $name -n 50" >&2; exit 1; fi
if [ "$host" = 0.0.0.0 ]; then echo "Running. On the same Wi-Fi, open http://$(hostname -I | awk '{print $1}'):$port/"; else echo "Running on this machine only: http://127.0.0.1:$port/"; fi
