#!/bin/sh
# Everything needed to see why the service isn't running. Shown on the TV's
# "Service not running" screen, or run it over SSH.
APPDIR="$(cd "$(dirname "$0")/.." && pwd)"
echo "== node: $(command -v node || echo 'not on PATH') $( (node -v || /usr/bin/node -v) 2>&1 | head -1)"
echo "== user: $(id 2>&1)"
echo "== processes:"
(ps -ef 2>/dev/null || ps 2>/dev/null) | grep -E "run-daemon|daemon/daemon.js" | grep -v grep || echo "  (none running)"
echo "== pid file: $(cat /tmp/screentime.pid 2>/dev/null || echo none)"
echo "== boot hook: $(ls -l /var/lib/webosbrew/init.d/screentime 2>&1)"
echo "== port 47800: $( (netstat -ltn 2>/dev/null || ss -ltn 2>/dev/null) | grep -c ':47800 ') listener(s)"
echo "== systemd-run: $(command -v systemd-run || echo no)  setsid: $(command -v setsid || echo no)"
echo "== log (last 30 lines):"
tail -n 30 /tmp/screentime.log 2>/dev/null || echo "  (no log yet)"
