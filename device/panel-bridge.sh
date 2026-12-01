#!/system/bin/sh
# /data/adb/ha/panel-bridge.sh — root bridge between HA (chroot) and Android.
# Started by /data/adb/service.d/panel-bridge.sh (Magisk). Source: ~/Projects/tablet-panel/device/panel-bridge.sh
#
# 1) Backlight. Reads one line from $REQ (written by HA's shell_command.panel_bridge_write):
#      auto     -> settings put system screen_brightness_mode 1   (adaptive brightness)
#      1..100   -> screen_brightness_mode 0 + screen_brightness = pct of 255 (min 1)
#    Anything else is logged and ignored. Missing file = leave Android alone.
#
# 2) Kiosk watchdog (free replacement for Fully's PLUS kiosk mode). If the foreground app is
#    not Fully Kiosk and nobody has touched the screen for $IDLE_MS, Fully is brought back.
#    Also launches Fully once shortly after boot if its own "launch on boot" did not.
#    Paused when $KREQ contains "off" (HA: input_boolean.panel_kiosk_lock) or
#    /data/adb/ha/kiosk-watchdog.disable exists.
#
# Cheap polling: every $POLL s only the small files are read (shell builtins). `settings`
# (a JVM) runs only on change and every $REASSERT s; the watchdog runs two `dumpsys`
# (native, ~20 ms) every $WD_EVERY s.
# Stop:    touch /data/adb/ha/panel-bridge.disable   (loop exits within $POLL s)
# Status:  tail /data/adb/ha/panel-bridge.log ; cat /data/adb/ha/panel-bridge.state

REQ=/data/debian/home/homeassistant/.panel/backlight
KREQ=/data/debian/home/homeassistant/.panel/kiosk
LOG=/data/adb/ha/panel-bridge.log
STATE=/data/adb/ha/panel-bridge.state
PIDF=/data/adb/ha/panel-bridge.pid
DISABLE=/data/adb/ha/panel-bridge.disable
WD_DISABLE=/data/adb/ha/kiosk-watchdog.disable
KIOSK_PKG=de.ozerov.fully
KIOSK_ACT=de.ozerov.fully/.MainActivity
POLL=5
REASSERT=300
WD_EVERY=30
IDLE_MS=300000        # 5 min without touches before Fully is brought back
BOOT_GRACE=90         # s after bridge start before the first watchdog check
MAXLOG=65536

log() {
  if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt "$MAXLOG" ]; then
    mv -f "$LOG" "$LOG.1"
  fi
  echo "$(date '+%F %T') $*" >> "$LOG"
}

# single instance
if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null && \
   grep -q panel-bridge "/proc/$(cat "$PIDF")/cmdline" 2>/dev/null; then
  echo "already running (pid $(cat "$PIDF"))"; exit 0
fi
echo $$ > "$PIDF"
trap 'rm -f "$PIDF"; log "stopped"; exit 0' TERM INT

apply() {  # $1 = validated value
  case "$1" in
    auto)
      settings put system screen_brightness_mode 1 ;;
    *)
      n=$(( ($1 * 255 + 50) / 100 )); [ "$n" -lt 1 ] && n=1; [ "$n" -gt 255 ] && n=255
      settings put system screen_brightness_mode 0 && \
      settings put system screen_brightness "$n" ;;
  esac
}

watchdog() {
  [ -f "$WD_DISABLE" ] && return
  k=""; [ -f "$KREQ" ] && read -r k < "$KREQ"
  [ "$k" = "off" ] && return
  top=$(dumpsys activity activities | grep -m1 topResumedActivity)
  case "$top" in *" $KIOSK_PKG/"*) return ;; esac
  # idle time: "lastUserActivityTime=3189099 (7737 ms ago)"
  ago=$(dumpsys power | grep -m1 ' lastUserActivityTime=' | sed -n 's/.*(\([0-9]*\) ms ago).*/\1/p')
  [ -z "$ago" ] && ago=$IDLE_MS
  if [ -n "$wd_boot" ] || [ "$ago" -ge "$IDLE_MS" ]; then
    log "watchdog: foreground '${top##* u0 }' idle ${ago}ms -> starting Fully"
    am start -n "$KIOSK_ACT" > /dev/null 2>&1 || log "watchdog: am start failed"
  fi
}

log "started pid $$ (poll ${POLL}s, reassert ${REASSERT}s, watchdog ${WD_EVERY}s/idle ${IDLE_MS}ms)"
last=""
since=0
wd_since=$((WD_EVERY - BOOT_GRACE))
wd_boot=1          # first watchdog check ignores the idle timer (boot fallback)
while [ ! -f "$DISABLE" ]; do
  val=""
  [ -f "$REQ" ] && read -r val < "$REQ"
  case "$val" in
    auto) ;;
    [0-9]|[0-9][0-9]|100) [ "$val" -lt 1 ] && val=1 ;;
    "") ;;  # no request yet: leave Android alone
    *) [ "$val" != "$bad" ] && log "ignoring invalid value '$val'"; bad=$val; val="" ;;
  esac
  if [ -n "$val" ]; then
    if [ "$val" != "$last" ] || [ "$since" -ge "$REASSERT" ]; then
      if apply "$val"; then
        [ "$val" != "$last" ] && log "applied '$val' (mode=$(settings get system screen_brightness_mode) level=$(settings get system screen_brightness))"
        last=$val; failed=""; echo "$val $(date '+%F %T')" > "$STATE"
      else
        [ "$val" != "$failed" ] && log "apply '$val' failed (retrying every ${POLL}s)"
        failed=$val
      fi
      since=0
    fi
  fi
  if [ "$wd_since" -ge "$WD_EVERY" ]; then
    watchdog; wd_boot=""; wd_since=0
  fi
  sleep "$POLL"
  since=$((since + POLL))
  wd_since=$((wd_since + POLL))
done
rm -f "$PIDF"
log "disabled by $DISABLE"
