#!/usr/bin/env bash
#
# Sentinel installer for Debian/Ubuntu servers.
# Run as root:  sudo bash deploy/install.sh
#
# Optional variables:
#   REPO_URL   git URL to clone (default: the public HTTPS URL below)
#   SRC_DIR    install from a local folder instead of git (for tarball uploads)
#   NODE_MAJOR Node.js major version (default: 22)
#
set -euo pipefail

APP_DIR="/opt/sentinel"
APP_USER="sentinel"
ENV_DIR="/etc/sentinel"
ENV_FILE="${ENV_DIR}/sentinel.env"
REPO_URL="${REPO_URL:-https://github.com/hexatonhager/sentinel-discord.git}"
SRC_DIR="${SRC_DIR:-}"
NODE_MAJOR="${NODE_MAJOR:-22}"

step() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nError: %s\n' "$*" >&2; exit 1; }

[[ "${EUID}" -eq 0 ]] || fail "Run this script as root (sudo bash deploy/install.sh)."
[[ -f /etc/os-release ]] || fail "This script supports Debian and Ubuntu only."

step "Install base packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git rsync xz-utils

if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]]; then
  step "Install Node.js ${NODE_MAJOR}"
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" -o /tmp/nodesource_setup.sh
  bash /tmp/nodesource_setup.sh
  apt-get install -y -qq nodejs
fi
command -v node >/dev/null 2>&1 || fail "Node.js install failed."
printf 'Node %s\n' "$(node -v)"

if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  step "Create system user ${APP_USER}"
  useradd --system --home-dir "${APP_DIR}" --shell /usr/sbin/nologin "${APP_USER}"
fi

step "Put the code in ${APP_DIR}"
if [[ -n "${SRC_DIR}" ]]; then
  [[ -f "${SRC_DIR}/package.json" ]] || fail "SRC_DIR does not contain package.json."
  mkdir -p "${APP_DIR}"
  rsync -a --delete --exclude node_modules --exclude .env --exclude data "${SRC_DIR}/" "${APP_DIR}/"
elif [[ -d "${APP_DIR}/.git" ]]; then
  git -C "${APP_DIR}" fetch --depth 1 origin main
  git -C "${APP_DIR}" reset --hard origin/main
else
  if ! git clone --depth 1 "${REPO_URL}" "${APP_DIR}"; then
    fail "Clone failed. A private repository needs a token or a deploy key. Set REPO_URL, for example:
  REPO_URL=https://<user>:<token>@github.com/hexatonhager/sentinel-discord.git sudo -E bash deploy/install.sh
or upload a tarball and run:  SRC_DIR=/root/sentinel sudo -E bash /root/sentinel/deploy/install.sh"
  fi
fi

step "Install production dependencies"
cd "${APP_DIR}"
npm install --omit=dev --no-audit --no-fund
mkdir -p "${APP_DIR}/data"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

step "Write the environment file"
mkdir -p "${ENV_DIR}"
if [[ -f "${ENV_FILE}" ]]; then
  printf 'Keeping existing %s\n' "${ENV_FILE}"
else
  read -r -p "Bot token (Developer Portal -> Bot -> Reset Token): " BOT_TOKEN
  read -r -p "Application ID (General Information -> Application ID): " CLIENT_ID
  [[ -n "${BOT_TOKEN}" && -n "${CLIENT_ID}" ]] || fail "Bot token and application ID are required."
  read -r -p "Test server ID for instant commands (optional, press Enter to skip): " DEV_GUILD_ID
  cat > "${ENV_FILE}" <<EOF
DISCORD_TOKEN=${BOT_TOKEN}
DISCORD_CLIENT_ID=${CLIENT_ID}
DISCORD_DEV_GUILD_ID=${DEV_GUILD_ID}
HEALTH_PORT=8080
STATS_INTERVAL_SECONDS=600
LOG_LEVEL=info
DATA_DIR=${APP_DIR}/data
ENABLE_PRESENCE=false
EOF
  chmod 640 "${ENV_FILE}"
  chown root:"${APP_USER}" "${ENV_FILE}"
  printf 'Wrote %s (mode 640).\n' "${ENV_FILE}"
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
set_env WEB_BASE_PATH "/sentinel"
set_env WEB_PUBLIC_URL "https://combined-command.com/sentinel"
# Move an old install from the root path to the subpage once.
if grep -qx 'WEB_BASE_PATH=/' "$ENV_FILE" && grep -qx 'WEB_PUBLIC_URL=https://combined-command.com' "$ENV_FILE"; then
  sed -i 's|^WEB_BASE_PATH=.*|WEB_BASE_PATH=/sentinel|' "$ENV_FILE"
  sed -i 's|^WEB_PUBLIC_URL=.*|WEB_PUBLIC_URL=https://combined-command.com/sentinel|' "$ENV_FILE"
  printf 'Moved the settings page to /sentinel.\n'
fi
# Make a token only when there is no Discord login and no token line at all.
# An empty WEB_ADMIN_TOKEN= line is a choice: token login stays off.
if ! grep -q '^WEB_ADMIN_TOKEN=' "$ENV_FILE" && ! grep -q '^DISCORD_CLIENT_SECRET=.\+' "$ENV_FILE"; then
  ADMIN_TOKEN="$(node -e "import('node:crypto').then(c=>process.stdout.write(c.randomBytes(24).toString('hex')))")"
  set_env WEB_ADMIN_TOKEN "$ADMIN_TOKEN"
  printf 'Created the login token for the settings page.\n'
fi
chmod 640 "$ENV_FILE"
chown root:"${APP_USER}" "$ENV_FILE"

step "Register slash commands"
set -a
# shellcheck disable=SC1090
. "${ENV_FILE}"
set +a
node scripts/register-commands.js

step "Install and start the systemd service"
install -m 644 "${APP_DIR}/deploy/sentinel.service" /etc/systemd/system/sentinel.service
systemctl daemon-reload
systemctl enable sentinel
systemctl restart sentinel
sleep 3

step "Status"
systemctl --no-pager --full status sentinel || true

step "Check the bot login and permissions"
set -a
# shellcheck disable=SC1090
. "${ENV_FILE}"
set +a
verify_ok=1
if ! node scripts/verify.js; then verify_ok=0; fi

cat <<EOF

Sentinel is installed.

  Logs:      journalctl -u sentinel -f
  Restart:   systemctl restart sentinel
  Health:    curl -s http://127.0.0.1:8080/health
  Check:     cd ${APP_DIR} && npm run verify
  Panel:     http://127.0.0.1:${WEB_PORT:-8081}/sentinel/   (login token: WEB_ADMIN_TOKEN in ${ENV_FILE})
  Config:    ${ENV_FILE}
  Update:    sudo bash ${APP_DIR}/deploy/update.sh

Next: invite the bot to your server with the link in the check output, then run /stats in Discord.
To use the settings page on combined-command.com, read docs/WEB_PANEL.md.
EOF

if [[ "$verify_ok" -ne 1 ]]; then
  printf '\nThe check found problems. Fix the FAIL lines above, then run: cd %s && npm run verify\n' "${APP_DIR}" >&2
  exit 1
fi
