#!/usr/bin/env bash
# Put the flap board fullscreen on the LG TV (HDMI-0) and leave the
# Samsung primary monitor alone. Does not change xrandr configuration.
set -euo pipefail

URL="${FLAP_URL:-http://127.0.0.1:8787}"
URL="${URL%/}"

if [[ -z "${DISPLAY:-}" ]]; then
  echo "DISPLAY is not set; this launcher needs the X11 session." >&2
  exit 1
fi
if ! command -v google-chrome >/dev/null; then
  echo "google-chrome not found" >&2
  exit 1
fi
if ! command -v xdotool >/dev/null; then
  echo "xdotool not found" >&2
  exit 1
fi

GEOM=$(xrandr --query | awk '/^HDMI-0 connected/ {
  for (i = 1; i <= NF; i++) if ($i ~ /^[0-9]+x[0-9]+[+-]/) { print $i; exit }
}')
if [[ -z "${GEOM}" ]]; then
  echo "HDMI-0 is not connected; the LG TV is not available." >&2
  exit 1
fi
if [[ ! "${GEOM}" =~ ^([0-9]+)x([0-9]+)([+-][0-9]+)([+-][0-9]+)$ ]]; then
  echo "could not parse HDMI-0 geometry: ${GEOM}" >&2
  exit 1
fi
W="${BASH_REMATCH[1]}"
H="${BASH_REMATCH[2]}"
X="${BASH_REMATCH[3]#+}"
Y="${BASH_REMATCH[4]#+}"
LG_INDEX=$(xrandr --listmonitors | awk '$NF == "HDMI-0" { gsub(":", "", $1); print $1; exit }')

for _ in $(seq 1 50); do
  if curl -sf -o /dev/null "${URL}/api/board"; then
    break
  fi
  sleep 0.1
done
if ! curl -sf -o /dev/null "${URL}/api/board"; then
  echo "board server is not up at ${URL} (start it with npm start)" >&2
  exit 1
fi

# A fresh profile avoids Chrome restoring a second window from the last run.
# Override with FLAP_CHROME_PROFILE if you want a persistent one.
TEMP_PROFILE=""
if [[ -n "${FLAP_CHROME_PROFILE:-}" ]]; then
  PROFILE="${FLAP_CHROME_PROFILE}"
  mkdir -p "${PROFILE}"
else
  PROFILE=$(mktemp -d "${TMPDIR:-/tmp}/flap-display-chrome.XXXXXX")
  TEMP_PROFILE="${PROFILE}"
fi

google-chrome \
  --user-data-dir="${PROFILE}" \
  --class=flap-display \
  --ozone-platform=x11 \
  --no-first-run \
  --no-default-browser-check \
  --disable-session-crashed-bubble \
  --hide-crash-restore-bubble \
  --noerrdialogs \
  --disable-features=Translate,InfiniteSessionRestore \
  --force-device-scale-factor=1 \
  --autoplay-policy=no-user-gesture-required \
  --app="${URL}/" \
  --window-position="${X},${Y}" \
  --window-size="${W},${H}" \
  >/dev/null 2>&1 &
LAUNCH_PID=$!

cleanup() {
  if [[ -n "${WINDOW_PID:-}" && -r "/proc/${WINDOW_PID}/cmdline" ]]; then
    if tr '\0' ' ' < "/proc/${WINDOW_PID}/cmdline" | grep -q -F -- "--user-data-dir=${PROFILE}"; then
      kill "${WINDOW_PID}" 2>/dev/null || true
    fi
  fi
  kill "${LAUNCH_PID}" 2>/dev/null || true
  if [[ -n "${TEMP_PROFILE}" ]]; then
    rm -rf "${TEMP_PROFILE}" || true
  fi
}
trap cleanup EXIT INT TERM

# Visible client windows only. Chrome also creates an unmapped InputOnly
# window with this class, and Mutter's frame reuses the title but not the class.
board_windows() {
  BOARD_IDS=()
  local id name
  while read -r id; do
    [[ -z "${id}" ]] && continue
    name=$(xdotool getwindowname "${id}" 2>/dev/null || true)
    if [[ "${name}" == "Flap board" ]]; then
      BOARD_IDS+=("${id}")
    fi
  done < <(xdotool search --onlyvisible --class "flap-display" 2>/dev/null || true)
}

place_on_lg() {
  local wid="$1"
  python3 - "${wid}" "0" "${LG_INDEX}" <<'PY'
import sys
from Xlib import X, display
from Xlib.protocol import event

wid = int(sys.argv[1])
d = display.Display()
root = d.screen().root
win = d.create_resource_object("window", wid)

def atom(name):
    return d.intern_atom(name)

ev = event.ClientMessage(
    window=win,
    client_type=atom("_NET_WM_STATE"),
    data=(32, [
        0,
        atom("_NET_WM_STATE_MAXIMIZED_HORZ"),
        atom("_NET_WM_STATE_MAXIMIZED_VERT"),
        1,
        0,
    ]),
)
root.send_event(ev, event_mask=X.SubstructureRedirectMask | X.SubstructureNotifyMask)
d.flush()
PY
  xdotool windowmove "${wid}" "${X}" "${Y}"
  xdotool windowsize "${wid}" "${W}" "${H}"
  sleep 0.15
  python3 - "${wid}" "${LG_INDEX}" <<'PY'
import sys
from Xlib import X, Xatom, display
from Xlib.protocol import event

wid = int(sys.argv[1])
monitor = sys.argv[2]
d = display.Display()
root = d.screen().root
win = d.create_resource_object("window", wid)

def atom(name):
    return d.intern_atom(name)

if monitor != "":
    index = int(monitor)
    win.change_property(
        atom("_NET_WM_FULLSCREEN_MONITORS"),
        Xatom.CARDINAL,
        32,
        [index, index, index, index],
    )
ev = event.ClientMessage(
    window=win,
    client_type=atom("_NET_WM_STATE"),
    data=(32, [1, atom("_NET_WM_STATE_FULLSCREEN"), 0, 1, 0]),
)
root.send_event(ev, event_mask=X.SubstructureRedirectMask | X.SubstructureNotifyMask)
d.flush()
PY
}

# Wait until Chrome has finished opening windows, then keep one of them.
WID=""
for _ in $(seq 1 40); do
  board_windows
  if [[ ${#BOARD_IDS[@]} -ge 1 ]]; then
    sleep 0.8
    board_windows
    if [[ ${#BOARD_IDS[@]} -gt 1 ]]; then
      last="${BOARD_IDS[-1]}"
      for id in "${BOARD_IDS[@]}"; do
        if [[ "${id}" != "${last}" ]]; then
          xdotool windowclose "${id}" >/dev/null 2>&1 || true
        fi
      done
      sleep 0.3
      board_windows
    fi
    if [[ ${#BOARD_IDS[@]} -ge 1 ]]; then
      WID="${BOARD_IDS[-1]}"
      break
    fi
  fi
  if ! kill -0 "${LAUNCH_PID}" 2>/dev/null; then
    echo "chrome exited before the flap window appeared" >&2
    exit 1
  fi
  sleep 0.15
done
if [[ -z "${WID}" ]]; then
  echo "could not find the flap-display window" >&2
  exit 1
fi

WINDOW_PID=$(xdotool getwindowpid "${WID}")
place_on_lg "${WID}"
sleep 0.4

# Chrome sometimes replaces the first window after startup. Follow it.
board_windows
if [[ ${#BOARD_IDS[@]} -gt 1 ]]; then
  last="${BOARD_IDS[-1]}"
  for id in "${BOARD_IDS[@]}"; do
    if [[ "${id}" != "${last}" ]]; then
      xdotool windowclose "${id}" >/dev/null 2>&1 || true
    fi
  done
  sleep 0.3
  board_windows
fi
if [[ ${#BOARD_IDS[@]} -ge 1 ]]; then
  WID="${BOARD_IDS[-1]}"
  WINDOW_PID=$(xdotool getwindowpid "${WID}")
  place_on_lg "${WID}"
  sleep 0.4
fi

read -r GOT_W GOT_H GOT_X GOT_Y < <(xwininfo -id "${WID}" | awk '
  /Absolute upper-left X:/ { x = $NF }
  /Absolute upper-left Y:/ { y = $NF }
  /Width:/ { w = $NF }
  /Height:/ { h = $NF }
  END { print w, h, x, y }
')
board_windows
if [[ ${#BOARD_IDS[@]} -ne 1 || "${GOT_W}" != "${W}" || "${GOT_H}" != "${H}" || "${GOT_X}" != "${X}" || "${GOT_Y}" != "${Y}" ]]; then
  echo "window landed at ${GOT_W}x${GOT_H}+${GOT_X}+${GOT_Y} (${#BOARD_IDS[@]} window(s)), expected ${W}x${H}+${X}+${Y}" >&2
  exit 1
fi

echo "flap board on HDMI-0 ${GEOM} (window ${WID})"
while kill -0 "${WINDOW_PID}" 2>/dev/null; do
  sleep 0.5
done
