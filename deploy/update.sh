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

printf '\nUpdated. Follow the logs with: journalctl -u sentinel -f\n'
