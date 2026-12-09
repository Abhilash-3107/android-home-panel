#!/system/bin/sh
# Magisk boot script: /data/adb/service.d/hamh.sh
# Starts the Matter Hub supervisor (Alexa bridge) once Android has booted.
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
sleep 30   # after Wi-Fi and the HA supervisor
rm -f /data/adb/ha/hamh.pid
setsid /data/adb/ha/hamh-supervise.sh < /dev/null > /dev/null 2>&1 &
