#!/usr/bin/env bash
# Starts the local static server (if not already running) and opens it in a
# dedicated Librewolf profile with no tabs/URL bar/toolbar, so it behaves like
# a normal desktop app window rather than a browser tab.
set -euo pipefail

PROJECT_DIR="/home/ela/Syncthing/professional-programming-projects/vsort"
PORT=47811
PROFILE_DIR="$HOME/.local/share/vsort/librewolf-profile"

if ! curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then
  (cd "$PROJECT_DIR" && VSORT_PORT=$PORT setsid node scripts/serve.mjs >/tmp/vsort-server.log 2>&1 &)
  for _ in $(seq 1 20); do
    curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break
    sleep 0.1
  done
fi

mkdir -p "$PROFILE_DIR"

# LibreWolf's shipped defaults (librewolf.cfg) sanitize cookies/site storage on
# every shutdown unless a profile opts out -- which was silently wiping this
# profile's localStorage (the board registry + delete tombstones) on every
# close, making every deleted whiteboard look brand-new again on next launch.
if [ ! -f "$PROFILE_DIR/user.js" ]; then
  echo 'user_pref("privacy.clearOnShutdown_v2.cookiesAndStorage", false);' > "$PROFILE_DIR/user.js"
fi

exec librewolf --no-remote --profile "$PROFILE_DIR" --kiosk "http://127.0.0.1:$PORT/"
