# IR blaster: Samsung AC + Atomberg ceiling fan

An ESP32 running ESPHome sends the remotes' IR codes. It sits on the white storage unit in the bedroom.
Firmware: [`esphome/ir-blaster.yaml`](../esphome/ir-blaster.yaml). Built and working since 2026-12-08.

| | |
|---|---|
| Web page | http://192.168.68.111 (hostname `ir-blaster`, `ir-blaster.local`) |
| Home Assistant | ESPHome integration, config entry "IR Blaster" (added 2026-12-08) |
| Panel UI | **not yet**: the owner deferred it; the web page is the control surface for now |

## Hardware
- ESP32-WROOM-32 38-pin DevKit (ESP32-D0WD-V3 rev 3.1, CP210x USB serial → `/dev/cu.usbserial-0001` on the Mac)
- 2 × KY-005 IR transmitter (2-pin: `S`, `−`; the middle pin is unused; no driver transistor, the GPIO drives the LED)
- 1 × IR receiver module (`OUT`, `VCC`, `GND`)
- F-F DuPont jumpers. Power: Nextech 5 V 2.4 A charger + micro-USB

### Wiring
| Module pin | ESP32 pin |
|---|---|
| AC LED `S` | G25 |
| AC LED `−` | GND (left edge, between G12 and G13) |
| Fan LED `S` | G26 |
| Fan LED `−` | GND (right edge, top) |
| Receiver `OUT` | G27 |
| Receiver `VCC` | 3V3 (never 5 V: the output would then be 5 V into a 3.3 V pin) |
| Receiver `GND` | GND (right edge, between G21 and G19) |

The receiver keeps HA in step with the physical remotes. The iPhone's rear camera filters IR, so a camera check of the LEDs is unreliable. Test with the real device instead.

## Updating the firmware
```bash
cd esphome
esphome run ir-blaster.yaml --device 192.168.68.111      # over Wi-Fi (OTA)
esphome logs ir-blaster.yaml --device 192.168.68.111     # live log
esphome run ir-blaster.yaml --device /dev/cu.usbserial-0001   # over USB, if OTA is impossible
```
`esphome/secrets.yaml` (gitignored, mode 600) holds the Wi-Fi credentials (typed in by the owner), the API encryption key, the OTA password and the fallback hotspot password. If Wi-Fi fails, the board opens the hotspot **"IR-Blaster Setup"**.
`esphome/ir-capture.yaml` is the bench firmware (no Wi-Fi; LED test, then logs every code over USB).
ESPHome on the Mac: `pipx install esphome` (2026.11.2).

## Atomberg fan: NEC, address `0xF300` (captured 2026-12-08)
| Button | Command | Button | Command |
|---|---|---|---|
| Power (toggle) | `0x6E91` | Boost | `0x708F` |
| Speed 1 | `0x748B` | Timer 1 h | `0x7A85` |
| Speed 2 | `0x6F90` | Timer 2 h | `0x7986` |
| Speed 3 | `0x758A` | Timer 3 h | `0x6D92` |
| Speed 4 | `0x6C93` | Timer 6 h | `0x738C` |
| Speed 5 | `0x7788` | Sleep | `0x718E` |

Power is a toggle, so the firmware tracks on/off; the receiver corrects it when the real remote is used. The board ignores its own IR for 800 ms after sending (echo guard).

## Samsung AC
The standard Samsung AC protocol (IRremoteESP8266 `SAMSUNG_AC`): 7-byte sections, LSB first. A normal command has 2 sections; a power change has 3 (a timer block in the middle).

- **ESPHome's `samsung` climate**, vendored in `esphome/components/samsung` with two fixes:
  - **Section gap 2900 µs.** The remote measures ~3000 µs (IRremoteESP8266: 2886); stock ESPHome uses 2000, which falls outside the receiver tolerance.
  - **Lead pulse.** The remote sends a 500 µs mark + 17.8 ms gap before the first header; the driver now does too. The receiver's `idle: 15ms` must stay below that gap.
- **Presets** (the remote's Cool-mode options; field = byte 10 bits 1–3):

  | Remote | Preset | Bits | Side effect (as the remote does) |
  |---|---|---|---|
  | (none) | `none` | `000` | leaving Comfort sets the AC blower back to Auto |
  | Comfort | `comfort` | `010` | forces the AC blower to Low |
  | Single User | `eco` | `111` | turns vertical swing on; swing stays on when Single User is switched off |

  Both presets are independent of temperature (verified: temp up in Comfort kept the bits). They exist only in Cool; any other mode clears them.
- The firmware's frames for Comfort and Single User match the remote's byte for byte.

### The AC's own timer is NOT mapped (decision 2026-12-08)
The remote sends one frame on **Set** (nothing while scrolling the time). Captures of 30 min, 1 h and 2 h each used a different mix of fields: 30 min in the "on" minutes field, 1 h with both the on- and off-timer flags, 2 h with sleep flags in two sections. The cancel frame was just as inconsistent. Copying it would be fragile. The board runs its own timers instead (below).

### Power behaviour
- The power-off and power-on frames carry an **empty timer block**, so switching the AC off and on (with the remote or the board) clears its own timer.
- After a **power cut at the wall switch, the AC turns back on by itself** with its previous settings, so HA's "on" stays correct. No IR is involved, so the board can't see a power cut.
- IR is one-way: the AC can't report its state or whether a timer is set.
- Unknown: whether the AC's own timer survives a power cut. A 30 min timer set before the cut had not fired after 30 min, but another command was sent at minute 28, so the test is inconclusive. It doesn't matter for the board's own off-timers.

## Web page (ESPHome web server v3)
Groups: **Air Conditioner**, **Ceiling Fan**, **System**.
- **AC:** the climate control (mode, 16–30 °C, AC blower Auto/Low/Medium/High, swing, preset), **AC Option** (Normal / Comfort / Single User; picking an option also switches the AC to Cool), **AC Off Timer**, **AC Turns Off In**.
- **Ceiling fan:** the fan (on/off, 5 speeds), **Fan Off Timer**, **Fan Turns Off In**, buttons Fan Boost, Fan Sleep, Fan Timer 1h/2h/3h/6h (the last four are the fan's own timers, sent as IR).
- **Off timers** (Off / 30 min / 1–8 h) count down on the board and switch the device off when they reach zero. Switching the device off any other way (remote, page, HA) cancels the timer. The countdown text updates once a minute. Timers do not survive a reboot of the board.

## HA entities
`climate.ir_blaster_air_conditioner`, `fan.ir_blaster_fan`, `select.ir_blaster_ac_option`, `select.ir_blaster_ac_off_timer`, `select.ir_blaster_fan_off_timer`, `sensor.ir_blaster_ac_turns_off_in`, `sensor.ir_blaster_fan_turns_off_in`, `button.ir_blaster_fan_*`, `sensor.ir_blaster_wi_fi_signal`, `button.ir_blaster_restart`.

## Still to do
1. Panel UI for the AC and the fan (placement on the main page is the owner's call; see the `panel-apple-design` skill's main-page rule).
2. Secure the DuPont joints (hot glue or tape).
3. Range: the LEDs are GPIO-driven (no transistor). If the AC ever misses commands from the storage unit, raise the AC LED on longer wires or add a transistor driver.
