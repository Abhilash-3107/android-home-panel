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
