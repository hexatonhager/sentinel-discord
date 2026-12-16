#!/usr/bin/env bash
#
# Update Sentinel on the server. Run as root:  sudo bash /opt/sentinel/deploy/update.sh
#
set -euo pipefail

APP_DIR="/opt/sentinel"
ENV_FILE="/etc/sentinel/sentinel.env"

step() { printf '\n==> %s\n' "$*"; }

[[ "${EUID}" -eq 0 ]] || { printf 'Run as root.\n' >&2; exit 1; }
[[ -d "${APP_DIR}/.git" ]] || { printf '%s is not a git checkout.\n' "${APP_DIR}" >&2; exit 1; }

step "Pull the latest code"
git -C "${APP_DIR}" fetch --depth 1 origin main
git -C "${APP_DIR}" reset --hard origin/main

step "Install dependencies"
cd "${APP_DIR}"
npm install --omit=dev --no-audit --no-fund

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
set_env WEB_PORT "8081"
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
if ! grep -q '^WEB_ADMIN_TOKEN=' "${ENV_FILE}" && ! grep -q '^DISCORD_CLIENT_SECRET=.\+' "${ENV_FILE}"; then
  ADMIN_TOKEN="$(node -e "import('node:crypto').then(c=>process.stdout.write(c.randomBytes(24).toString('hex')))")"
  set_env WEB_ADMIN_TOKEN "$ADMIN_TOKEN"
  printf 'Created the login token for the settings page.\n'
fi
chmod 640 "${ENV_FILE}"
chown root:sentinel "${ENV_FILE}"

step "Register slash commands"
set -a
# shellcheck disable=SC1090
. "${ENV_FILE}"
set +a
node scripts/register-commands.js

step "Restart the service"
chown -R sentinel:sentinel "${APP_DIR}"
systemctl restart sentinel
sleep 3

step "Status"
systemctl --no-pager --full status sentinel || true

step "Check the bot login and permissions"
set -a
# shellcheck disable=SC1090
. "${ENV_FILE}"
set +a
if ! node scripts/verify.js; then
  printf '\nThe update is installed, but the check failed. Fix the FAIL lines above, then run: cd %s && npm run verify\n' "${APP_DIR}" >&2
  exit 1
fi

printf '\nUpdated. Follow the logs with: journalctl -u sentinel -f\n'
