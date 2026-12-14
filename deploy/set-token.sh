#!/usr/bin/env bash
#
# Replace the Discord bot token without showing it on screen.
#
#   bash ~/sentinel/deploy/set-token.sh
#
# The script asks for the token, writes it to .env, checks the login, then
# restarts the bot. It never prints the token.
#
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
ENV_FILE="$APP_DIR/.env"

fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE is missing. Run deploy/install-user.sh first."

NODE_BIN=""
if command -v node >/dev/null 2>&1; then
  major="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ "$major" -ge 20 ]]; then NODE_BIN="$(command -v node)"; fi
fi
if [[ -z "$NODE_BIN" && -x "$HOME/.local/node/bin/node" ]]; then
  major="$("$HOME/.local/node/bin/node" -p 'process.versions.node.split(".")[0]')"
  if [[ "$major" -ge 20 ]]; then NODE_BIN="$HOME/.local/node/bin/node"; fi
fi
[[ -n "$NODE_BIN" ]] || fail "Node.js 20 or newer was not found. Run deploy/install-user.sh first."
NPM_BIN="$(dirname "$NODE_BIN")/npm"
if [[ ! -x "$NPM_BIN" ]]; then
  NPM_BIN="$(command -v npm || true)"
fi
[[ -n "$NPM_BIN" ]] || fail "npm was not found."

printf 'Paste the new Bot token. It will not show on screen.\n'
read -r -s -p 'New Discord bot token: ' TOKEN
printf '\n'
TOKEN="$(printf '%s' "$TOKEN" | tr -d '[:space:]')"
[[ -n "$TOKEN" ]] || fail 'The token is empty. Use Bot -> Reset Token in the Discord Developer Portal.'

cp -p "$ENV_FILE" "$ENV_FILE.bak"
sed -i 's/\r$//' "$ENV_FILE"
{ grep -v '^DISCORD_TOKEN=' "$ENV_FILE" || true; } > "$ENV_FILE.new"
printf 'DISCORD_TOKEN=%s\n' "$TOKEN" >> "$ENV_FILE.new"
mv "$ENV_FILE.new" "$ENV_FILE"
chmod 600 "$ENV_FILE"
unset TOKEN

printf 'Token saved. Checking the login...\n'
cd "$APP_DIR"
if ! "$NPM_BIN" run verify; then
  printf '\nThe login check failed. The old file is in %s.bak\n' "$ENV_FILE" >&2
  exit 1
fi

shred -u "$ENV_FILE.bak" 2>/dev/null || rm -f "$ENV_FILE.bak"
printf '\nLogin OK. Restarting the bot...\n'
bash "$APP_DIR/deploy/service-user.sh" restart
printf '\nDone. Logs: tail -n 30 %s/sentinel.log\n' "$APP_DIR"
