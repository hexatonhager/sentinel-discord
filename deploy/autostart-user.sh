#!/usr/bin/env bash
#
# Keep Sentinel online without root.
#
# It puts three jobs in your own crontab:
#   - @reboot: start the bot after a server reboot
#   - every 2 minutes: start the bot again if it stopped
#   - every day at 04:30: update the code and restart the bot
#
# Cron runs as your user, also after you log out. No root is needed.
#
#   bash ~/sentinel/deploy/autostart-user.sh
#   bash ~/sentinel/deploy/autostart-user.sh remove
#
# Optional variables:
#   APP_DIR      bot folder (default: the folder that holds this script)
#   UPDATE_TIME  cron time for the daily update (default: 30 4 * * *)
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$SCRIPT_DIR}"
ENV_FILE="$APP_DIR/.env"
UNIT_FILE="$HOME/.config/systemd/user/sentinel.service"
MARKER="# sentinel-managed"
UPDATE_TIME="${UPDATE_TIME:-30 4 * * *}"

step() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nError: %s\n' "$*" >&2; exit 1; }
say() { printf '%s\n' "$*"; }

[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE is missing. Run deploy/install-user.sh first."
[[ -f "$APP_DIR/deploy/service-user.sh" ]] || fail "deploy/service-user.sh is missing. Update the repo first."
command -v crontab >/dev/null 2>&1 || fail "crontab is not available. Ask your host to enable it."

# systemctl --user needs this path in cron.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

cron_block() {
  printf '@reboot bash "%s/deploy/service-user.sh" start >> "%s/sentinel.log" 2>&1 %s\n' \
    "$APP_DIR" "$APP_DIR" "$MARKER"
  printf '*/2 * * * * bash "%s/deploy/service-user.sh" start >> "%s/sentinel.log" 2>&1 %s\n' \
    "$APP_DIR" "$APP_DIR" "$MARKER"
  printf '%s bash "%s/deploy/update-user.sh" >> "%s/update.log" 2>&1 %s\n' \
    "$UPDATE_TIME" "$APP_DIR" "$APP_DIR" "$MARKER"
}

clean_current_jobs() {
  # Drop old Sentinel lines, including the update line from an older install.
  crontab -l 2>/dev/null | grep -vF "$MARKER" | grep -vF 'deploy/update-user.sh' || true
}

disable_old_unit() {
  [[ -f "$UNIT_FILE" ]] || return 0
  step "Turn off the old systemd user service"
  if command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; then
    systemctl --user disable --now sentinel.service >/dev/null 2>&1 || true
  fi
  mv "$UNIT_FILE" "$UNIT_FILE.disabled"
  say "Moved it to $UNIT_FILE.disabled, so two copies cannot run."
}

install_jobs() {
  local current
  current="$(clean_current_jobs)"
  {
    if [[ -n "$current" ]]; then printf '%s\n' "$current"; fi
    cron_block
  } | crontab -
}

remove_jobs() {
  local current
  current="$(clean_current_jobs)"
  printf '%s\n' "$current" | crontab -
  say "Removed the Sentinel cron jobs."
  say "The bot keeps running until it stops or the server reboots."
}

case "${1:-install}" in
  remove)
    remove_jobs
    ;;
  install)
    disable_old_unit

    step "Install the cron jobs"
    install_jobs
    say "The bot starts at reboot, every 2 minutes if it stopped, and updates at 04:30."

    step "Start the bot now"
    bash "$APP_DIR/deploy/service-user.sh" start

    step "Jobs in your crontab"
    crontab -l | grep -F "$MARKER" || true
    ;;
  *)
    fail "Use: $0 [install|remove]"
    ;;
esac
