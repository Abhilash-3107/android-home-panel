#!/system/bin/sh
# /data/adb/ha/power-key.sh — power (side) key watcher. Source: ~/Projects/android-home-panel/device/power-key.sh
# Started by /data/adb/service.d/power-key.sh (Magisk). Reads the raw key with getevent.
#
# Two modes, picked at start from the key map Android actually uses:
#
# REMAP (v4.8.1, Magisk module panel-powerkey, source device/magisk-panel-powerkey/): Generic_internal.kl maps
#   scan code 116 to F12 + WAKE, so Android never sleeps on the key by itself; this script does everything:
#     single press, screen on    POST webhook panel-power-key -> input_button.panel_screensaver -> idle face (no blink)
#     single press, screen off   Android wakes (WAKE flag); nothing else
#     double press               KEYCODE_SLEEP
#     hold > HOLD                `input keyevent --longpress KEYCODE_POWER` -> One UI power menu
#   If this script is not running, the key only wakes the screen. Forced restart (Power + Vol Down ~7 s) is
#   done by the PMIC and is unaffected.
#
# STOCK (module absent/disabled): Android handles the key; single press = Android sleeps (~0.5 s), we wake it
#   again + webhook (short black blink); double press = make sure it ends off; hold = ignored (native menu).
#
# Stop:    touch /data/adb/ha/power-key.disable, then press the key once (the loop exits on the next event)
# Status:  tail /data/adb/ha/power-key.log
# Undo:    see LOG.md Phase 11 / 11.1

DEV=/dev/input/event0          # qpnp_pon: KEY_POWER + KEY_VOLUMEDOWN
KL=/system/usr/keylayout/Generic_internal.kl
BL=/sys/class/backlight/panel0-backlight/brightness   # 0 = screen off
HOOK=http://127.0.0.1:8123/api/webhook/panel-power-key
LOG=/data/adb/ha/power-key.log
PIDF=/data/adb/ha/power-key.pid
DISABLE=/data/adb/ha/power-key.disable
HOLD=0.5     # s held without release = long press
GAP=0.45     # s after release in which a second press makes it a double press
MAXLOG=32768

log() {
  if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt "$MAXLOG" ]; then mv -f "$LOG" "$LOG.1"; fi
  echo "$(date '+%F %T') $*" >> "$LOG"
}

if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null && grep -q power-key "/proc/$(cat "$PIDF")/cmdline" 2>/dev/null; then
  echo "already running (pid $(cat "$PIDF"))"; exit 0
fi
echo $$ > "$PIDF"
trap 'rm -f "$PIDF"; log "stopped"; exit 0' TERM INT

# next KEY_POWER event -> $ev (DOWN/UP). $1 = timeout in s (empty = wait). Returns 1 on timeout or EOF.
next_key() {
  while :; do
    if [ -n "$1" ]; then read -t "$1" -r a b c || return 1; else read -r a b c || return 1; fi
    [ "$b" = KEY_POWER ] && { ev=$c; return 0; }
  done
}

blank() { local v; read -r v < "$BL"; [ "$v" = 0 ]; }
# double-forked so curl is not our child: its SIGCHLD would interrupt the `read -t` that times the double press
screensaver() { ( curl -s -m 4 -o /dev/null -X POST "$HOOK" < /dev/null > /dev/null 2>&1 & ) }

watch() {
  while next_key; do
    [ -f "$DISABLE" ] && return
    [ "$ev" = DOWN ] || continue
    was_off=""; blank && was_off=1
    if ! next_key $HOLD; then                              # long press
      if [ -n "$REMAP" ] && [ -z "$was_off" ]; then input keyevent --longpress KEYCODE_POWER; log "hold -> power menu"; fi
      next_key; continue
    fi
    # released: in REMAP mode show the face at once (a second press just turns it off)
    [ -n "$REMAP" ] && [ -z "$was_off" ] && screensaver
    if next_key $GAP && [ "$ev" = DOWN ]; then             # double press -> screen off
      next_key 2
      [ -z "$REMAP" ] && sleep 0.6
      blank || input keyevent KEYCODE_SLEEP
      log "double press -> off"
      continue
    fi
    [ -n "$was_off" ] && continue                          # it was a wake press
    if [ -n "$REMAP" ]; then log "single press -> screensaver"; continue; fi
    i=0; while [ $i -lt 20 ] && ! blank; do sleep 0.05; i=$((i + 1)); done   # STOCK: Android's sleep (~0.5 s)
    input keyevent KEYCODE_WAKEUP
    screensaver
    log "single press -> screensaver (stock, blink)"
  done
}

REMAP=""; grep -qE '^key 116 +F12' "$KL" && REMAP=1
log "started pid $$ (mode $([ -n "$REMAP" ] && echo remap || echo stock))"
while [ ! -f "$DISABLE" ]; do
  getevent -l "$DEV" | watch
  [ -f "$DISABLE" ] || { log "getevent ended, restarting in 5 s"; sleep 5; }
done
rm -f "$PIDF"
log "disabled by $DISABLE"
