#!/system/bin/sh
# Keeps Home Assistant running inside the Debian chroot.
# Started at boot by /data/adb/service.d/homeassistant.sh. Lives at /data/adb/ha/ha-supervise.sh.
# Stop permanently:  touch /data/adb/ha/disable  (then stop HA from its UI or kill it)
# Resume:            rm /data/adb/ha/disable && reboot   (or run this script again)
D=/data/adb/ha
LOG=$D/supervisor.log
CHROOT=$D/ha-chroot.sh
CFG=/home/homeassistant/.homeassistant

log() { echo "$(date '+%F %T') $*" >> "$LOG"; }

# one instance only
if [ -f $D/supervisor.pid ] && kill -0 "$(cat $D/supervisor.pid)" 2>/dev/null; then
  echo "supervisor already running (pid $(cat $D/supervisor.pid))"; exit 0
fi
echo $$ > $D/supervisor.pid

echo ha-panel > /sys/power/wake_lock 2>/dev/null   # keep CPU awake even if the screen sleeps
$CHROOT mount

protect() {   # shield hass from Android's low-memory killer once it has started
  i=0
  while [ $i -lt 24 ]; do
    for p in $(pgrep -f "[v]env/bin/hass"); do echo -900 > /proc/$p/oom_score_adj 2>/dev/null; done
    sleep 5; i=$((i+1))
  done
}

run=0
while [ ! -f $D/disable ]; do
  [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 1048576 ] && mv "$LOG" "$LOG.1"
  log "starting hass (run $run)"
  protect &
  $CHROOT run runuser -u homeassistant -- \
    /usr/bin/env HOME=/home/homeassistant TZ=Asia/Kolkata \
    /usr/local/bin/bt-guard /home/homeassistant/venv/bin/hass -c $CFG >/dev/null 2>&1
  # bt-guard = seccomp filter: Bluetooth sockets panic this kernel (see device/bt-guard.c)
  rc=$?
  log "hass exited rc=$rc"
  run=$((run+1))
  sleep 10
done
log "disabled; supervisor exiting"
rm -f $D/supervisor.pid
