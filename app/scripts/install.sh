#!/bin/sh
# Installs the boot hook and (re)starts the Better Screen time service.
# Run as root over SSH, or from the app (through Homebrew Channel).
APPDIR="$(cd "$(dirname "$0")/.." && pwd)"
INITD=/var/lib/webosbrew/init.d
HOOK="$INITD/screentime"
chmod 755 "$APPDIR/scripts/"*.sh

mkdir -p "$INITD"
cat > "$HOOK" <<HOOKEOF
#!/bin/sh
# Better Screen time: start the background service at boot
SCREENTIME_CALLER=boot /bin/sh "$APPDIR/scripts/start.sh" >/dev/null 2>&1
HOOKEOF
chmod 755 "$HOOK"
echo "Boot hook: $HOOK"

# Replace any old copy (e.g. still running the previous version's code).
/bin/sh "$APPDIR/scripts/stop.sh" >/dev/null 2>&1
/bin/sh "$APPDIR/scripts/start.sh"

# Wait until it actually answers.
i=0
while [ $i -lt 12 ]; do
  sleep 1
  if (command -v curl >/dev/null 2>&1 && curl -s -m 2 http://127.0.0.1:47800/api/info >/dev/null 2>&1) || \
     (command -v wget >/dev/null 2>&1 && wget -q -T 2 -O /dev/null http://127.0.0.1:47800/api/info 2>/dev/null); then
    echo "Service is running."
    exit 0
  fi
  i=$((i + 1))
done
echo "Service did not answer after 12 s. Last log lines:"
tail -n 25 /tmp/screentime.log 2>/dev/null
exit 1
