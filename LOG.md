# Tablet Panel — Build Log

Device: Samsung Galaxy Tab A9+ Wi-Fi (SM-X210), adb serial `<usb-serial>`

---

## 2026-12-01 — Phase 0: Audit

### Tooling (Mac)
- adb 37.0.1 at `/opt/homebrew/bin/adb`, scrcpy at `/opt/homebrew/bin/scrcpy` (already installed)

### Device facts (read-only)
| Item | Value |
|---|---|
| Model / device | SM-X210 / gta9pwifi |
| Build (PDA / bootloader) | X210XXU6DYD9 / X210XXU6DYD9 |
| Android / One UI | 15 (SDK 35) / One UI 7.0 |
| Security patch | 2025-03-01 |
| CSC | XSG |
| Bootloader | locked (`ro.boot.flash.locked=1`), verified boot `green`, warranty bit `0` (Knox intact) |
| KnoxGuard | `knox.kg.state=Checking`, `ro.boot.kg=0x1` |
| OEM unlocking | **Not shown** in Developer options (checked visually + UI dump); `sys.oem_unlock_allowed=0` |
| RAM | 3.3 GB visible to the kernel (4 GB nominal), ~1.0 GB available at idle after boot |
| Storage | 48 GB userdata, 4.7 GB used / 43 GB free |
| Battery | health GOOD, BSOH 100%, ~1469 discharge-level units (~15 cycles), 100% on AC, 28 °C |
| Battery protection | One UI built-in "Protect battery" available, threshold 80% (currently off) |
| Display | 1200x1920 @ 240 dpi |
| Wi-Fi | 5 GHz, RSSI -44 dBm, IP 192.168.1.110 |
| Timezone | Asia/Calcutta, auto time on |

Screenshot: `screens/p0-devopts.png`

### Changes made
1. **Blocked Samsung OTA updates.** `ota_disable_automatic_update` was already `1`. Additionally disabled Samsung's FOTA client:
   ```
   adb shell pm disable-user --user 0 com.wssyncmldm      # Samsung Software update (FOTA)
   adb shell pm disable-user --user 0 com.sec.android.soagent
   ```
   **Undo:**
   ```
   adb shell pm enable com.wssyncmldm
   adb shell pm enable com.sec.android.soagent
   ```
   Note: "Software update" in Settings will not work while these are disabled.
   `com.google.android.gms/.update.SystemUpdateActivity` (Google Play system updates, the mainline modules) is untouched. It doesn't deliver Samsung firmware.

### Open issue
- OEM unlocking toggle absent → bootloader cannot be unlocked yet. See Phase 1 discussion.

---

## 2026-12-01 — Attempt to reveal OEM unlocking

1. Toggled Developer options off/on and restarted Settings → toggle still absent.
2. `settings put global stay_on_while_plugged_in 7` (screen stays on while charging; planned for Phase 2 anyway). **Undo:** `settings put global stay_on_while_plugged_in 0`
3. Date trick, partial:
   - Turned off automatic time and set the date to 2026-11-20.
   - Re-enabled `com.wssyncmldm`/`com.sec.android.soagent` temporarily.
   - In Settings → Software update, turned **"Auto download over Wi-Fi" OFF** (it was ON). This setting is kept. **Undo:** toggle it back on in the same screen.
   - Did **not** tap "Download and install". The step was blocked by the agent permission policy as too close to triggering an OTA.
4. Restored: updater packages disabled again, automatic time back on (date correct). KnoxGuard is still `Checking`, and OEM unlocking is still absent.

## 2026-12-02 — Date trick, second try (user tapped the button)
- Set the date to 2026-11-20, re-enabled the updater, and the user tapped "Download and install".
- **This immediately started downloading an OTA** (it did not just check): `X210XXS9DYJ5 / X210OJM9DYJ6`, One UI 7.0 / Android 15, Oct 2025 patch, 294 MB, bootloader rev 9 (no downgrade). The user paused it at 4%. **It was not installed.**
- Then:
  ```
  am force-stop com.wssyncmldm
  pm clear com.wssyncmldm        # discard the download state
  pm disable-user --user 0 com.wssyncmldm
  pm disable-user --user 0 com.sec.android.soagent
  settings put global auto_time 1
  ```
- **Result: "OEM unlocking" is now visible in Developer options** (currently OFF). KnoxGuard is still `Checking`. Screenshot: `screens/p1-devopts2.png`.
- Lesson: on this build, "Download and install" starts the download right away. Never use it again.

---

## 2026-12-02 — Phase 1: Root (approved by user: OEM unlock, root path, firmware download)

### Step 1: OEM unlocking ON
- Developer options → OEM unlocking → Enable. Verified `sys.oem_unlock_allowed=1`. No wipe.
- **Undo:** toggle it off in Developer options. Only do this while the bootloader is locked. With an unlocked bootloader, turning it off can trigger a lock and brick the device.

### Step 2: Stock firmware (in progress)
- Source: SamFw, https://samfw.com/firmware/SM-X210/XSG/X210XXU6DYD9 (from Samsung's FUS servers)
- AP `X210XXU6DYD9`, CSC `X210OJM6DYDA` (OJM / XSG), binary rev 6, 5.31 GB, MD5 `fd9c6d16f12336020666bd1a55544466`
- Downloading via Chrome. It will go to `~/Projects/tablet-panel/dl/firmware/` (gitignored).

### Step 3: Magisk
- Magisk v31.1 from github.com/topjohnwu/Magisk releases, sha256 `89cefac0…26ac6e7` (matches release digest)
- `adb install Magisk-v31.1.apk` → installed. **Undo:** `adb uninstall com.topjohnwu.magisk`
- Device: `ro.product.first_api_level=33` → has `init_boot`. Magisk will patch init_boot + vbmeta inside the AP tar.
- Firmware downloaded: `dl/firmware/SAMFW.COM_SM-X210_XSG_X210XXU6DYD9_fac.zip`, zip MD5 `fd9c6d16…544466`, **matches SamFw**. All 4 `.tar.md5` files pass their embedded MD5s.
- AP has no `init_boot.img`. Ramdisk is in `boot` (Magisk: "Ramdisk: Yes").

### Step 3b: Magisk patch
- Built `boot_vbmeta_X210XXU6DYD9.tar` (stock `boot.img.lz4` + `vbmeta.img.lz4` from AP) and patched it in Magisk → `magisk_patched-31100_HTc1e.tar`
  (sha256 `bbb6356d…7947ba`): `boot.img` (ANDROID! header) + `vbmeta.img` (AVB flags = 3, verification disabled).
- Odin package: `dl/odin-package/` (patched tar, SHA256.txt, stock-fallback/, ODIN-STEPS.md). Steps are also in `ODIN-STEPS.md` in the repo.
- Plan: AP slot only. BL is left empty because it contains a stock vbmeta.

### Next: Step 4 (bootloader unlock, WIPES) needs an explicit "go"
- 2026-12-02: User confirmed **root** after hearing the trade-offs (Widevine L3, so Netflix/Prime/Hotstar SD; integrity check fails; Knox trips permanently). Browsing, YouTube HD and Spotify are unaffected. User is doing the bootloader unlock by hand.
- Note: the first attempt landed in Download mode (short press). No change was made; exited with Vol Down + Side for 7 s or more.

### Step 4: Bootloader unlocked (2026-12-02, done by the user, data wiped)
- `ro.boot.flash.locked=0`, verifiedbootstate `orange`, warranty_bit still `0` (it trips when the custom image boots), KG `Checking`.
- Developer options → OEM unlocking: "Bootloader already unlocked". Safe to flash.
- After the wipe, disabled the updater again (`com.wssyncmldm`, `com.sec.android.soagent`), set `ota_disable_automatic_update=1` and `stay_on_while_plugged_in=7`.
- Next: user flashes `magisk_patched-31100_HTc1e.tar` in the Odin AP slot on a Windows PC (ODIN-STEPS.md Part B).

### Step 5: Flash Magisk (2026-12-02, user, Windows PC, Odin3 v3.14 from FileHorse)
- Odin AP = `magisk_patched-31100_HTc1e.tar` only. Auto Reboot + F. Reset Time ticked, Re-Partition off. Result: PASS.
- After boot: `warranty_bit=1` (Knox tripped, permanent), verified boot `orange`, `/debug_ramdisk/magisk` = 31.1.
- The factory reset re-enabled the updater, so disabled it again (`com.wssyncmldm`, `com.sec.android.soagent`) and set `ota_disable_automatic_update=1`, `stay_on_while_plugged_in=7`.
- Reinstalled Magisk app v31.1. Accepted "Requires additional setup", which rebooted. During that reboot the tablet dropped off USB for a while; the user replugged it.
- Magisk app: Installed 31.1 (31100), Ramdisk Yes, Zygisk off.
- Superuser → Grant Superuser → **Shell (com.android.shell)** ticked, so `adb shell su` works (uid 0, SELinux Enforcing).
  **Undo:** untick it in Magisk → Superuser.
- **Full unroot / return to stock:** Odin with `stock-fallback/` BL + AP + CSC.

## Phase 1 COMPLETE: rooted.

---

## 2026-12-02 — Phase 2: Debloat & tune (user approved lists A+B+C; optional items kept)
- Baseline: `packages-enabled-baseline.txt` (362 enabled packages before).
- `pm uninstall --user 0` for 43 packages in `debloat/remove.txt`: **42 removed**, results in `debloat/result-*.txt`.
  - `com.samsung.android.fmm` (Find My Mobile) refuses both uninstall and disable; left as is (harmless with no Samsung account).
  - Kept: Samsung Internet, Google app, Galaxy Store, YouTube, Chrome, Spotify, keyboard, launcher, Play Services, Wi-Fi.
  - **Undo:** `debloat/restore.sh` (all) or `debloat/restore.sh <pkg>`. It uses `cmd package install-existing`.
- Enabled packages: 362 → 320. Free RAM ~1.1 GB.
- Settings (all `settings put global`):
  | key | new | undo |
  |---|---|---|
  | private_dns_mode / private_dns_specifier | hostname / dns.adguard-dns.com | `opportunistic` / delete |
  | window/transition/animator scales | 0.5 | 1.0 |
  | protect_battery | 1 (80% cap, threshold 80, verified `mProtectBatteryMode: 1`) | 0 |
  | stay_on_while_plugged_in | 7 | 0 |
- Display: already 90 Hz (refresh_rate_mode=1, 60–90 adaptive). Unchanged.
- Note: the Wi-Fi IP changed to **192.168.1.112** after the reset (randomised MAC). It needs to be fixed for HA (Phase 3).

---

## 2026-12-02 — Phase 3: Home Assistant Core in a Debian chroot

### Layout on the tablet
| path | what |
|---|---|
| `/data/debian` | Debian 13 (trixie) arm64 rootfs, official `debian:trixie` image layer from Docker Hub, digest `sha256:6bf9dd8e…f11093` verified |
| `/data/adb/ha/ha-chroot.sh` | mount helper / `run` / `shell` (source: `device/ha-chroot.sh`) |
| `/data/adb/ha/ha-supervise.sh` | restart loop, wake lock, oom_score_adj -900, runs hass under bt-guard (source: `device/ha-supervise.sh`) |
| `/data/adb/service.d/homeassistant.sh` | Magisk boot hook that starts the supervisor (source: `device/service.d-homeassistant.sh`) |
| `/data/adb/ha/supervisor.log` | start/exit log |
| chroot `/home/homeassistant/venv` | HA **2026.11.3** on CPython **3.14.10** (uv 0.13.11, official astral-sh release, sha256 verified) |
| chroot `/home/homeassistant/.homeassistant` | HA config (also `home-assistant.log`) |
| chroot `/usr/local/bin/bt-guard` | seccomp launcher (source: `device/bt-guard.c`) |

- In the chroot: `/etc/resolv.conf` → AdGuard DNS 94.140.14.14/15.15, groups `aid_inet`(3003)/`aid_net_raw`(3004), user `homeassistant` uid 8123,
  `APT::Sandbox::User "root"` (Android only allows network for group 3003).
- Shell into the chroot: `adb shell su -mm -c '/data/adb/ha/ha-chroot.sh shell'`

### Incident: kernel panic from HA's Bluetooth (02:19)
- On first start, HA's bluetooth integration created an `AF_BLUETOOTH` socket, which hit a kernel panic: `Oops - BUG PC = bt_sock_create+0x170/0x174`
  (`dumpsys dropbox` SYSTEM_LAST_KMSG_…_KP, saved at `dl/kp-0219.txt`). Watchdog reboot.
- The reboot corrupted the half-written `bleak` and `dbus_fast` packages (57 zeroed files), so hass crashed with rc=1 (`source code string cannot contain null bytes`).
- Fix:
  1. Removed and reinstalled `bleak==3.0.2` and `dbus-fast==5.0.22`. A scan now finds 0 bad files. Reset the HA config dir (only first-run files were in it).
  2. **bt-guard**: a seccomp filter that makes `socket(AF_BLUETOOTH, …)` return EAFNOSUPPORT. It's needed because btsocket/bluetooth_adapters call libc via ctypes.
     Proven with a test build blocking AF_INET6 (Python socket and ctypes both blocked, AF_INET unaffected). The live hass process shows `Seccomp: 2`.
  3. `sitecustomize.py` in the venv: a Python-level guard as a second layer.
- **Consequence: Bluetooth integrations cannot be used in HA on this device.** WiZ/Spotify/weather are all Wi-Fi.

### Verified
- HA serves http://192.168.1.112:8123 (and localhost on the tablet). RSS ~200 MB, 0 errors, ~1.2 GB RAM free.
- Reboot test: clean `_RP` reboot, HA auto-started ~90 s after boot.

### Undo / remove HA entirely
```
adb shell su -mm -c 'touch /data/adb/ha/disable; pkill -f "[v]env/bin/hass"; /data/adb/ha/ha-chroot.sh umount; rm -rf /data/adb/service.d/homeassistant.sh /data/adb/ha /data/debian'
```
(Unmount BEFORE `rm -rf /data/debian`, otherwise the bind-mounted /dev gets deleted.)

### Onboarding & first integrations (2026-12-02)
- The user onboarded HA: owner, location Mumbai, Asia/Kolkata, metric, INR. Onboarding added **Met.no** (`weather.home`), Radio Browser, Google Translate TTS and Shopping list.
- Long-lived token `claude-mac` saved by the user to `~/Projects/tablet-panel/.ha_token` (chmod 600, gitignored). Revoke in HA → Profile → Security.
- Helpers: `tools/ha` (REST), `tools/chroot-py` (run a Python script in the chroot as homeassistant).
- WiZ: LAN broadcast found 1 bulb, **192.168.1.114** (mac <bulb-mac>, Tunable White 3000–6500 K, no colour).
  Added through the config flow, giving `light.wiz_tunable_white_bc598e`.
- **HACS is replaced by the built-in Marketplace** (HA 2026.11, Settings → Marketplace). No HACS install needed.
  WS commands: `marketplace/repositories/list`, `marketplace/repository/install`, `…/uninstall`, `marketplace/warning/accept` (the user accepts in the UI).

---

## 2026-12-02 — Phase 4a: Dashboard v1
- **Marketplace** (built-in HACS replacement): user accepted the warning. Installed via WS `marketplace/repository/install`:
  Mushroom v5.3.0, Bubble Card v3.4.3, card-mod v4.2.1, kiosk-mode v16.0.0, layout-card v2.4.7. All auto-registered as `/local/community/...` resources.
- **Spotify**: the user made a developer app (redirect `https://my.home-assistant.io/redirect/oauth`) and added the integration, giving `media_player.spotify`.
- **Second WiZ bulb** found at 192.168.1.113 (RGBW, 2200–6500 K), giving `light.wiz_rgbw_tunable_e25658`. Friendly names: Colour Lamp / White Lamp (`packages/panel.yaml`).
- Config lives in the repo under `ha-config/`, deployed with `tools/deploy-config [restart|reload]` (backs up to `/data/adb/ha/config-backups/`, runs `check_config`, aborts on failure).
  - `configuration.yaml`: packages, `extra_module_url` (card-mod + `/local/panel/panel.js?v=…`), YAML dashboard `dashboard-panel`.
  - `themes/panel.yaml`: **Panel Light / Panel Dark** (Inter, 22px radius, frosted glass via card-mod, larger Mushroom controls, ±3px 20-min pixel-shift drift).
  - `packages/panel.yaml`: scene scripts (Relax/Focus/Night/All off) and automation that switches the theme with `sun.sun`.
  - `www/panel/panel.js`: custom cards `panel-hero-card`, `panel-forecast-card`, `panel-media-card`, plus Inter v4.1 (OFL) served locally.
  - `dashboards/panel.yaml`: 1280×800 grid; kiosk-mode `kiosk: true` (escape hatch: `?disable_km`).
- Gotchas fixed: panel views force `--ha-card-border-radius: 0` (so the radius is a literal in card-mod); layout-card height is content-box (`calc(100vh - 44px)`).
- Screenshots: `screens/dash-v1-dark.jpg`, `screens/dash-v1-light.jpg` (1280×800 preview in Mac Chrome).

---

## 2026-12-02 — Phase 4b: Apple-grade redesign (panel v3.0.1)
Design rules and sources are in `DESIGN.md` (HIG Motion/Materials/Sheets/Dark Mode/Layout/Sliders, WWDC23 *Animate with springs*, HomeView).
- **Main page is calm:** date + clock (rolling digits) + weather now, forecast, Now Playing, and a "Lights ›" section with the 2 lamp tiles. **The scene tiles (Relax/Focus/Night/All Off) moved off the main page.**
- **Lights sheet** (tap "Lights ›"): a Scenes row (a scene shows as active when the lamps match its target, configured with `match:` in `dashboards/panel.yaml`) plus every lamp. The › on a lamp pushes the lamp controls inside the same sheet (Back chevron, one sheet at a time).
- **Lamp tiles:** tap = on/off, hold = controls sheet (brightness pill that fills with the lamp's real colour, white temperature, colour, Turn Off).
- **Settings sheet** (⋯ next to the date, or long-press the clock): Appearance **Automatic**/Light/Dark (`input_select.panel_appearance`, read by the theme automation), Brightness (shown only if the Phase 4c `input_select.panel_backlight_override` exists), Idle Screen 1/2/5 min/Never, Dim at Night (idle face), Show Idle Screen Now, More (secondary page).
  The idle delay and Dim at Night are stored per device in localStorage.
- **Now Playing:** bigger artwork, prev/play/next, a gesture volume slider, and a route button that opens a "Play On" sheet (Spotify Connect devices). The device chips and shuffle/repeat are gone from the main page.
- **Motion:** springs defined by duration + bounce and compiled to CSS `linear()` at load (`--spring-smooth|snappy|sheet|bouncy`, `--dur-*`).
  The sheet zooms out of its source element, can be swiped down to dismiss (follows the finger, velocity decides), and pushes pages iOS-style. Sliders rubber-band.
  Only transform/opacity animate, and everything uses transitions so it can be interrupted. `prefers-reduced-motion` switches to crossfades.
- **Performance:** backdrop-filter layers on the main page went from 11 to 4. The scrim no longer uses a full-screen blur (it's a 35 % dim).
  The continuous 20-min drift animation on every card is replaced by a **discrete ±3 px pixel shift every 3 min**. The ambient blobs pause while hidden.
- **Night:** the CSS night veil was dropped because the backlight is dimmed in hardware by Phase 4c (`packages/kiosk.yaml`). The idle face still softens from 23:00 to 06:00.
- Files: `www/panel/panel.js` (v3.0.1: new `panel-lights-card`, `panel-tiles-card` removed), `dashboards/panel.yaml` (new grid: hero/media/forecast/lights), `themes/panel.yaml` (`panel-sheet-*` tokens: light material in Panel Light, elevated dark in Panel Dark), `packages/panel.yaml` (`input_select.panel_appearance` + automation trigger/template), `configuration.yaml` (`?v=3.0.1`).
- Screenshots (1280×800): `screens/v3-main-dark.jpg`, `v3-main-light.jpg`, `v3-lights-sheet.jpg`, `v3-lights-sheet-light.jpg`, `v3-light-controls.jpg`, `v3-settings-sheet.jpg`, `v3-ambient-night.jpg`.
  They were captured in Mac Chrome through a 1280×800 same-origin iframe, because the shared Chrome window couldn't be resized to an 800 px viewport.
- **Undo:** `git revert` the Phase 4b commit (or `git checkout 5a4e5b7 -- ha-config/www ha-config/dashboards ha-config/themes ha-config/packages/panel.yaml`), set `?v=` back to `2.0.2`, then `tools/deploy-config restart`.
  On-device backups taken before each deploy: `/data/adb/ha/config-backups/config-20261202-032237.tgz` (before v3.0.0) and `config-20261202-032535.tgz` (before v3.0.1).
  If you restore one of these, keep the Phase 4c kiosk/auth changes in mind, since those were deployed from the same tree.

---

## 2026-12-02 — Phase 4c: Kiosk, auto-login, night dimming

### Kiosk browser choice: Fully Kiosk Browser, free edition
| Option | Verdict |
|---|---|
| **Fully Kiosk Browser (free)** | **Chosen.** All free features (no PLUS marker on fully-kiosk.com/docs/en/features/all): autostart on boot, fullscreen + immersive sticky, keep screen on, orientation lock, auto reload on network reconnect and on page-load errors, zoom off, pull-to-refresh off, settings import/export. Mature, widely used for HA wall panels, targetSdk 36. Updates: manual APK (no Play Store), but the app is simple and rarely needs updating. |
| HA Companion (F-Droid "minimal") | Open source and auto-updatable through the F-Droid client, but there is no launch-on-boot and no auto-reload/recover setting, onboarding needs manual taps, and it brings sensors, notifications and background services a wall panel doesn't need. |
| WallPanel | Effectively unmaintained (last release years old). Not a good fit for Android 15. |

**PLUS-only in Fully (NOT used, each one shows a "PLUS Features Activated / Please Get a License" watermark):** Kiosk Mode (lockdown, PIN, **and its "Fully as Home app" launcher replacement**), Remote Admin, REST API, JavaScript Interface, MQTT, Motion detection, Screensaver, Root/Device Owner/Knox settings, auto-restart after update.
- Tested: making Fully the HOME app (`cmd role add-role-holder android.app.role.HOME de.ozerov.fully`, after enabling its `.LauncherReplacement` component) makes Fully ask "Switch Kiosk Mode off?". Answering No turns on `kioskMode`, which is PLUS, and the watermark appears. **Reverted.** The Samsung One UI launcher is HOME again and `.LauncherReplacement` is back to its manifest default (disabled).
- **Free replacement for "prevent casual exit":** a root **kiosk watchdog** in the panel bridge (below). If anything other than Fully is in the foreground and nobody has touched the screen for 5 minutes, Fully is brought back. It also recovers Fully after a crash, and acts as a boot fallback.

**Download:** `https://www.fully-kiosk.com/files/2026/10/Fully-Kiosk-Browser-v1.61.4.apk` (linked from fully-kiosk.com/docs/en/getting-started/downloads), saved to `dl/fully/`.
- Version **1.61.4** (versionCode 101509), minSdk 23, targetSdk 36. Package `de.ozerov.fully`.
- SHA-256 `42df2da1ef35074611159e1b07c7d16a442ba72079b652d1dd7d5168aa43dec7`
- Signature: `apksigner` isn't installed on the Mac. `jarsigner -verify` OK (v1 scheme), and Android verified the v2 signature on install (`signatures version:2`).
  Signer `CN=Alexey Ozerov, O=Home, L=Dormagen, ST=NRW, C=DE` (Fully's developer), cert SHA-256 `BF:9A:9E:13:ED:71:40:AF:72:58:DC:AC:DE:D0:37:97:76:05:0B:0B:8D:43:05:B3:4A:82:5F:1D:E5:D0:E3:62`.
  **When updating, the new APK must show this same cert** (`keytool -printcert -jarfile <apk>`). Android also refuses an update signed with a different key.
- Installed: `adb install dl/fully/Fully-Kiosk-Browser-v1.61.4.apk`. **Undo:** `adb uninstall de.ozerov.fully`.
- Permission granted: `appops set de.ozerov.fully SYSTEM_ALERT_WINDOW allow` (needed for Launch on Boot). **Undo:** `appops set de.ozerov.fully SYSTEM_ALERT_WINDOW default`.

### Fully settings (via root, `device/fully-prefs.sh`)
The script edits `/data/data/de.ozerov.fully/shared_prefs/de.ozerov.fully_preferences.xml` while Fully is stopped. It restores owner, mode and **SELinux MLS categories**, because `sed -i` drops the `:c248,c256,…` categories.
The pristine first-run file is backed up at `/data/adb/ha/fully_preferences.xml.orig`.
| key | value | why |
|---|---|---|
| startURL | `http://localhost:8123/dashboard-panel/home` | localhost → trusted-network auto-login |
| launchOnBoot | true | autostart |
| kioskMode | false | PLUS (watermark) |
| forceScreenOrientation | 2 (= `SCREEN_ORIENTATION_LANDSCAPE`, verified in dumpsys) | landscape |
| showStatusBar / showNavigationBar / showActionBar | false | full screen |
| forceImmersive | true | immersive sticky (bars only reappear on an edge swipe) |
| keepScreenOn | true (default) | screen stays bright while Fully is in front |
| reloadOnInternet | true | reload after a Wi-Fi blip |
| reloadPageFailure | 15 | reload 15 s after a page-load error (HA restarting or booting) |
| waitInternetOnReload | false | HA is localhost, so don't wait for Wi-Fi |
| enablePullToRefresh | false (default) | |
| enableZoom | false | |
| webviewLongTap | false; disableContextMenu true | no text selection or context menu (HA hold actions use JS events, so they're unaffected) |
| webviewOverscroll | false | no overscroll glow |
| swipeNavigation | false | |
| showMenuHint | false | no "swipe from left" toast |
| deleteWebstorageOnReload / deleteCookiesOnReload | false | keeps the HA auth token in localStorage |

To re-apply: `adb push device/fully-prefs.sh /data/local/tmp/ && adb shell su -c 'sh /data/local/tmp/fully-prefs.sh'` (it stops Fully; the watchdog or a tap restarts it).
**Undo all Fully settings:** `am force-stop de.ozerov.fully; cp /data/adb/ha/fully_preferences.xml.orig <prefs path>`, then fix owner and context as the script does. Or just uninstall Fully.

### HA auto-login as non-admin "Panel"
- User created via WS `config/auth/create` `{"name":"Panel","group_ids":["system-users"],"local_only":true}` → id `391d1702537a48989b8dc98582896574`. No password and no credentials.
- `configuration.yaml` → `homeassistant: auth_providers:` adds `trusted_networks` (127.0.0.1/32 and ::1/128 only, both mapped by `trusted_users` to Panel, `allow_bypass_login: true`), then `homeassistant`.
- Verified:
  - From the Mac (LAN): `/auth/providers` lists only "Home Assistant Local". `login_flow` with `trusted_networks` returns "Invalid handler specified", and the password form still appears.
  - From the tablet (127.0.0.1 and [::1]): the trusted_networks flow returns `create_entry` immediately, with no form.
  - Fully opened the dashboard with no login screen. HA's `.storage/auth` shows a new refresh token for **Panel**, client `http://localhost:8123/`, last IP `::1`.
  - The dashboard isn't `require_admin`, so Panel sees it. kiosk-mode hides the header and sidebar. The Panel user has no profile theme, so it follows the backend theme (`frontend.set_theme` in panel.yaml); the dark theme at night was confirmed in a screenshot.
  - Note: anything running on the tablet itself can log in as Panel, which is non-admin and local_only.
- **Undo:** remove the `auth_providers:` block from `configuration.yaml` → `tools/deploy-config restart`. Then delete the user in Settings → People (or WS `config/auth/delete` `{"user_id":"391d…6574"}`).
- HA admin: log in normally from the Mac (`http://192.168.1.112:8123`), or open the dashboard with `?disable_km` there. The tablet only ever shows Panel.

### Night dimming + kiosk watchdog: root bridge
- **HA side** (`ha-config/packages/kiosk.yaml`): `shell_command.panel_bridge_write key value` atomically writes one-line files in the chroot at `/home/homeassistant/.panel/`. Key and value are whitelisted by the template.
  - `backlight`: `auto` (adaptive brightness) or `1`–`100` (manual %). Automation **"Kiosk: panel backlight schedule"** runs at HA start, 06:00, 21:30, 23:00, hourly at :07, and when the override changes.
    Schedule: **06:00–21:30 auto, 21:30–23:00 35 %, 23:00–06:00 6 %** (variables `evening_pct`, `night_pct`, `bright_pct` at the top of the automation).
    `input_select.panel_backlight_override`: Schedule / Auto / Bright (80 %) / Dim (6 %). It resets to Schedule on HA restart.
  - `kiosk`: `on`/`off` from `input_boolean.panel_kiosk_lock` ("Panel kiosk lock"). Turn it **off** for maintenance; it goes back on at every HA restart.
- **Android side**: `/data/adb/ha/panel-bridge.sh` (source `device/panel-bridge.sh`), started by `/data/adb/service.d/panel-bridge.sh` (source `device/service.d-panel-bridge.sh`).
  - Every 5 s it reads the files with shell builtins. It runs `settings put system screen_brightness_mode 0|1` / `screen_brightness N` (N = pct×255/100, min 1) only when the value changes, plus a re-assert every 5 min.
  - Watchdog every 30 s (two `dumpsys` calls of about 20 ms each): if the top activity isn't `de.ozerov.fully` and `lastUserActivityTime` is more than 5 min ago, it runs `am start -n de.ozerov.fully/.MainActivity`. The first check, 90 s after boot, ignores the idle timer, as a boot fallback.
  - Log `/data/adb/ha/panel-bridge.log` (rotates to `.log.1` at 64 KB), state in `/data/adb/ha/panel-bridge.state`, single-instance pid file `/data/adb/ha/panel-bridge.pid`.
  - Stop: `touch /data/adb/ha/panel-bridge.disable` (exits within 5 s). Pause only the watchdog: `touch /data/adb/ha/kiosk-watchdog.disable`, or turn the HA "Panel kiosk lock" off.
  - Restart by hand: `kill $(cat /data/adb/ha/panel-bridge.pid)`, **wait until the pid file is gone** (the trap only runs after the current `sleep`), then `su -mm -c 'setsid /data/adb/ha/panel-bridge.sh </dev/null >/dev/null 2>&1 &'`.
  - **Undo:** `touch /data/adb/ha/panel-bridge.disable; rm /data/adb/service.d/panel-bridge.sh /data/adb/ha/panel-bridge.*`, delete `packages/kiosk.yaml`, then `settings put system screen_brightness_mode 1`.
- Verified: at 03:20 (night) HA wrote `6` and the bridge applied `mode=0 level=15`. The watchdog brought Fully back from the One UI launcher (log line `watchdog: foreground 'com.sec.android.app.launcher/…' … -> starting Fully`).
- Screen stays on 24/7: `stay_on_while_plugged_in=7` (Phase 2) plus Fully keepScreenOn. Burn-in is handled by the dashboard's own idle face.

### Android settings changed
| setting | before | after | undo |
|---|---|---|---|
| `settings put system accelerometer_rotation` | 1 | 0 (rotation locked) | `… 1` |
| `settings put system user_rotation` | 0 | 1 (landscape, 90°) | `… 0` |
| `settings put system screen_off_timeout` | 30000 | 600000 (10 min, only matters when Fully isn't in front) | `… 30000` |
| `locksettings set-disabled` | false | true (verified first: no credential set, `locksettings verify` succeeds without one) | `locksettings set-disabled false` |
| screen_brightness_mode / screen_brightness | 1 / 101 | managed by the bridge | `settings put system screen_brightness_mode 1` |
| HOME app | One UI launcher | unchanged (One UI launcher) | none |
- Samsung updater is still disabled (verified): `com.wssyncmldm` and `com.sec.android.soagent` are in `pm list packages -d`, and `ota_disable_automatic_update=1`.

### How the owner gets out of the kiosk
1. Swipe in from the top or bottom edge to reveal the system bars (immersive mode). Tap **Home** → One UI launcher → Settings or any app.
   Or swipe in from the **left edge** → Fully menu → *Exit* / *Settings*.
2. You then have as long as you keep using the tablet. After **5 min without a touch**, the watchdog puts the dashboard back.
   For longer work: in HA on another device, turn **"Panel kiosk lock" off** (turn it back on afterwards; an HA restart does this anyway). Or via adb: `su -c 'touch /data/adb/ha/kiosk-watchdog.disable'`.
3. Fully settings are not PIN-protected (the PIN is PLUS). That's acceptable for a home panel.

### Updating Fully later
1. Check fully-kiosk.com/docs/en/getting-started/downloads for a new APK. Download only from there, into `dl/fully/`.
2. `shasum -a 256 <apk>` and `keytool -printcert -jarfile <apk>`. The cert SHA-256 must be `BF:9A:9E:13:…:E3:62` (above).
3. `adb install -r <apk>` keeps the settings. Check the release notes for breaking changes first (1.57 had some).
- Android System WebView is **131.0.6778.260** (factory, Dec 2024). Without a Google account, Play can't update it. HA 2026.11 renders fine with it today. If a future HA frontend needs a newer Chromium, that's the item to revisit.

### Screenshots and reboot test
- `screens/kiosk-first-autologin.png`: the first Fully start, logged in as Panel with no login screen, landscape, no system bars.
- `screens/kiosk-watchdog-relaunch.png`: Fully brought back by the watchdog. No watermark.
- `screens/kiosk-plus-watermark-home-test.png`: why Fully is not the HOME app (the PLUS watermark appears).
- Reboot test (`adb reboot`, 03:29): the tablet came back on Wi-Fi and **HA came up**. Both kiosk automations ran at HA start (last_triggered 21:59:43Z).
  **The USB link did not re-enumerate after the reboot**, so the Android-side checks after the reboot (bridge running, Fully autostart screenshot, dimming test) are **pending** until adb is back.

---

## 2026-12-02 — Fixes after first look on the real tablet (v3.0.2 → v3.1.0)
- **Spotify 403 "Restriction violated"** on ⏮: Spotify rejects previous_track when there's no earlier track in the playback context (e.g. first track of an EP, repeat off).
  ⏮ now follows Apple behaviour (restart the song if >3 s in, or if there's no previous track). Other Spotify rejections show inline ("Spotify couldn't do that right now") instead of HA's raw toast (`callService(..., notifyOnError=false)`).
- **Forecast blank on the tablet**: the kiosk loads while HA is still starting. The first `weather/subscribe_forecast` failed and was never retried.
  It now retries forever with backoff. Verified on the device (screens/tablet-v3.1-live.png).
- **Brightness bar** on main-page lamp tiles (drag or tap; 0 = off; filled with the light's colour). `brightness_bar: false` on the card disables it.
- **Renamed**: RGBW bulb → **Lamp** (mdi:lamp), tunable white → **Tubelight** (mdi:lightbulb-fluorescent-tube-outline), via `packages/panel.yaml` customize and the dashboard.
- Repo moved to **~/Projects/tablet-panel** (path references updated).
- **Wireless adb** (user approved): `/data/adb/service.d/adb-wifi.sh` (source `device/service.d-adb-wifi.sh`) sets `service.adb.tcp.port=5555` at boot.
  Only RSA keys already authorised on the tablet can connect.
  `tools/adb-target` picks USB if attached, else `192.168.1.112:5555` (auto-connect). `deploy-config` and `chroot-py` use it.
  **Undo:** `touch /data/adb/ha/adb-wifi.disable` (or remove the script) then `setprop service.adb.tcp.port -1; stop adbd; start adbd`.
- `deploy-config` now relaunches Fully after HA is back. The kiosk otherwise keeps the old page and JS after a deploy. Set `KIOSK_RELOAD=0` to skip.
- **Recommended:** reserve 192.168.1.112 for the tablet in the router's DHCP settings (wireless adb + bookmarks depend on it).
