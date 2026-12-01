# Root SM-X210 (X210XXU6DYD9): unlock and Odin flash

Copy this whole `odin-package` folder to the Windows PC (USB stick, ~7 GB).

## Part A: Unlock the bootloader (WIPES the tablet; no PC needed, any USB cable)
1. Tablet: power off fully.
2. Hold **Volume Up + Volume Down** together and plug in a USB cable connected to a computer (the Mac is fine).
3. On the blue warning screen, **long-press Volume Up**: this opens "Device unlock mode".
4. Press **Volume Up** to confirm. The tablet wipes and reboots (first boot is slow; an orange "bootloader unlocked" warning on every boot is normal).
5. **Set up quickly, connected to Wi-Fi** (skip Google/Samsung accounts). Enable Developer options again
   (Settings → About tablet → Software information → tap Build number 7×).
6. Check that **Developer options → OEM unlocking** shows *"Bootloader is already unlocked"* (greyed, ON).
   **Do not flash anything until this is confirmed.** (It protects against the KnoxGuard / "Only official released binaries" lock.)
   Claude will re-disable the Samsung updater over adb at this point.

## Part B: Flash Magisk (Windows PC)
Needs: Samsung USB driver for Windows + Odin3 v3.14.4 or newer.
1. Check the hash in PowerShell: `Get-FileHash .\magisk_patched-31100_HTc1e.tar` must equal the value in `SHA256.txt`:
   `bbb6356de9718bc6fb70d13b4ed86962dbb18a9bee8bd7d5bed3b232067947ba`
2. Tablet → download mode: power off, hold Vol Up + Vol Down, plug into the **Windows PC**, then short-press Vol Up to continue.
3. Odin: the ID:COM box turns blue.
   - **AP** slot → `magisk_patched-31100_HTc1e.tar`
   - Leave BL / CP / CSC **empty** (the device already runs this exact BL; flashing stock BL would overwrite the patched vbmeta).
   - Options tab: **Auto Reboot ON**, **Re-Partition OFF**, nothing else checked.
4. Press **Start**, then wait for **PASS!**
5. The tablet reboots. If it lands in recovery asking for a factory reset, do **Wipe data/factory reset**, then **Reboot system now**.
6. Set up again and plug back into the Mac. Claude installs/opens the Magisk app, which finishes setup (one more reboot).

## If anything goes wrong: restore stock
Download mode → Odin with files from `stock-fallback/`:
BL → `BL_…`, AP → `AP_…`, CSC → `CSC_OJM_…` (clean) → Start. This returns the tablet to untouched stock X210XXU6DYD9 (bootloader stays unlocked).
To re-lock later: flash stock first, then download mode → long-press Vol Up → lock. **Never re-lock while Magisk/modified images are installed.**
