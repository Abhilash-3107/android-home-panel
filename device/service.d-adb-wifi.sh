#!/system/bin/sh
# Magisk boot script: /data/adb/service.d/adb-wifi.sh
# Keeps adb listening on TCP 5555 (LAN only) so the Mac can manage the panel without the USB cable.
# Only RSA keys already authorised on the tablet (the owner's Mac) can connect.
# Disable: touch /data/adb/ha/adb-wifi.disable   (takes effect next boot; or run: setprop service.adb.tcp.port -1; stop adbd; start adbd)
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
[ -f /data/adb/ha/adb-wifi.disable ] && exit 0
if [ "$(getprop service.adb.tcp.port)" != "5555" ]; then
  setprop service.adb.tcp.port 5555
  stop adbd; sleep 1; start adbd
fi
