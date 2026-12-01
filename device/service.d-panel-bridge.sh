#!/system/bin/sh
# Magisk boot script: /data/adb/service.d/panel-bridge.sh
# Starts the HA -> Android backlight bridge once Android has booted.
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
rm -f /data/adb/ha/panel-bridge.pid
setsid /data/adb/ha/panel-bridge.sh < /dev/null > /dev/null 2>&1 &
