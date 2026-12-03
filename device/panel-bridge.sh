#!/system/bin/sh
# /data/adb/ha/panel-bridge.sh — root bridge between HA (chroot) and Android.
# Started by /data/adb/service.d/panel-bridge.sh (Magisk). Source: ~/Projects/android-home-panel/device/panel-bridge.sh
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
# 3) Battery (Phase 4d). Every $POLL s `dumpsys battery` (native, ~25 ms; it also reflects
#    `dumpsys battery set/unplug` simulations) is parsed into $BATT (JSON, read by HA's
#    command_line sensor.panel_battery). The file is rewritten at once when plug/status/level/
#    protection change and at least every $BATT_EVERY s (heartbeat: HA marks the entities
#    unavailable when `ts` is older than 150 s). On a change HA is poked via a local-only
#    webhook so the panel reacts within ~1-5 s instead of waiting for its 30 s scan.
#    Real plug/unplug is caught within 1 s: every second the ac/usb `online` sysfs nodes are
#    read with shell builtins, and a change triggers an immediate battery read.
#
# Cheap polling: the loop ticks every second but only reads two sysfs nodes and $REQ then (builtins);
# a changed backlight request is applied within ~1 s.
# Every $POLL s the small request files are read (builtins) and `dumpsys battery` runs once.
# `settings` (a JVM) runs only on change and every $REASSERT s; the watchdog runs two
# `dumpsys` (native, ~20 ms) every $WD_EVERY s.
# Stop:    touch /data/adb/ha/panel-bridge.disable   (loop exits within 1 s)
# Status:  tail /data/adb/ha/panel-bridge.log ; cat /data/adb/ha/panel-bridge.state ; cat $BATT

REQ=/data/debian/home/homeassistant/.panel/backlight
KREQ=/data/debian/home/homeassistant/.panel/kiosk
BATT=/data/debian/home/homeassistant/.panel/battery.json
HOOK=http://127.0.0.1:8123/api/webhook/panel-battery-changed   # local_only HA webhook (no token)
PS=/sys/class/power_supply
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
BATT_EVERY=30         # battery.json heartbeat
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

# Battery: one awk pass over the top section of `dumpsys battery`. Prints two lines:
#   1) a change signature (plug, status, level, protection; not temperature/voltage)
#   2) the JSON document for HA
battery_read() {
  dumpsys battery 2>/dev/null | awk -F': ' -v ts="$(date +%s)" '
    /^\[/ { exit }
    { k = $1; sub(/^ +/, "", k); v = $2; gsub(/[^0-9A-Za-z.-]/, "", v) }
    k == "AC powered" && !("ac" in f)        { f["ac"] = v }
    k == "USB powered" && !("usb" in f)      { f["usb"] = v }
    k == "Wireless powered" && !("wl" in f)  { f["wl"] = v }
    k == "Dock powered" && !("dock" in f)    { f["dock"] = v }
    k == "status" && !("st" in f)            { f["st"] = v + 0 }
    k == "health" && !("he" in f)            { f["he"] = v + 0 }
    k == "level" && !("lv" in f)             { f["lv"] = v + 0 }
    k == "scale" && !("sc" in f)             { f["sc"] = v + 0 }
    k == "voltage" && !("mv" in f)           { f["mv"] = v + 0 }
    k == "temperature" && !("tp" in f)       { f["tp"] = v + 0 }
    k == "mProtectBatteryMode" && !("pm" in f)   { f["pm"] = v + 0 }
    k == "mProtectionThreshold" && !("pt" in f)  { f["pt"] = v + 0 }
    END {
      if (!("lv" in f)) exit 1
      sc = f["sc"] > 0 ? f["sc"] : 100
      lvl = int(f["lv"] * 100 / sc + 0.5)
      plug = f["ac"] == "true" ? "ac" : f["usb"] == "true" ? "usb" : f["wl"] == "true" ? "wireless" : f["dock"] == "true" ? "dock" : "none"
      split("unknown unknown charging discharging not_charging full", S, " ")
      st = (f["st"] >= 1 && f["st"] <= 5) ? S[f["st"] + 1] : "unknown"
      split("unknown unknown good overheat dead over_voltage failure cold", H, " ")
      he = (f["he"] >= 1 && f["he"] <= 7) ? H[f["he"] + 1] : "unknown"
      pm = f["pm"] == 1 ? "true" : "false"
      pt = f["pt"] > 0 ? f["pt"] : 100
      hold = (pm == "true" && plug != "none" && st != "charging" && lvl >= pt - 1) ? "true" : "false"
      print plug "," st "," lvl "," pm
      printf "{\"level\":%d,\"status\":\"%s\",\"plugged\":\"%s\",\"charging\":%s,\"temperature\":%.1f,\"voltage\":%d,\"health\":\"%s\",\"protect\":%s,\"protect_threshold\":%d,\"protect_holding\":%s,\"ts\":%d}\n", \
        lvl, st, plug, (st == "charging" ? "true" : "false"), f["tp"] / 10, f["mv"], he, pm, pt, hold, ts
    }'
}

battery() {  # $1 = reason; writes $BATT when something changed or the heartbeat is due
  out=$(battery_read) || { [ -z "$b_err" ] && log "battery: dumpsys battery unreadable"; b_err=1; return; }
  b_err=""
  sig=${out%%
*}; json=${out#*
}
  if [ "$sig" != "$b_sig" ] || [ "$b_since" -ge "$BATT_EVERY" ]; then
    [ -d "${BATT%/*}" ] || { mkdir -p "${BATT%/*}" && chown 8123:8123 "${BATT%/*}"; }
    if printf '%s\n' "$json" > "$BATT.tmp" && chmod 644 "$BATT.tmp" && mv -f "$BATT.tmp" "$BATT"; then
      b_since=0
      if [ "$sig" != "$b_sig" ]; then
        log "battery: $sig ($1)"
        b_sig=$sig
        curl -s -m 4 -o /dev/null -X POST "$HOOK" > /dev/null 2>&1 &
      fi
    else
      log "battery: cannot write $BATT"
    fi
  fi
}

log "started pid $$ (tick 1s, poll ${POLL}s, reassert ${REASSERT}s, watchdog ${WD_EVERY}s/idle ${IDLE_MS}ms, battery ${POLL}s/heartbeat ${BATT_EVERY}s)"
last=""
since=0
tick=$POLL         # first pass reads everything at once
b_sig=""
b_since=$BATT_EVERY
plug=""
wd_since=$((WD_EVERY - BOOT_GRACE))
wd_boot=1          # first watchdog check ignores the idle timer (boot fallback)
while [ ! -f "$DISABLE" ]; do
  # 1 s fast path: real plug/unplug (sysfs, builtins only)
  a=""; u=""
  [ -r "$PS/ac/online" ] && read -r a < "$PS/ac/online"
  [ -r "$PS/usb/online" ] && read -r u < "$PS/usb/online"
  if [ -n "$plug" ] && [ "$a$u" != "$plug" ] && [ "$tick" -lt "$POLL" ]; then
    plug="$a$u"; battery "sysfs plug change"
  fi
  plug="$a$u"
  # 1 s fast path: a new backlight request (Settings slider) is applied at once instead of on the next poll
  if [ "$tick" -lt "$POLL" ] && [ -f "$REQ" ]; then
    v1=""; read -r v1 < "$REQ"
    [ -n "$v1" ] && [ "$v1" != "$last" ] && [ "$v1" != "$bad" ] && tick=$POLL
  fi
  if [ "$tick" -lt "$POLL" ]; then
    sleep 1; tick=$((tick + 1)); since=$((since + 1)); wd_since=$((wd_since + 1)); b_since=$((b_since + 1))
    continue
  fi
  tick=0
  battery poll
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
  sleep 1; tick=$((tick + 1)); since=$((since + 1)); wd_since=$((wd_since + 1)); b_since=$((b_since + 1))
done
rm -f "$PIDF"
log "disabled by $DISABLE"
