#!/usr/bin/env bash
#
# Update Sentinel without root. Run it by hand:
#
#   bash ~/sentinel/deploy/update-user.sh
#
# Or let cron run it every day. See docs/SSH_INSTALL.md, "Update later".
#
# Optional variables:
#   APP_DIR   bot folder (default: the folder that holds this script)
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
ENV_FILE="$APP_DIR/.env"

step() { printf '\n==> %s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[[ -d "$APP_DIR/.git" ]] || fail "$APP_DIR is not a git checkout."
[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE is missing. Run deploy/install-user.sh first."

step "Find Node.js"
NODE_BIN=""
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ "$major" -ge 20 ]]; then NODE_BIN="$(command -v node)"; fi
fi
if [[ -z "$NODE_BIN" && -x "$HOME/.local/node/bin/node" ]]; then
  major="$("$HOME/.local/node/bin/node" -p 'process.versions.node.split(".")[0]')"
  if [[ "$major" -ge 20 ]]; then NODE_BIN="$HOME/.local/node/bin/node"; fi
fi
[[ -n "$NODE_BIN" ]] || fail "Node.js 20 or newer was not found. Run deploy/install-user.sh again."
export PATH="$(dirname "$NODE_BIN"):$PATH"

cd "$APP_DIR"

step "Look for a new version"
git fetch --quiet origin main
current="$(git rev-parse HEAD)"
latest="$(git rev-parse origin/main)"
if [[ "$current" == "$latest" ]]; then
  printf 'Already up to date.\n'
  exit 0
fi

step "Apply the update"
git merge --ff-only --quiet origin main

step "Install dependencies"
npm install --omit=dev --no-audit --no-fund

step "Register slash commands"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
"$NODE_BIN" scripts/register-commands.js

step "Restart the bot"
# cron does not set this; systemctl --user needs it.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
log_hint="tail -f $APP_DIR/sentinel.log"
if [[ -f "$HOME/.config/systemd/user/sentinel.service" ]] && systemctl --user show-environment >/dev/null 2>&1; then
  systemctl --user restart sentinel
  log_hint="journalctl --user -u sentinel -f"
  sleep 2
elif [[ -f "$APP_DIR/sentinel.pid" ]] && kill -0 "$(cat "$APP_DIR/sentinel.pid")" 2>/dev/null; then
  bash "$APP_DIR/stop.sh"
  ( cd "$APP_DIR" && nohup bash "$APP_DIR/start.sh" >> "$APP_DIR/sentinel.log" 2>&1 & echo $! > "$APP_DIR/sentinel.pid" )
  sleep 2
else
  printf 'The bot is not running. Start it with: bash %s/start.sh\n' "$APP_DIR"
fi

step "Check the bot login and permissions"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
if ! "$NODE_BIN" scripts/verify.js; then
  printf '\nThe update is installed, but the check failed. Fix the FAIL lines above, then run: cd %s && node scripts/verify.js\n' "$APP_DIR" >&2
  exit 1
fi

printf '\nUpdated. Logs: %s\n' "$log_hint"
