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
- Downloading via Chrome. It will go to `~/tablet-panel/dl/firmware/` (gitignored).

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
