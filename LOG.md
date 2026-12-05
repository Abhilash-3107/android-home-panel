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
- Downloading via Chrome. It will go to `~/Projects/android-home-panel/dl/firmware/` (gitignored).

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
- Long-lived token `claude-mac` saved by the user to `~/Projects/android-home-panel/.ha_token` (chmod 600, gitignored). Revoke in HA → Profile → Security.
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
1. ~~Swipe in from the top or bottom edge to reveal the system bars.~~ **Since v4.21 (2026-12-05) edge swipes never show the system bars** (see Phase 20).
   Swipe in from the **left edge** → Fully menu → *Exit* / *Settings*; or swipe down twice from the top (Settings, then the notification shade, which has the Settings gear);
   or turn **"Panel kiosk lock" off** in HA, which brings the system bars back at once.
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

---

## 2026-12-02 — Phase 4d: Battery awareness (panel v3.2.1)
Owner request: the panel must be usable on battery and **must not die silently**. It needs an Apple-style warning to connect power.

### Data path (no tokens on the device)
| step | what |
|---|---|
| Android → file | `panel-bridge.sh` (root) runs `dumpsys battery` every 5 s (~25 ms, native). One `awk` pass writes `/data/debian/home/homeassistant/.panel/battery.json` (`level, status, plugged, charging, temperature, voltage, health, protect, protect_threshold, protect_holding, ts`). It writes **at once** when plug/status/level/protection change, and at least every 30 s as a heartbeat. Real plug/unplug is caught within **1 s**: the loop now ticks every second and reads `/sys/class/power_supply/{ac,usb}/online` with shell builtins only. `dumpsys` is used, not sysfs, so `dumpsys battery set/unplug` simulations are reflected. |
| file → HA | `packages/battery.yaml`: a `command_line` sensor `cat`s the file every 30 s. On a change the bridge also POSTs the **local-only webhook** `panel-battery-changed`, and automation "Panel: battery refresh" runs `homeassistant.update_entity`. Measured: HA saw a simulated unplug 5.7 s later (the 5 s dumpsys poll). A real cable event goes through the 1 s sysfs path. |
| staleness | The sensor's `availability` needs `ts` younger than 150 s and a numeric level. A stale or missing file makes all battery entities **unavailable**. Checked with `/api/template`: `ts=0` → False, fresh → True, no JSON → False. |

### Entities
| entity | meaning |
|---|---|
| `sensor.panel_battery` | %, device_class battery. The JSON fields are attributes. |
| `binary_sensor.panel_power` | plugged in (device_class plug) |
| `binary_sensor.panel_charging` | really charging (device_class battery_charging). **Off while One UI "Protect battery" holds the charge**, which is `protect_holding: true`. |
| `binary_sensor.panel_low_power` | Low Power: on battery and ≤ 20 % |
| `sensor.panel_battery_temperature` | °C |
| `automation.panel_battery_refresh_bridge_webhook`, `automation.panel_low_battery_notice` | webhook refresh; HA persistent notification while in Low Power on battery (for anyone opening HA elsewhere), dismissed on plug-in |

### UI (panel.js v3.2.0 → 3.2.1), mapped to Apple guidance
- **Status only when relevant** (iPadOS status bar "62% ▭", HIG: keep glanceable surfaces calm): "NN% + battery glyph" sits left of ⋯ beside the date **only while on battery**. It's hidden when plugged in, so it never nags at the 80 % protection cap. The same indicator is on the idle "Flow" face.
  Glyph colours follow iOS: white normally, **yellow in Low Power**, red ≤ 20 % only if Low Power is off, green + bolt when connected.
- **Low Battery alert** (iOS/iPadOS "Low Battery — 20% battery remaining"; HIG Alerts: short title, one-sentence message, one "OK", no dismiss by tapping outside): centred 420 px alert with the sheet material and a 35 % dim.
  It zooms in from 1.12 on `--spring-sheet` and shrinks/fades out. Title "Low Battery". Body "20% battery remaining.\nConnect the panel to power.".
  At ≤ 5 % (critical) the body reads "…The panel will turn off soon unless it's connected to power." (macOS wording). When Low Power is on, a footnote says so.
  - Thresholds **20 / 10 / 5 %**. There is **one alert per crossing**: alerted thresholds are kept in `localStorage` (`panel.battAlerted`), so a reload or sensor blip doesn't repeat one. They **re-arm when power is connected**.
    If the alert is already open when the next threshold is crossed, the text updates in place and no second alert stacks.
  - The alert **wakes the idle face**, and the idle face won't come up over an open alert.
  - **Connecting power dismisses it automatically.**
- **Charging confirmation** (Dynamic Island compact pill): a black capsule at the top centre springs open (`--spring-bouncy`). It shows "Charging" (or "Charging On Hold" when Protect battery holds at 80 %, "Charged", "Connected") on the left and green "NN%" + bolt glyph on the right. It holds 3.4 s, then contracts. It also shows over the idle face.
- **Low Power** (iOS Low Power Mode, which dims and reduces animation; LCD panel, so the backlight is the real lever): on battery and ≤ 20 %:
  - `packages/kiosk.yaml` caps the **scheduled** backlight at `low_power_pct: 35` (auto → 35 %, evening 35 → 35, night 6 stays 6). A manual Auto/Bright/Dim override in Settings is respected. It's restored the moment power returns: the automation has a new trigger on `binary_sensor.panel_low_power`.
  - The idle delay is shortened to `min(setting, 60 s)`. "Never" is respected.
  - The idle face is dimmed like night dim, and its colour-field animation is **paused**. That animation is the only continuous GPU work on the page.
- Motion: transform/opacity only, transitions (interruptible). `prefers-reduced-motion` gives crossfades. No new backdrop-filter layer on the main page; only the alert, when shown, adds one.

### Always-on while unplugged (verified)
- `stay_on_while_plugged_in=7` only covers power. **On battery, Fully's `keepScreenOn` holds the screen.**
  Test: battery simulated unplugged (`mIsPowered=false`, `mStayOn=false`) and `screen_off_timeout` temporarily set to 15 s. After 47 s without a touch, `mWakefulness=Awake`, held by `SCREEN_BRIGHT_WAKE_LOCK 'WindowManager' ws=de.ozerov.fully` (FLAG_KEEP_SCREEN_ON). The timeout was restored to 600000.
- Fully prefs already right: `keepScreenOn=true`, `sleepOnPowerDisconnect=false`, `forceSleepIfUnplugged=false`, `batteryWarning=0` (Fully's own warning is off, so it doesn't duplicate ours). **No change needed.**
- Caveat: when something other than Fully is in front (owner maintenance), the 10 min `screen_off_timeout` applies on battery. Pressing the power button turns the screen off as usual. Neither is fought.
- **Samsung's own handling (left alone):** at low levels SystemUI posts a `low_battery` notification (channel LOWBAT, seen at 5 % in the simulation). Fully stayed focused, and no dialog covered the kiosk.
  One UI may also offer Power saving. We don't change Android's low-battery or shutdown behaviour. Note: after a full drain the tablet powers off, and it does **not** boot by itself when power returns (normal Samsung off-charging). Press the side key.

### Test walkthrough (real device, simulated with `dumpsys battery`)
| state | command | result | screenshot |
|---|---|---|---|
| plugged, 100 % full | (none) | no indicator | `screens/battery-0-plugged.png` |
| unplugged 60 % | `set level 60; unplug` | "60% ▭" beside the date | `battery-1-unplugged-60.png` |
| 20 % | `set status 3; set level 20` | Low Battery alert, glyph yellow (Low Power on), backlight automation re-ran (night: stays 6 %) | `battery-2-low-20.png` |
| OK tapped | `input tap` on OK | dismissed, indicator stays | `battery-3-dismissed-20.png` |
| idle 60 s at 20 % | (wait) | Flow face after the Low Power 60 s delay, dimmed + still, "20% ▭" on the face | `battery-4-ambient-lowpower-20.png` |
| 10 % while the face is up | `set level 10` | face woke, alert shown | `battery-5-low-10-woke-ambient.png` |
| 5 % | `set level 5` | same alert, critical copy in place | `battery-6-critical-5.png` |
| plug in | `set status 2; set ac 1` | alert auto-dismissed, indicator hidden, "Charging 5% ⚡" pill | `battery-7-plugged-charging-pill.png`, `battery-8-plugged-after-pill.png` |
| no re-nag | after OK at 20 %, `set level 18` | no new alert | `battery-9-no-renag-18.png` |
| reset | `dumpsys battery reset` | verified AC powered, status 5, level 100. HA: power on, low power off | |
- Lights and Spotify were not touched. The only taps were the two on the alert's OK.

### How to change things
- Alert thresholds / critical level / Low Power idle delay: `BATT` at the top of the battery section in `www/panel/panel.js`. Or per dashboard: `battery: { thresholds: [25, 10, 5], critical: 5, lowPowerIdle: 60 }` on the `panel-ambient-card` config.
- Low Power threshold: the `<= 20` in `binary_sensor.panel_low_power` (`packages/battery.yaml`). Keep it equal to the first alert threshold.
- Low Power backlight: `low_power_pct` in the "Kiosk: panel backlight schedule" automation (`packages/kiosk.yaml`).
- Bridge timings: `POLL` (5 s battery read), `BATT_EVERY` (30 s heartbeat) in `device/panel-bridge.sh`. Staleness window: `150` in the sensor's `availability`.

### Files
`device/panel-bridge.sh` (battery section, 1 s tick). `ha-config/packages/battery.yaml` (new). `ha-config/packages/kiosk.yaml` (Low Power cap + trigger). `ha-config/www/panel/panel.js` (v3.2.1: `Battery`, `Alert`, `Island`, hero/ambient indicator). `ha-config/configuration.yaml` (`?v=3.2.1`). `DESIGN.md` (§7), `screens/battery-*.png`.
Installed bridge: `/data/adb/ha/panel-bridge.sh`. The previous version is kept at `/data/adb/ha/panel-bridge.sh.pre4d`. Config backups: `/data/adb/ha/config-backups/config-20261202-040128.tgz` (before 4d) and the one before v3.2.1.

### Undo
1. Bridge: `su -mm -c 'cp /data/adb/ha/panel-bridge.sh.pre4d /data/adb/ha/panel-bridge.sh'`, then restart it (kill the pid, wait for the pid file to go, `setsid … &`, see Phase 4c). Then `rm /data/debian/home/homeassistant/.panel/battery.json`.
2. HA: delete `ha-config/packages/battery.yaml`, revert `packages/kiosk.yaml` + `www/panel/panel.js` + `configuration.yaml` (`git revert <this commit>`; `?v=` back to 3.1.0), then `tools/deploy-config restart`.
   The entities then disappear. Remove leftovers in Settings → Entities if they show as "not provided".
3. Clear the per-device alert memory (optional): `localStorage.removeItem("panel.battAlerted")`. It's harmless if left.

---

## 2026-12-02 — Housekeeping
- **Router**: the owner added a DHCP address reservation in the TP-Link Deco app: MAC `xx:xx:xx:xx:xx:xx` → **192.168.1.112** (verified).
  The Deco web UI has no reservation page; it's app-only.
  The MAC is Android's per-network randomised MAC. It changes if the tablet forgets `home_wifi_hall` or is reset, and then the reservation must be updated.
- **Project skills** in `.claude/skills/`: `panel-apple-design`, `panel-deploy`, `panel-connect`, `panel-add-device`, `panel-recovery`.
- Grid columns are now `minmax(0, 1.12fr) minmax(0, 1fr)`. A long artist name no longer widens the media column (found in Phase 4d).

---

## 2026-12-02 — Phase 5: HIG polish (panel v4.0.3)
Owner request: study Apple's HIG, polish the UI, decide what moves where, and get as close to Liquid Glass as possible.
The full audit (one finding + link per HIG page, prioritised issues, keep/move/remove table, measured contrast, proposals) is in **`docs/HIG-AUDIT.md`**.

### Top findings (v3.2.1)
- **The Light appearance failed contrast everywhere:** white text on 16 % white glass over a bright wallpaper measured 1.6–2.7:1 (target 4.5:1), and the date on the wallpaper 2.4:1.
- **Weather was in two places** (a line on the wallpaper + a forecast card, with Today's H/L shown twice).
- **The solid white route button was the brightest thing on the page** while music played.
- Album-art wash pulled Now Playing small text down to 2.5:1 in dark mode. There was no loading state for the forecast, icons were mixed (filled/outline, ⏮⏭), "Off" appeared three times on the lamp sheet, Play On had dead space, and the idle face put the date below the time.

### Changes (all on the main page keep the owner decisions: glance + one tap, scenes in the Lights sheet, automatic appearance, Lamp/Tubelight, tile gestures, battery behaviour)
- **Light appearance rebuilt as light regular glass with dark ink** (HIG Materials, Dark Mode, Widgets light appearance). New theme tokens `card-fg/-fg-2/-fg-3/-fill/-fill-2/-strong`, `card-bg-ink`, `wx-*`, `wx-range`, `np-art`, `spotify`, `wall-fill/-shadow`, `glass-sheen`, `glass-solid`, `panel-sheet-solid` (`themes/panel.yaml`).
  The light wallpaper is deepened so white wallpaper text passes. All card CSS now reads tokens instead of hard-coded white. Measured on the tablet: every text ≥ 4.6:1 in both appearances (table in HIG-AUDIT §2).
- **Weather consolidated into one widget** (HIG Layout: group related items). The hero is now date + clock only. The forecast card became a weather widget: location, temperature, condition, H/L, hourly, next 4 days (today is in the header).
  **Tap → new Weather sheet** (`Pages.weather`): 24 h, every day met.no provides ("6-Day Forecast"), humidity / wind / UV / pressure. Skeleton placeholders while the forecast connects.
- **Now Playing:** device name top-right in sentence case. ◀◀ ▶▶ glyphs (Apple's backward/forward.fill). The route button is quiet while playing and the filled primary button only when nothing is playing. The art wash is masked out under the caption (legibility gradient) and capped at 30 % / 20 %.
- **Chrome:** ⋯ is a 44 px circle (56 px hit area) matching the sheet's Close button. The glass rim is an inset rim + a brighter top edge (no outer border).
- **Icons:** filled family for accessories and scenes (`lightbulb-fluorescent-tube`, `sofa`, `lightbulb-on`; also in `packages/panel.yaml` customize).
- **States and accessibility:** unavailable lamps dim to 50 %, `aria-pressed` on lamp tiles. `prefers-reduced-transparency` → opaque glass, sheet and alert. `prefers-contrast: more` → primary-ink secondary text.
- **Sheets:** blank lamp subtitle when off (no triple "Off"), Play On sized to content, page `destroy()` hook (forecast subscriptions released on close).
- **Idle face:** date above the time (consistent with the main page and the Lock Screen).
- Grid: hero row 400 → 286 px, so the weather widget gets 448 px. The media and lights sizes are unchanged. Portrait rows were updated to match.
- Docs: `docs/HIG-AUDIT.md` (new), `DESIGN.md` (v4 rules: tokens, measured contrast, icon family, button prominence, copy, loading), `.claude/skills/panel-apple-design/SKILL.md` (tokens, `Pages.weather`, `destroy`, measure contrast in both appearances).

### Proposals awaiting owner approval (not implemented; see HIG-AUDIT §5)
1. A mini player when nothing is playing, with the freed height going to the lights (mock: `screens/proposal-idle-miniplayer-mock.jpg`).
2. Remove the "More" row/page until it has real content, or turn it into a sheet.
3. Clock weight 200 → 250.
4. A red-tinted night idle face, as on HomeView/StandBy.

### Screenshots (real tablet unless noted)
- Before: `screens/audit-before-main-dark.png`, `audit-before-main-light.png`, `audit-before-lights-sheet.png`, `audit-before-lights-sheet-light.png`, `audit-before-lamp-controls.png`, `audit-before-playon.png`, `audit-0-main-now.png`.
- After: `screens/v4-main-dark.png`, `v4-main-light.png`, `v4-main-automatic.png`, `v4-weather-sheet-dark.png`, `v4-weather-sheet-light.png`, `v4-lights-sheet-dark.png`, `v4-lights-sheet-light.png`, `v4-lamp-controls-dark.png`, `v4-settings-dark.png`, `v4-playon-dark.png`, `v4-idle-face.png`, `v4-battery-low-alert.png`. Chrome: `v4-portrait-chrome.jpg`, `v4-main-idle-media-chrome.jpg`.
- Key before/after pairs: `audit-before-main-light` ↔ `v4-main-light` (contrast, light glass); `audit-before-main-dark` ↔ `v4-main-dark` (weather consolidated, route button); `audit-before-lamp-controls` ↔ `v4-lamp-controls-dark` (no triple "Off"); `audit-before-playon` ↔ `v4-playon-dark` (sized to content); `battery-4-ambient-lowpower-20` ↔ `v4-idle-face` (date order).

### Test notes
- Battery was simulated (20 % → plug in → `dumpsys battery reset`). After the reset, the real state was confirmed: the owner had physically unplugged the tablet at 04:16 (100 %, on battery). Low Power is off and no persistent notification is left.
  Thresholds are re-armed by the simulated plug-in. Appearance was set back to **Automatic**.
- Lights were not touched (both off before and after). Spotify was paused from outside HA at 04:17 (no HA service-call context in the logbook) and later went idle on its own. The panel didn't touch it.
- Not verified on the device: Reduce Transparency / Increase Contrast media queries, light-glass lamp tiles in the *on* state, and the charging pill (unchanged code; Phase 4d screenshot).

### Undo
- The previous version is tagged **`panel-v3.2.1`** (commit 585d71a). `git revert f77ae21` (or `git checkout panel-v3.2.1 -- ha-config/www/panel/panel.js ha-config/themes/panel.yaml ha-config/dashboards/panel.yaml ha-config/packages/panel.yaml ha-config/configuration.yaml`), then `tools/deploy-config restart`.
- On-device config backups taken before each v4 deploy are in `/data/adb/ha/config-backups/` (the first one, before v4.0.0: `config-20261202-042430.tgz`).

---

## 2026-12-02 — Phase 5.1: owner-approved proposals (panel v4.1.0) — deployed 12:05
The owner approved all four Phase 5 proposals. They were written while the tablet looked "offline".
**The real cause: its Wi-Fi IP changed from 192.168.1.112 to 192.168.1.109.** It was up the whole time (uptime 8 h 36 m) and never drained: it went down to 24 % on battery and was plugged in again at 12:04.
The router's DHCP reservation evidently no longer matches the tablet's MAC (Android's per-network randomised MAC changed, `ip link` shows a different MAC).
**Owner action:** update the reservation in the Deco app to the tablet's current MAC, or point the tools at .109 (`HA_URL=http://192.168.1.109:8123`, `PANEL_ADB_WIFI=192.168.1.109:5555`). This deploy used USB adb + `HA_URL=…109`.
Note: `input_select.panel_appearance` was "Dark" after the gap (I had left it on Automatic at 04:35, so something set it in between). It's back on Automatic.

### Changes (in the repo)
1. **Mini player when nothing is playing.** Triggers: idle, off, no device, or paused for more than `collapse_after` (600 s); `mini: false` turns it off.
   Now Playing collapses to one 132 px row (art 96, title, artist, play, Play On route button). The lamp tiles take the freed height (602 px) as tall tiles: 64 px icon, 24 px name, a 14 px brightness bar in a 44 px hit area. Tap/drag/hold gestures are unchanged.
   It expands as soon as playback starts. **Scenes stay in the Lights sheet** (the mock's scene chips were not built).
   The new `Stage` controller swaps layout-card's grid rows/areas inline (landscape `132px / 136px / 1fr`, areas `"hero media" "hero lights" "forecast lights"`; portrait only shrinks the media row) and restores the originals for full. The left column never moves.
   Motion: FLIP on the inner `.glass` (scaleY from the top) and the lights `.wrap` (translateY) with `--spring-sheet`, while the card content crossfades. Transform/opacity only. Reduced motion: crossfade only.
2. **"More" removed from Settings.** The view stays in `dashboards/panel.yaml`, reachable only by URL (`/dashboard-panel/more`), with a comment there. It can come back as a sheet. The hero's `more:` option was dropped.
3. **Clock weight 200 → 250** on the main page and the idle face. Rolling digits use the same spans, so alignment is unchanged (still to be confirmed on the device).
4. **Red night idle face** while Dim at Night is on and it's within `dim_from`–`dim_until` (23:00–06:00): black background, colour fields off, clock/date/weather/battery in #ff3324 at 58 %, no album art. Burn-in safety comes from the face drift and the pixel shift.
   The daytime face is unchanged. The Settings footer now says so.

Files: `www/panel/panel.js` (v4.1.0), `configuration.yaml` (`?v=4.1.0`), `dashboards/panel.yaml`, `DESIGN.md`, `.claude/skills/panel-apple-design/SKILL.md`.

### Verified on the real tablet (v4.1.0)
- Spotify idle → **mini player + tall lamp tiles**: `screens/v4.1-main-mini-dark.png`, `v4.1-main-mini-light.png`. The clock at weight 250 keeps its rolling digits aligned.
- Settings has no More row (the footer explains the red night face): `v4.1-settings-dark.png`.
- Daytime idle face unchanged: `v4.1-idle-face-day.png`.
- **Red night face:** previewed by temporarily setting `dim_from: 0` on `panel-ambient-card` (`tools/deploy-config reload`), then restored to 23 and reloaded (no diff left): `v4.1-idle-face-night-red.png`.
- **Not verified on the device:** the full ↔ mini morph and the playing layout. Spotify stayed idle and I don't start playback. The playing layout is the v4.0.3 card (`v4-main-dark.png`) and is restored by resetting the grid's inline styles.
  First check when music next plays: the card expands as soon as state = playing.
- Observation (unchanged code, not fixed): the hourly strip showed moon glyphs at 5–7 pm while the sun was still up. met.no's hourly `clear-night` condition is used as-is.

### Undo
`git revert` this commit (v4.0.3 = commit f77ae21; v3.2.1 = tag `panel-v3.2.1`), then `tools/deploy-config restart`.

## Phase 5.2 — find the tablet by MAC; real sunset for hourly icons (v4.1.1) — 2026-12-02
- **Why:** the tablet looked "offline" for hours. It wasn't: after a Wi-Fi reconnect at 05:29 the Deco gave it 192.168.1.109 despite the .112 reservation (MAC unchanged, xx:xx:xx:xx:xx:xx; not MAC randomisation). Every tool hard-coded .112.
- **New `tools/panel-ip`:** prints the current IP — `$PANEL_IP` → cached `.panel_ip` (gitignored) → USB adb `wlan0` → reserved .112 → LAN scan + ARP match on the MAC (~4 s). `tools/ha`, `tools/ha_ws.py`, `tools/adb-target` use it; `HA_URL` / `HA_WS` / `PANEL_ADB_WIFI` still override. Skills updated.
- **Owner action:** delete + re-add the Deco reservation and reboot the main Deco so it hands out .112 again (tools work either way).
- **Weather:** met.no labels the 17:00 IST hour `clear-night` though Mumbai sunset is ~17:59, so 5 pm showed a moon. Hourly icons now treat `clear-night` as `sunny` and decide day/night from `sun.sun` (sheet + card). Verified on the tablet: 5 pm sun, 6 pm moon. Also seen: full-size player expands when Spotify is paused/playing (light theme).
- **Undo:** `git revert <this commit>` then `tools/deploy-config restart`.

## Phase 5.3 — music slow to appear / panel "disconnecting" (v4.1.2) — 2026-12-02
- **Symptom:** music playing but the panel showed nothing for a long time; the panel kept "disconnecting".
- **Cause:** 12:38–12:55 the home internet was flaky (around the Deco reservation change/reboot): Spotify API timeouts → `media_player` went `unavailable` every few polls; WiZ and SSDP errors. Fully Kiosk had `reloadOnInternet=true`, so every time internet came back it **reloaded the whole dashboard** (16 reloads in 17 min, each with a toast), dropping the live connection and blanking Now Playing. Normally, Spotify is polled only every 30 s (no push API), so remote playback took up to 30 s to show.
- **Fixes:**
  1. Fully `reloadOnInternet` → false (`device/fully-prefs.sh`, applied). HA is on localhost and its frontend reconnects by itself; `reloadPageFailure 15` still covers real page-load failures.
  2. `panel.js` Now Playing holds the last good Spotify state for up to 2 min while the entity is `unavailable` (one failed poll no longer collapses the card).
  3. Automation `panel_spotify_fast_poll` (packages/panel.yaml): `homeassistant.update_entity` on the Spotify player every 10 s → new playback shows within ~10 s.
- **Verified:** no kiosk reloads after relaunch, no Spotify errors since restart, Now Playing live on the tablet (screens/v4.1.2-main.png). Wi-Fi itself was healthy (RSSI −46, no drops).
- **Undo:** `git revert <this commit>`; Fully: set `reloadOnInternet true` in fully-prefs.sh and rerun it as root; `tools/deploy-config restart`.

## Phase 5.4 — brightness slider in Settings (v4.2.0) — 2026-12-02
- **What:** Settings → Brightness is now a slider plus an **Automatic** switch (iPadOS Display & Brightness), replacing the Schedule/Auto/Bright/Dim segmented control.
  - Slider → `input_number.panel_backlight_pct` (3–100 %) and `input_select.panel_backlight_override = Manual`. Automatic on → `Schedule` (adaptive by day, 35 % from 21:30, 6 % from 23:00; Low Power cap as before).
  - Manual lasts until the next scheduled change (new automation `kiosk_panel_backlight_resume_schedule` at 06:00/21:30/23:00) or an HA restart, so night dimming can't be forgotten.
  - `input_select.panel_backlight_override` options are now `Schedule`, `Manual` (Auto/Bright/Dim removed; `bright_pct` var gone).
- **Bridge:** `panel-bridge.sh` now checks the backlight request every 1 s (builtin read) and applies a change at once → ~1 s from slider to screen (was up to 5 s). Previous copy kept as `/data/adb/ha/panel-bridge.sh.bak`.
- **Verified on the tablet:** API set 30 % → applied in ~1 s (screen_brightness 77/255); drag 30→81 % → Manual, 207/255; Automatic switch → Schedule, adaptive mode back on. Screens: v4.2-settings-brightness-*.png.
- **Undo:** `git revert <this commit>`, restore the bridge (`cp /data/adb/ha/panel-bridge.sh.bak /data/adb/ha/panel-bridge.sh`, kill + restart it as in Phase 4c) and `tools/deploy-config restart`.

## Phase 6 — air quality (v4.3.1) — 2026-12-02
- **Source:** WAQI integration, added by the owner in the HA UI with their own free token (aqicn.org/data-platform/token). Station **Borivali East MPCB** (CPCB data, hourly; HA polls every 5 min). ~6–7 km from home.
- **India AQI:** WAQI reports pollutants as US EPA AQI sub-indices (pre-2024 breakpoints), not µg/m³. `custom_templates/aqi.jinja` converts sub-index → µg/m³ → CPCB National AQI; `packages/air.yaml` exposes `sensor.panel_pm2_5`, `sensor.panel_pm10` (µg/m³) and `sensor.panel_aqi` (India AQI; attributes category, dominant, pm25, pm10, us_aqi, station). Hidden (unavailable) if the station value hasn't changed for 4 h. Indicative: CPCB defines NAQI on 24 h averages, we use the latest hourly reading.
  - Check: US 109 / PM10 sub-index 57 → PM2.5 38.7, PM10 67.1 µg/m³ → AQI 67 Satisfactory (PM10).
- **UI:** main weather card: "● AQI 67 Satisfactory" under the temperature (colour = CPCB category). Weather sheet: Air Quality section (value, category, CPCB colour scale with marker, main pollutant, PM2.5/PM10 µg/m³, station) + attribution "Air: CPCB via WAQI". Dashboard: `aqi: sensor.panel_aqi` on the forecast card.
- **Undo:** `git revert <this commit>` + `tools/deploy-config restart`; remove the WAQI integration in the HA UI if wanted.

## Phase 7 — weather card, centred clock, AQI slot, now dot, content-sized sheets (v4.4.0) — 2026-12-02
Implements `docs/research/weather-layout.md` with the owner's decisions.
- **Sheets size to content:** pages no longer declare `h:`. `Sheet._make` wraps each page in `.page > .pc`; `Sheet._fit()` = header + `.pc` height + page padding, clamped to `innerHeight − 48` in JS, set as `--sh-h`; a ResizeObserver refits when content changes, `resize` refits on rotation, and no height animation during the 0.7 s zoom-in (`.nh`). Measured on the tablet and harness: Lights 523 px (was 592), Lamp 594 (620), Settings 734 (790), Play On 351 (376); Weather clamps at 752 landscape / 1232 portrait and scrolls. Blank band below the last row is now just the 28 px page padding. Push (Lights → Lamp) and Back verified on the tablet.
- **AQI slot:** fixed 30 px under the temperature, three states crossfading by opacity: skeleton (first 15 s after page load), value, quiet "AQI unavailable". A value that flips to unavailable is held for 2 min. Shared `aqiState()` also drives the Weather sheet section (now always present: value / skeleton / "No reading from the … station right now."). Harness: card top, `.aq` and `.days` positions identical in all states (zero layout shift). The unavailable and loading states are harness-only (HA state not changed).
- **Weather card:** hourly strip removed (the hourly forecast is still prefetched for the sheet). Layout = location, 84 px temperature, 48 px glyph + condition, AQI slot, rule, then 3 rows (Today + next 2) in 22 px type, 64 px rows spread over the remaining height. `hours:` removed and `days: 3` in `dashboards/panel.yaml`.
- **Now dot:** 14 px white dot with a 2 px dark ring on Today's range bar (card and sheet), clamped inside the day's fill, follows `weather.home` temperature. New token `wx-dot-ring` in Panel Light (`rgba(29,29,31,.55)`) and Panel Dark (`rgba(0,0,0,.5)`). Measured ring vs gradient 3.3:1 (light) / 3.6:1 (dark); white dot vs ring ≥ 6.9:1.
- **Clock area (Option A):** date and clock centred (date row is a `1fr auto 1fr` grid, battery + ⋯ in the right third; `.time` centred with an 11 px right margin to cancel the −11 px letter-spacing). Ink centre measured 0–3.5 px from the column centre at 10:58 and 1:11. Longest date ("Wednesday 30 September", 284 px) with the battery shown leaves 33 px to the cluster; portrait 800×1280 also fine. Left column is identical in full and mini layouts (Stage keeps it fixed), so both were checked once on the harness (mp=playing / idle).
- **Contrast (tablet screenshots):** light: day names 10.6, 22 px low temp 5.2, AQI category 5.3, 84 px temp 11.0; dark: day names 14.4, low temp 8.1, AQI category 8.1.
- **Screens:** `screens/v4.4-*.png` (main, weather/lights/settings/play-on sheets in both themes; lamp sheet and weather-AQI scroll in light). Appearance was Dark before testing and is Dark again.
- **Not verified on the tablet:** portrait (harness only), the AQI loading/unavailable states, sheet height animation smoothness (no frame-time capture), the mini layout on a real playing → idle transition.
- **Undo:** `git revert <this commit>`, then `tools/deploy-config restart`.

## Phase 8 — lights: scene highlight, drag-to-dim tiles, light detail, Music scene (v4.5.0) — 2026-12-02
Implements `docs/research/lights.md` with the owner's decisions.
- **Scene highlight:** `sceneMatch` / `activeScene` (±4 % brightness, ±200 K, hue/sat map form, tie-break by script `last_triggered`, optimistic 3 s highlight on tap, All Off never). **Bug found and fixed:** HA's YAML loader turns unquoted `on`/`off` in the dashboard `match:` into `true`/`false`, so the old highlight never worked on the tablet; the dashboard now quotes them and the code accepts both. Verified on the tablet: Relax, Focus, Night (bulb floor 10 % vs 8 %) each highlight alone, All Off none, a brightness drag clears it.
- **Tiles are sliders:** `bindTile` (tap / hold 450 ms / drag, slop 10 px), `.fill` layer, no separate bar; drag to the bottom/left = off (below 5 %), 10 % bulb floor otherwise. Tubelight icon rotated with `icon_rotate: -45`. Verified with `adb shell input`: tap toggles, 700 ms hold with an 8 px wobble opens the detail, 400 px swipe changed 45 to 90 %, a swipe past the bottom turned the Tubelight off and a swipe up turned it on again, a vertical swipe on a sheet row does nothing, a horizontal one dims.
- **Light detail:** 176 x 420 brightness pill, White | Colour (Lamp only), kelvin slider (gradient over each bulb's own range) + named presets (Tubelight: Warm 3000, no Candle), conic-gradient wheel, six favourites, no Effects. `bindSlider` gained an `inset` option. Wheel hs read back from HA within 1 deg.
- **Music scene:** `MusicSync` + `artColor()` in panel.js (client-side, only the non-admin kiosk session), `packages/music.yaml` (`input_boolean.panel_music_sync`, `script.panel_scene_music` snapshots the Lamp with `scene.create`, `script.panel_music_stop` restores it, automation ends the mode 2 min after the player is not playing, another after an HA restart). Stepped 5 x 300 ms fade, hs only (brightness stays the user's), 60 % at start (15 % at night). Stops without restoring when the user changes the Lamp from the panel (tile off, white/colour/power, another scene) or externally (lamp off, white, hue off by > 12 deg). Verified on the tablet with a fake player entity (real Spotify was paused by the owner): cover green -> 123 deg, next track red -> 357 deg via the short path, rapid skips coalesce, brightness drag keeps the mode, a favourite colour ends it (no restore), tapping Music again restores 45 % 3000 K, the 2-min automation also restored it. Extraction on the real cover: hue 122 (node test).
- **Contrast (tablet screenshots, both themes):** name ink 9.4:1 and status 6.1:1 on the amber fill; worst case (purple/blue/pink fills) computed 4.7:1 for the status at .8 alpha.
- **Not verified:** the Music mode with real Spotify playing (only a fake player), the night 15 % start, WiZ-app takeover, the mini-layout drag on a long real session, frame-time during drag. The panel never moved the owner's Spotify.
- **Screens:** `screens/v4.5-*.png` (dark and light). Appearance was Dark and is Dark; both lights were on, 115/255, 3000 K and are again.
- **Deploy gotcha:** HA serves /local with a 1-year cache; a same-version re-deploy needs Fully's cache cleared (`rm -rf /data/data/de.ozerov.fully/cache/*` as root after force-stop).
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`; remove `/data/debian/home/homeassistant/.homeassistant/packages/music.yaml` on the tablet (tar extraction does not delete) and restart.

## Phase 9 — media: art-tinted Now Playing, seek bar, one slider anatomy, Spotify sheet, idle play/pause (v4.6.0) — 2026-12-02
Implements `docs/research/media.md` with the owner's decisions (no photo slideshow).
- **Now Playing:** art 272 px (was 236), title 24 px, album line (`media_album_name`), meta centred on the art, the dead gaps closed (transport is now a 56/64 px row with 14 px air). Background tinted from the art: `artSample()` + the existing `artColor()` (one extractor shared with the Music scene), then `npTint()` clamps OKLCH per theme (Dark L .28-.36 / chroma <= .11, Light L .90-.93 / <= .08) as a two-stop gradient at 88 %, with a guard that moves L until the secondary ink on the worst backdrop is >= 4.6:1. Mono art = no tint. Reduce Transparency = opaque, Increase Contrast = none, Light = Spotify glyph in secondary ink. The idle face does not take the palette; the night face stays red. `np-art` tokens removed from the themes.
  - Node test (synthetic covers, worst-case backdrop): all 10 coloured covers >= 4.6 secondary / >= 7.5 primary in both themes. **Tablet screenshots** (median under each text box vs its ink, 7 covers x 2 themes, caption/device/title/artist/album/times): secondary 5.1 to 5.9, title 10.4 to 13.5, no failure. Real cover ("Flex", brown/orange) in Dark: min 5.9.
- **Progress:** 4 px at rest, 12 px while dragging, drag only (no tap-to-seek), seek once on release, 12 s optimistic hold until HA reports a newer position, times brighten while dragging, `role=slider` + `aria-valuetext`. Verified on the real player (paused): a drag from 1:10 to ~4:46 grew the bar, showed the times live, seeked on release and HA reported 4:46.
- **One slider anatomy** (`SLIDER_CSS`, `.sld` > `.tr` > `.fl`): thin (progress, volume), medium (Settings brightness), fat (lamp detail pill); shared tokens and spring; `bindSlider` gained `tap` / `onStart`. The track height animates (not a scale), so the end caps stay round; the wrapper is fixed height, so nothing moves. Lamp tiles untouched. **Outliers fixed:** on-state white and inks (`.lamp.on`, `.scene.active`, `.pw.on`) are tokens (`--on-bg/-ink/-ink-2/-glyph`), switch green `--ok`, check blue `--accent`; round buttons are two tiers (`--btn-s` 44: Close (56 px hit area), list, route; `--btn-l` 56: skip, route as CTA, power pill; play 64).
- **Spotify sheet** (`Pages.spotify`): list button beside the route button, and tapping the mini player's art. Playlists (48 via `media_player/browse_media`, a "Recent" group of up to 5 things started from the panel), Recently Played (tracks, de-duplicated, 24), Up Next (derived: a playlist/album started from the panel + shuffle off + current track found; hidden otherwise; no custom queue component). Header row = "Playing on X" that pushes Play On. Browse results cached 5 min. Covers from Spotify's CDN (the one remote-image exception, DESIGN.md §4), 48 px, created only while visible; memory +41 MB in the WebView with the whole list scrolled, back to baseline after closing.
  - **Verified as the non-admin Panel user** (the kiosk's own trusted-network login, run from inside the tablet; its refresh token was revoked afterwards): `browse_media` on the playlists returns 48 rows and the root 8 categories, and `homeassistant.update_entity` is allowed. No admin needed.
  - **Finding that shapes the UI:** the Spotify entity reports only SELECT_SOURCE (2048) while no device has a session, so `browse_media` and `play_media` are refused then. With no session the sheet shows "Playlists appear once Spotify is playing on a device." and a tap on a row first selects the last used device and waits (<= 9 s) for the session. That idle-start path is **not verified** (needs a cold Spotify).
  - End to end on the real tablet: tapping "Rnbish hiphop" (owned, 6 tracks) started it on the MacBook, closed the sheet, the card showed the real cover tinted brown/orange, Recent gained the playlist and Up Next listed the 5 following tracks. Followed playlists made by others open empty (Spotify's Feb 2026 change) but play; their Up Next is hidden.
- **Idle face:** a 64 px play/pause button on the Now Playing badge that does not wake the face (any other touch does); optimistic glyph held 12 s; `update_entity` at +1 s and +4 s (`Media.toggle/refreshSoon`, shared with the card's transport). Badge shows while playing and while paused for up to `collapse_after` (10 min), then hides. It drifts (340 s, out of phase with the face) and is brighter (60 %) when dimmed. Verified on the tablet: tap toggles real playback and the face stays; tap elsewhere wakes it. Bug found and fixed: right after tapping pause the badge hid for a moment (the optimistic state said paused while HA still said playing).
- **Playback / appearance restored:** the owner's Spotify was paused on "These Walls" (My Mac, 1:10, volume 81 %). Tests: one seek (restored to 70 s), one 2 s play/pause on the badge, one playlist start (about 3 s of audio) and a track restart to put "These Walls" back, then paused and seeked to 70 s. End state: paused, same track, 70 s, volume 81 % (unchanged), same device; the context is now the single track, not whatever it was before. Appearance was Dark and is Dark.
- **Not verified:** the idle-start path above, the night (red) badge, Reduce Transparency / Increase Contrast, the seek failure path, frame times, portrait. The panel's Recent list (kiosk localStorage `panel.spotify`) still holds "Rnbish hiphop" from the test.
- **Tablet facts learned:** the kiosk's renderer is `com.google.android.webview` (sandboxed_process0), not the 131 package; the design rule stays at 131. Deploy gotcha unchanged (clear Fully's cache for a same-version push).
- **Screens:** `screens/v4.6-*.png` (tinted cards in both themes, real cover, mono = no tint, mini, Spotify sheet light / dark / inactive / Recent / Up Next, progress and volume drag, Settings, lamp detail, idle badge playing and paused).
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`, then clear Fully's cache (`am force-stop de.ozerov.fully; rm -rf /data/data/de.ozerov.fully/cache/*`, relaunch). No HA config besides the removed `np-art` theme tokens.

## Phase 10 — fixed layout: resting Now Playing, fixed glass lamp tiles (v4.7.0) — 2026-12-02
Owner's design notes: the layout must not change shape with playback, and the solid white + orange tile clashed with the glass.
- **No collapse:** the v4.1 mini player and tall tiles are gone (Stage, `setMini`/`setTall`, morph CSS removed). Now Playing is always the big card. With no Spotify session it shows a **resting face**: "Last Played", the last track's title/artist/album and art, dimmed (art .6, text .75), and one prominent **Resume on <device>** pill in place of the transport; volume hidden, route button quiet.
  - The last track is stored in the kiosk's localStorage (`panel.spotify` → `last`), with the art as a 272 px centre-cropped JPEG, because HA's art proxy stops serving once the session ends. Nothing shows until the kiosk has seen one track (then the old "Not Playing" face).
  - Resume: select the device it last played on (if Spotify still lists it; else last used / first listed), wait ≤ 9 s for the session, `media_play`; failure flashes "Open Spotify on a device, then try again".
- **Lamp tiles:** fixed 136 px (`--tile-h`), never stretched. Glass like every other card; the fill is translucent white (`lamp-fill`: Dark .72, Light .96) clipped to the brightness (`clip-path`, was `transform`); the content is drawn twice (`.ink` inside `.fill`, aria-hidden) so ink is dark exactly over the fill and light elsewhere. Only the icon circle takes the bulb's colour (WiZ kelvin / rgb) with a 24 px glow; an on tile gets a 15 % wash of it. `pastel()` removed. Same tile in the Lights sheet.
  - Dark .72 instead of the suggested .55: .55 gives ~4.6:1 for the status ink over the darkest wallpaper, .72 gives ~6:1 (computed).
- **Not added:** the scenes row under the tiles: with fixed tiles in the fixed 190 px row there is no leftover space.
- **Verified:** harness (fake hass, both themes): media card 496 px tall playing and resting, tiles 279×136 in both; Resume calls `select_source` with the last device; Lights sheet tiles. Tablet: deployed, main page with real Spotify paused (screens/v4.7-main-paused-dark.png), two-ink split on the Lamp at 45 %.
- **Not verified on the tablet:** the resting face and Resume against a cold Spotify (owner's music was in use), the light theme, drag on the clip-path fill frame times.
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 10.1 — refresh Spotify at track end (v4.7.1) — 2026-12-02
- **Why:** song changes showed up to 10 s late. HA polls Spotify's Web API (no push), via the 10 s `panel_spotify_fast_poll`; not hardware or Wi-Fi.
- **What:** the media card's 1 s tick: when the estimated position reaches the track's duration while playing, `Media.refreshSoon` (update_entity at +1 s and +4 s). Once per track run (key = track id + start time, so a seek or a repeat re-arms it). ~2 extra API calls per song vs 360/h from the poll; owner declined faster polling (rate limits). Changes made on another device (skip/pause) still take up to 10 s.
- **Verified:** harness: 3 s before the end → exactly 2 update_entity calls, none afterwards. Deployed; not seen on a real track change (Spotify was idle).
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 11 — power key: single press = screensaver, double press = off (v4.8.0) — 2026-12-02
- **Owner asked:** the lock button should show the screensaver, while keeping the power menu on long press, and moving "screen off" to a double press. This replaces the Phase 2 decision to leave the power button alone.
- **How (key is only read, never remapped):** `device/power-key.sh` → `/data/adb/ha/power-key.sh`, started by `/data/adb/service.d/power-key.sh`. It reads `getevent -l /dev/input/event0` (qpnp_pon: KEY_POWER and KEY_VOLUMEDOWN) and only acts on KEY_POWER:
  - single press with the screen on: waits for Android's own sleep (backlight `panel0-backlight` = 0, ~0.47 s), sends `KEYCODE_WAKEUP`, POSTs the local-only webhook `panel-power-key`. HA (`packages/kiosk.yaml`) presses `input_button.panel_screensaver`, and panel.js (`PanelAmbientCard.set hass`) calls `Ambient.show(true)` when that button's state changes (not over an open Alert).
  - single press with the screen off: a normal wake; nothing else happens.
  - double press (second press within 0.45 s of the release): after 0.6 s, `KEYCODE_SLEEP` if the screen is on.
  - held > 0.6 s: ignored (One UI power menu, `function_key_config_longpress` unchanged).
- **One UI double press:** it was set to launch the camera (`function_key_config_doublepress=1`, the camera package is installed). Now `settings put global function_key_config_doublepress 0`, also set again on every boot by the service.d script.
- **Measured:** with or without One UI's double press, the screen goes off ~0.47–0.50 s after a single press, so the blink can't be removed without remapping the key (not done: it changes system files and risks losing the only physical sleep/power-menu key).
- **Verified on the tablet** with real kernel key events injected through `sendevent` on event0. All four cases pass: single → face shown (screenshot), double → Dozing, long press → "Tablet options" power menu, press from off → Awake on Fully with nothing logged. Not yet tried with a finger on the physical key.
- **Undo:** `touch /data/adb/ha/power-key.disable` then press the key once (the loop exits on the next event; or kill the pid in `/data/adb/ha/power-key.pid`), `rm /data/adb/service.d/power-key.sh /data/adb/ha/power-key.*`, `settings put global function_key_config_doublepress 1`, `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 11.1 — power key without the blink: key remap (v4.8.1) — 2026-12-02
- **Owner asked** for the screensaver straight away, without the black blink, and approved a key-map Magisk module plus a reboot.
- **Module** `panel-powerkey` (source `device/magisk-panel-powerkey/`, installed at `/data/adb/modules/panel-powerkey/`): overlays `/system/usr/keylayout/Generic_internal.kl` (the layout qpnp_pon uses, per `dumpsys input`) with one line changed: `key 116 POWER` → `key 116 F12 WAKE`. Android no longer sleeps on the key, and the WAKE flag still wakes the screen from off. File context set to `system_file` like the stock file. Magisk 31.1.
- **Watcher** (`device/power-key.sh`): at start it picks **remap** mode when the live key map has `key 116 F12`, otherwise **stock** (the Phase 11 behaviour). In remap mode:
  - single press, screen on: POST the webhook on release → idle face. Measured: the backlight never reached 0 (no blink); screenshot taken.
  - double press: `KEYCODE_SLEEP` (the face shows briefly in between).
  - press with the screen off: wakes (WAKE flag) and nothing else. It stays awake (checked for 20 s).
  - hold > 0.5 s: `input keyevent --longpress KEYCODE_POWER` → One UI "Tablet options" (logcat `powerLongPress … onShowDialog`).
- **Bug found and fixed:** the background `curl` exited during `read -t`, and its SIGCHLD made the read return early, so a double press counted as two singles. `curl` is now double-forked `( … & )`.
- **Verified** after the reboot, with injected kernel events over wireless adb: single (no blink), double → Dozing, off → wake, hold → power menu (3/3 runs, and again in a full single → double → off → hold run). One earlier hold run ended Dozing, right after the watcher restart; it did not reproduce in 4 later runs. Not yet tried with a finger on the physical key in remap mode.
- **If the watcher is not running:** the key only wakes the screen. Forced restart (Power + Vol Down ~7 s) is handled by the PMIC and is unaffected; adb still works.
- **Undo:** `su -c 'touch /data/adb/modules/panel-powerkey/remove'` and reboot. The watcher then starts in stock mode (Phase 11). For a full removal, also follow the Phase 11 undo.

## Phase 12 — Now Playing card: play/pause flips at the tap (v4.8.2) — 2026-12-02
- **Owner report:** playback reacts quickly to the panel's play/pause, but the UI flips afterwards. Cause: the card's play button called `media_play_pause` and repainted only from HA's state, which arrives with the +1 s `update_entity` plus Spotify's API delay (1–2 s). The idle face's badge already used the optimistic `Media.toggle` / `Media.isPlaying` (v4.6); the card did not.
- **Fix:** the card's play button now uses `Media.toggle`, and `_update` and `_pos` read `Media.isPlaying`. The glyph, the "Now Playing"/"Paused" headline, the art scale and the progress bar change on the tap. While HA hasn't confirmed (`Media.pending()`, ≤ 12 s), the bar freezes at the tap for a pause and runs from the tap for a play. The card's 1 s tick repaints when an optimistic state starts (e.g. from the idle face) or lapses. On a Spotify error the card reverts and flashes "Spotify couldn’t do that right now".
- **Not verified on real playback:** Spotify was paused on the owner's MacBook at 100 % volume, so no play test was run. Deployed, the panel loads, no console errors.
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 12.1 — play/pause: explicit commands, no false "couldn't do that" (v4.8.3) — 2026-12-02
- **Owner report:** "Spotify couldn’t do that right now" after pausing. HA's log showed 6 × `SpotifyForbiddenError 403 "Player command failed: Restriction violated"` (17:42–17:43), mostly from `async_media_play` while the owner was pausing.
- **Cause:** `media_play_pause` makes HA choose play or pause from its own state, which lags Spotify by up to the 10 s poll. HA thought the music was paused, so it sent play to a playing player, and Spotify refused. HA hands the frontend only "Unknown error" for this.
- **Fix (`Media.toggle`, used by the card and the idle face):** send `media_play` / `media_pause` according to what the UI showed when tapped. On a rejection, `update_entity`, wait 400 ms, and flash/revert only if Spotify is not already in the wanted state. `media_play_pause` is no longer used anywhere.
- **Verified:** deployed, syntax OK. Not yet exercised against a live 403 (the owner was using Spotify).
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 13 — iOS battery glyph, none on the idle face (v4.8.4) — 2026-12-02
- **Owner asked** for the battery as in iOS 16+ (the number inside the box), and no battery on the screensaver.
- **Glyph** (`battGlyph`/`BATT_CSS`/`paintBatt`): a rounded body (38 % currentColor track) whose fill is the level. The number is drawn twice, light over the track and dark (rgba(0,0,0,.82)) clipped to the fill, so it reads across the fill edge. Charging adds a bolt after the number and a green fill; Low Power yellow; ≤ 20 % red. The separate "NN%" text is gone from the date row and the charging island. Sizes: date row 19 px, island 20 px.
- **Idle face:** the battery (number + glyph) is removed, including the night-red rules.
- **Verified:** deployed. With `dumpsys battery unplug` the date row shows "80" inside the glyph (screenshot checked), then `dumpsys battery reset`.
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 13.1 — slimmer battery, alignment pass (v4.8.7) — 2026-12-02
- **Battery glyph** was too thick (21 px tall, ~75 % of the date's cap height). Now 2.05 × .92 em (39 × 17 px at 19 px), radius .3 em, digits .7 em / 650, nub .1 × .32 em.
- **Alignment check** (tablet screenshots, 1.5 px per CSS px):
  - Date row: the battery, the date's caps and ⋯ share a centre line (±1 px). The date is centred over the clock; ⋯'s right edge = the weather card's right edge; the outer margins are 48 px on both sides; the media card's content edges line up (header, art, progress, transport).
  - **Fixed:** the gap between the two lamp tiles was 14 px (21 phys) against a visible column gutter of ~27 px (41 phys: grid-gap 18 + layout-card margins). It is now 27 px, measured at 42 phys.
  - Left as is: the date row's centre sits 6 px above the "Now Playing" header row's centre, so that ⋯'s top lines up with the media card's top edge. The "Lights ›" header is inset 6 px (its pill hit area).
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 14 — ⋯ is a More menu (v4.9.2) — 2026-12-02
- **Owner asked** whether Apple uses ⋯ to open settings. A web search found that Apple's HIG has the "More" button (`ellipsis.circle`) **only as a pull-down menu**. Opening a screen directly from it is not the pattern. The owner chose to keep ⋯ and make it a menu.
- **`Menu`** (new, shadow host z 13): an iOS pull-down anchored under the button, right-aligned to it, growing from the button (sheet spring); material = sheet tokens; rows 50 px; checkmark leading, icon trailing, group separators; tap outside closes; reduced motion/transparency handled. Items: **Show Idle Screen Now**, **Dim at Night** ✓, **Auto-Brightness** ✓ (`input_select.panel_backlight_override` Schedule ⇄ Manual; only if the helpers exist), **Settings**. ⋯ is now `aria-label="More" aria-haspopup="menu"`. The idle face won't open over the menu.
- **Bug found and fixed (from v3.x):** the Settings sheet used `querySelector(".sw2")` for Dim at Night, but the first `.sw2` is Brightness → Automatic. The Dim at Night switch never showed its state, and tapping Automatic also flipped Dim at Night. It is now `.sw2.ndim`.
- **Hardening:** `Ambient.show` no longer bails when `shown` is set but the face isn't on screen (`.on` missing), and a throwing `paint()` can't leave `shown` stuck. Twice during testing, "Show Idle Screen Now" did nothing while the owner was also handling the tablet (it came unplugged at 18:54, and the panel user sent next-track at 18:54:14 and pause at 18:55:12). Not reproduced in 3 later runs; this is the only stuck path found.
- **Test side effect, restored:** at 18:54:25 a test tap while Settings was open hit the brightness slider (Manual 6 %). It was restored at 18:54:45: Schedule, pct 38, the bridge back on `auto`.
- **Verified on the tablet:** the menu renders under ⋯ with the correct checkmarks; tap outside closes it; Settings opens the sheet; Dim at Night toggles off and back on via the menu (checkmark follows); Show Idle Screen Now shows the face (v4.9.2); the Settings sheet now shows Dim at Night on.
- **Deploy gotcha hit again:** a same-version push (4.9.0) was not picked up; always bump `?v=`.
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 14.1 — battery digits in one colour (v4.9.3, 2026-12-02)
- Owner: at 66 % the number inside the battery was split into two colours at the fill edge and looked cut.
- Fix: removed the second (clipped) text layer; the digits (and charging bolt) are always dark ink, the empty track is lighter (38 % → 52 % white) so dark digits read over both halves, as iOS dark mode. Tip opacity matched.
- Verified: screenshot at 66 % on battery, digits solid and legible.
- Undo: revert this commit, redeploy.

## Phase 14.2 — panel-picked songs play inside their album (v4.9.4, 2026-12-02)
- Owner: Next after picking a song from the panel's Recently Played gave no song; in the Spotify app the same goes into that song's radio.
- Findings: Spotify's Web API has no radio/station/autoplay command (Start/Resume Playback takes only album/artist/playlist contexts or track URIs; `spotify:station:`/`spotify:radio:` URIs are accepted and silently ignored; Recommendations and Spotify-owned playlists are restricted for new apps since 2024-11-27). The Mac app's Autoplay was off; with it on, Next at the end of an app-started album goes into radio (owner confirmed). Songs started through HA did not autoplay in tests.
- Owner chose option 1: a song picked on the panel plays inside its album, so Next continues the album.
- New: `custom_components/panel_spotify` (service `panel_spotify.play_in_album {track}`) uses the Spotify integration's own client: looks up the track's album, starts the album at that track (`offset`), falls back to the track alone. Loaded by `panel_spotify:` in configuration.yaml. panel.js uses it for `spotify:track:` items when the service exists.
- Verified: service registered after restart; call returns OK with no log errors. Not yet confirmed end-to-end: the one test overlapped the owner using Spotify (and its final pause paused the owner's music).
- Undo: revert this commit, remove `custom_components/panel_spotify` from the tablet config dir, redeploy.

## Phase 15 — volume keys control Spotify's volume (v4.10.1) — 2026-12-03
- **Owner asked** for the tablet's volume keys to change the Spotify volume, and chose remap + reboot (no Samsung volume popup, the tablet's own volume untouched).
- **Keys:** Vol Down = scan 114 on `qpnp_pon` (event0, shared with the power key), Vol Up = scan 115 on `gpio-keys` (event5, layout `gpio-keys.kl`). Neither auto-repeats in the kernel (only DOWN/UP).
- **Module** `panel-powerkey` v2: `Generic_internal.kl` 114/115 → F10/F11, plus a new `gpio-keys.kl` overlay (stock copy, 114/115 → F10/F11), context `system_file`. Android ignores F10/F11. v1 layout backed up at `/data/adb/ha/Generic_internal.kl.v1.bak`.
- **Watcher** `device/volume-key.sh` → `/data/adb/ha/volume-key.sh`, started by `/data/adb/service.d/volume-key.sh`: one `getevent` loop per key; press = one step, hold = a step every 0.18 s after 0.4 s (cap 40). Each step POSTs the local-only webhook `panel-volume-key` `{"dir":"up"|"down"}` (double-forked curl, as in power-key.sh). Works with the screen off.
- **HA** (`packages/kiosk.yaml`): `kiosk_panel_volume_key` (queued) runs only while Spotify reports `volume_level`. The first press of a run does `update_entity` first so it counts from Spotify's real volume; presses within 4 s count from `input_number.panel_volume_target`. Step 5 %, clamped 0–100. It sets the target, then presses `input_button.panel_volume_key`. `kiosk_panel_volume_sync` (triggered by that button) sends `volume_set`, at most every 0.3 s, always ending on the latest target, then `update_entity` after 1 s.
- **Bug found and fixed:** the sync first triggered on the target's state; a step landing on the value the target already held (left from an earlier run) never reached Spotify. It now triggers on the per-step button.
- **Panel** (`VolHUD`): an iPadOS-landscape volume capsule at the top edge (the keys are on the top edge; the display is native landscape, Rotation0), fill from the left, glyph by level, rubber-band at 0/100, hides 1.5 s after the last press, 55 % opacity in the night window, over the idle face too. The Now Playing slider follows the target at once (3 s lock).
- **Verified on the tablet** after the reboot, with kernel events injected through `sendevent`: short down/up = ±5 %, 1 s holds = 5 steps each (81 → 56 → 81), a stale-target press lands correctly, the tablet's music volume stayed at 8/15, the power watcher still starts in remap mode, and the HUD shows (screenshot). Spotify ended where it started (81 %, MacBook). Not yet tried with a finger on the physical keys. The HUD's horizontal position (right: 260 px) is a guess at where the keys sit.
- **v4.10.2:** the bar moved to the top-left (`left: 96px`), under the keys as mounted (owner: top edge, left side). `tools/deploy-config` now relaunches Fully with `am start -n …/.FullyActivity`: after the v4.10.2 deploy `monkey` left it force-stopped and the launcher showed (fixed by hand with `am start`).
- **v4.10.3:** the rocker measured by touch (owner tapped under each end; the display is natively portrait shown at rotation 1, so screen = (raw Y, 1199 − raw X)): x 241–458 phys = 161–305 CSS px (~27 mm). The bar is now 160 px wide at left 153 (centre 233), screenshot checked. Samsung publishes no button positions.
- **v4.10.4:** the v4.10.3 measurement was wrong: its "left end" tap was a stray touch. The owner reported the bar ended where Vol Up starts (470 phys), and a single tap under the end of Vol Down gave x 611 (y 27). The bar now spans the rocker exactly: 313–407 CSS px (94 wide), glyph-lit threshold 39 %. Screenshot checked.
- **v4.10.5:** v4.10.4 was still wrong. The owner tapped under the centre of each key: Vol Up x 455, Vol Down x 622 phys (top edge), so the centres are 167 phys (~20 mm) apart. The bar is half a key (~40 phys) past each centre: 415–662 phys = 277–441 CSS px (164 wide). Screenshot checked. Tip: the recorder logs the coordinates before BTN_TOUCH DOWN; screen = (raw Y, 1199 − raw X).
- **v4.10.6:** owner confirmed the alignment. The fill now grows from the Vol Down end (right) toward Vol Up (left), so pressing Up grows it toward the key pressed; the glyph moved to the right end. Screenshot at 75 % checked.
- **Undo:** `touch /data/adb/ha/volume-key.disable` and `rm /data/adb/service.d/volume-key.sh /data/adb/ha/volume-key.*`; restore the module's v1 layout (`cp /data/adb/ha/Generic_internal.kl.v1.bak /data/adb/modules/panel-powerkey/system/usr/keylayout/Generic_internal.kl`, `rm …/gpio-keys.kl`) and reboot; `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 16 — Spotify: shuffle/repeat, Like, real Up Next, Add to Up Next, Sleep Timer (v4.11.0) — 2026-12-03
- **Owner asked** for items 1–5 from a research pass on the Feb 2026 Spotify Web API (Dev Mode: batch, browse and artist top-tracks endpoints removed; library is now generic `/me/library` with URIs; search capped at 10; player and queue endpoints unchanged; still no radio).
- **Shuffle / Repeat** (card): 44 px buttons at the two ends of the transport row (grid `44 | trio | 44`), filled ink when on, repeat cycles off → all → one (`mdi:repeat-once`). Optimistic for 8 s (`_mo`), disabled without SHUFFLE_SET/REPEAT_SET (no session) and hidden on the resting face.
- **Like** (card): heart under title/artist/album. Status from `panel_spotify.library_status` (cached per URI in `SPX.liked`), toggle via `panel_spotify.set_saved` (optimistic, bouncy pop). **HA's Spotify integration never asks for `user-library-modify`**, so saving needs a one-time re-link. The component patches the config flow's `extra_authorize_data` to add that scope (it does NOT touch `SPOTIFY_SCOPES`: the integration refuses to load when the token lacks any listed scope). Until re-linked, a tap says "Re-link Spotify in Home Assistant to use Like". `panel_spotify.request_library_access` starts the reauth flow (started 2026-12-03 01:42; the owner completes it in HA → Settings → Spotify "Reconfigure/Re-authenticate").
- **Up Next** (sheet): Spotify's real queue (`panel_spotify.queue` = GET /me/player/queue, 20 items, title + artists + cover), reloaded on track change and after an add. The derived Up Next remains only as a fallback if the service is missing.
- **Add to Up Next** (sheet): a quiet 44 px `mdi:playlist-plus` button on track rows (Recent, Recently Played) → `panel_spotify.add_to_queue` (POST /me/player/queue); check + note on success. Spotify can't remove or reorder (footer says so).
- **Sleep Timer**: `packages/sleep.yaml` — `timer.panel_sleep`, `script.panel_sleep_set {minutes: 0 | -1 | N}`, `script.panel_sleep_fade` (10 steps over 30 s, pause, restore volume), `input_boolean.panel_sleep_eot`, `input_number.panel_sleep_volume`; automations: finish → fade (or immediate pause for End of Track), End of Track follows a skip. Panel: `Pages.sleep` (Off, 15/30/45 min, 1 h, End of Track; pushed from the Spotify sheet's new "Sleep Timer" row or ⋯ → Sleep Timer), and "☾ 15 min" after the card's headline while it runs.
- **Bug found and fixed in testing:** a script variable holding `states.<entity>.attributes` arrives as a string → `UndefinedError`; End of Track now computes the remaining time in one template.
- **Verified on the tablet** (owner was listening, so only non-destructive tests): queue service returns the real 20-item queue; library_status OK (`can_save:false` before re-link); set_saved refuses with `needs_library_access` (no change made); 15 min timer starts, the card shows "☾ 15 min", Off cancels; End of Track computed 23 s for a song at 209/238 s, cancelled before it fired. Screenshots `screens/v4.11.0-*.png`.
- **Not yet exercised:** the 30 s fade + pause + volume restore, shuffle/repeat taps, Add to Up Next and Like against live playback (all would have changed the owner's music).
- **Test side effect, restored:** the wake tap for the first screenshot (1700,1150) landed on the Tubelight tile and switched it off at 01:39:50; turned back on at 01:40 (3000 K, brightness 115).
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`; on the tablet remove `packages/sleep.yaml` if the revert doesn't.
- **2026-12-03 follow-up:** the owner completed the Spotify re-link; the token now has `user-library-modify`. Verified: `set_saved` true then false on an unliked track ("Superstar"), status followed both times, library left as it was. Kiosk relaunched so the page drops its cached "can't save".

## Phase 16.1 — Now Playing pared back to Apple Music (v4.12.0) — 2026-12-03
- **Owner:** the features are good, but the card is no longer minimal and the heart sticks out.
- **Review:** v4.11 added three control styles to one card: a lone outlined heart in empty space, five glyphs in the transport row, and two filled discs beside the volume. Apple Music's Now Playing keeps the transport trio and volume. Favourite, Shuffle and Repeat are behind ⋯ (a pull-down), and its bottom row is plain glyphs.
- **Changes:** shuffle and repeat buttons and the heart removed from the card; the transport is the trio again. The bottom-row buttons (library, Play On) are plain glyphs, and a new ⋯ opens the existing `Menu` pull-down: Add/Remove Liked Songs | Shuffle ✓, Repeat ✓, Repeat One ✓ | Sleep Timer (time left). `Menu` now opens upward when there is no room below (`--oy` transform origin). `Island.note(icon, text)` confirms a Like. The Sleep Timer row in the Spotify sheet and the clock ⋯ entry were removed, so there is one entry point. Items show only when available (Like once its status is known; Shuffle/Repeat with a session). ⋯ is hidden on the resting face.
- **Verified:** screenshots `screens/v4.12.0-home.png` and `v4.12.0-menu.png` (menu grows upward, groups and checkmarks correct). Menu actions not tapped (the owner was listening).
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.
- **v4.12.1:** at the owner's request, the title, artist and album sit at the artwork's bottom edge (`.meta { align-self:flex-end }`, -4 px for the descender) instead of being centred, as in Music's widget and Lock Screen. Screenshot `screens/v4.12.1-home.png`: the album line's baseline is on the art's bottom edge.

## Phase 17 — compact Now Playing + full player sheet (v4.13.0, v4.13.1) — 2026-12-03
- **Owner:** keep the main page minimal. A tap anywhere on the Spotify box (with a squeeze animation) should open a detailed Spotify panel holding everything, the volume included.
- **Card modes** (`PanelMediaCard`, config `mode`): *compact* (main page, default) hides the volume row, shuffle/repeat, ♥/☾ and the library/route buttons. The progress is display-only (`pointer-events:none`). A pointerdown anywhere except a button adds `.squeeze` (scale .96, snappy spring), cancelled by a 12 px move or by leaving the card; release opens `Sheet.open({type:"nowplaying"}, cardRect)`. *Full* (in the sheet): art 300, ♥ and ☾ (`.cb` in the caption), shuffle/repeat flank the trio (`.ctl` grid), volume row; the device name and the library/route buttons are hidden because the library column has Play On. Only the compact instance is `Media.card`.
- **`Pages.nowplaying`:** a grid of a full-mode `panel-media-card` (580 px) and `Pages.spotify({stay:true})` (its own scroll column; `stay` keeps the sheet open after playing). `Sheet` supports a per-page width (`wide`, `--sh-w`, animated). Pushed pages (Play On, Sleep Timer) return to 600, and the zoom origin scale uses the current width.
- The v4.12 ⋯ menu was removed (everything it held is a direct control in the full player). Island.note stays available.
- **v4.13.1:** compact art 272 → 316, title 23 px, progress margin 24, to fill the height the volume row gave up.
- **Verified on the tablet:** screenshots `screens/v4.13.0-player.png` (full player: tint, ♥/☾, seek, shuffle/repeat, volume, library) and `v4.13.1-home.png` (compact). The tap on the card's empty area opened the player. Not exercised: tapping the controls inside the player (the owner was listening), and the resting face (nothing playing) in compact mode.
- **Undo:** `git revert <these commits>`, `tools/deploy-config restart`.
- **v4.13.2 (bug):** the owner tapped ♥ by mistake; the song was saved and the heart vanished. Cause: the liked state was the class `.on`, and `.glass.full .cap .on { display:none }` (written to hide the device label) also matched the heart inside the caption. The Sleep Timer moon had the same bug while a timer ran. The state class is now `.lit`. The accidentally liked track ("Twin Peaks Theme - Instrumental", spotify:track:7FO7BolIZsl1o8DDSjeOph) was removed from Liked Songs. Verified: screenshot `screens/v4.13.2-liked.png` shows the filled heart (the track was liked for the screenshot, then un-liked; status false afterwards).
- **v4.14.0:** the owner found the art and the lamp tiles too big and asked to try the song under the image. Compact card: art back to 272 (the pre-v4.13 size), centred, with title (22 px, one line) and artist (17 px) centred under it; the album is omitted (it is in the full player). Lamp tiles 136 → 104 px and the lights grid row 190 → 158, so the media card gains 32 px (portrait rows 544 → 576). Screenshot `screens/v4.14.0-home.png`: the weather card and lamp tiles still share a bottom edge.
- **v4.14.1 (bug):** the owner reported that tapping the card also tapped a Recent row in the sheet (it played it). Cause: the compact card opened the sheet on `pointerup`, so the browser's following `click` was dispatched to the sheet row now under the finger. Fix: the card arms on pointerup and opens on `click`. `Sheet` also swallows clicks (capture phase) for 400 ms after `open()`, so no opener can tap through. Verified: tapped the card where the sheet's "Playing on" row lands; the sheet opened, the row did not react (no Play On page), and the track was unchanged. Screenshot `screens/v4.14.1-open.png`.
- **v4.14.2–4.14.3 (bug):** the owner reported that the player sheet looked broken with nothing playing. Cause: on the resting face `.glass.rest .ib {display:none}` hides shuffle/repeat, and grid auto-placement then slid `.mid` (with Resume) into the 44 px shuffle column, squashing Resume into a blob at the left. Fix: explicit `grid-column` for shuffle / `.mid` / repeat. At rest in the player, the sleep moon is hidden and the empty volume row removed (Resume sits centred in the free space). The library hides "Add to Up Next" without a session (`.nosess`). Verified with Spotify genuinely idle: screenshots `screens/v4.14.2-rest-home.png` (compact card fine) and `screens/v4.14.3-rest-player.png`.

## Phase 18 — Now Playing flips to show the details (v4.15.0–4.15.2) — 2026-12-03
- **Owner asked** whether the tablet can flip the box to show all the details on the back, without the full-size art, reliably. Assessment given first: GPU cost is trivial (one transform per tap), and the risk is Chromium's backdrop-filter under 3D transforms. Built that way and the owner said try it.
- **Mechanics** (`PanelMediaCard._turn`): rotateY 0→90° (160 ms, ease-in), toggle `.flipped` at the midpoint (same elements, CSS re-layout: no second copy), −90→0° (340 ms, slight overshoot). `.turning` drops backdrop-filter and uses `--glass-solid` for the turn. A tap mid-turn is queued (`_turnQ`); Reduce Motion = 160 ms crossfade; the back flips home after 45 s untouched (`_flipIdle`, reset by any touch on the card). The tap handler ignores buttons and sliders. Opening on click (v4.14.1) is kept.
- **Back layout:** the full-mode bits (♥ ☾, seek, shuffle/repeat, volume + Library + Play On) on a 64 px-thumbnail header, plus **Up Next** (first 4 of `panel_spotify.queue`, refreshed per track, `_upNext`). ☾ opens the Sleep Timer sheet itself when no sheet is open.
- **Bug found in testing:** taps did nothing. HA's log (frontend errors are reported there: `Uncaught error … TypeError: this._flip is not a function`) showed that `this._flip` was already the art crossfade's boolean, which overwrote the new method on the first art change. Renamed it to `_turn`. Tip: the kiosk's JS errors appear in home-assistant.log under `frontend.js.modern`.
- **Verified on the tablet:** a screen recording (12 fps) shows the turn to edge-on, the swap and the turn back; the back (`screens/v4.15.2-back.png`) shows all controls and 4 Up Next rows with covers; tapping empty space on the back flips home; a fast double tap ends on the front; no uncaught errors in HA's log afterwards. Playback was paused by the owner; no controls were pressed in testing.
- **Undo:** `git revert <this commit>`, `tools/deploy-config restart`.

## Phase 18.1 — scrolling library on the card's back (v4.16.0, v4.16.1) — 2026-12-03
- **Owner:** make the back scrollable and put all the other details there too.
- **`.lib`** (the back, under the volume row): flex:1 scroller (`touch-action: pan-y`, overscroll contained, mask fade at its edges, no scrollbar) with sections *Up Next* (queue, 10), *Recently Played* (browse, 15, de-duplicated, Add to Up Next on tracks) and *Playlists* (browse). Each section repaints only when its list changes. Covers load via an IntersectionObserver rooted on the scroller. Browse is loaded only while flipped, at most once a minute, on top of SP's 5 min cache. Taps: row = `SP.play` (shared with the sheet: select the last device if there is no session, play_in_album for tracks); `.qa` = add_to_queue. Taps inside `.lib` never flip the card. The Library button is hidden on the back.
- **Refactor:** `SP.play(ent, it)` now holds the play logic used by the sheet and the card.
- **v4.16.1:** with no session (browse unavailable), *Recently Played* shows the panel's own memory (`SP.mem().recent`), so the idle back isn't empty. The note now says playlists appear once Spotify plays, and sits after the sections.
- **Verified on the tablet** with Spotify idle (`screens/v4.16.1-back-rest.png`): rows with covers, scroll fade, no add-to-queue without a session, no uncaught errors. **Not yet seen while playing** (Up Next / Spotify's Recently Played / Playlists on the back); the same services feed the sheet, which was verified earlier.
- **v4.17.0:** the owner reported a big gap on the resting back (the volume row kept only the Play On button), and too much scrolling to reach Playlists. Resting back: `.vol` and `.prog` are removed, Play On is a caption button (`.cbb.rte`, resting back only), and Resume sits under the song. Library: a segmented control `.lsg` (Up Next | Recent | Playlists; Up Next only with a session; remembered in `SP.mem().tab`) shows one list at a time (`.lib[data-tab]`), with section headers hidden and a per-tab empty note. Verified idle (`screens/v4.17.0-back-rest.png`, `v4.17.0-back-playlists.png`); the tab was left on Recent.

## Phase 19 — the weather widget flips (v4.18.0) — 2026-12-03
- **Owner:** the same flip animation for the weather card.
- **Shared flip:** `flipCard(g, to, swap, done)` + `TURN_CSS`, used by `PanelMediaCard._turn` and the new `PanelForecastCard._turn` (queued second tap, 45 s auto-return via `_idle`).
- **Weather back:** `Pages.weather` is built on flip (it subscribes to the forecasts while it exists) and destroyed on the return; it's mounted in `.wsc` (a scroller with an edge fade, `touch-action: pan-y`; the hourly strip keeps pan-x). Its CSS moved out of SHEET_CSS into `WXP_CSS` (used by the sheet as before), included on the card inside `@scope (.wsc)` because `.days`, `.aqv`, `.tp`, `.cd` exist on both faces. The front's `.days` rules are now `.glass > .days`. Sheet tokens are mapped to card tokens on `.wb`. The header line shows place, now and H/L. The tap opens on click (no tap-through), and taps inside `.wsc` are ignored.
- **Verified on the tablet:** screenshots `screens/v4.18.0-wx-back.png` and `-scrolled.png` (hourly, 6-day, air quality); a sideways swipe on the hourly strip scrolls it without flipping; tapping the header flips home; no uncaught errors.

## Phase 19.1 — new song's art/title show in ~1 s, not ~10 s (v4.18.1) — 2026-12-03
- **Owner:** the album cover takes a long while to update after choosing another song on the tablet (card flipped).
- **Cause (read in HA's code):** `homeassistant.update_entity` on the Spotify entity calls `coordinator.async_request_refresh()`, which is debounced (`REQUEST_REFRESH_DEFAULT_COOLDOWN = 10`, immediate first call). `panel_spotify.play_in_album` ended with that debounced refresh, which ran before Spotify had switched and started the 10 s cooldown. The panel's `Media.refreshSoon` (+1 s, +4 s via update_entity) was then held to ~10 s, so the title and art arrived ~10 s late. HA's own player commands avoid this with `async_refresh_after` (sleep, then the direct `coordinator.async_refresh()`).
- **Fix:** new service `panel_spotify.refresh` (direct `async_refresh`). `play_in_album` now sleeps 0.6 s, then refreshes directly. `Media.refreshSoon` uses `panel_spotify.refresh` at +0.7, +2 and +4.5 s (falls back to update_entity if the service is missing). The 10 s fast poll stays on update_entity.
- **Verified:** two `panel_spotify.refresh` calls 1.5 s apart each updated the entity at once (media_position_updated_at 21:55:59.9 and 21:56:01.9); before, the second would have been held for the cooldown. End-to-end (pick a song, watch the art) left to the owner, who was listening.
- **v4.18.2:** the owner found the ⋯ menu "drops sideways from the corner" (it scaled from .2 about the button's corner). Now it drops straight down: `clip-path` reveals it from its top edge (0.34 s) with a 14 px slide down on the sheet spring and a quick fade. When it opens upward, it rises from its bottom edge (`--dir`, `--c0`). Reduce Motion = fade only. Verified by screen recording: the reveal runs top-down under the button.
- **v4.18.3:** the owner said ⋯ → Settings still came in sideways. The Settings *sheet* zoomed out of the ⋯ button's rect (offset up-left of centre), which reads as diagonal. `Sheet.open(page, rect, "top")` now starts 72 px above at .97 scale and slides down into place (the closing slide goes back up). The Settings opener (⋯ → Settings and long-press on the clock) uses it. Verified by screen recording (long-press on the clock): the sheet drops from above and settles centred.
- **Test side effect, restored:** a mis-aimed tap in the ⋯ menu (22:03:03 UTC) hit Auto-Brightness and set `input_select.panel_backlight_override` to Manual. It was set back to Schedule at 22:03:20. (`panel_appearance` reads Dark, unchanged since 16:03 UTC; the 22:02 last_changed is the restart.)
- **v4.19.0:** the owner asked to swipe left/right between the back's lists. On `.lib`, a horizontal move > 48 px (and > 1.6 × the vertical) = next/previous tab in the available order (Up Next → Recent → Playlists); a vertical move > 24 px is a scroll and cancels. `_setTab` (also used by the segment taps) slides the new list in from its side (44 px + fade, 280 ms; a fade with Reduce Motion). Past the last tab, `_nudge` gives a 14 px rubber-band. The click that ends a swipe is ignored (`_swipeAt`, 450 ms), so a swipe over a row never plays it. Verified on the tablet while music played: Playlists ← left = nudge, → Recent → Up Next, ← ← back to Playlists (the owner's remembered tab), track unchanged throughout. First look at the back while playing: Up Next and Playlists populated.
- **v4.20.0:** at the owner's request, nothing playing shows the Spotify logo (mdi:spotify, brand green, full opacity) in the art tile instead of the last song's cover. The title, artist, "Last Played" and Resume stay. The back's 64 px tile shows it too (36 px glyph). `.art.logo` is set whenever there is no live cover. Verified with a fake idle state posted to the entity for a few seconds (the frontend only; the real state returned on the next poll): screenshots of front and back.
- **v4.20.1:** at the owner's request, the resting card shows no title or artist, just the logo and Resume; the caption reads "Spotify" (not "Last Played"). Front: `.prog` removed, and the logo + Resume block is centred under the caption (auto margins, 32 px between). Back: the logo row is removed, so Resume sits under the caption. Alignment measured on `screens/v4.20.1-rest-front.png` (physical px): card, tile and Resume centres x = 1452 / 1452 / 1451; the block's vertical centre is 498 vs 502 for the space under the caption. The back (`v4.20.1-rest-back.png`) shows Resume under the caption, then the tabs.
- **v4.20.2–4.20.3:** at the owner's request, the resting back no longer offers Recent | Playlists. With nothing playing, the tab bar is hidden and only Recently Played is listed (Playlists need a Spotify session anyway), under its own caption-style heading (`.lib.single .uh`). The tabs return when music plays. Screenshot `screens/v4.20.3-rest-back.png`.
- **v4.20.4:** the owner still saw Recently Played on the resting back, and wanted to tap anywhere on it to flip home (the list filled the space, and taps inside `.lib` never flip). With nothing playing, the back now hides the library and tab bar (`_lib` returns early, so nothing loads), and Resume is centred in the free space. The rest of the card is empty, so a tap anywhere flips it home. Verified on the tablet with Spotify idle: a tap low on the front flipped it, and the back (`screens/v4.20.4-rest-back.png`) shows only the caption, Play On and the centred Resume. A tap at y 820 (well below Resume) flipped it home. No frontend errors in HA's log.
- **v4.20.5:** the owner asked for the same on the weather back. It has no list to drop, but only its header line flipped it home, because taps inside the scroller (`.wsc`) were ignored. Nothing in the scroller is tappable, so a plain tap anywhere now flips the card. A scroll or a sideways swipe on the hourly strip still doesn't (a 12 px move or a pointercancel disarms the tap). The card doesn't squeeze when a touch starts inside the scroller, where a scroll may begin. Verified on the tablet: flip, a vertical scroll (stayed flipped), a tap mid-forecast (flipped home); flip, a sideways swipe on the hourly strip (scrolled it, stayed flipped), a tap on the 6-day list (flipped home). Screenshot `screens/v4.20.5-wx-back.png`. No frontend errors in HA's log.
- **v4.20.6:** the owner said the flip felt mechanical: a gap after the turn, then the colour jumping from one shade to another. A screen recording (luma sampled per frame) showed two causes. (1) Since v4.18, `.turning` switched the card to the opaque `--glass-solid` (no blur) on the tap, in one frame. The card then sat on that colour after landing and jumped back to glass ~150 ms later. (2) The card sat at edge-on for ~180 ms on opening, because the Weather page was built inside the swap, and ~110 ms on closing, because it was torn down there. Fixes in `flipCard`: the fill fades to solid over the turn-away (blur still on under it), and the blur goes off only at edge-on (`.noblur`). About 2/3 through the landing, the blur returns under the still-opaque fill, which then fades back to glass over 0.3 s while the card settles. New optional `prep` runs after the turn's first frame: the weather card builds its back there, while the compositor turns the card. Closing tears the back down after the landing, not at edge-on. Measured on the tablet: the colour now ramps 33 → 46 luma over ~0.27 s with no step. The edge-on gap is ~60 ms on opening (was ~180) and no stall on closing (was a 108 ms frozen gap). The Spotify flip shows no frame gap over 35 ms. No frontend errors.
- **v4.20.7:** the owner found the art too high on the playing front, with a lot of empty space around play/pause. Cause: every gap in the top block was fixed (14 px caption → art, 14 art → title, 16 → progress), and `.ctl` was `flex:1` with the trio centred, so all the spare height (~120 CSS px) went to the transport row. The biggest gap ended up under the trio. Horizontal alignment checked and fine (art, title, progress and pause centred within 1 px). Fix (playing front only: `.glass.cmp:not(.flipped):not(.rest)`): rhythm 16 / 16 / 18 / 22 px, `.ctl` `flex:none`, and the spare height split by auto margins above the art and below the trio. Measured on `screens/v4.20.7-playing-front.png` (phys px, before → after): caption → art 27 → 40, art → title 33 → 31, artist → bar 64 → 47, times → pause glyph 68 → 68, pause glyph → card bottom 87 → 66. The gaps above and below the controls now match. The back and the resting face are unchanged.
- **Seen while testing (not reproduced):** one tap on the flipped Spotify back (y 230, between the song and the seek bar) didn't flip it, and the list tab showed Up Next instead of Recent; a tap 20 s later flipped it normally. Possibly a tap landing during a refresh; watch for it.
- **v4.20.8:** the owner found the idle face's time and music badge almost touching. Measured (`i1`, phys px): the badge (bottom-right, `right 6vw / bottom 10vh`) began at x 1197 while the time ended at x 1235, so the columns overlapped by ~40 px, with ~13 px vertically between the digits and the art. The drifts (face up/right, badge down/left, out of phase) could close that gap. Its bottom also didn't match the face's (10vh vs 9vh). The owner chose the top-right corner from three options (top-right / on the weather row / under the weather). The badge is now at `top 9vh / right 7vw`, mirroring the face's `bottom 9vh / left 7vw`. Measured on `screens/v4.20.8-idle.png`: badge right inset 137 px = date's left inset 137 px, and badge top 110 px vs weather bottom inset 115 px (drift). Nothing else changed (night red, dim, drift).
- **v4.20.9:** the owner preferred the old bottom-right badge, with a smaller time. The badge is back at bottom-right with `right 7vw` (mirrors the face's left 7vw) and `bottom calc(9vh - 21px)` (centred on the weather row), `max-width 32vw` (was 36vw). The time is 290 → 250 px (letter-spacing −14 → −12, margin −12 → −10). Portrait (≤ 900 px wide) puts the badge top-right, since it can't share the bottom band there. Measured on `screens/v4.20.9-idle.png` (phys px): badge right inset 137 = date's left inset 137; badge centre y 1068 vs weather row 1063. "1:00" ends at x 870. A four-digit time (scaled from v4.20.8's "12:55" at 290 px) ends at ~x 1090, and the badge's art starts at x 1171 (capped width: never left of ~1172), so the gap is ~80 px. The badge's top (1012) is also below the time's bottom (990). The drifts never close both gaps at once: at the 50 % keyframe they come 46 px closer horizontally but move 42 px further apart vertically.
- **v4.20.10:** the owner asked for a slightly larger time: 250 → 262 px (letter-spacing −12.5, margin −11). The badge cap is 32vw → 31vw to keep the gap: a four-digit time ends at ~x 1131 phys, and the badge's left edge can be no further left than ~x 1191, so ≥ 60 phys px apart even at max width. Screenshot `screens/v4.20.10-idle.png` ("1:02" ends at x 895). The badge was hidden (paused longer than collapse_after), so it wasn't in the shot. Its placement is unchanged from v4.20.9.
- **v4.20.11:** the owner saw a white border stay on the 3-dots button or the weather card after a tap, until the next tap elsewhere. Cause: the WebView's default focus ring. The tapped element keeps focus, and the panel had no focus style of its own. Fix: the shared `BASE` CSS sets `:focus { outline: var(--panel-focus-ring, none) }`. A Tab/arrow keydown sets `--panel-focus-ring` on `<html>` to a 2 px white ring (inherited into every shadow root), and any pointerdown clears it. Taps never show a ring, and keyboard navigation still does. Verified on the tablet: weather card flipped and back, no outline left. Undo: revert the commit and redeploy.
- **v4.20.12:** the owner found the afternoon and evening idle-face colours too bright: the four blobs are screen-blended, so bright teal/blue/cyan (day) and coral/amber/pink (evening) added up to near-white where they overlapped. From a page of live previews, the owner chose Cobalt for the day palette (`#2f5fe0 #4a3fc8 #1c78c0 #2a3a9e`, blues and indigo only) and Twilight for the evening one (`#3b4fc4 #7a3fb0 #b84a78 #24408f`). Darker colours with neighbouring hues stay coloured where they overlap. Blend mode, motion, morning and night are unchanged. Deployed at 01:08, so the tablet showed the night face (`screens/v4.20.12-idle.png`, loads fine); the new palettes appear from 10:00. Undo: revert the commit and redeploy.
- **v4.20.13:** the owner also found the pale morning palette (05:00–10:00) washed out, and chose Sunrise Coral from the same preview page: `#e06a4a #c2445e #d08a3a #8a3f7a` (warm reds and gold). Only the colours changed. Undo: revert the commit and redeploy.

## 2026-12-03 — Repo renamed to android-home-panel
- History rewritten to drop AI attribution trailers from every commit; repo recreated as github.com/Abhilash-3107/android-home-panel (old `tablet-panel` repo deleted). Local path is now `~/Projects/android-home-panel`.
- Path and name references updated; `panel-deploy` skill now says commits carry no AI attribution lines. ODIN-STEPS and research notes reworded; scratch paths removed.
- Comment/manifest-only changes in `ha-config/` and `device/` reach the tablet on the next deploy; nothing functional changed.

## 2026-12-05 — Phase 20: top edge opens Settings; no system bars over the kiosk (v4.21.0–4.21.2)
- **Owner:** a swipe from the top should open the panel's Settings, as on an iPad, not Samsung's notification shade. Move the shade to a second swipe and remove the ⋯ button. Later: "I don't want the status bar and taskbar at all, it needs to be pixel perfect."
- **Investigation (read-only first):** Fully runs immersive-sticky (`SHOW_TRANSIENT_BARS_BY_SWIPE`). Android's top swipe is only *observed* by the system (`SystemGesturesPointerEventListener`); the touch itself goes to Fully, with nothing pilfering it (`dumpsys input` while holding a touch at y 2). So the page can own the gesture. But Android still slid in the status bar + taskbar. `cmd statusbar send-disable-flag statusbar-expansion` blocks the shade but not the bars, so it is **not used**.
- **The bars:** Android counts a swipe as an edge swipe when it starts within `mSwipeStartThreshold` (36 px = framework dimen `system_gestures_start_threshold`, 24 dp). A framework overlay sets it to **−1 px**, so no touch ever qualifies, on any edge.
  - `cmd overlay fabricate` only accepts integer types (16–31), not dimensions. A runtime overlay installed on /data can't touch this resource either (it isn't in any `<overlayable>`), but a **preinstalled** one can (idmap2 allows overlays on system partitions). So it ships as Magisk module **`panel-noedgeswipe`**: `system/product/overlay/PanelNoEdgeSwipe/PanelNoEdgeSwipe.apk` (non-static, so it can be switched at runtime).
  - Built on the tablet in the Debian chroot (`apt install aapt apksigner zipalign`; ~200 MB with the JRE): `device/magisk-panel-noedgeswipe/build.sh`. Debian's aapt 1 can't read Android 15's sparse `framework-res.apk`, so it compiles against `android-stub/`, a 7-attribute stand-in with the real IDs (read from the stock NavigationBarMode3Button overlay's manifest). The signing key exists only on the tablet (`/data/adb/ha/noedgeswipe/key.p12`); the APK is not in git (rebuild with build.sh).
  - Verified after a reboot: `cmd overlay list android` → `[x] com.panel.overlay.noedgeswipe`, `mSwipeStartThreshold=Rect(-1, -1 - -1, -1)`. Swipes from the top (y 0), bottom, left and right edges, single and repeated: no status bar, no taskbar (screenshots; `statusBars`/`navigationBars` stay `visible=false`). Fully's own left-edge menu still opens.
- **New root watcher `device/panel-events.sh`** (`/data/adb/ha/`, boot hook `service.d/panel-events.sh`): `inotifyd` on `.panel/` (note: toybox 0.8.11 reports the *new* name of a rename as `y`, not `m` as its help says).
  - `shade` = `open` → `cmd statusbar expand-notifications`. HA: `script.panel_open_shade` → `shell_command.panel_bridge_write` (whitelist now has `shade` / `open`). **0.39 s** from the swipe to the shade, measured.
  - `kiosk` → overlay on while the kiosk lock is on, off when it is off (maintenance brings the system bars back). Also forced off by `/data/adb/ha/noedgeswipe.disable`. Re-checked every 30 s.
- **Panel (v4.21.0):** the ⋯ button and its pull-down menu (`Menu`) are removed. Everything in it was already in Settings. Added `EdgePull`, a transparent 22 px strip at the top (z-index 10, before the idle face in the DOM so the face stays on top, `touch-action:none`), and `Sheet.pull()`. Rules in DESIGN.md §2.
  - **v4.21.1–.2:** the sheet ran ~90 px ahead of the finger. The settings page keeps growing for a few frames after it opens, so the hide offset is now measured live (`offsetHeight`) and re-applied every frame while dragging. Its bottom edge now stays 16 px above the finger (measured at 200 and 500 px).
- **Tested on the tablet (injected touches):** the pull follows the finger, settles open, and a short pull springs back. The second swipe opens the shade, and closing it returns to the kiosk with Settings closed and no bars. Long-press clock still opens Settings; header swipe-down and tapping the dim still close it. A pull over the Lights sheet replaces it with Settings. A top swipe on the idle face only wakes it. Kiosk lock off → `mSwipeStartThreshold` 36, on → −1, within 2 s. Everything came back after a reboot.
- **v4.21.3:** the owner (real finger): "it pops completely down then scrolls up and then down as my finger is swiping down". Cause: `.sheet.nh` (set for 700 ms on every open; transform spring, no height animation) came after `.sheet.drag` in SHEET_CSS with the same specificity, so it overrode `transition: none`, and every move re-started the 0.5 s sheet spring toward the finger. The earlier checks were still screenshots taken after it settled, so they missed it. Fix: `.drag` now comes after `.nh`. Verified with `screenrecord` of the same 15-step injected pull (8 fps contact sheets): before, the sheet jumped nearly full height in one frame, rose, then came down again; after, it moves down steadily with the finger.
- **v4.21.4–.5:** the owner: dragging back up during the pull still sent the sheet down. The release used position only (past 30 % = open). Now the last movement decides, like Control Center: moving up (< −0.15 px/ms) = back up, moving down (> 0.15) = open, a resting finger = past 40 %. Also, a sheet that dropped from the top can be pushed back up by its header (48 px, or a quick upward flick past 12 px; the header is near the top, so there's little room). It slides off the top the same way it came. Recorded on the tablet: down to 600 px then back up to 300 and release → sheet follows both ways and leaves upward; header pushed up 80 px → gone.
- **v4.21.6:** the owner wants to close the open Settings sheet by dragging up from anywhere on it. On a sheet that came from the top, an upward drag on the body takes over after 10 px and follows the finger 1:1; release like the header (48 px or a flick). It never takes over drags that start on the header, a slider (`.sld`, `.kel`, `.wheel`), or a sideways scroller, nor sideways or downward moves. If the page still has content below (it can scroll), the page scrolls instead. A page that fits gets `touch-action: none` (`Sheet._topTouch()`), so the WebView never turns the drag into a pan; taps still work. Clicks within 350 ms after a body drag are swallowed, so the row under the finger isn't toggled. Recorded: an upward drag of 260 px from the middle of the sheet → gone; a 30 px nudge → stays (and the switch under the finger didn't change); a tap on "Show Idle Screen Now" still opens the idle face.
- **Known limit:** Fully keeps a 1 px view (`preventFullscreenIssueArea…`, 0,0-1920,1) above its WebView (`innerHeight` is 799). A touch starting exactly on row 0 never reaches the page (rows ≥ 1 do). Found with WebView debugging turned on briefly; it was turned off again.
- **Undo:** remove the module (`touch /data/adb/modules/panel-noedgeswipe/remove`, reboot) or switch it off live (`cmd overlay disable com.panel.overlay.noedgeswipe`); `rm /data/adb/service.d/panel-events.sh /data/adb/ha/panel-events.*`; `git revert` the panel/kiosk.yaml changes and deploy. Optional: `apt remove aapt apksigner zipalign default-jre` in the chroot.

## 2026-12-05 — Phase 21: Settings redesigned as an iPadOS Settings page (v4.22.0–4.22.1)
- **Owner:** redesign the Settings page completely, in line with Apple's guidelines (the open/close animation was done in v4.21).
- **Model:** iPadOS Settings → Display & Brightness, plus StandBy's Night Mode. Rules in DESIGN.md §2.
  - **Appearance:** the segmented Automatic / Light / Dark control is replaced by two thumbnails of the panel (Light / Dark, CSS-drawn from each theme's wallpaper) with radio checks, and an **Automatic** switch. Same `input_select.panel_appearance` options. With Automatic on, the check follows the look the HA automation applies (sun below the horizon = Dark), and the footer says "Dark until sunrise at 06:58." / "Light until sunset at …".
  - **Brightness:** unchanged slider; the switch is now **Auto-Brightness**, so the page no longer has two "Automatic" rows.
  - **Idle Screen:** the 1 / 2 / 5 min / Never segmented control is now a **Start After** row (value + chevron) that pushes a checked list (`Pages.idle`), like Auto-Lock. Dim at Night shows its window as a subtitle. Show Idle Screen Now is a tinted action row (no chevron: chevrons mean navigation).
  - Whole switch rows are the tap target (60 px). New theme token `panel-sheet-tint` (#0066d6 light, 5.3:1; #409cff dark, 5.0:1), also used for list checkmarks (Spotify device list too).
  - **v4.22.1:** the one-column page was taller than the screen, so it scrolled, and the v4.21.6 drag-up-anywhere-to-close only works on a page that fits. Landscape now uses a 920 px sheet with two columns (Appearance | Brightness + Idle Screen); the pushed list keeps the width. One column below 960 px. Labels no longer use tabular figures (Inter's tabular hyphen rendered "Auto - Brightness").
- **Verified on the tablet** (both appearances; `screens/v4.22.1-settings-dark.png`, `-light.png`, `-start-after.png`): fits with no scroll; a 450 px upward drag on the body closes it; Start After pushes and checks 5 Minutes; Automatic switch and radio reflect a Light override. Appearance set back to Automatic.
- **Testing slip:** an injected "wake" tap at (1700, 1100) phys landed on the Tubelight tile and toggled it (02:44–02:46). It was turned back on at 20 % (its state before). Don't tap there to wake the panel.
- **Undo:** `git revert` this commit and `tools/deploy-config restart`.
- **v4.22.2 (owner):** "the small white tab at the top suggests the page was pulled from below; the cross is misleading since a swipe opens/closes it; bring the lights into Settings, only the bars for the 2 lights, long press = details."
  - A sheet that drops from the top (`Sheet.open(…, "top")` / `pull()`) gets `.sheet.top`: the grabber moves to the bottom edge (finger-sized handle) and the leading ✕ is hidden on its root page (`_chrome`); Back still shows on pushed pages. `_from` is now set before `_chrome()` runs. Other sheets are unchanged.
  - Settings has a **Lights** section at the top of the left column: the lamps from the lights card (`LIGHTS.list`, set by `PanelLightsCard`) as flat 76 px bars. Holding a bar pushes that lamp's page inside Settings. No scenes here.
  - Verified on the tablet (`screens/v4.22.2-settings-dark.png`, `-lamp.png`): fits with no scroll, no ✕, grabber at the bottom; holding Lamp pushed its page and brightness stayed 57 %; Back returned to Settings.
- **v4.22.3 (owner):** "LEAVE OUT the light bars, and only move the lights options to the settings page." The lamp bars come out of Settings again. The scenes (the Lights sheet's options) are now a full-width **Scenes** row at the top of Settings (`sceneGrid()`, shared with `Pages.lights`). The main-page "Lights ›" header is now a plain "Lights · N On" label with no link, since the sheet would only repeat the tiles. The tiles keep tap / drag / hold-for-controls. Dashboard config unchanged (`scenes:` still sits on the lights card; `LIGHTS.scenes` hands them to Settings).
- **Review against researched principles (v4.22.4).** A research subagent compiled 25 principles (HIG Sheets/Modality/Gestures/Toggles/Sliders/Segmented Controls/Materials/Accessibility, WWDC18 *Designing Fluid Interfaces*, AOSP settings guidelines, Android Quick Settings tiles, Material bottom sheet, NN/g, WCAG 2.2, the WAI-ARIA dialog pattern). Already met: 1:1 tracking with 12 px hysteresis; velocity decides the release; springs ≤ 0.3 bounce; rubber band; closes the way it came; dim follows progress; immediate apply; switches only in list rows; slider with min/max suns and tap-to-set; status values on rows; one level deep; fits without scrolling in landscape; 60 px rows; measured contrast; thick material over a 35 % dim; `role=dialog` + `aria-modal`; Escape closes. Fixed:
  - **An open sheet blocked the idle face forever** (`Ambient.show` returned while any sheet was open). A wall panel could sit with a dimmed sheet up for hours. Now a sheet untouched for the whole idle delay closes, then the face shows. Verified: Start After set to 1 Minute with Settings open → after 75 s the sheet was gone and the night face showed; then set back to 5 Minutes.
  - **No non-drag way to close (WCAG 2.5.7)** apart from the dim. Tapping the grabber now closes a top sheet; the grabber is a `<button aria-label="Close">` with a 48 × 120 px handle. Verified on the tablet.
  - **Order by frequency:** Scenes, then Brightness + Idle Screen (left), then Appearance (right).
  - **Height margin:** the page was 750 px against a 751 px limit (a 1 px scroll would disable drag-to-close). Scene tiles 100 → 88 px. Verified: a drag up from the body closes it.
  - The version line used `--sh-fg-3` (under 4.5:1); now `--sh-fg-2`. The dialog has `aria-labelledby` pointing at its title.
- **Not done (owner's call):** (1) a visible hint for the top-edge gesture (NN/g, HIG Gestures: edge gestures are hard to discover; the only other way in is long-pressing the clock); (2) under Reduce Motion, Apple says to keep tracking the finger and only drop decorative motion, while the panel currently just drops Settings in after 12 px; (3) Apple's Display & Brightness uses thumbnails + an Automatic switch for Appearance, while HIG Segmented Controls would suggest a 3-segment control. Kept Apple's own Settings pattern; (4) a finger landing on the sheet mid-close rebuilds it rather than catching it.
- **v4.22.5 (owner):** removed the Brightness footer ("Adjusts to the room… until the next change"). "Good design means less text; the user must know what they are seeing."
- **v4.22.6 (owner):** the white grabber on the lamp-controls sheet (long-press a lamp tile) suggested swipe-to-close, which it is not. The grabber is now hidden on every sheet that zooms out of a card (iPad form sheets have none: HIG Sheets puts a grabber only on resizable sheets); those close with ✕ or the dim. Only Settings (dropped from the top edge) keeps it, at its bottom edge.
- **v4.22.7 (owner):** less text: removed the Dim at Night footer, the Appearance footer ("Dark until sunrise…" / "Turn on Automatic…") and the Start After page footer. The controls say it themselves.

## 2026-12-06 — Phase 22: Up Next rows are tappable (v4.23)
- **Owner:** "is none of the options from up next on spotify clickable?" They weren't: Spotify's Web API has no "play this queue item", so the rows were display-only.
- New `panel_spotify.play_from_queue {uri, index}`. A song from the playing playlist/album (not one queued by hand ahead of it) restarts that context at its position (`PUT /me/player/play` with `offset.position`; playlist songs read from `/playlists/{id}/items`, Feb 2026 API, up to 1000). Hand-queued songs, or anything else, are reached by pausing, skipping index+1 times, checking where it landed, and resuming. A skipped song never plays long enough to count as played. With shuffle on, it restarts the context at the song.
- Up Next rows are now buttons on the card's back and in the Spotify sheet (`SP.jump`). Errors: "That song isn't up next anymore." / "Spotify couldn't play that right now."
- Verified on the tablet: a playlist song took the context route (~2 s, debug log "via spotify:playlist:… position 5"); a hand-queued song took the skip route (~4 s) and landed on the right song.
- Undo: `git revert` this commit, `tools/deploy-config restart`.
