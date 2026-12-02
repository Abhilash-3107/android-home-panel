#!/system/bin/sh
# Magisk boot script: /data/adb/service.d/volume-key.sh
# Starts the volume-key watcher (volume keys -> Spotify volume via HA) once Android has booted.
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
rm -f /data/adb/ha/volume-key.pid
setsid /data/adb/ha/volume-key.sh < /dev/null > /dev/null 2>&1 &
