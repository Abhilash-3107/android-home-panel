#!/system/bin/sh
# Magisk boot script: /data/adb/service.d/homeassistant.sh
# Waits for Android to finish booting, then starts the HA supervisor in the background.
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
sleep 15   # let Wi-Fi come up
rm -f /data/adb/ha/supervisor.pid
setsid /data/adb/ha/ha-supervise.sh < /dev/null > /dev/null 2>&1 &
