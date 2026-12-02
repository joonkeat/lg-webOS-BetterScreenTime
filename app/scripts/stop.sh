#!/bin/sh
# Stop every copy of the background service (the restart loop and node itself).
if command -v systemctl >/dev/null 2>&1; then
  systemctl stop screentime-daemon.service >/dev/null 2>&1
  systemctl reset-failed screentime-daemon.service >/dev/null 2>&1
fi
ME=$$
for d in /proc/[0-9]*; do
  pid=${d#/proc/}
  [ "$pid" = "$ME" ] && continue
  cmd=$(tr '\0' ' ' < "$d/cmdline" 2>/dev/null)
  case "$cmd" in
    # matches this app and copies installed under an older app id
    *screentime*/scripts/run-daemon.sh*|*screentime*/daemon/daemon.js*) kill "$pid" 2>/dev/null ;;
  esac
done
rm -f /tmp/screentime.pid
sleep 1
echo "stopped"
