#!/system/bin/sh
# /data/adb/ha/panel-events.sh — instant (inotify) HA -> Android events. Source: device/panel-events.sh
# Started by /data/adb/service.d/panel-events.sh (Magisk). Runs as root.
#
# HA's shell_command.panel_bridge_write drops one-line files into $DIR by rename. Toybox 0.8.11 reports the new
# name of a rename with "y" (its help text says "m"; "m" carries the old name, e.g. shade.tmp), so we watch y:
#   shade   "open" -> pull down the One UI notification shade (the panel's second swipe from the top edge).
#                     The status bar can't be reached by hand any more (see the overlay below), so this is the way in.
#   kiosk   "on"/"off" (HA: input_boolean.panel_kiosk_lock) -> also switches the no-edge-swipe overlay.
#
# No-edge-swipe overlay (Magisk module panel-noedgeswipe, device/magisk-panel-noedgeswipe): a framework overlay
# that sets system_gestures_start_threshold to -1 px, so no edge swipe ever reveals the status bar / taskbar
# over the immersive kiosk. It is ON while the kiosk lock is on and OFF for maintenance (kiosk lock off), or
# always OFF while /data/adb/ha/noedgeswipe.disable exists. Re-checked every 30 s (cheap: one cmd call on change).
# Stop: touch /data/adb/ha/panel-events.disable (exits within 30 s) or kill the pid in /data/adb/ha/panel-events.pid.
# The overlay keeps its last state either way.

DIR=/data/debian/home/homeassistant/.panel
OVL=com.panel.overlay.noedgeswipe
OFF=/data/adb/ha/noedgeswipe.disable
LOG=/data/adb/ha/panel-events.log
PIDF=/data/adb/ha/panel-events.pid
DISABLE=/data/adb/ha/panel-events.disable

log() { [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 32768 ] && mv -f "$LOG" "$LOG.1"; echo "$(date '+%F %T') $*" >> "$LOG"; }

overlay_sync() {  # want = on unless disabled or the kiosk lock is off
  k=""; [ -f "$DIR/kiosk" ] && read -r k < "$DIR/kiosk"
  want=on; { [ -f "$OFF" ] || [ "$k" = off ]; } && want=off
  case "$(cmd overlay list android 2>/dev/null | grep " $OVL\$")" in
    *"[x]"*) cur=on ;; *"[ ]"*) cur=off ;; *) return ;;   # module not installed: nothing to do
  esac
  [ "$cur" = "$want" ] && return
  if [ "$want" = on ]; then cmd overlay enable --user 0 "$OVL"; else cmd overlay disable --user 0 "$OVL"; fi
  log "overlay $want (kiosk=${k:-?}$([ -f "$OFF" ] && echo ", $OFF"))"
}

# inotifyd handler: $1 = events, $2 = watched dir, $3 = file name
if [ "$1" = event ]; then
  case "$4" in
    shade)
      v=""; read -r v < "$3/$4" 2>/dev/null; rm -f "$3/$4"
      [ "$v" = open ] && { cmd statusbar expand-notifications; log "shade opened"; } ;;
    kiosk) overlay_sync ;;
  esac
  exit 0
fi

if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null && grep -q panel-events "/proc/$(cat "$PIDF")/cmdline" 2>/dev/null; then
  echo "already running (pid $(cat "$PIDF"))"; exit 0
fi
echo $$ > "$PIDF"
SELF=$(readlink -f "$0")
printf '#!/system/bin/sh\nexec %s event "$@"\n' "$SELF" > /data/adb/ha/panel-events.hook; chmod 700 /data/adb/ha/panel-events.hook
trap 'kill $IN 2>/dev/null; rm -f "$PIDF"; log stopped; exit 0' TERM INT
log "started pid $$"
IN=""
while [ ! -f "$DISABLE" ]; do
  overlay_sync
  if [ -z "$IN" ] || ! kill -0 "$IN" 2>/dev/null; then
    [ -d "$DIR" ] && { inotifyd /data/adb/ha/panel-events.hook "$DIR:y" & IN=$!; }
  fi
  sleep 30 & wait $!   # interruptible: a TERM stops the watcher at once
done
kill $IN 2>/dev/null; rm -f "$PIDF"; log "disabled by $DISABLE"
