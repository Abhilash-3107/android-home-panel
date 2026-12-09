# android-home-panel

A wall-mounted smart-home panel built from a Samsung Galaxy Tab A9+. The tablet runs
**Home Assistant Core on the tablet itself** (in a Debian chroot) and shows a custom
dashboard designed after Apple's Human Interface Guidelines: one calm page you read at a
glance, with details one tap deeper and spring animations throughout.

No server, no hub, no cloud dashboard: the tablet is the whole system.

## Demo

| | |
|---|---|
| **Idle face.** Most of the day the panel rests as a calm clock over slow colour fields, with music controls. Tap anywhere to wake it to the dashboard. | <img src="docs/media/home_panel_idle.gif" width="480" alt="Idle face"> |
| **Now Playing.** The Spotify card flips to full controls and a swipeable library (Up Next, Recent, Playlists). | <img src="docs/media/home_panel_now_playing.gif" width="480" alt="Now Playing flip and library"> |
| **Lamp controls.** Long-press any lamp for a big brightness pill, white temperature and a colour wheel. | <img src="docs/media/home_panel_lamp_controls.gif" width="480" alt="Lamp controls"> |
| **Lights & scenes.** Lamp tiles are sliders: drag to dim, tap to toggle. Scenes live one level deeper and light up when the room matches them. | <img src="docs/media/home_panel_lights_scenes.gif" width="480" alt="Lights and scenes"> |
| **Weather.** Tap the widget and it flips to an hourly strip, a 6-day forecast and air quality. Tap the header to flip it back. | <img src="docs/media/home_panel_weather.gif" width="480" alt="Weather flip"> |

The GIFs were recorded on the tablet itself (`adb shell screenrecord`), so they show the real
animations at the panel's own size.

## Features

**Main page**
- Date and a large clock (digits roll on the minute) sitting directly on the wallpaper.
- Weather widget: temperature, condition, AQI, and today plus the next two days with
  Apple Weather-style range bars and a "now" dot. Flips to an hourly + multi-day view.
- Now Playing (Spotify): artwork, title, transport, with the card tinted from the album art.
  With nothing playing it shows the last track and a one-tap **Resume on _device_**.
- Lamp tiles that are whole-tile brightness sliders (tap = on/off, drag = dim, hold = controls).

**One level deeper**
- **Lights sheet** (tap "Lights ›"): scenes (Relax, Focus, Night, Music, All Off) and every lamp.
  A scene highlights when the lights actually match it. **Music** tints the lamp to the album art.
- **Lamp detail:** brightness pill, White | Colour, kelvin slider with named presets, hue/saturation
  wheel and favourite colours.
- **Now Playing back:** like, sleep timer, seek, shuffle / repeat, volume, Play On (Spotify Connect
  device picker), and the library with Add to Up Next.
- **Swipe down from the top edge:** Settings (appearance, brightness, idle delay, Dim at Night, Show
  Idle Screen Now) follows the finger down, like Control Center. Swipe again for Android's notification
  shade. Android's own status bar and taskbar never appear over the panel.

**Ambient**
- Idle face after 1/2/5 min, with a play/pause badge that works without waking the panel.
- From 23:00 to 06:00 the idle face turns into a StandBy-style deep-red night face, and the backlight
  dims on a schedule.
- Burn-in care: a discrete ±3 px pixel shift every 3 min, a slowly drifting idle face, and the
  badge hides 10 min after you pause.
- Light / dark appearance follows the sun.

**Hardware keys** (remapped with a small Magisk module)
- Power: one press = idle face, double press = screen off, hold = power menu.
- Volume up / down control Spotify's volume, with an on-screen HUD.

**Battery**
- Battery glyph only while unplugged, low-battery alerts at 20 / 10 / 5 %, a Dynamic Island-style
  capsule on plug-in, and a Low Power mode that cuts backlight and animation.
- Android's "Protect battery" keeps the always-plugged tablet at an 80 % cap.

## How it works

```
Galaxy Tab A9+ (rooted with Magisk)
├── Debian 13 chroot ── Home Assistant Core (Python venv)
│     ├── integrations: WiZ (2 bulbs), Spotify, Met.no weather, AQI
│     ├── custom_components/panel_spotify   (Spotify extras: queue, like, sleep timer)
│     └── www/panel/panel.js                (all custom cards, one file, no build step)
├── Fully Kiosk Browser (free) ── auto-logs in as a non-admin "Panel" user via localhost
└── root services (Magisk service.d)
      ├── panel-bridge.sh   backlight, kiosk watchdog, battery → HA
      ├── panel-events.sh   instant HA → Android events (notification shade, edge-swipe overlay)
      ├── power-key.sh      power key actions
      └── volume-key.sh     volume keys → Spotify
Magisk modules: panel-powerkey (key remap), panel-noedgeswipe (framework overlay: no system bars on edge swipes)
```

- **Home Assistant runs on the tablet.** HA Core lives in a Debian arm64 chroot started at boot
  by a Magisk hook, with a supervisor loop that restarts it.
- **The UI is one hand-written file**, `ha-config/www/panel/panel.js`: custom Lovelace cards for
  the hero/clock, weather, Now Playing, lights and the ambient idle face, plus a sheet system,
  springs compiled to CSS `linear()` curves, and a shared slider. Inter is served locally; the
  only remote images are Spotify library covers.
- **The kiosk is free Fully Kiosk.** The paid "kiosk mode" is replaced by a root watchdog that
  brings Fully back after 5 minutes if something else is in front.
- **HA talks to Android through files.** A whitelisted `shell_command` writes one-line requests
  (backlight level, kiosk lock) that the root bridge applies.

The design rules (and the HIG pages they come from) are in [`DESIGN.md`](DESIGN.md), with a
per-page audit in [`docs/HIG-AUDIT.md`](docs/HIG-AUDIT.md).

## Repo layout

| Path | What |
|---|---|
| `ha-config/` | Home Assistant config: `configuration.yaml`, `packages/`, `dashboards/panel.yaml`, `themes/`, `custom_components/panel_spotify`, `www/panel/panel.js` |
| `device/` | Scripts installed on the tablet: chroot helper, HA supervisor, Bluetooth guard, root bridge, key handlers, Fully prefs, the `panel-powerkey` Magisk module, the Matter Hub (Alexa bridge, see `docs/ALEXA.md`) |
| `tools/` | Mac-side helpers: `adb-target`, `panel-ip`, `ha` (REST), `chroot-py`, `deploy-config` |
| `debloat/` | Package removal list, results and `restore.sh` |
| `docs/` | HIG audit, research notes, demo GIFs |
| `screens/` | Screenshots from every phase |
| `DESIGN.md` | Design rules for the panel |
| `LOG.md` | Full build log, every change with how to undo it |
| `ODIN-STEPS.md` | Flashing steps for the Magisk-patched firmware |

## Working on it

Device identifiers (the tablet's Wi-Fi MAC, USB serial, reserved IP and LAN subnet) live in a
gitignored `.panel.env` at the repo root that `tools/panel-ip` and `tools/adb-target` read:

```sh
PANEL_MAC=aa:bb:cc:dd:ee:ff
PANEL_RESERVED_IP=192.168.1.50
PANEL_USB_SERIAL=XXXXXXXXXXX
PANEL_SUBNET=192.168.1
```

```sh
export ANDROID_SERIAL=$(tools/adb-target)   # USB if attached, else wireless adb (finds the IP by MAC)
tools/deploy-config restart                 # validate config, back it up on the tablet, deploy, relaunch the kiosk
tools/ha GET /api/states                    # HA REST (token in .ha_token, gitignored)
```

When you change `panel.js`, bump `PANEL_VERSION` and the `?v=` in `configuration.yaml` so the
kiosk loads the new file. Append `?disable_km` to the dashboard URL to get HA's header and
sidebar back.

## Caveats

- **Rooting trips Knox permanently** and drops Widevine to L3 (streaming apps play in SD).
  Bootloader unlock wipes the device. See `LOG.md` Phase 1 and `ODIN-STEPS.md`.
- **No Bluetooth.** HA's Bluetooth stack crashes this kernel, so a seccomp guard (`device/bt-guard.c`)
  blocks Bluetooth sockets for HA. Everything here is Wi-Fi.
- **Never install Samsung OTA updates.** The updater is disabled; an update would remove root.
- Spotify's Development Mode API is limited (no browse, no radio, search capped at 10), and HA's
  Spotify integration needs the `user-library-modify` scope added for Like to work.
- Built for one specific tablet (SM-X210, 1280×800 CSS px landscape) and one home. Entity IDs,
  scenes and the location in `ha-config/` are mine; change them for yours.

## Credits

- [Home Assistant](https://www.home-assistant.io/), [Magisk](https://github.com/topjohnwu/Magisk),
  [Fully Kiosk Browser](https://www.fully-kiosk.com/)
- Lovelace add-ons: layout-card, card-mod, kiosk-mode, Mushroom
- [Inter](https://rsms.me/inter/) typeface (SIL Open Font License, `ha-config/www/panel/LICENSE-Inter.txt`)
- Design guidance: Apple Human Interface Guidelines, WWDC23 *Animate with springs*

## Licence

[MIT](LICENSE). The bundled Inter font keeps its own SIL Open Font License
(`ha-config/www/panel/LICENSE-Inter.txt`).
