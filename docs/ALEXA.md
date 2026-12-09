# Alexa control of the bedroom AC and fan (local, Matter)

The Echo Dot controls the AC and fan through **Home Assistant Matter Hub** (the maintained RiDDiX fork, npm `@riddix/hamh`), running on the tablet next to Home Assistant.
The Echo talks to the tablet directly over the home Wi-Fi using Matter; no Nabu Casa, no Alexa skill, no port forwarding, no AWS.
Alexa still sends speech to Amazon (that is how Alexa works), but the device control itself is local.

```
"Alexa, set Bedroom AC to 24"
Echo Dot --Matter (UDP 5540, LAN)--> Matter Hub (tablet) --WebSocket--> Home Assistant --> ESPHome IR blaster --IR--> AC
```

## What Alexa sees

| HA entity | Matter device | Alexa name |
|---|---|---|
| `climate.ir_blaster_air_conditioner` | Room Air Conditioner (0x0072): on/off, thermostat, fan control | Bedroom AC |
| `fan.ir_blaster_fan` | Fan (0x002B): on/off, speed % | Bedroom Fan |

Nothing else from Home Assistant is exposed; the bridge filter lists exactly these two entity ids.
The fan has 5 speeds at 20 % steps, so "set Bedroom Fan to 60 percent" is speed 3.

## Layout on the tablet

| What | Where |
|---|---|
| Node.js 24 LTS (official arm64 build, sha256 checked) | `/data/debian/opt/node` |
| Matter Hub, pinned by `device/hamh/package.json` + lockfile | `/data/debian/opt/hamh` |
| Launcher (waits for HA, drops to user `hamh`, runs under `bt-guard`) | `/data/debian/opt/hamh/run.sh` ← `device/hamh/run.sh` |
| HA token (long-lived, client name `matter-hub`), root-only 600 | `/data/debian/etc/hamh/token.env` (never in git) |
| Bridge state: pairing, fabrics, bridge config, names | `/data/debian/var/lib/hamh/data` |
| Supervisor (restart loop, oom −800, log rotation) | `/data/adb/ha/hamh-supervise.sh` ← `device/hamh-supervise.sh` |
| Boot hook | `/data/adb/service.d/hamh.sh` ← `device/service.d-hamh.sh` |
| Logs | `/data/adb/ha/hamh.log`, `/data/adb/ha/hamh-supervisor.log` |

Web UI and API: `http://127.0.0.1:8482` from the tablet only (no web login is set, so other devices get 403).
To look at it from the Mac: `adb forward tcp:8482 tcp:8482` and open `http://localhost:8482`.
It uses about 150 MB of RAM.

## Operate

- Stop: `touch /data/adb/ha/hamh.disable; pkill -f hamh/dist/backend/cli.js`.
- Resume: `rm /data/adb/ha/hamh.disable; setsid /data/adb/ha/hamh-supervise.sh </dev/null >/dev/null 2>&1 &`.
- Is it advertising? From the Mac: `dns-sd -B _matterc._udp` (before pairing) or `dns-sd -B _matter._tcp` (after).
- Bridge API (inside the chroot): `curl -s http://127.0.0.1:8482/api/matter/bridges`.

## Pair with Alexa

Alexa app → Devices → **+** → Add Device → Other → Matter → scan the bridge's QR code or type its manual code.
The codes come from `curl -s http://127.0.0.1:8482/api/matter/bridges` (`commissioning.qrPairingCode`, `manualPairingCode`), or from the web UI.
Then rename or group in the Alexa app if wanted.

## Rebuild from scratch

1. Node: download `node-v24.x-linux-arm64.tar.xz` and `SHASUMS256.txt` from nodejs.org inside the chroot, check, extract to `/opt/node`.
2. `useradd --system --home-dir /var/lib/hamh --create-home --shell /usr/sbin/nologin hamh`.
3. Copy `device/hamh/package.json` and `package-lock.json` to `/opt/hamh`, then `PATH=/opt/node/bin:$PATH npm ci --omit=dev`.
4. Create a long-lived HA token (`auth/long_lived_access_token`, client name `matter-hub`) and write `HAMH_HOME_ASSISTANT_ACCESS_TOKEN=…` to `/etc/hamh/token.env`, mode 600, root.
5. Install `run.sh`, the supervisor and the boot hook as in the table, start the supervisor.
6. `POST /api/matter/bridges` with name `Bedroom`, port 5540, country `IN`, feature flag `autoForceSync`, and a filter of two `pattern` matchers (the two entity ids); then `PUT /api/entity-mappings/<bridge>/<entity>` with `customName` for each.
7. Pair in the Alexa app.

## Notes

- Bluetooth sockets panic this kernel, so the bridge runs under `bt-guard` like hass; a bridge never needs BLE (pairing is over Wi-Fi).
- The AC and fan states are assumed (IR has no feedback), so Alexa shows what the panel last sent or what the IR receiver heard from the real remote.
- The AC has no room temperature sensor, so Alexa shows no current temperature.
- Verified 2026-12-10: control works while the panel shows its screen saver, and after a tablet reboot the bridge is back about 1.5 minutes after the reboot, with Alexa re-subscribing by itself (no re-pairing).
