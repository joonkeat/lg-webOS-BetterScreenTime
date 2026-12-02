#!/bin/sh
# Start the background service, detached from whoever called us (SSH, the boot hook,
# or Homebrew Channel's exec service, which webOS may stop when idle; anything left
# in its process group or cgroup could be stopped with it).
APPDIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG=/tmp/screentime.log
RUN="$APPDIR/scripts/run-daemon.sh"
chmod 755 "$APPDIR/scripts/"*.sh 2>/dev/null

echo "$(date) start.sh: starting from ${SCREENTIME_CALLER:-shell}" >> "$LOG"

# 1) systemd, if the TV has it: a transient unit lives outside the caller's cgroup.
if command -v systemd-run >/dev/null 2>&1 && command -v systemctl >/dev/null 2>&1; then
  systemctl stop screentime-daemon.service >/dev/null 2>&1
  systemctl reset-failed screentime-daemon.service >/dev/null 2>&1
  if systemd-run --unit=screentime-daemon --description="Better Screen time" /bin/sh "$RUN" >>"$LOG" 2>&1; then
    echo "started (systemd-run)"
    exit 0
  fi
  echo "$(date) start.sh: systemd-run failed, falling back" >> "$LOG"
fi

# 2) a new session, so it is not in the caller's process group.
if command -v setsid >/dev/null 2>&1; then
  setsid /bin/sh "$RUN" >/dev/null 2>&1 </dev/null &
  echo "started (setsid)"
else
  nohup /bin/sh "$RUN" >/dev/null 2>&1 </dev/null &
  echo "started (nohup)"
fi
exit 0
