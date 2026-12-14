#!/usr/bin/env bash
#
# Start, stop or restart Sentinel without root and without systemd.
#
# The cron jobs from deploy/autostart-user.sh call "start" after a reboot and
# every 2 minutes. "start" does nothing when the bot is already running, so it
# is safe to call many times.
#
#   bash ~/sentinel/deploy/service-user.sh start
#   bash ~/sentinel/deploy/service-user.sh stop
#   bash ~/sentinel/deploy/service-user.sh restart
#   bash ~/sentinel/deploy/service-user.sh status
#
# Optional variables:
#   APP_DIR   bot folder (default: the folder that holds this script)
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
PID_FILE="$APP_DIR/sentinel.pid"
LOG_FILE="$APP_DIR/sentinel.log"
START_SCRIPT="$APP_DIR/start.sh"
MAX_LOG_BYTES=5242880

action="${1:-status}"

say() { printf '%s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

read_pid() {
  [[ -f "$PID_FILE" ]] || return 1
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null || true)"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  printf '%s' "$pid"
}

is_running() {
  local pid
  pid="$(read_pid)" || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  # A new process can get an old pid. Check that it is the bot.
  if [[ -r "/proc/$pid/cmdline" ]]; then
    tr '\0' ' ' < "/proc/$pid/cmdline" | grep -q 'src/index.js' || return 1
  fi
  return 0
}

ensure_start_script() {
  [[ -f "$START_SCRIPT" ]] && return 0
  local node_bin="" major=""
  if command -v node >/dev/null 2>&1; then
    major="$(node -p 'process.versions.node.split(".")[0]')"
    if [[ "$major" -ge 20 ]]; then node_bin="$(command -v node)"; fi
  fi
  if [[ -z "$node_bin" && -x "$HOME/.local/node/bin/node" ]]; then
    major="$("$HOME/.local/node/bin/node" -p 'process.versions.node.split(".")[0]')"
    if [[ "$major" -ge 20 ]]; then node_bin="$HOME/.local/node/bin/node"; fi
  fi
  [[ -n "$node_bin" ]] || fail "Node.js 20 or newer was not found. Run deploy/install-user.sh first."
  cat > "$START_SCRIPT" <<EOF
#!/usr/bin/env bash
set -euo pipefail
DIR="\$(cd "\$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
cd "\$DIR"
set -a
. "\$DIR/.env"
set +a
echo "\$\$" > "\$DIR/sentinel.pid"
exec "${node_bin}" src/index.js
EOF
  chmod +x "$START_SCRIPT"
  say "Wrote $START_SCRIPT."
}

start_bot() {
  if is_running; then
    say "Sentinel is already running (pid $(read_pid))."
    return 0
  fi
  rm -f "$PID_FILE"
  ensure_start_script
  [[ -f "$START_SCRIPT" ]] || fail "$START_SCRIPT is missing. Run deploy/install-user.sh first."

  # Keep the log small without root.
  if [[ -f "$LOG_FILE" ]] && (( $(wc -c < "$LOG_FILE") > MAX_LOG_BYTES )); then
    mv -f "$LOG_FILE" "$LOG_FILE.1"
  fi

  # A lock stops two cron runs from starting two copies.
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$APP_DIR/.service.lock"
    flock -n 9 || { say "Another start is in progress."; return 0; }
  fi

  # nohup keeps the bot alive when the cron job or the login session ends.
  # 9>&- closes the lock in the child, so the bot does not hold it forever.
  cd "$APP_DIR" || fail "Cannot enter $APP_DIR."
  nohup bash "$START_SCRIPT" >> "$LOG_FILE" 2>&1 < /dev/null 9>&- &
  echo $! > "$PID_FILE"
  sleep 3

  if is_running; then
    say "Sentinel is running (pid $(read_pid))."
    say "Log: tail -n 50 $LOG_FILE"
    return 0
  fi

  rm -f "$PID_FILE"
  fail "Sentinel did not start. Read $LOG_FILE"
}

stop_bot() {
  local pid
  if pid="$(read_pid)" && kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    local i
    for i in {1..20}; do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.5
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" 2>/dev/null || true
      sleep 1
    fi
    rm -f "$PID_FILE"
    say "Sentinel stopped."
  else
    rm -f "$PID_FILE"
    say "Sentinel is not running."
  fi
}

status_bot() {
  if is_running; then
    say "Sentinel is running (pid $(read_pid))."
    return 0
  fi
  say "Sentinel is not running."
  return 3
}

case "$action" in
  start) start_bot ;;
  stop) stop_bot ;;
  restart) stop_bot; start_bot ;;
  status) status_bot ;;
  *) fail "Use: $0 start|stop|restart|status" ;;
esac
