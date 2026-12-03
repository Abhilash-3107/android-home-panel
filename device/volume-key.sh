#!/system/bin/sh
# /data/adb/ha/volume-key.sh — volume keys -> Spotify volume (v4.10). Source: ~/Projects/android-home-panel/device/volume-key.sh
# Started by /data/adb/service.d/volume-key.sh (Magisk). Reads the raw keys with getevent.
#
# The Magisk module panel-powerkey (v2) maps scan 114/115 to F10/F11, so Android no longer changes the tablet's
# own volume or shows its popup. This script POSTs the local-only webhook panel-volume-key {"dir":"up"|"down"}
# per step; HA (packages/kiosk.yaml) does the maths and sets Spotify's volume, the panel shows the volume HUD.
#   press            one step
#   hold             one step, then a step every REP s after FIRST s, until released
# Works with the screen off too (the keys don't wake it).
#
#   Vol Down: qpnp_pon  /dev/input/event0 (shared with KEY_POWER, read separately by power-key.sh)
#   Vol Up:   gpio-keys /dev/input/event5
# The kernel does no auto-repeat on either (only DOWN/UP), so the hold repeat is timed here.
#
# Stop:    touch /data/adb/ha/volume-key.disable, then press each volume key once
# Status:  tail /data/adb/ha/volume-key.log
# Undo:    see LOG.md Phase 15

HOOK=http://127.0.0.1:8123/api/webhook/panel-volume-key
LOG=/data/adb/ha/volume-key.log
PIDF=/data/adb/ha/volume-key.pid
DISABLE=/data/adb/ha/volume-key.disable
FIRST=0.4    # s held before repeating
REP=0.18     # s between repeated steps
MAXLOG=32768

log() {
  if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt "$MAXLOG" ]; then mv -f "$LOG" "$LOG.1"; fi
  echo "$(date '+%F %T') $*" >> "$LOG"
}

if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null && grep -q volume-key "/proc/$(cat "$PIDF")/cmdline" 2>/dev/null; then
  echo "already running (pid $(cat "$PIDF"))"; exit 0
fi
echo $$ > "$PIDF"
trap 'rm -f "$PIDF"; log "stopped"; trap - TERM INT; kill 0; exit 0' TERM INT   # kill 0: both key loops and their getevent

# double-forked so curl is not our child: its SIGCHLD would cut short the `read -t` that times the hold
step() { ( curl -s -m 4 -o /dev/null -X POST -H 'Content-Type: application/json' -d "{\"dir\":\"$1\"}" "$HOOK" < /dev/null > /dev/null 2>&1 & ) }

# $1 device, $2 getevent key name, $3 up|down
watch_key() {
  while [ ! -f "$DISABLE" ]; do
    getevent -l "$1" | while read -r a b c; do
      [ "$b" = "$2" ] && [ "$c" = DOWN ] || continue
      [ -f "$DISABLE" ] && exit 0
      step "$3"; t=$FIRST; n=1
      while :; do                                     # until released: a step every REP s
        rel=""
        while read -t "$t" -r a b c; do [ "$b" = "$2" ] && [ "$c" = UP ] && { rel=1; break; }; done
        [ -n "$rel" ] && break
        step "$3"; t=$REP; n=$((n + 1))
        [ $n -ge 40 ] && break                        # 40 steps covers 0-100 %; a stuck key stops here
      done
      log "$3 x$n"
    done
    [ -f "$DISABLE" ] || { log "getevent $1 ended, restarting in 5 s"; sleep 5; }
  done
}

log "started pid $$"
watch_key /dev/input/event0 KEY_VOLUMEDOWN down &
watch_key /dev/input/event5 KEY_VOLUMEUP up &
wait
rm -f "$PIDF"
log "disabled by $DISABLE"
