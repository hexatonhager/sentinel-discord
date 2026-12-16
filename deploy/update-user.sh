#!/usr/bin/env bash
#
# Update Sentinel without root. Run it by hand:
#
#   bash ~/sentinel/deploy/update-user.sh
#
# Or let cron run it every day. deploy/autostart-user.sh sets that up.
# The script restarts the bot without root, so a cron update works while you
# are logged out.
#
# Optional variables:
#   APP_DIR   bot folder (default: the folder that holds this script)
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
ENV_FILE="$APP_DIR/.env"
UNIT_FILE="$HOME/.config/systemd/user/sentinel.service"

# cron does not set this; systemctl --user needs it.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

step() { printf '\n==> %s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[[ -d "$APP_DIR/.git" ]] || fail "$APP_DIR is not a git checkout."
[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE is missing. Run deploy/install-user.sh first."

set_env() {
  local key="$1" value="$2"
  if grep -q "^${key}=.\+" "$ENV_FILE"; then return; fi
  if grep -q "^${key}=" "$ENV_FILE"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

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

step "Point the settings page at /sentinel"
web_before="$(grep -E '^WEB_(BASE_PATH|PUBLIC_URL)=' "$ENV_FILE" || true)"
set_env WEB_PORT 8081
set_env WEB_HOST 127.0.0.1
set_env WEB_BASE_PATH /sentinel
set_env WEB_PUBLIC_URL https://combined-command.com/sentinel
# Move an old install from the root path to the subpage once.
if grep -qx 'WEB_BASE_PATH=/' "$ENV_FILE" && grep -qx 'WEB_PUBLIC_URL=https://combined-command.com' "$ENV_FILE"; then
  sed -i 's|^WEB_BASE_PATH=.*|WEB_BASE_PATH=/sentinel|' "$ENV_FILE"
  sed -i 's|^WEB_PUBLIC_URL=.*|WEB_PUBLIC_URL=https://combined-command.com/sentinel|' "$ENV_FILE"
  printf 'Moved the settings page to /sentinel.\n'
fi
# Make a token only when there is no Discord login and no token line at all.
# An empty WEB_ADMIN_TOKEN= line is a choice: token login stays off.
token_created=0
if ! grep -q '^WEB_ADMIN_TOKEN=' "$ENV_FILE" && ! grep -q '^DISCORD_CLIENT_SECRET=.\+' "$ENV_FILE"; then
  ADMIN_TOKEN="$("$NODE_BIN" -e "import('node:crypto').then(c=>process.stdout.write(c.randomBytes(24).toString('hex')))")"
  set_env WEB_ADMIN_TOKEN "$ADMIN_TOKEN"
  printf 'Created the login token for the settings page.\n'
  token_created=1
fi
chmod 600 "$ENV_FILE"
web_after="$(grep -E '^WEB_(BASE_PATH|PUBLIC_URL)=' "$ENV_FILE" || true)"
web_changed=$token_created
[[ "$web_before" == "$web_after" ]] || web_changed=1

step "Look for a new version"
git fetch --quiet origin main
current="$(git rev-parse HEAD)"
latest="$(git rev-parse origin/main)"
if [[ "$current" == "$latest" ]]; then
  printf 'Already up to date.\n'
  if [[ -f "$UNIT_FILE" ]]; then
    if systemctl --user show-environment >/dev/null 2>&1; then
      systemctl --user restart sentinel.service
      printf 'Restarted the systemd user service.\n'
    else
      printf 'The systemd user service is installed but not reachable.\n'
      printf 'Switch to cron with: bash %s/deploy/autostart-user.sh\n' "$APP_DIR"
    fi
  elif [[ -f "$APP_DIR/deploy/service-user.sh" ]]; then
    if [[ "$web_changed" -eq 1 ]]; then
      bash "$APP_DIR/deploy/service-user.sh" restart
    else
      bash "$APP_DIR/deploy/service-user.sh" start
    fi
  fi
  exit 0
fi

step "Apply the update"
git merge --ff-only --quiet origin/main

step "Install dependencies"
npm install --omit=dev --no-audit --no-fund

step "Register slash commands"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
"$NODE_BIN" scripts/register-commands.js

step "Restart the bot"
log_hint="tail -n 50 $APP_DIR/sentinel.log"
if [[ -f "$UNIT_FILE" ]]; then
  if systemctl --user show-environment >/dev/null 2>&1; then
    systemctl --user restart sentinel.service
    log_hint="journalctl --user -u sentinel -f"
    sleep 2
  else
    printf 'The systemd user service is installed but not reachable.\n'
    printf 'Switch to cron with: bash %s/deploy/autostart-user.sh\n' "$APP_DIR"
  fi
elif [[ -f "$APP_DIR/deploy/service-user.sh" ]]; then
  bash "$APP_DIR/deploy/service-user.sh" restart
else
  if [[ -f "$APP_DIR/sentinel.pid" ]] && kill -0 "$(cat "$APP_DIR/sentinel.pid")" 2>/dev/null; then
    bash "$APP_DIR/stop.sh"
    ( cd "$APP_DIR" && nohup bash "$APP_DIR/start.sh" >> "$APP_DIR/sentinel.log" 2>&1 & echo $! > "$APP_DIR/sentinel.pid" )
    sleep 2
  else
    printf 'The bot is not running. Start it with: bash %s/deploy/service-user.sh start\n' "$APP_DIR"
  fi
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
