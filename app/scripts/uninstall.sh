#!/bin/sh
# Stops the service and removes the boot hook. Settings stay in /home/root/.screentime
# (delete that folder too for a full reset).
APPDIR="$(cd "$(dirname "$0")/.." && pwd)"
rm -f /var/lib/webosbrew/init.d/screentime
/bin/sh "$APPDIR/scripts/stop.sh" >/dev/null 2>&1
echo "Better Screen time service stopped and boot hook removed."
