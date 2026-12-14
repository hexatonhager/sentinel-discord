#!/usr/bin/env bash
#
# Put the settings page on a public HTTPS address with ngrok. No root needed.
#
#   bash ~/sentinel/deploy/ngrok-user.sh install
#
# First install ngrok and add your authtoken, as docs/DISCORD_LOGIN.md shows.
# The script starts the tunnel, points the panel at the public address, restarts
# the bot, and adds cron jobs so the tunnel comes back after a reboot.
#
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
ENV_FILE="$APP_DIR/.env"
UNIT_FILE="$HOME/.config/systemd/user/sentinel.service"
NGROK_BIN="${NGROK_BIN:-$HOME/.local/bin/ngrok}"
PID_FILE="$APP_DIR/ngrok.pid"
LOG="$APP_DIR/ngrok.log"
API="http://127.0.0.1:4040/api/tunnels"
MARK="# sentinel-ngrok-managed"

step() { printf '\n==> %s\n' "$*"; }
info() { printf '%s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE is missing. Run deploy/install-user.sh first."
if [[ ! -x "$NGROK_BIN" ]]; then
  NGROK_BIN="$(command -v ngrok || true)"
fi
[[ -n "$NGROK_BIN" && -x "$NGROK_BIN" ]] || fail "ngrok is not installed. See docs/DISCORD_LOGIN.md, step 1."

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
PORT="${WEB_PORT:-8081}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

public_url() {
  curl -fsS --max-time 3 "$API" 2>/dev/null \
    | tr '{' '\n' \
    | grep '"public_url"' \
    | head -1 \
    | sed -E 's/.*"public_url":"([^"]+)".*/\1/' || true
}

running() {
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null || true)"
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

start_tunnel() {
  local url
  url="$(public_url)"
  if [[ -n "$url" ]]; then
    info "The tunnel is already up: $url"
    return 0
  fi
  if running; then
    kill "$(cat "$PID_FILE")" 2>/dev/null || true
    sleep 1
  fi

  step "Start the tunnel on port $PORT"
  info "Agent: $NGROK_BIN"
  nohup "$NGROK_BIN" http "$PORT" --log=stdout >> "$LOG" 2>&1 &
  echo "$!" > "$PID_FILE"

  info 'Waiting up to 20 seconds for the ngrok API on 127.0.0.1:4040 ...'
  local i
  for i in $(seq 1 20); do
    url="$(public_url)"
    if [[ -n "$url" ]]; then
      info "Tunnel: $url"
      return 0
    fi
    if (( i % 5 == 0 )); then
      info "Still waiting ($i of 20 seconds) ..."
    fi
    sleep 1
  done

  printf '\nNo public address after 20 seconds. The last lines of %s:\n\n' "$LOG" >&2
  tail -n 15 "$LOG" >&2 2>/dev/null || printf '  (the log is empty)\n' >&2
  printf '\n' >&2
  fail 'Fix the line above, then run this script again. ERR_NGROK_105 means the saved value is not an authtoken: run "bash deploy/ngrok-user.sh token". ERR_NGROK_4018 means the token is wrong or was reset. ERR_NGROK_108 means another agent on this account is already running.'
}

stop_tunnel() {
  if running; then
    kill "$(cat "$PID_FILE")" 2>/dev/null || true
    sleep 1
    info 'Tunnel stopped.'
  else
    info 'The tunnel is not running.'
  fi
  rm -f "$PID_FILE"
}

set_token() {
  step 'Add the ngrok authtoken'
  printf 'Paste the authtoken. It will not show on screen.\n'
  local t
  read -r -s -p 'ngrok authtoken: ' t
  printf '\n'
  t="$(printf '%s' "$t" | tr -d '[:space:]')"
  [[ -n "$t" ]] || fail 'The token is empty. Copy it from the ngrok dashboard.'
  if [[ "$t" == *ngrok* || "$t" == *=* || ${#t} -lt 40 || ! "$t" =~ ^[A-Za-z0-9_-]+$ ]]; then
    fail 'That is not an authtoken. Copy only the long value from the dashboard. Do not paste the whole command.'
  fi
  "$NGROK_BIN" config add-authtoken "$t"
  unset t
  info 'Token saved in ~/.config/ngrok/ngrok.yml'
  info 'Next: bash deploy/ngrok-user.sh install'
}

set_env() {
  local key="$1" value="$2"
  if grep -q "^${key}=" "$ENV_FILE"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

restart_bot() {
  step 'Restart the bot'
  if [[ -f "$UNIT_FILE" ]] && systemctl --user show-environment >/dev/null 2>&1; then
    systemctl --user restart sentinel.service
  elif [[ -f "$APP_DIR/deploy/service-user.sh" ]]; then
    bash "$APP_DIR/deploy/service-user.sh" restart
  else
    fail "No service helper found in $APP_DIR/deploy."
  fi
  sleep 2
}

write_env() {
  local url="$1"
  step "Point the panel at $url"
  set_env WEB_BASE_PATH /
  set_env WEB_PUBLIC_URL "$url"
  set_env DISCORD_REDIRECT_URI "$url/auth/discord/callback"
  chmod 600 "$ENV_FILE"
  info 'WEB_BASE_PATH=/'
  info "WEB_PUBLIC_URL=$url"
  info "DISCORD_REDIRECT_URI=$url/auth/discord/callback"
}

install_cron() {
  step 'Add cron jobs for the tunnel'
  command -v crontab >/dev/null 2>&1 || {
    info 'crontab is not available. Start the tunnel by hand after a reboot.'
    return 0
  }
  local line
  line="bash \"$APP_DIR/deploy/ngrok-user.sh\" start >> \"$LOG\" 2>&1 $MARK"
  {
    crontab -l 2>/dev/null | grep -vF "$MARK" || true
    printf '@reboot sleep 20; %s\n' "$line"
    printf '*/2 * * * * %s\n' "$line"
  } | crontab -
  info 'Added: start at boot, and a check every 2 minutes.'
}

remove_cron() {
  command -v crontab >/dev/null 2>&1 || return 0
  crontab -l 2>/dev/null | grep -vF "$MARK" | crontab - || true
}

action="${1:-install}"
case "$action" in
  token)
    set_token
    ;;
  start)
    start_tunnel
    ;;
  stop)
    stop_tunnel
    ;;
  restart)
    stop_tunnel
    start_tunnel
    ;;
  status)
    if running; then
      info "Tunnel process: running (pid $(cat "$PID_FILE"))"
    else
      info 'Tunnel process: not running'
    fi
    url="$(public_url)"
    [[ -n "$url" ]] && info "Public address: $url" || info 'Public address: none'
    info "Local address:  http://127.0.0.1:${PORT}/"
    ;;
  install)
    start_tunnel
    url="${2:-$(public_url)}"
    [[ -n "$url" ]] || fail 'No public URL yet. Run: bash deploy/ngrok-user.sh start'
    url="${url%/}"
    write_env "$url"
    restart_bot
    install_cron
    if curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:${PORT}/login"; then
      info 'The panel answers on the local port.'
    else
      info 'Warning: the panel did not answer on the local port. Read sentinel.log.'
    fi
    step 'Next: the Discord app'
    printf 'Add this redirect address in OAuth2 -> Redirects -> Add Redirect:\n\n  %s/auth/discord/callback\n\n' "$url"
    printf 'Then run: bash %s/deploy/set-discord-login.sh\n' "$APP_DIR"
    printf 'Open on your phone: %s\n' "$url"
    ;;
  remove)
    remove_cron
    stop_tunnel
    info 'Removed the tunnel and its cron jobs.'
    ;;
  *)
    fail "Use: $0 install|token|start|stop|restart|status|remove"
    ;;
esac
