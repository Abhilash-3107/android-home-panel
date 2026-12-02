#!/system/bin/sh
# /data/adb/ha/power-key.sh — power (side) key watcher. Source: ~/Projects/tablet-panel/device/power-key.sh
# Started by /data/adb/service.d/power-key.sh (Magisk). Only READS the key (getevent); Android's own
# handling of the key is untouched, nothing in /system is changed.
#
#   single press, screen on   Android turns the screen off (~0.5 s); we wake it again and POST the
#                             local-only webhook panel-power-key -> HA presses input_button.panel_screensaver
#                             -> the panel shows the idle face. Result: a short black blink, then the face.
#   single press, screen off  normal wake, nothing else.
#   double press              screen off (if Android's second press woke it again, we put it back to sleep).
#   long press (> HOLD)       ignored: One UI's power menu as usual.
# Samsung's own double-press action (camera) is switched off for this: function_key_config_doublepress=0.
#
# Stop:    touch /data/adb/ha/power-key.disable, then press the key once (the loop exits on the next event)
# Status:  tail /data/adb/ha/power-key.log
# Undo:    touch the disable file; rm /data/adb/service.d/power-key.sh /data/adb/ha/power-key.*;
#          settings put global function_key_config_doublepress 1

DEV=/dev/input/event0          # qpnp_pon: KEY_POWER + KEY_VOLUMEDOWN
BL=/sys/class/backlight/panel0-backlight/brightness   # 0 = screen off
HOOK=http://127.0.0.1:8123/api/webhook/panel-power-key
LOG=/data/adb/ha/power-key.log
PIDF=/data/adb/ha/power-key.pid
DISABLE=/data/adb/ha/power-key.disable
HOLD=0.6     # s held without release = long press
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

watch() {
  while next_key; do
    [ -f "$DISABLE" ] && return
    [ "$ev" = DOWN ] || continue
    was_off=""; blank && was_off=1
    if ! next_key $HOLD; then next_key; continue; fi      # long press: power menu, leave it alone
    if next_key $GAP && [ "$ev" = DOWN ]; then             # double press -> screen off
      next_key 2; sleep 0.6
      blank || input keyevent KEYCODE_SLEEP
      log "double press -> off"
      continue
    fi
    [ -n "$was_off" ] && continue                          # it was a wake press
    i=0; while [ $i -lt 20 ] && ! blank; do sleep 0.05; i=$((i + 1)); done   # Android's sleep (~0.5 s)
    input keyevent KEYCODE_WAKEUP
    curl -s -m 4 -o /dev/null -X POST "$HOOK" > /dev/null 2>&1 &
    log "single press -> screensaver"
  done
}

log "started pid $$"
while [ ! -f "$DISABLE" ]; do
  getevent -l "$DEV" | watch
  [ -f "$DISABLE" ] || { log "getevent ended, restarting in 5 s"; sleep 5; }
done
rm -f "$PIDF"
log "disabled by $DISABLE"
