#!/system/bin/sh
# Magisk boot script: /data/adb/service.d/panel-events.sh
# Starts the instant HA -> Android event watcher (shade, edge-swipe overlay) once Android has booted.
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
rm -f /data/adb/ha/panel-events.pid
setsid /data/adb/ha/panel-events.sh < /dev/null > /dev/null 2>&1 &
