# Lights research: scene highlight, drag-to-dim tiles, light detail view, album-art sync

Status: research only, nothing implemented or deployed. Written 2026-12-02 against panel v4.3.1 (`ha-config/www/panel/panel.js`, 1510 lines) and HA Core 2026.11.3.
Everything below marked **VERIFIED** was read from the repo or from the live tablet/HA (read-only). Everything marked **TO VERIFY** needs a state-changing test, which the owner must approve first (list in the "Verification" sections).

Reading done first: `.claude/skills/panel-apple-design/SKILL.md`, `DESIGN.md`, `docs/HIG-AUDIT.md`, the tail of `LOG.md`, the lights code in panel.js, `ha-config/packages/panel.yaml`, `ha-config/dashboards/panel.yaml`.

## 0. What exists today (VERIFIED)

| Piece | Where | Notes |
|---|---|---|
| Lamp tile | `lampTile()` panel.js:244-290, CSS `TILE_CSS` :216-243 | `bindPress` on the tile (tap = `light.toggle`, 450 ms hold = `onOpen`). Separate `.bri` bar inside it with its own `bindSlider` (x axis, 350 ms throttle, 0 = off), pointer events stopped from reaching the tile. |
| Lights card | `PanelLightsCard` :1159-1200 | Builds 2 tiles with `bar: true`. `.wrap.tall` in mini-player mode (tile is about 273 x 547 CSS px; in playing mode about 273 x 135). |
| Lights sheet | `Pages.lights` :492-516 | Scene buttons + flat tiles with a chevron (`more: true`). **Scene highlight already exists**: `match(scene, hass)` toggles `.scene.active` (white tile + amber icon) on every `hass` update. |
| Light detail | `Pages.light` :519-562, CSS `.ld/.pill/.sw` :399-420 | Left: 168 x 380 px vertical pill (`bindSlider axis:"y"`). Right: "White" row of 5 kelvin swatches (min..max in 25 % steps), "Colour" row of 8 fixed RGB swatches (only if a colour mode is supported), Turn On/Off pill. No wheel, no slider for temperature, no effects. Sheet height 620 (`h: 620`). |
| Scene config | `dashboards/panel.yaml:69-82` | `scenes:` list with `entity` (a **script**), `icon`, `match: {entity: [state, brightness %, kelvin]}`. |
| Scene definitions | `packages/panel.yaml:12-47` | `script.panel_scene_relax/focus/night/panel_all_off`. **There are no `scene.*` entities** (`scene: !include scenes.yaml` is empty; verified: `GET /api/states` has no `scene.*`). |
| Tubelight icon | `packages/panel.yaml:9-10` (customize), `dashboards/panel.yaml:68` (`icon: "mdi:lightbulb-fluorescent-tube"`), `DESIGN.md` §5 | Rendered via `<ha-icon>` in tile (`.lamp .ic`), Lights sheet row and detail pill. |

Live tablet screenshot taken (`<scratchpad>/now.png`): playing layout, both lamps on at 45 % (Relax values: 3000 K), bar under the name on each tile.

### Verified entity capabilities (`tools/ha GET /api/states/<entity>`)

| | Lamp `light.wiz_rgbw_tunable_e25658` | Tubelight `light.wiz_tunable_white_bc598e` |
|---|---|---|
| `supported_color_modes` | `["color_temp", "rgbw"]` | `["color_temp"]` |
| `min/max_color_temp_kelvin` | **2200 / 6500** | **3000 / 6500** |
| `supported_features` | 4 = `EFFECT` only (no `TRANSITION` bit 32) | 4 |
| `effect_list` | 35: Alarm, Bedtime, Candlelight, Christmas, Cozy, Cool white, Daylight, Diwali, Deep dive, Fall, Fireplace, Forest, Focus, Golden white, Halloween, Jungle, Mojito, Night light, Ocean, Party, Pulse, Pastel colors, Plantgrowth, Romance, Relax, Sunset, Spring, Summer, Steampunk, True colors, TV time, White, Wake-up, Warm white, **Rhythm** | 16 white-only scenes: Cozy, Wake-up, Bedtime, Warm white, Daylight, Cool white, Night light, Focus, Relax, TV time, Candlelight, Golden white, Pulse, Steampunk, Diwali, Alarm |
| current | on, `color_mode: color_temp`, 3000 K, brightness 115 (45 %), `rgbw_color: null` | same |
| friendly name / icon | Lamp / `mdi:lamp` | Tubelight / `mdi:lightbulb-fluorescent-tube` |

Consequences that shape the designs below:
1. **WiZ lights here do not support `transition`** (features = 4). The `transition: 1` in the scene scripts and any `transition` we add is silently dropped by HA. Any fade has to be done by stepping values client-side.
2. The Lamp is **RGBW**: `rgb_color` / `hs_color` calls get converted to RGBW by HA (it pulls the common minimum of R, G, B into the white LED). Fully saturated colours (min channel 0) therefore stay pure RGB; pastel colours use the white LED and look washed out. Hence the saturation floor in item 4.
3. The Tubelight has **no colour**, so its detail view must hide the Colour tab and the wheel (the current code already does this via `supported_color_modes`). It also cannot do 2200 K, so named white presets must be clipped to `[min, max]` per bulb (the current 5-swatch row already derives from min/max).
4. Both lamps have an `effect_list` (WiZ "scenes"). Effects are not needed for this work; they are a possible later "Effects" row. Note that selecting an effect puts the bulb in effect mode; any colour/kelvin call clears it.
5. **TO VERIFY**: WiZ bulbs have a hard minimum dimming of 10 % (pywizlight clamps). If true, HA reports 10 % when asked for 1-9 %, so the Night scene (8 %) reads back as about 10 %, which the existing +-4 tolerance absorbs. The slider floor should be 10, not 1 (see item 2).

---

## 1. Highlight the active scene

### What Apple does
- Home scenes are **stateless buttons that reflect state**: the Home app shows a scene as on when its accessories are in the scene's target states. This is already recorded in `DESIGN.md` §1 ("A scene shows as 'on' when every accessory matches its target state, which is how Home highlights scenes"). I could not re-fetch Apple's scene article text (support.apple.com pages returned only the navigation shell), so this rests on the existing DESIGN.md citation and general knowledge of Home behaviour; mark as **unconfirmed against Apple's page**.
- Control Center lets people add Home scenes/accessories as controls ([Control accessories, iPhone User Guide](https://support.apple.com/guide/iphone/control-accessories-iph0a717a8fd/ios)).

### Current state: the highlight is already implemented, but brittle
`Pages.lights` computes `match` from `scene.match` in `dashboards/panel.yaml`. With the lights at 45 % / 3000 K on the live tablet it returns true for **Relax** (45, 3000 K) and false for the rest. Weaknesses:

1. **Two sources of truth.** Targets live in `packages/panel.yaml` (scripts) and again in `dashboards/panel.yaml` (`match`). Editing one silently breaks highlighting.
2. **No tie-break.** Two scenes with overlapping targets both light up. HA gives us `script.*.attributes.last_triggered` for free to pick the most recent.
3. **Colour scenes can't be expressed** (`[state, bri, k]` only), which blocks the Music scene and any future colour scene.
4. **No optimistic feedback.** After tapping a scene the highlight waits for both bulbs to report back (UDP round trip, up to 1-2 s), while the `ran` pop animation has already played.
5. **Only in the Lights sheet** (owner decision: scenes never on the main page). Fine; nothing to change.
6. Dynamic scenes (Music) have no static targets at all.

### Options researched

| Option | How | Pros | Cons |
|---|---|---|---|
| **A. Compare light state to targets (client-side, tolerances)** | Existing approach, hardened | Stateless and self-healing: correct after manual change, WiZ-app change, HA restart, panel reload. No new HA state. Already works. | Duplicated targets (mitigated by a consistency check); ambiguous when two scenes share values (tie-break by `last_triggered`). |
| B. `input_select`/`input_text` "last scene", cleared when lights change manually | Scene scripts set it; an automation clears it on manual change | Handles dynamic scenes naturally | **Cannot reliably tell "manual" from "our own".** WiZ bulbs push state updates with no HA context, and the script's own writes also produce state changes, so "any light state change with a foreign context" fires on our own scene. Stale highlight after a WiZ-app change or an HA restart. Fragile. **Rejected.** |
| C. Server-side `template` sensor `sensor.panel_active_scene` fed by a shared Jinja macro that scripts also use (like `custom_templates/aqi.jinja`) | One macro holds all targets; scripts render values from it; the sensor compares | Single source of truth; usable by automations; panel just reads the sensor | More moving parts (macro + sensor + scripts rewritten with templated service data), still needs tolerance logic in Jinja. Worth it only if more consumers appear. |
| D. Real `scene.*` entities | HA `scene:` with stored attributes | Native | `scene.*` state is just a timestamp of last activation and its attributes expose only the member `entity_id`s, **not the target values**, so it cannot be compared. Useless for highlighting. |

### Recommendation: **Option A, hardened** (state comparison, client-side), plus a last-triggered tie-break and an optimistic highlight.
Reason: only A (and C) is truly stateless, and A needs no new HA config. C is the upgrade path if the macro is wanted later.

### Design
- **Match spec** (dashboard yaml), keep the current array form but also allow a map for colour scenes:
  `light.x: [on, 45, 3000]` (as now) or `{state: on, bri: 60, hs: [260, 70]}`. Tolerances (single constants in panel.js, not per scene): brightness +-4 pp (absorbs 0-255 rounding and the 10 % WiZ floor), kelvin +-200 (as now), hue +-12 deg and saturation +-12 pp for `hs` (compare `hs_color` attribute; colour_mode must be `rgbw`/`rgb`/`hs`), `off` matches `state == "off"`, `unavailable` never matches.
- **Which wins:** collect all matches, pick the one with the greatest `hass.states[scene.entity].attributes.last_triggered`; others stay unhighlighted.
- **Optimistic:** on scene tap, set `.active` on that button immediately and hold it for 3 s (`pendingScene = {i, until}`), then fall back to the computed result. Same pattern as `pendingUntil` in `lampTile`.
- **Tolerance for transient states:** require the match to hold on two consecutive `sync()` calls, or ignore mismatches for 1.5 s after a scene tap (prevents flicker while the two bulbs update 100-300 ms apart).
- **All Off:** not highlighted (it is an action, and "All Off" already shows in the subtitle). Decision below.
- **Music scene:** matched by `match_entity: input_boolean.panel_music_sync` (item 4), not by light values.
- **Style:** keep the existing `.scene.active` (white tile, amber icon). Add `aria-pressed` and a visually hidden "On" for screen readers (colour must not be the only cue: HIG Color).
- **Duplicated targets:** a checker tool would be overkill; the verification plan below runs every scene once and confirms it highlights. Keep the yaml comment next to `scenes:` (line 62) saying the targets must mirror `packages/panel.yaml`.

### Where to change
- `panel.js` `Pages.lights` :501-516: replace inline `match` with a shared `sceneMatch(scene, hass)` (put it next to `lightStatus` ~:134 so Music and tests reuse it); add tie-break + `pendingScene`.
- `dashboards/panel.yaml:62-82`: update comment, allow `match_entity` / `toggle` keys (item 4).
- No HA package change for item 1.

### Risks
Duplicated targets can drift (mitigated by verification run). If the owner later adds a scene identical to another, highlighting depends on `last_triggered` (restored across HA restarts).

### Verification (needs owner approval: changes light state)
Run each scene via the panel (or `POST /api/services/script/turn_on`), wait 3 s, screenshot the Lights sheet, confirm exactly that scene is highlighted. Then change brightness by 10 pp through the tile and confirm the highlight clears. Then reload the page and confirm the highlight survives. Restore the original state (both lamps on, 45 %, 3000 K = Relax) at the end.

### Decisions for the owner
- Should **All Off** highlight when everything is off? (recommended: no)
- Hardened Option A (recommended) now, or the Jinja-macro Option C (one source of truth, more yaml)?

---

## 2. Whole-tile drag-to-dim, and the tubelight icon

### What Apple does (and where the request goes beyond it)
- In the Home app **a tile is not a slider.** On iPad/iPhone: tap the icon side of a light's tile to switch it on/off; tap the name side (or touch and hold in Control Center) to open its controls, which contain the big brightness slider ([Control accessories, iPad guide](https://support.apple.com/guide/ipad/control-accessories-ipad82770048/ipados), [iPhone guide](https://support.apple.com/guide/iphone/control-accessories-iph0a717a8fd/ios): "tap an accessory's icon on the left side of the tile … tap the name on the right side to show its controls"; Control Center: "tap a button to turn an accessory on or off, or touch and hold the button until controls appear").
- The drag-the-whole-surface pattern comes from **Control Center's brightness/volume modules** (the module *is* the slider; the fill rises with the finger) and from third-party HomeKit/Hue/Google Home tiles. HIG Sliders: "Consider giving live feedback as the value of a slider changes", the minimum is at the leading side/bottom and the maximum at the trailing side/top, and optional icons illustrate min and max ([Sliders](https://developer.apple.com/design/human-interface-guidelines/sliders)).
- So this is an owner-requested extension of Home's model, built from the Control Center slider idiom. It remains HIG-consistent as long as the tap and hold behaviours are unchanged. `DESIGN.md` §1 and the SKILL's non-negotiables currently say "drag bar = brightness"; they need rewording to "drag the tile".

### Concrete design
**Visual** (transform/opacity only):
- Remove `.bri` / `.bt` / `.bf` (the separate bar) and `bar`/`withbar` plumbing in `lampTile`, `TILE_CSS`, `PanelLightsCard` CSS (`.wrap.tall .lamp .bri/.bt`).
- Add an absolutely positioned `.fill` layer inside the tile (`inset:0; border-radius: inherit`), `transform-origin: 0 50%` with `scaleX(v)` for wide tiles and `transform-origin: 50% 100%` with `scaleY(v)` for tall tiles (fill rises from the bottom, like Control Center). Text and icon stay above it (`position:relative; z-index:1`).
- **On state**: tile track = the existing near-white (`rgba(255,255,255,.96)`); fill = a pastel of the lamp colour so the **dark ink stays readable on both** (no split-colour text, which is hard to do cheaply). Compute the fill colour in JS from `--lc`: mix towards white until relative luminance >= 0.35 (dark ink #1d1d1f then has >= 6.4:1 against it). Saturated purple (94,92,230) with dark ink would only be 3.6:1, which is why the mix is required. Track vs fill contrast is lower than 3:1; the percentage text duplicates the value, so non-text contrast (WCAG 1.4.11, HIG Accessibility) is satisfied by the text alternative. **TO VERIFY** with a tablet screenshot in both themes (project rule: measure contrast).
- The icon circle keeps the saturated `--lc`.
- **Off state**: glass (`.glass`) as today, no fill. Dragging an off tile turns the light on at the first value above the floor.
- **During drag**: `.drag` class: scale 1.02 (spring-snappy), `.down` press scale removed, subtle shadow, status text shows the live percentage. After release: spring back.
- Floor: **drag floor 10 %** (WiZ minimum, TO VERIFY), not 0. Off stays a tap action. (The current bar lets 0 mean off. Decision below.)

**Gesture state machine** (new function `bindTile(el, {onTap, onLong, get, onInput, onCommit, throttle})` placed after `bindSlider` :174; it replaces both `bindPress` and the inner `bindSlider` for tiles; `bindPress`/`bindSlider` stay for everything else):

```
pointerdown (primary only):  state = PENDING; x0,y0,t0; timer = setTimeout(LONG, 450); el.classList.add("down")
pointermove while PENDING:
  d = hypot(dx,dy)
  if d < SLOP(10px):                  stay (long-press still armed)
  else if axisMatches(dx,dy):         -> DRAG   (clear timer; capture pointer; baseline v0 = get(); xStart = current x/y; remove .down; add .drag; haptic())
  else (perpendicular motion):        -> CANCEL (clear timer; release; in the sheet this is the user scrolling)
pointermove while DRAG:               value = clamp(v0 + (pos - posStart)/size*100, FLOOR, 100); onInput(value); throttled onCommit(value,false)
pointerup while PENDING (t<450ms):    -> TAP  : onTap()           (toggle)
pointerup while DRAG:                 -> onCommit(value,true); swallow the click
timer fires while PENDING:            -> LONG : state = DONE; haptic(); onLong(rect)   (ignore the rest of the gesture, including pointerup)
pointercancel / lostpointercapture:   -> CANCEL, revert the displayed value to the entity state
```
Rules:
- **Slop 10 px** for both tap-vs-drag and tap-vs-long (today bindPress uses 12 and bindSlider 5; unify). Android touch slop is about 8 dp; 10 CSS px is comfortable at 1.5 DPR.
- **Baseline taken when the slop is crossed**, not at touch-down, so the fill does not jump by 10 px of travel (finger-relative, as `bindSlider` does).
- **Axis follows the tile's shape**, read at pointerdown: `tall = el.clientHeight > el.clientWidth * 1.15` -> vertical drag (fill from bottom, 547 px of travel = about 5.5 px per percent, very precise); otherwise horizontal (273 px = about 2.7 px per percent). A move that is mostly perpendicular beyond the slop cancels (lets the Lights sheet scroll).
- **Long-press 450 ms** only fires if the finger stayed within the slop. Once the drag starts the timer is gone, so a slow drag can never open the sheet. A long-press does not allow a drag afterwards (the sheet is already zooming in).
- **Tap while another tile is mid-drag** is irrelevant (single pointer; ignore a second `pointerdown` while one is active, `e.isPrimary`).
- `touch-action`: main page tiles `none` (nothing to scroll; also blocks WebView pull gestures), sheet tiles `pan-y` so the sheet list still scrolls. If the browser takes the gesture it sends `pointercancel`, handled above.
- **Throttle** 350 ms leading + a guaranteed final commit on release (as now). WiZ is UDP; the current 350 ms is already in use and acceptable. **Echo suppression**: keep `block = now + 2500` so a state update from the bulb mid-drag does not move the fill.
- **Keyboard/a11y**: tile stays `role="button"` with `aria-pressed`; add `aria-valuetext`-style label ("Lamp, 45 percent, on"), and Left/Right (or Up/Down for tall) arrows adjust +-5 %, keeping Enter/Space = toggle.
- **Haptics**: `haptic()` at drag start and a stronger tick when hitting the floor/100 % (`navigator.vibrate(8)`; may be absent, already wrapped in try).
- Reduced motion: no scale-up, fill still follows the finger (it is direct manipulation, not decorative motion).

**Edge cases**: unavailable lamp (`.na`): ignore drag/tap (today a tap still calls toggle; fix: no-op); drag on an off tile sends `turn_on` with `brightness_pct`; `light.toggle` for tap stays (restores the previous brightness, which WiZ remembers).

### Tubelight icon ("straighten")
- **Found**: `mdi:lightbulb-fluorescent-tube` set in `packages/panel.yaml:10` (customize) and `dashboards/panel.yaml:68`. The glyph path (MDI 7.4.47, `lightbulb-fluorescent-tube.svg`) is a tube drawn **diagonally at 45 deg from top-left to bottom-right** ("\"), with end caps. The screenshot confirms it ("\" inside the circle on both main-page tiles and the Lights sheet row; it is also used by the detail pill).
- **There is no horizontal tube glyph in MDI** (searched the 7.4.47 meta for tube/fluorescent/strip/ceiling/wall-sconce/led: only `led-strip-variant` / `led-strip`, which are strips, not a tubelight).
- **Fix (recommended): rotate the glyph -45 deg** so it lies horizontal (CSS `rotate: -45deg` on that `ha-icon`; +45 deg would stand it vertical). A wall tubelight is normally horizontal. The rotated drawing is about 25 units long in its 24-unit box; rotation does not clip (the box rotates with it) and at 28 px it spans about 29 px inside the 52 px circle (35 px inside the 64 px circle on tall tiles). Optionally `scale: .92` if it looks tight.
- **Implementation**: add an optional `icon_rotate: -45` to the `lights:` entry in `dashboards/panel.yaml`; `lampTile()` and `Pages.light` apply `style="rotate:{{icon_rotate}}deg"` to the `ha-icon` (the entry is already spread into `Sheet.push({type:"light", ...l})` and `Sheet.open({type:"lights", lights: L})`, so the value reaches the Lights sheet row and the detail pill for free). Touch points: `lampTile` :246-249 (`head` template), `Pages.light` :526 (pill icon), and the dashboard line. No change to DESIGN.md icon family (still the same glyph).
- Alternative (not recommended): custom inline SVG glyph; breaks the "one icon family" rule and needs a second code path since `ha-icon` only loads registered iconsets.

### Risks
- Fill on a glass tile adds a layer inside a `backdrop-filter` element: transform-only animation of a child is fine on the SD695, but verify no jank during drag (record with `adb shell dumpsys gfxinfo` or just look). Do not animate `width`.
- Regression risk in tap vs drag disambiguation on a real finger: needs real-touch testing (see below), the Mac mouse is not representative.
- Removing the bar loses the visible affordance that the tile is draggable. Mitigation: the percentage text and the fill itself make it discoverable on the first accidental drag; consider a first-run nudge only if the owner asks.

### Verification (owner approval needed: moves lights)
Via adb real touch (`adb shell input swipe x1 y1 x2 y2 ms`, coordinates in 1920x1200 device px): (a) 80 ms tap on Lamp toggles; (b) 600 ms hold with no move opens the detail sheet; (c) swipe 150 px right over 300 ms changes brightness by about 55 pp and does not toggle or open the sheet; (d) 8 px wobble during a hold still opens the sheet; (e) 14 px move then back still counts as a drag and not a tap; (f) vertical swipe in the Lights sheet scrolls and does not dim; (g) mini-layout tall tile vertical drag; (h) both themes screenshots and contrast measurement of dark ink on the fill at 25/50/100 % for amber, blue, purple lamp colours. Restore Lamp and Tubelight to on, 45 %, 3000 K afterwards.

### Decisions for the owner
- Tubelight horizontal (-45 deg, recommended) or vertical (+45 deg)?
- Dragging all the way to the minimum: stop at 10 % (recommended; tap to turn off) or let 0 turn the light off as the current bar does?
- OK to reword the "drag bar = brightness" non-negotiable in the SKILL and DESIGN.md to "drag the tile = brightness"?

---

## 3. Light detail view: brightness, colour temperature, colour

### What Apple does
- Home's light control is a **large vertical brightness slider** that fills with the light's colour; below/beside it, a **colour/temperature** entry opens a palette with a **Temperature** tab (warm to cool) and a **Colour** tab (a swatch spectrum / wheel) plus saved favourite colours. (From knowledge of iOS 16-18 Home; Apple's support pages could not be fetched with body text here, so this is **unconfirmed against Apple's page**.) The support text confirms that "a lightbulb may offer color changes" and describes **Adaptive Lighting** ("cool blue to warm yellow") as a separate toggle in the light's controls.
- HIG Color wells/pickers: "Consider the system-provided color picker for a familiar experience … it lets people save a set of colors" ([Color wells](https://developer.apple.com/design/human-interface-guidelines/color-wells)). We cannot embed the system picker, so we mimic its pieces (spectrum + favourites).
- HIG Sliders: live feedback; icons at the ends; "especially for a wide range of values, … exact slider value" ([Sliders](https://developer.apple.com/design/human-interface-guidelines/sliders)).
- Apple uses **Dark Mode base/elevated** surfaces for sheets: use the existing `--sh-*` tokens (HIG Dark Mode; already in the sheet CSS).

### Design (sheet 600 px wide, content 544 px; same push page `Pages.light`)

```
+--------------------------------------------------+
| (x)                 Lamp                          |
|              [ 45% ]        [ White | Colour ]    |   segmented, only if Lamp
|        +-----------+                               |
|        |           |   White tab:                  |
|        |   big     |   gradient track 2200-6500 K  |
|        |  vertical |   thumb + "3000 K"            |
|        |  slider   |   [Warm] [Soft] [Neutral]     |
|        |  176x420  |   [Cool] [Daylight]           |
|        |           |   Colour tab:                 |
|        |    lamp   |   wheel 240 px + thumb        |
|        +-----------+   [6 favourite swatches]      |
|                        ( Turn Off )                |
+--------------------------------------------------+
```
- **Brightness**: keep the vertical pill (`.pill`, :401-407), grow to **176 x 420** (sheet `h` 620 -> about 660; `min(var(--sh-h), 100vh-48)` caps it at 752). Same `bindSlider axis:"y"`, floor 10, live `45%` above it, icon at the bottom (rotated per `icon_rotate`). Brightness stays on the slider in both tabs, exactly like Home (the wheel only sets hue/saturation, so there is no V axis to confuse).
- **Segmented control** `White | Colour` (reuse `.seg` CSS :428-432 and the `seg()` helper from `Pages.settings` :552; move `seg()` to module scope). Shown only when `supported_color_modes` has a colour mode (Lamp). Initial tab from `color_mode` (`color_temp` -> White, `rgbw`/`hs`/`rgb` -> Colour); switching tabs only changes the UI, it does **not** send a command until a control is used (no surprise flash).
- **White tab** (both lamps; Tubelight shows only this, no segmented control):
  - **Kelvin slider**: horizontal 340 x 56 px pill whose track is a linear-gradient built from `kelvinRgb(k)` at 6 stops over `[min_color_temp_kelvin, max_color_temp_kelvin]` (existing helper :112). Thumb shows the current `NNNN K`. `bindSlider axis:"x"`, 300 ms throttle, `light.turn_on {color_temp_kelvin}`. Linear in kelvin (simple). HA's own picker is mired-linear; if the warm end feels cramped, switch to mired spacing, a one-line change.
  - **Named presets** (chips, >= 44 px high, 13 px caption under each swatch): Candle 2200, Warm 2700, Soft 3500, Neutral 4000, Cool 5000, Daylight 6500, **clipped to `[min, max]`** (Tubelight loses Candle and Warm; show Warm 3000 instead). Selected = ring (existing `.sw.sel::after`).
- **Colour tab** (Lamp only):
  - **Hue/saturation wheel, no canvas needed.** A 240 px circle drawn with CSS: `background: radial-gradient(closest-side, #fff, rgba(255,255,255,0)), conic-gradient(from 0deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)`. Chrome 69+ (WebView 131 fine). This is **exactly** an HSV hue/saturation disc at V = 1: the six conic stops are the pure hues (linear segments between them equal linear hue in HSV), and the white-to-transparent radial overlay is a straight alpha mix with white = saturation. Zero JS rendering, crisp at 1.5 DPR, nothing to repaint. (A `<canvas>` with `putImageData` would also work in WebView 131 but adds an offscreen buffer, DPR handling and a paint path for no benefit.)
  - **Interaction**: pointer capture on the wheel; `h = atan2(dx, -dy)` (0 deg at top, clockwise, matching the conic start), `s = min(1, r / R)`; thumb is an absolutely positioned 32 px ring filled with `hsv(h, s, 1)`; send `light.turn_on {hs_color: [h, s*100]}` throttled 300 ms with a final commit on release. Don't send brightness (the slider owns it). Thumb position is driven from `hs_color` when not dragging.
  - Clamp to the wheel edge when the finger leaves it (keep dragging) so it behaves like Home.
  - **Favourites row**: 6 swatches x 48 px (6 x 48 + 5 x 8 = 328 px, inside the 340 px column; each >= 44 px): the first six of the current `C` array (:523): red, orange, green, cyan, blue, pink (yellow/purple dropped for room; owner may swap). Tap sets `hs_color`. Selected ring when within the hue tolerance. v1 uses fixed favourites; **user-saved favourites** (long-press the wheel to save) need storage (`Prefs` is per-device localStorage, which is acceptable for a single wall panel but not shared). Decision below.
- **Power**: keep the `Turn On/Off` pill (`.pw`) under the right column.
- **Effects** (optional, off by default): WiZ `effect_list`. A third tab "Effects" with a 2-column list (Candlelight, Fireplace, Sunset, Party, Ocean...). Not recommended for v1: effects animate continuously (conflicts with Music sync and with the "colour only where it means something" restraint). Offered as a decision.
- **Status subtitle** (`.sub`): already shows "3000 K" or "Colour". Extend with the effect name if `effect` is set, and "Music" when item 4 is active.
- **Live preview**: the pill colour (`--lc`) follows the lamp (existing `lightColor()`); while dragging the wheel/kelvin, also set `--lc` locally for instant feedback before the bulb answers.
- **Contrast**: labels use `--sh-fg`/`--sh-fg-2` (already measured pairs); the gradient/wheel are colour fields, not text. Add `aria-label`s and `role="slider"` with `aria-valuenow/min/max` to the kelvin slider and the wheel (`role="application"` with arrow-key hue/sat nudges).

### Where to change
- `Pages.light` panel.js :519-562: rebuild markup (columns, tab state, kelvin slider, wheel), keep `call()`, `show()`, `sync()` shape; add `destroy()` only if timers are added.
- Sheet CSS :399-420: new `.kel`, `.wheel`, `.thumb`, `.fav`, tab styles; update `.pill` size.
- `Pages.settings` :552: move `seg()` to a shared helper.
- `h: 620` in the returned page object -> about 660.
- Reuse `kelvinRgb`, `COLOR_MODES`, `lightColor`, `briPct`.

### New HA config
None for v1 (all via `light.turn_on` with `color_temp_kelvin` / `hs_color`).

### Risks
- RGBW pastel colours look washed out because HA extracts the white LED. The wheel's low-saturation region will therefore look "whiter" on the bulb than on screen. That is physically honest; call it out in the verification.
- `hs_color` on a bulb currently in `color_temp` mode switches it to RGBW mode; brightness is preserved by HA. **TO VERIFY** there is no flash/brightness jump on the first colour command.
- WiZ latency means the thumb should not snap back on echo while dragging (reuse `dragging` guard in `sync`).
- Wheel on a 340 px column is only 240 px wide, which is a small target for precise hue selection at arm's length; hue resolution is about 1.5 deg/px at the rim, fine.

### Verification (owner approval needed)
Open the Lamp detail on the tablet, check both themes and both modes screenshots; set 2200/3000/6500 K, check HA state `color_temp_kelvin` matches +-100; drag the wheel to red/green/blue, check `hs_color` in HA within +-3 deg; confirm Tubelight shows no Colour tab and its kelvin slider spans 3000-6500; confirm `sync()` highlights the right preset/tab after a WiZ-app change. Restore both lamps to 3000 K / 45 %.

### Decisions for the owner
- Fixed favourites (recommended v1) or user-saved ones (needs `Prefs` or a small `input_text` JSON helper)?
- Add an Effects tab (WiZ scenes) now or later?
- Kelvin slider linear in kelvin (simple) or mired (perceptually even)?

---

## 4. "Music" scene: tint the Lamp to the album art

### What Apple does
Nothing equivalent is built into Home. The nearest Apple analogues are the **Now Playing tinted backgrounds** and Apple Music's art-derived colour washes, and the panel's own Now Playing card already washes the art behind the card (`.bg` art wash at 30 % dark / 20 % light, :1230, :1364). So "the room matches the cover" is an extension of that existing visual language. HIG Color: colour should carry meaning and not be the only cue ([Color](https://developer.apple.com/design/human-interface-guidelines/color)), so the mode shows an explicit "Music" status and scene highlight.

### Facts established (VERIFIED)
- Spotify entity: `media_player.spotify`, `entity_picture` is a **same-origin HA proxy URL with a token** (`/api/media_player_proxy/…?token=…`). I fetched it read-only: HTTP 200, `image/jpeg`, 640 x 640. Because it is same-origin, drawing it to a `<canvas>` and `getImageData` is **not tainted**; no CORS work needed.
- **The `?token=` part rotates**, so `entity_picture` can change without the track changing. The art-change check at :1360 already compares the URL; for extraction key on **`media_content_id`** (`spotify:track:…`, verified present) instead, and fall back to `media_title + media_artist`.
- The panel's `PanelMediaCard` already loads the art into an `Image` (:1364), so the decoded image is available; extraction can run on its own `Image` (a second decode of 640 px is trivial).
- **Test data point** (the track changed during my research, so I sampled two covers): the current cover (Tyler, "Call Me If You Get Lost") is a **white border around a pale green card**; with a naive vibrancy cut-off (S >= 0.22, V >= 0.18) the algorithm picked the brown of the face (hue 9 deg, S 0.42). Lowering the saturation floor to 0.10 and excluding near-white picks the green card (hue about 122 deg, S about 0.14), which is the cover's identity. **So: saturation floor must be low (about 0.10), near-white (V > 0.93 and S < 0.12) and near-black (V < 0.15) excluded, and the chosen colour then boosted to S >= 0.6.** The earlier cover (purple/navy dusk sky, 6LACK "Since I Have A Lover") has the same problem in the other direction: low-saturation purple sky must still beat the small saturated areas. Weight = pixel count x (S + 0.15), not pure saturation.
- **WiZ ignores `transition`** (features = 4). A "fade" has to be client-side stepping.
- HA Core runs **on the tablet itself** (Debian chroot, see deploy skill), so an HA-side image pipeline would share the tablet's CPU and has no PIL installed by default (Python PIL is not present on the Mac either; not verified in the chroot).

### Options

| | A. Client-side in panel.js (recommended) | B. HA-side Python/automation |
|---|---|---|
| Extraction | Canvas 48 x 48 in the panel, about 2 k pixels, < 5 ms | Python + PIL in the chroot (**not verified to exist**), triggered by an automation on `media_content_id` change, fetching the proxy URL with its token |
| Apply | `light.turn_on` from the panel | `light.turn_on` from the automation |
| Works when the panel is closed | No (it is always on; if the kiosk is down the sync pauses, state is kept in HA so it resumes) | Yes |
| Complexity / risk | Low: one JS module, no new dependencies | Higher: PIL install on the tablet, token plumbing, `shell_command`/python_script, load on the same CPU as HA |

**Recommendation: A.** Per the brief (panel always open) the tablet is the only client that matters, and nothing needs to be installed. B stays the documented fallback.

### Design

**State and switch (HA, persists across page reloads):**
- `input_boolean.panel_music_sync` (new) = the mode. On: sync runs. Off: stops.
- The **"Music" scene button** (Lights sheet, `scenes:` list) calls `script.panel_scene_music`, which only turns the boolean on (and, optionally, takes a snapshot of the lamp, see below). Highlight = the boolean (`match_entity`). Tapping the highlighted Music button again turns it **off** (`toggle: true`): this is the "on/off" switch the brief asks for; a second UI control is not needed.
- The lamp tile status shows `60% · Music` while active, so the colour change has a visible cause on the main page.

**Who runs it:** only the kiosk panel. `panel.js` is loaded by **every** dashboard session (`extra_module_url`, including a Mac browser logged in as admin), and two clients would fight. Gate: `hass.user.is_admin === false` (the kiosk logs in as non-admin "Panel", per `configuration.yaml`) **and** a `music_sync:` block in the lights card config. Document this.

**Module** `MusicSync` in panel.js (new, near `Stage`, driven from `PanelLightsCard._update()`):
1. `active = hass.states[cfg.boolean].state === "on" && player.state === "playing" && lamp.state !== "unavailable"`.
2. On `media_content_id` change (and on activation if already playing): debounce 1.2 s (coalesces skipping through tracks), load `entity_picture` into an `Image`, draw to a 48 x 48 canvas (`willReadFrequently: true`), extract, tween, send.
3. **Extraction** (about 25 lines): HSV per pixel; skip `V < 0.15` and (`V > 0.93` and `S < 0.12`) and `S < 0.10`; 12 hue bins of 30 deg weighted `S + 0.15`; take the heaviest bin, average its pixels (weighted), convert to HSV. If no bin has meaningful weight (monochrome/B&W art): **hold the previous colour** (if none yet: `color_temp_kelvin: 2700`). 
4. **Lamp mapping**: `h` from the art, `s = clamp(s_art * 1.4, 0.65, 1)` (pushes pastel art towards a vivid colour so the RGBW white LED stays quiet), `V = 1` in the colour itself. **Brightness is the user's**: set once on activation (default 60 %, or night-capped, see below) and **never changed by the sync**; the sync sends only `hs_color`. A user brightness drag on the tile during the mode is therefore respected and does not stop the mode.
5. **Rate limiting**: (a) one sync per track change (typically 2-4 min apart), (b) 1.2 s debounce, (c) skip if the new target is within 6 deg hue and 8 pp saturation of the last sent, (d) hard minimum 300 ms between lamp calls (same budget as the slider throttle).
6. **Fade** (WiZ has no transition): tween in HS space along the shortest hue path, **5 steps x 300 ms (1.5 s)**; each step = one `light.turn_on {entity_id, hs_color}`. Abort the tween on `stop()` or a newer track (restart from the last sent value). 5 calls per track change is far inside what the slider already does (about 3 calls/s while dragging).
7. **`lastSent`** = `{h, s, at}` for takeover detection.

**Stopping the mode:**
- **Music stops** (HA-side so it works even if the page reloads): automation `panel_music_sync_stop`: `media_player.spotify` not `playing` for 2 min -> `input_boolean.turn_off`. (Spotify polls every 10 s via `panel_spotify_fast_poll`, so pauses show up quickly; the 2 min covers track gaps/short pauses.) Optionally the same automation restores the pre-music lamp state (see below).
- **User takes over** (panel-side, deterministic): any of these calls `MusicSync.stop()` (which turns the boolean off): lamp toggled off from the tile or detail view, a colour/white choice in the detail view (wheel, kelvin slider, any swatch), running any other scene (`Pages.lights` scene tap other than Music), "All Off". A brightness-only change does **not** stop it.
- **External takeover** (WiZ app, voice): in `update()`, if no command was sent in the last 4 s and the lamp is `off`, or `color_mode == color_temp`, or its `hs_color` differs from `lastSent` by more than 12 deg hue / 12 pp saturation, call `stop()`. The 4 s guard covers the bulb's echo delay (same idea as `pendingUntil`). **TO VERIFY**: how the bulb reports `hs_color` for RGBW values (rounding) so the tolerance is not tripped by our own last command; this is the one piece that needs real-bulb tuning.
- **HA restart / page reload**: the boolean persists (input_boolean restores state), the module restarts on the next `hass` push, sees `playing` and the current track and tints again. Add an `homeassistant: start` -> `input_boolean.turn_off` only if the owner prefers it to be off after a restart.

**Edge cases:**
- Lamp off when mode starts: the Music script turns the Lamp on at 60 % (a deliberate action, the user tapped the scene). Lamp turned off later by the user -> stop (above).
- Night window (`Veil.night()`, 23:00-06:00): cap activation brightness at 15 % and skip colour changes brighter than that; or don't start at all. Decision below.
- Tubelight: untouched by default (stays white, which matches colour-lit rooms well); option `tubelight: "off" | "dim" | "keep"` is an owner decision.
- Art missing/fails to load (`Image.onerror`): keep the previous colour, retry once after 3 s.
- Paused < 2 min: lamp keeps its colour; on resume with the same track nothing re-sends.
- Spotify unavailable blips (the media card already holds the last state for 2 min); the module uses the same raw state and ignores `unavailable` instead of treating it as "stopped".

**Pre-music snapshot (optional, recommended):** the Music script first runs `scene.create {scene_id: panel_pre_music, snapshot_entities: [lamp, tubelight]}`; the stop automation runs `scene.turn_on {entity_id: scene.panel_pre_music}` **only when it stops because the music ended** (not when the user took over). Without this the lamp stays on whatever colour the last track left. This adds a runtime-created `scene.*` entity (core feature, no yaml).

### New HA config (`ha-config/packages/panel.yaml`, new, not yet written)
```yaml
input_boolean:
  panel_music_sync:
    name: Panel music light sync
    icon: mdi:music

script:
  panel_scene_music:
    alias: Music
    icon: mdi:music
    sequence:
      - action: scene.create
        data: { scene_id: panel_pre_music, snapshot_entities: [light.wiz_rgbw_tunable_e25658, light.wiz_tunable_white_bc598e] }
      - action: light.turn_on
        target: { entity_id: light.wiz_rgbw_tunable_e25658 }
        data: { brightness_pct: 60 }        # tint is applied by the panel
      - action: input_boolean.turn_on
        target: { entity_id: input_boolean.panel_music_sync }

automation:
  - id: panel_music_sync_stop
    alias: "Panel: music light sync stops when music stops"
    triggers:
      - trigger: state
        entity_id: media_player.spotify
        from: playing
        for: "00:02:00"
    conditions: [{ condition: state, entity_id: input_boolean.panel_music_sync, state: "on" }]
    actions:
      - action: input_boolean.turn_off
        target: { entity_id: input_boolean.panel_music_sync }
      - action: scene.turn_on
        target: { entity_id: scene.panel_pre_music }
        continue_on_error: true
```
(`trigger ... from: playing, for:` fires when the player has left `playing` for 2 min; if the state returns to playing in between, it is cancelled.) `input_boolean` is a new platform in this package, so deploy with a restart (or call `input_boolean.reload`), not just `deploy-config reload`; the script/automation parts reload normally.

### Panel/dashboard config
`dashboards/panel.yaml` lights card:
```yaml
music_sync: { entity: media_player.spotify, lamp: light.wiz_rgbw_tunable_e25658, boolean: input_boolean.panel_music_sync, brightness: 60, night_brightness: 15 }
scenes:
  ...
  - { entity: script.panel_scene_music, name: Music, icon: mdi:music, match_entity: input_boolean.panel_music_sync, toggle: true }
```
`panel.js` touch points: new `MusicSync` object (after `Stage`, ~:340), `PanelLightsCard._update()` :1192 (call `MusicSync.tick(this._hass, cfg)`), `lampTile.update()` :280 (status suffix), `Pages.lights` scene handler :500-505 (`toggle`, `match_entity`, stop on other scenes), `Pages.light` handlers (stop on colour/white), `lampTile` tap handler (stop on toggle off). Bump `PANEL_VERSION` (:25) and `?v=` in `configuration.yaml` (needs `deploy-config restart`).

### Risks
- **Bulb honesty**: RGBW saturated colours are fine; the white-LED mix makes pastels grey-ish (handled by the saturation floor, which changes the art colour on purpose; the owner should see two or three tracks before judging).
- **Takeover false positives** from WiZ rounding of `hs_color` (tune tolerance on the real bulb).
- **Colour flicker** if art loads late and a second change follows: mitigated by the 1.2 s debounce and the 6 deg/8 pp skip.
- **Clients**: only the non-admin kiosk user runs it (gate above).
- **Night**: sudden colour at 23:00+ in a dark room: cap brightness or refuse to start at night (decision).
- **WebView timers** may be throttled if the screen is off; the tablet's screen stays on (backlight 3 % at night), so fine.
- Spotify art for local/ad content may have no image: handled (hold colour).
- Not covered: syncing to non-Spotify players.

### Verification (owner approval needed; lights change colour)
1. Unit-test the extraction in node against 6 saved covers (dark, pastel, white-bordered, monochrome, red, blue) and print the chosen HSV before any deploy (no tablet change).
2. After deploy: tap Music while playing; confirm the Lamp tile status shows "60% · Music", the lamp colour matches the cover within a sensible hue, and the scene highlights.
3. Skip to the next track: single fade of about 1.5 s, no flashing; check HA logbook shows at most 5 `light.turn_on` for the lamp per change.
4. Takeover: pick a white/colour in the detail view -> mode off, scene unhighlighted; same via the WiZ app (separate test); brightness drag -> mode stays on.
5. Pause for 2+ min -> boolean off, snapshot restored (if enabled). Restart the page mid-mode -> resumes.
6. Restore Lamp and Tubelight to on, 45 %, 3000 K at the end.

### Decisions for the owner
- Tubelight during Music: keep as is (recommended), dim, or off?
- Restore the previous lamp state when the music ends (recommended) or leave the last colour?
- Tapping the highlighted Music scene turns it off (recommended)?
- Night behaviour: cap at 15 % (recommended), or don't run between 23:00-06:00?
- Brightness: fixed 60 % at start (recommended; user brightness then respected), or auto from the art's brightness?
- Client-side (recommended) vs HA-side (needs PIL in the chroot, only useful if the panel is sometimes closed)?

---

## 5. Suggested build order and doc updates
1. Tubelight icon rotation (10 lines, independent).
2. Scene matching hardening (item 1) + `sceneMatch` helper (needed by Music).
3. `bindTile` + fill visuals (item 2).
4. Detail view redesign (item 3) (benefits from the shared `seg()` and slider helpers).
5. Music sync (item 4), last: depends on 1, 3 (stop-on-takeover hooks) and needs real-bulb tuning.

Docs to update when built: `DESIGN.md` §1 (drag the tile, scenes active state, Music), `.claude/skills/panel-apple-design/SKILL.md` non-negotiables (lamps line), the `lampTile` / `Pages.lights` / `Pages.light` rows of the building-blocks table (add `bindTile`, `MusicSync`), `LOG.md` entry and `docs/HIG-AUDIT.md` (tiles: the Home model is icon-tap + name-tap; this panel intentionally diverges), and a screenshot set in `screens/` per the verify rules.

## Sources
- Apple, Control accessories (iPad): https://support.apple.com/guide/ipad/control-accessories-ipad82770048/ipados
- Apple, Control accessories (iPhone): https://support.apple.com/guide/iphone/control-accessories-iph0a717a8fd/ios
- Apple HIG, Sliders: https://developer.apple.com/design/human-interface-guidelines/sliders
- Apple HIG, Color wells and color pickers: https://developer.apple.com/design/human-interface-guidelines/color-wells
- Apple HIG, Color / Dark Mode / Accessibility (via `docs/HIG-AUDIT.md`)
- MDI 7.4.47 `lightbulb-fluorescent-tube.svg` (jsDelivr `@mdi/svg@7.4.47`): the 45 deg diagonal path, checked against `meta.json` for horizontal alternatives.
- Scratch files (not part of the repo): `<scratchpad>/` (`now.png`, `art.png`, `ext.py`, `ext2.py`)
