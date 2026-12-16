#!/usr/bin/env bash
#
# Turn off the admin token login, so "Log in with Discord" is the only way in.
# No root needed.
#
#   bash ~/sentinel/deploy/disable-token-login.sh
#
# It clears WEB_ADMIN_TOKEN in .env and restarts the bot. It refuses to do
# that until DISCORD_CLIENT_SECRET is set, so you cannot lock yourself out.
# Log in with Discord in the browser first, then run this script.
#
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
ENV_FILE="$APP_DIR/.env"

step() { printf '\n==> %s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE is missing. Run deploy/install-user.sh first."
sed -i 's/\r$//' "$ENV_FILE"

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

if ! grep -q '^WEB_ADMIN_TOKEN=.\+' "$ENV_FILE"; then
  printf 'Token login is already off. Nothing to change.\n'
  exit 0
fi

[[ -n "${DISCORD_CLIENT_ID:-}" ]] || fail 'DISCORD_CLIENT_ID is empty, so Discord login cannot work.'
[[ -n "${DISCORD_CLIENT_SECRET:-}" ]] || fail 'DISCORD_CLIENT_SECRET is empty. Run deploy/set-discord-login.sh first, and try Discord login in the browser before you turn the token off.'
PUBLIC_URL="${WEB_PUBLIC_URL:-}"
[[ -n "$PUBLIC_URL" || -n "${DISCORD_REDIRECT_URI:-}" ]] || fail 'WEB_PUBLIC_URL is empty in .env. Run deploy/ngrok-user.sh install (or set it) first.'

step "Turn off token login in $ENV_FILE"
cp -p "$ENV_FILE" "$ENV_FILE.bak"
sed -i 's/^WEB_ADMIN_TOKEN=.*/WEB_ADMIN_TOKEN=/' "$ENV_FILE"
chmod 600 "$ENV_FILE"

LOG="$APP_DIR/sentinel.log"
log_lines=0
[[ -f "$LOG" ]] && log_lines="$(wc -l < "$LOG")"

step 'Restart the bot'
UNIT_FILE="$HOME/.config/systemd/user/sentinel.service"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
if [[ -f "$UNIT_FILE" ]] && systemctl --user show-environment >/dev/null 2>&1; then
  systemctl --user restart sentinel.service
else
  bash "$APP_DIR/deploy/service-user.sh" restart
fi

step 'Check the log'
sleep 2
if [[ -f "$LOG" ]] && tail -n "+$((log_lines + 1))" "$LOG" | grep -q 'Discord login redirect:'; then
  printf 'Token login is off. Open %s and use "Log in with Discord".\n' "${PUBLIC_URL%/}"
  printf 'Old token sessions end now. The next Discord login is the only way in.\n'
else
  printf 'The restart is done, but the log has no Discord login line yet.\n'
  printf 'Read the log: tail -n 30 %s\n' "$LOG"
  printf 'Common cause: the bot does not run, or DISCORD_CLIENT_SECRET is empty.\n'
fi

shred -u "$ENV_FILE.bak" 2>/dev/null || rm -f "$ENV_FILE.bak"
