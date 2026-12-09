#!/bin/bash
# Runs Home Assistant Matter Hub inside the chroot (installed at /opt/hamh/run.sh).
# Called as root by /data/adb/ha/hamh-supervise.sh; drops to the unprivileged user hamh.
# Bridges only the entities picked in its bridge config to Alexa over Matter, LAN only.
set -e
. /etc/hamh/token.env   # HAMH_HOME_ASSISTANT_ACCESS_TOKEN, root-only (chmod 600)

# wait for Home Assistant so the bridge does not start with no entities
for i in $(seq 1 60); do
  curl -fs -o /dev/null http://127.0.0.1:8123/manifest.json && break
  sleep 5
done

exec runuser -u hamh -- /usr/bin/env -i \
  HOME=/var/lib/hamh PATH=/opt/node/bin:/usr/bin:/bin TZ=Asia/Kolkata LANG=C.UTF-8 \
  NODE_OPTIONS=--max-old-space-size=256 \
  HAMH_HOME_ASSISTANT_URL=http://127.0.0.1:8123/ \
  HAMH_HOME_ASSISTANT_ACCESS_TOKEN="$HAMH_HOME_ASSISTANT_ACCESS_TOKEN" \
  HAMH_STORAGE_LOCATION=/var/lib/hamh/data \
  HAMH_HTTP_PORT=8482 \
  HAMH_MDNS_NETWORK_INTERFACE=wlan0 \
  HAMH_LOG_LEVEL=info \
  HAMH_DISABLE_LOG_COLORS=true \
  /usr/local/bin/bt-guard /opt/node/bin/node /opt/hamh/node_modules/@riddix/hamh/dist/backend/cli.js start
# bt-guard = seccomp filter: Bluetooth sockets panic this kernel (see device/bt-guard.c)
