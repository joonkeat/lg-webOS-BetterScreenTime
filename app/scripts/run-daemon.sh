#!/bin/sh
# Keeps the Better Screen time service running (restarts it if it ever exits).
APPDIR="$(cd "$(dirname "$0")/.." && pwd)"
PIDFILE=/tmp/screentime.pid
LOG=/tmp/screentime.log

# Already running? Only trust the pid file if that pid really is this loop.
if [ -f "$PIDFILE" ]; then
  OLD="$(cat "$PIDFILE")"
  if [ -n "$OLD" ] && [ "$OLD" != "$$" ] && kill -0 "$OLD" 2>/dev/null && grep -q "run-daemon" "/proc/$OLD/cmdline" 2>/dev/null; then
    echo "$(date) run-daemon: already running (pid $OLD)" >> "$LOG"
    exit 0
  fi
fi
echo $$ > "$PIDFILE"

NODE="$(command -v node || true)"
[ -z "$NODE" ] && [ -x /usr/bin/node ] && NODE=/usr/bin/node
if [ -z "$NODE" ]; then
  echo "$(date) run-daemon: node not found (PATH=$PATH)" >> "$LOG"
  exit 1
fi
echo "$(date) run-daemon: pid $$, $NODE $("$NODE" -v 2>&1)" >> "$LOG"

FAST=0
while true; do
  # keep the log small
  if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 1000000 ]; then tail -c 200000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"; fi
  START=$(date +%s)
  "$NODE" "$APPDIR/daemon/daemon.js" >> "$LOG" 2>&1
  CODE=$?
  # back off if it keeps crashing straight away
  if [ $(( $(date +%s) - START )) -lt 10 ]; then FAST=$((FAST + 1)); else FAST=0; fi
  WAIT=5; [ "$FAST" -ge 3 ] && WAIT=30
  echo "$(date) run-daemon: service exited (code $CODE), restarting in ${WAIT}s" >> "$LOG"
  sleep $WAIT
done
