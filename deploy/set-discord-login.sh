#!/usr/bin/env bash
#
# Turn on "Log in with Discord" for the settings page. No root needed.
#
#   bash ~/sentinel/deploy/set-discord-login.sh
#
# The script asks for the Discord app client secret without showing it, writes
# it to .env, then restarts the bot. It never prints the secret.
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

PUBLIC_URL="${WEB_PUBLIC_URL:-}"
[[ -n "$PUBLIC_URL" ]] || fail 'WEB_PUBLIC_URL is empty in .env. Set it to the public address, for example https://combined-command.com/sentinel'
REDIRECT_URI="${DISCORD_REDIRECT_URI:-${PUBLIC_URL%/}/auth/discord/callback}"

printf 'The Discord app must list this exact redirect address:\n\n  %s\n\n' "$REDIRECT_URI"
printf 'Discord Developer Portal -> your app -> OAuth2 -> Redirects -> Add Redirect -> Save.\n\n'
read -r -p 'Press Enter when the address is saved (or type s to skip): ' READY
[[ "${READY,,}" == "s" ]] && fail 'Stopped. Add the redirect address, then run this script again.'

printf 'Paste the Client Secret. It will not show on screen.\n'
read -r -s -p 'Client secret: ' SECRET
printf '\n'
SECRET="$(printf '%s' "$SECRET" | tr -d '[:space:]')"
[[ -n "$SECRET" ]] || fail 'The secret is empty. Use OAuth2 -> Client Secret -> Reset Secret in the portal.'
case "$SECRET" in
  *[!A-Za-z0-9._-]*) fail 'That does not look like a client secret. Copy it again from the OAuth2 page.' ;;
esac

step "Write $ENV_FILE"
cp -p "$ENV_FILE" "$ENV_FILE.bak"
sed -i 's/\r$//' "$ENV_FILE"
{ grep -v '^DISCORD_CLIENT_SECRET=' "$ENV_FILE" || true; } > "$ENV_FILE.new"
printf 'DISCORD_CLIENT_SECRET=%s\n' "$SECRET" >> "$ENV_FILE.new"
mv "$ENV_FILE.new" "$ENV_FILE"
chmod 600 "$ENV_FILE"
unset SECRET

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
  printf 'The panel is on. Open %s and click "Log in with Discord".\n' "${PUBLIC_URL%/}"
else
  printf 'The restart is done, but the log has no Discord login line yet.\n'
  printf 'Read the log: tail -n 30 %s\n' "$LOG"
  printf 'Common cause: the bot does not run, or DISCORD_CLIENT_SECRET is empty.\n'
fi

shred -u "$ENV_FILE.bak" 2>/dev/null || rm -f "$ENV_FILE.bak"
