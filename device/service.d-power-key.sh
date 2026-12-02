#!/system/bin/sh
# Magisk boot script: /data/adb/service.d/power-key.sh
# Starts the power-key watcher (single press = screensaver, double press = screen off) once Android has booted.
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
rm -f /data/adb/ha/power-key.pid
settings put global function_key_config_doublepress 0   # One UI's double-press camera would fight the double press
setsid /data/adb/ha/power-key.sh < /dev/null > /dev/null 2>&1 &
