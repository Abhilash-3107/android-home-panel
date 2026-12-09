#!/system/bin/sh
# Keeps Home Assistant Matter Hub (Alexa bridge for the AC and fan) running inside the chroot.
# Started at boot by /data/adb/service.d/hamh.sh. Lives at /data/adb/ha/hamh-supervise.sh.
# Stop permanently:  touch /data/adb/ha/hamh.disable  (then: pkill -f hamh/dist/backend/cli.js)
# Resume:            rm /data/adb/ha/hamh.disable && reboot   (or run this script again)
D=/data/adb/ha
LOG=$D/hamh-supervisor.log
OUT=$D/hamh.log
CHROOT=$D/ha-chroot.sh

log() { echo "$(date '+%F %T') $*" >> "$LOG"; }

if [ -f $D/hamh.pid ] && kill -0 "$(cat $D/hamh.pid)" 2>/dev/null; then
  echo "hamh supervisor already running (pid $(cat $D/hamh.pid))"; exit 0
fi
echo $$ > $D/hamh.pid

protect() {   # less precious than hass (-900), still shielded from the low-memory killer
  i=0
  while [ $i -lt 24 ]; do
    for p in $(pgrep -f "[h]amh/dist/backend/cli.js"); do echo -800 > /proc/$p/oom_score_adj 2>/dev/null; done
    sleep 5; i=$((i+1))
  done
}

run=0
while [ ! -f $D/hamh.disable ]; do
  [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 1048576 ] && mv "$LOG" "$LOG.1"
  [ -f "$OUT" ] && [ "$(wc -c < "$OUT")" -gt 2097152 ] && mv "$OUT" "$OUT.1"
  log "starting hamh (run $run)"
  protect &
  $CHROOT run /bin/bash /opt/hamh/run.sh >> "$OUT" 2>&1
  rc=$?
  log "hamh exited rc=$rc"
  run=$((run+1))
  sleep 15
done
log "disabled; supervisor exiting"
rm -f $D/hamh.pid
