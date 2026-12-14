#!/usr/bin/env bash
#
# Sentinel installer for a server where you do NOT have root.
# Clone the repo into your home folder, then run:
#
#   bash deploy/install-user.sh
#
# Optional variables:
#   NODE_MAJOR   Node.js version to install when the system one is too old (default: 22)
#   HEALTH_PORT  Port for the JSON health endpoint (default: 8080)
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
NODE_DIR="${NODE_DIR:-$HOME/.local/node}"
NODE_MAJOR="${NODE_MAJOR:-22}"
ENV_FILE="$APP_DIR/.env"
UNIT_DIR="$HOME/.config/systemd/user"

step() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nError: %s\n' "$*" >&2; exit 1; }

[[ -f "$APP_DIR/package.json" ]] || fail "Run this from the repo: bash deploy/install-user.sh"
command -v curl >/dev/null 2>&1 || fail "curl is required. Install it or ask your host."
command -v tar >/dev/null 2>&1 || fail "tar is required. Install it or ask your host."

if [[ "${EUID}" -eq 0 ]]; then
  printf 'Note: you are root. deploy/install.sh gives a system service instead.\n'
fi

step "Find Node.js"
NODE_BIN=""
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ "$major" -ge 20 ]]; then NODE_BIN="$(command -v node)"; fi
fi

if [[ -z "$NODE_BIN" && -x "$NODE_DIR/bin/node" ]]; then
  major="$("$NODE_DIR/bin/node" -p 'process.versions.node.split(".")[0]')"
  if [[ "$major" -ge 20 ]]; then NODE_BIN="$NODE_DIR/bin/node"; fi
fi

if [[ -z "$NODE_BIN" ]]; then
  case "$(uname -m)" in
    x86_64|amd64) arch="linux-x64" ;;
    aarch64|arm64) arch="linux-arm64" ;;
    *) fail "Unsupported CPU: $(uname -m). Install Node.js 20 and run this again." ;;
  esac

  step "Install Node.js ${NODE_MAJOR} into ${NODE_DIR} (no root needed)"
  mkdir -p "$NODE_DIR"
  sums="$(curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/SHASUMS256.txt")" || fail "Could not reach nodejs.org."
  file="$(printf '%s\n' "$sums" | grep -o "node-v[0-9.]*-${arch}\.tar\.gz" | head -1)"
  [[ -n "$file" ]] || fail "No Node.js build found for ${arch}."
  curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/${file}" -o "$HOME/.sentinel-node.tar.gz"
  tar -xzf "$HOME/.sentinel-node.tar.gz" -C "$NODE_DIR" --strip-components=1
  rm -f "$HOME/.sentinel-node.tar.gz"
  NODE_BIN="$NODE_DIR/bin/node"
fi

"$NODE_BIN" -v
export PATH="$(dirname "$NODE_BIN"):$PATH"

step "Install dependencies in ${APP_DIR}"
cd "$APP_DIR"
npm install --omit=dev --no-audit --no-fund
mkdir -p "$APP_DIR/data"

step "Write ${ENV_FILE}"
if [[ -f "$ENV_FILE" ]]; then
  printf 'Keeping the existing file.\n'
else
  read -r -p "Bot token (Developer Portal -> Bot -> Reset Token): " BOT_TOKEN
  read -r -p "Application ID (General Information -> Application ID): " CLIENT_ID
  [[ -n "$BOT_TOKEN" && -n "$CLIENT_ID" ]] || fail "The token and the application ID are required."
  read -r -p "Test server ID for instant commands (optional, press Enter to skip): " DEV_GUILD_ID
  cat > "$ENV_FILE" <<EOF
DISCORD_TOKEN=${BOT_TOKEN}
DISCORD_CLIENT_ID=${CLIENT_ID}
DISCORD_DEV_GUILD_ID=${DEV_GUILD_ID}
HEALTH_PORT=${HEALTH_PORT:-8080}
STATS_INTERVAL_SECONDS=600
LOG_LEVEL=info
DATA_DIR=${APP_DIR}/data
ENABLE_PRESENCE=false
EOF
  chmod 600 "$ENV_FILE"
  printf 'Wrote %s with mode 600.\n' "$ENV_FILE"
fi

step "Prepare the settings page"
set_env() {
  local key="$1" value="$2"
  if grep -q "^${key}=.\+" "$ENV_FILE"; then return; fi
  if grep -q "^${key}=" "$ENV_FILE"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}
set_env WEB_PORT "${WEB_PORT:-8081}"
set_env WEB_HOST "127.0.0.1"
set_env WEB_BASE_PATH "/"
set_env WEB_PUBLIC_URL "https://combined-command.com"
if ! grep -q '^WEB_ADMIN_TOKEN=.\+' "$ENV_FILE"; then
  ADMIN_TOKEN="$("$NODE_BIN" -e "import('node:crypto').then(c=>process.stdout.write(c.randomBytes(24).toString('hex')))")"
  set_env WEB_ADMIN_TOKEN "$ADMIN_TOKEN"
  printf 'Created the login token for the settings page.\n'
fi
chmod 600 "$ENV_FILE"

step "Register slash commands"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
"$NODE_BIN" scripts/register-commands.js

step "Write start and stop helpers"
cat > "$APP_DIR/start.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
DIR="\$(cd "\$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
cd "\$DIR"
set -a
. "\$DIR/.env"
set +a
exec "${NODE_BIN}" src/index.js
EOF
cat > "$APP_DIR/stop.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$DIR/sentinel.pid"
if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  kill "$(cat "$PID_FILE")"
  rm -f "$PID_FILE"
  echo "Stopped."
else
  rm -f "$PID_FILE"
  echo "Not running."
fi
EOF
chmod +x "$APP_DIR/start.sh" "$APP_DIR/stop.sh"

started=0

if command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; then
  step "Install a systemd user service"
  mkdir -p "$UNIT_DIR"
  cat > "$UNIT_DIR/sentinel.service" <<EOF
[Unit]
Description=Sentinel Discord moderation bot
After=network-online.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${NODE_BIN} src/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable --now sentinel.service
  sleep 2
  systemctl --user --no-pager --full status sentinel.service || true
  started=1

  linger="$(loginctl show-user "$USER" -p Linger 2>/dev/null | cut -d= -f2 || true)"
  if [[ "$linger" != "yes" ]]; then
    printf '\nWarning: this service stops when you log out.\n'
    printf 'Ask an administrator to run:  sudo loginctl enable-linger %s\n' "$USER"
    printf 'Or keep the bot alive with:  bash %s/start.sh\n' "$APP_DIR"
  fi
else
  step "Start with nohup (no user systemd found)"
  if [[ -f "$APP_DIR/sentinel.pid" ]] && kill -0 "$(cat "$APP_DIR/sentinel.pid")" 2>/dev/null; then
    printf 'Sentinel is already running (pid %s).\n' "$(cat "$APP_DIR/sentinel.pid")"
  else
    ( cd "$APP_DIR" && nohup bash "$APP_DIR/start.sh" >> "$APP_DIR/sentinel.log" 2>&1 & echo $! > "$APP_DIR/sentinel.pid" )
    sleep 2
    printf 'Started. Logs: tail -f %s/sentinel.log\n' "$APP_DIR"
  fi
  started=1
fi

step "Check the bot login and permissions"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
verify_ok=1
if ! "$NODE_BIN" scripts/verify.js; then verify_ok=0; fi

cat <<EOF

Sentinel is installed in ${APP_DIR}.
No root was needed.

  Logs:     systemctl --user status sentinel     (or: tail -f ${APP_DIR}/sentinel.log)
  Restart:  systemctl --user restart sentinel    (or: bash ${APP_DIR}/stop.sh && bash ${APP_DIR}/start.sh)
  Health:   curl -s http://127.0.0.1:${HEALTH_PORT:-8080}/health
  Check:    cd ${APP_DIR} && node scripts/verify.js
  Panel:    http://127.0.0.1:${WEB_PORT:-8081}/   (login token: WEB_ADMIN_TOKEN in .env)
  Config:   ${ENV_FILE}
  Stop:     bash ${APP_DIR}/stop.sh
  Update:   cd ${APP_DIR} && git pull && npm install --omit=dev

Next: add the bot to your server with the link in the check output, then run /stats in Discord.
To use the settings page on combined-command.com, read docs/WEB_PANEL.md.
EOF

[[ "$started" -eq 1 ]] || fail "The bot did not start."
if [[ "$verify_ok" -ne 1 ]]; then
  printf '\nThe check found problems. Fix the FAIL lines above, then run:\n  cd %s && node scripts/verify.js\n' "$APP_DIR" >&2
  exit 1
fi
