#!/bin/sh
# Restart the background service (after installing a new version of the ipk).
APPDIR="$(cd "$(dirname "$0")/.." && pwd)"
exec /bin/sh "$APPDIR/scripts/install.sh"
