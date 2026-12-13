#!/usr/bin/env bash
# Open the flap sound desk on the primary monitor. Does not move the
# fullscreen board and does not change xrandr configuration.
set -euo pipefail

URL="${FLAP_URL:-http://127.0.0.1:8787}"
URL="${URL%/}/sound.html"

if [[ -z "${DISPLAY:-}" ]]; then
  echo "DISPLAY is not set; this launcher needs the X11 session." >&2
  exit 1
fi
if ! command -v google-chrome >/dev/null; then
  echo "google-chrome not found" >&2
  exit 1
fi

GEOM=$(xrandr --query | awk '/ connected primary / {
  for (i = 1; i <= NF; i++) if ($i ~ /^[0-9]+x[0-9]+[+-]/) { print $i; exit }
}')
if [[ ! "${GEOM}" =~ ^([0-9]+)x([0-9]+)([+-][0-9]+)([+-][0-9]+)$ ]]; then
  echo "could not parse the primary monitor geometry: ${GEOM:-missing}" >&2
  exit 1
fi
PW="${BASH_REMATCH[1]}"
PH="${BASH_REMATCH[2]}"
PX="${BASH_REMATCH[3]#+}"
PY="${BASH_REMATCH[4]#+}"
W=1100
H=720
if (( W > PW - 40 )); then W=$((PW - 40)); fi
if (( H > PH - 40 )); then H=$((PH - 40)); fi
X=$((PX + (PW - W) / 2))
Y=$((PY + (PH - H) / 2))

if ! curl -sf -o /dev/null "${URL%/sound.html}/api/sound"; then
  echo "board server is not up (start it with npm start)" >&2
  exit 1
fi

PROFILE="${TMPDIR:-/tmp}/flap-sound-chrome"
mkdir -p "${PROFILE}"
if pgrep -f 'user-data-dir=.*/flap-sound-chrome' >/dev/null; then
  pkill -f 'user-data-dir=.*/flap-sound-chrome' || true
  sleep 0.3
fi

google-chrome \
  --user-data-dir="${PROFILE}" \
  --class=flap-sound \
  --ozone-platform=x11 \
  --no-first-run \
  --no-default-browser-check \
  --disable-session-crashed-bubble \
  --hide-crash-restore-bubble \
  --noerrdialogs \
  --disable-features=Translate,InfiniteSessionRestore \
  --force-device-scale-factor=1 \
  --autoplay-policy=no-user-gesture-required \
  --app="${URL}" \
  --window-position="${X},${Y}" \
  --window-size="${W},${H}" \
  >/dev/null 2>&1 &

echo "flap sound desk on primary at ${W}x${H}+${X}+${Y}"
