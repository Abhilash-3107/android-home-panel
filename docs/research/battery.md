# Battery health for an always-plugged panel (research only)

Date: 2026-12-02. Device: SM-X210, build X210XXU6DYD9, kernel `5.4.249-qgki`, platform `holi` (SM6375).
**Android is 15 / One UI 7** (`ro.build.version.release=15`, sdk 35), not 14 as the brief said.
Method: read-only `adb` / `su -c 'cat ...'` plus Samsung/ACC source on GitHub. Nothing was written to a sysfs node, a setting, HA, or the device.

## TL;DR

1. **Samsung "Protect battery" is already on, capped at 80 %** (`protect_battery=1`, `batt_full_capacity = "80 OPTION"`). In Samsung's kernel this is a *pass-through* cap: charging stops at 80, the charger keeps powering the tablet, and charging resumes at 78. The battery sits at ~80 % and does not cycle.
2. **A 20 %-resume / 80 %-stop hysteresis is the wrong tool for this panel.** The only way to get it is slate mode (or a smart plug), which makes the tablet run *on the battery*. The panel draws about 10 % per hour, so it would cycle 80 to 20 to 80 about twice a day. That is far more wear than floating at 80 %.
3. **Recommendation: change nothing now.** Verify the existing cap the first time the level crosses 80 % (the tablet is at 35 % and charging, so about 4-5 h away). If it works, optionally lower it to 60-70 % for longevity. Build the bridge feature only if the owner wants that, or if the native cap fails verification.
4. **Owner decision:** keep 80 % (zero work), or ask for a lower cap (60-70 %) managed from HA. A lower cap means a shorter runtime if power fails: 80 % is about 8 h, 60 % about 6 h at the measured ~10 %/h.

## 1. What the built-in Protect battery does on this device

```
$ settings get global protect_battery                      -> 1
$ settings list global | grep -i -E 'batt|protect'
battery_protection_threshold=80
battery_protection_recharge_level=95          (not what the cap uses, see below)
protect_battery=1   prev_protect_battery=-1   prev_protect_battery_ltc=-1
$ dumpsys battery
  SEC_FEATURE_BATTERY_FULL_CAPACITY: true       mFullCapacityEnable: false
  mProtectBatteryMode: 1  mProtectionThreshold: 80  mMaximumProtectionThreshold: 80
  mLtcHighThreshold: 95  mLtcReleaseThreshold: 75  [Not Battery Adaptive Protect Mode]
$ cat /sys/class/power_supply/battery/batt_full_capacity   -> 80 OPTION
$ cat .../batt_soc_rechg                                   -> 0
```

- The `batt_full_capacity` node holds `80 OPTION`. That is exactly what One UI writes for its "Maximum" (80-95 %) protection mode. The mapping is documented in the `r0q-battery.rc` init script from a GSI port, which says it writes "the same sysfs values One UI's BatteryService writes": off = `100`, basic = `100` + `batt_soc_rechg 1`, 80..95 = `"<N> OPTION"` + `batt_soc_rechg 0`. The `ltc` items are the separate "adaptive long-term charging" feature; the panel is not in that mode.
- Kernel behaviour, from Samsung's `sb_full_soc.c` (`sec_bat_check_full_capacity`, LineageOS `android_kernel_samsung_sm7125`; Samsung's own X210 source is on opensource.samsung.com and was not downloaded): at `capacity >= N` it sets status NOT_CHARGING and votes `chgen_vote = SEC_BAT_CHG_MODE_CHARGING_OFF`. For the OPTION event this is "charging off", not "buck off", so the system keeps running from the charger and the battery floats. It re-enables charging at `capacity <= N - DEF_RECHG_SOC_DIF`, and `DEF_RECHG_SOC_DIF = 2`. So the band is **78-80 %**. The node accepts any integer 0-100 (`x < 0 || x > 100` is rejected), not just 80-95.
- Caveat: that driver is a sibling (SM7125), not the X210 build. The attribute names and values match this device, but the 78 % resume point should be confirmed by watching it happen.
- **The cap has not been observed working on this device yet.** The log shows it sitting at 100 % on AC at 04:01 (`ac,full,100`). That is consistent with the cap, because the tablet was already at 100 % when the setting was enabled and the cap never discharges. The tablet has not climbed through 80 % since then (it was on battery from 04:16, then charging from 24 % at 12:04, now 35 %).
- Real-world numbers from `/data/adb/ha/panel-bridge.log`, screen on at 6-35 % backlight:
  - discharge: 99 % to 35 % between 04:39 and 11:02 = **about 10 % per hour**
  - charging: 24 % to 36 % between 12:04 and 13:21 = **about 9.4 % per hour net**, with about 0.3-0.45 A going into the battery
  - temperature 28-29 degC, `health=Good`, `BSOH 100`

**Is anything more worth doing?** Only a lower cap. 80 % is a reasonable compromise already. ACC's README says lithium cells last longest at about 40-60 % and advises against idle mode above 60 % for long periods. A 60-70 % cap trades about 1-2 h of outage runtime for a slower calendar-ageing rate; the benefit is real but modest on a 100 % BSOH tablet with about 15 cycles.

## 2. Root sysfs controls (read-only survey)

`su` works (`uid=0 context=u:r:magisk:s0`; SELinux is Enforcing). Nodes in `/sys/class/power_supply/`: `ac battery bms cclogic otg usb`. Files in `battery/`: `batt_current_event batt_current_ua_now batt_full_capacity batt_misc_event batt_slate_mode batt_soc_rechg batt_temp batt_type battery_cycle capacity capacity_level charge_counter charge_full charge_term_current constant_charge_current_max current_now health hv_charger_status hv_disable input_current_limit manufacturer new_charge_type online power present status store_mode technology temp time_to_full_now type uevent voltage_max voltage_now`.

Current values (tablet charging at 35 %):

| node | value | modes / what a write would do | verdict |
|---|---|---|---|
| `batt_full_capacity` | `80 OPTION` | `N` or `N OPTION`, 0-100. Charge stops at N, pass-through, resumes at N-2. `100` = no cap. Volatile; One UI re-writes it on boot and when the Protect setting changes. Mode `rw-rw----` system. | **Best control.** Samsung-native, fail-safe, no discharge |
| `batt_soc_rechg` | `0` | `1` = "eco" recharge: stop at 100, resume at 95 (`DEF_ECO_RECHG_DIF 5`) | not useful |
| `batt_slate_mode` | `0` | `1` = slate: `chg_disable` vote plus `usb_icl` vote 0, VBUS to 5 V, charge pump off. Tablet runs from the **battery** while plugged. `0` restores (on PD chargers it also triggers a PD hard reset after 3 s). In RAM only: `battery->slate_mode = false` at driver probe, so reboot resets it to 0. Mode `rw-rw-r--`. | only for true hysteresis. ACC's default switch for Samsung. Risky (see below) |
| `store_mode` | `0` | retail-demo mode: stops at about 70 % and resumes at about 60 % (ACC README: "Samsung, charging always stops at 70 %... caused by store_mode, switch to batt_slate_mode"). It also drops VBUS to 5 V (slow charge). | avoid |
| `hv_disable` | `0` | `1` disables 9/12 V fast charging. Does not stop charging. | not a cap. Could cut heat, but 29 degC is fine |
| `input_current_limit` | `3000000` | `rw-r--r--` root. Unknown and untested semantics. | do not touch |
| `batt_misc_event` | `0` | read-only status bits (full-capacity event etc.) | useful to read |
| `batt_current_event` | `1` | read-only (1 = HV/fast charger attached) | read |
| `charging_enabled`, `input_suspend`, `siop_level`, `battery_input_suspend`, `charge_control_limit` | **do not exist** | | n/a |

Other reads: `status=Charging`, `online=3`, `capacity=35`, `voltage_now=3827000`, `charge_full=5000000`, `charge_term_current=330000`, `constant_charge_current_max=3000000`, `battery_cycle=1`, `bms/cycle_count=1`.

**Risks**
- **Slate mode semantics.** It cuts the input path entirely. While it is on, the panel (about 10 %/h) runs on the battery, Android reports it as discharging/unplugged-like, and the screen load can exceed any input that remains. The kernel says nothing about a low-battery override. If the writer dies with slate on, the tablet drains to shutdown and then does not boot by itself (see LOG.md Phase 4d). It would charge in off-charging mode, then needs the side key.
- **Reboot resets** slate mode and any `batt_full_capacity` written by us: One UI writes its own value again. Anything we want must be re-applied after boot and after Samsung's re-writes.
- **Fighting One UI.** Samsung's BatteryService owns `batt_full_capacity`. A bridge write of another N is overwritten when Settings, a boot, or Protect-mode events re-apply 80. The bridge would have to reassert (read the node each poll, rewrite if different, rate-limited).
- **`dumpsys battery` will not reflect our N.** `mProtectionThreshold` stays 80, so the existing `protect_holding` logic in `battery_read()` would be wrong. The bridge must read the sysfs node instead.
- Writes from `u:r:magisk:s0` to `vendor_sysfs_battery_supply` nodes are expected to be allowed (Magisk's domain is permissive about it, and ACC does this) but were **not tested**.
- Unverified: the exact meaning of each `batt_misc_event` bit on this build.

## 3. Smart-plug alternative (brief)

Any HA-local plug works: a Zigbee/Matter plug (needs a coordinator, which the user lacks), or a Wi-Fi plug with a local API (Shelly Plug S, TP-Link Tapo/Kasa P110, ESPHome-flashed). It would implement the 20-80 % hysteresis from HA. Drawbacks:
- Cutting power makes the tablet discharge, so it cycles the battery (about 5-6 h per 60 % leg). The native pass-through cap avoids this entirely.
- Control needs HA, and HA runs on the tablet. If the tablet dies while the plug is off, nothing turns the plug back on, so it needs a plug with a "power-on state = on" setting and ideally an on-plug schedule or script.
- It costs money and adds a device.

It is only worth buying if the native cap fails verification **and** the owner wants a different band. Not recommended now.

## 4. Design (not implemented)

### Option A: keep the native 80 % cap (recommended default)

No code. Add a verification step, then optionally an alert:
1. When the level crosses 80, run (read-only, adb, or just watch `.panel/battery.json` and the bridge log):
   ```
   adb shell 'su -c "cd /sys/class/power_supply/battery; cat capacity status batt_full_capacity batt_misc_event input_current_limit current_now"'
   ```
   Expected: at 80 % `status` becomes `Not charging` (the bridge JSON shows `status: not_charging`, `protect_holding: true`), `current_now` near 0 mA, and the tablet stays powered. It should stay around 78-80 %. If it keeps charging through 80 to 100, the cap is not working and Option B or the plug becomes necessary.
2. Optional later: an HA automation notifying when `sensor.panel_battery` > 82 and `plugged != none` for 15 min.

### Option B: bridge-managed cap, one number (use if the owner wants 60-70 %, or if the Samsung value gets reset)

Mechanism: write `batt_full_capacity "<N> OPTION"` and let the kernel do the hysteresis (stop N, resume N-2). It has the same pass-through behaviour as today's native 80 %.

- **HA** (new `packages/battery_limit.yaml`, or in `battery.yaml`):
  - `input_boolean.panel_charge_limit` (on/off; on = the bridge enforces our N, off = leave Samsung's value alone)
  - `input_number.panel_charge_cap` (min 50, max 95, step 5, default 80). Both restore state across restarts.
  - Extend `shell_command.panel_bridge_write` key whitelist with `charge` (the value regex already allows digits/`off`). One automation writes `.panel/charge` = `<N>` or `off` on change and on HA start. The bridge treats a missing/`off` file as "do nothing".
  - Status: add `cap` (the live `batt_full_capacity`) to the JSON, and a template binary sensor "charging held at cap".
- **Bridge** (additions to `panel-bridge.sh`, sketch, untested):
  ```sh
  CAP=/sys/class/power_supply/battery/batt_full_capacity
  CREQ=/data/debian/home/homeassistant/.panel/charge
  CAP_MIN=50; CAP_MAX=95
  charge_cap() {                                  # every POLL; all builtins except the write
    c=""; [ -f "$CREQ" ] && read -r c < "$CREQ"
    case "$c" in [5-9][0-9]) ;; *) return ;; esac # "" / off / junk: leave Samsung alone
    [ "$c" -lt "$CAP_MIN" ] || [ "$c" -gt "$CAP_MAX" ] && return
    read -r cur < "$CAP"                          # e.g. "80 OPTION"
    [ "${cur%% *}" = "$c" ] && return
    printf '%s OPTION\n' "$c" > "$CAP" && log "charge cap -> $c (was '$cur')"
  }
  ```
  Rate-limit rewrites to once per `REASSERT` so a fight with One UI shows up in the log instead of spinning.
- **Survives reboot:** the bridge starts from `/data/adb/service.d/panel-bridge.sh` (Magisk). HA restores the helpers and writes the file on start. One UI re-applies 80 at boot, and the bridge replaces it within one poll after HA's first write (and the file persists across reboots anyway).
- **Fail-safe, by construction:** `batt_full_capacity` only ever limits charging. If the bridge dies, the kernel keeps the last N, so the battery floats at N and recharges at N-2. If a reboot happens, One UI's 80 returns. There is no state in which the battery can be left without charging, so no extra floor is required. Clamp 50-95 so a bad write cannot cause a very low cap. The cap is relevant only with mains present.
- **Undo:** `touch /data/adb/ha/charge-control.disable` (add a check like `kiosk-watchdog.disable`), or turn the HA boolean off; then `su -c 'echo "80 OPTION" > /sys/class/power_supply/battery/batt_full_capacity'` or toggle `settings put global protect_battery 0` then `1` so One UI re-applies. A reboot restores Samsung's value too.

### Option C: slate-mode hysteresis (only if the owner insists on a 20-80 or 40-80 band)

Not recommended (extra cycling and a real failure mode), but the design would be:
- HA: `input_boolean.panel_charge_cycle`, `input_number.panel_charge_stop` (default 80), `input_number.panel_charge_start` (default 40; require stop - start >= 20), `input_number.panel_charge_floor` (default 25, safety).
- Bridge loop each poll, using the level from `dumpsys battery` (already read): if `plugged != none` and `level >= stop` and slate=0, write `1` to `batt_slate_mode`; if `level <= start` **or** `level <= floor` or plug lost or request file missing/`off`/stale (older than 5 min), write `0`. Trap `TERM`/`INT`/exit to write `0` before exiting.
- Fail-safes needed: a Magisk `post-fs-data`/`service.d` line that writes `0` at boot (also reset by the kernel); the unconditional floor in the bridge; slate is released whenever HA stops refreshing the request (heartbeat mtime check); `ts`-style staleness for HA to alert; and a second, independent tiny `sh` loop (own pid file) that only releases slate below the floor, so a bridge crash does not leave slate on.
- Expect about 5-6 h per 60 % leg at screen-on, so about 2 deep cycles a day (versus the near-zero cycling of Option A/B). The duty cycle could only be improved by dimming the screen on slate.
- Undo: write `0` to `batt_slate_mode`, remove the HA package, remove the bridge section.

## 5. Recommendation and next steps

1. Do nothing to the device now. Keep `protect_battery=1`.
2. Verify the native cap when the level reaches 80 % (about 4-5 h from 14:12 at the measured +9.4 %/h). Capture `capacity`, `status`, `batt_misc_event`, `current_now`, and later whether it resumes at 78 %. The bridge log and `battery.json` (`status: not_charging`, `protect_holding: true`) already record most of this.
3. If it passes: owner decides between 80 % (done) and 60-70 % via Option B (about 30 lines in the bridge, one HA package, plus a `protect_holding` fix in the bridge, which should read the sysfs node).
4. If it fails (charges through 80): implement Option B, then Option C or a smart plug if B also fails.
5. Never use `store_mode`. Treat `batt_slate_mode` as last resort.

## Sources

- `VR-25/acc` `install/ctrl-files.sh` (Samsung `battery/batt_slate_mode 0 1`, `battery/store_mode 0 1` switch list) and README ("Samsung, charging always stops at 70 % capacity", idle-mode notes).
- `Grarak/android_kernel_samsung_a70q` `drivers/battery_qc/sec_battery_qc.c`, `sec_battery_sysfs_qc.c` (slate mode: `sec_bat_set_slate_mode`, store mode 70/60 logic).
- `LineageOS/android_kernel_samsung_sm7125` `drivers/battery/common/sb_full_soc.c` (`batt_full_capacity`, `OPTION`, `DEF_RECHG_SOC_DIF 2`, `batt_soc_rechg`).
- `kushagrasinghx/pixelos-gsi-s22` `r0q-battery.rc` (One UI protection mode to sysfs mapping).
- This repo: `LOG.md` Phase 2 and Phase 4d, `device/panel-bridge.sh`, `ha-config/packages/{battery,kiosk}.yaml`.
