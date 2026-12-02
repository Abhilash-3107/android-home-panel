# Weather card, clock space, AQI placeholder, now-dot, content-sized sheets (research only)

Status: implemented in v4.4.0 (owner decisions: Today + next 2, no hourly on the card, Option A centred clock, content-sized sheets; see LOG.md Phase 7). Below is the original research, written against v4.3.1.
Evidence: real-tablet screenshot taken 2026-12-02 14:10 (`<scratchpad>/now.png`), repo screenshots in `screens/`, and measurements from a local harness that loads the real `panel.js` + Inter in desktop Chrome with a mocked `hass` (`.../scratchpad/h/index.html`, `run.sh`; renders under `.../scratchpad/h/*.png`). The harness uses the same font and CSS, so layout numbers match the tablet to about 1 px; the tablet stays the truth for contrast and frame rate.
Line numbers refer to `ha-config/www/panel/panel.js` as of v4.3.1.

## Summary of decisions

| # | Item | Recommendation | Owner decision? |
|---|---|---|---|
| 1 | Weather card | Drop the hourly strip (the Weather sheet already has a 24 h strip). Card = location, big temperature, condition glyph, AQI line, 3 day rows. Keep the same 448 px slot and spend it on larger type (HIG Widgets: distance means fewer details, larger type). | Yes: are the 3 rows "Today + next 2" (recommended) or "next 3"? Drop H/L from the header? |
| 2 | Space beside the clock | Option A (recommended): Lock-Screen composition, date and clock centred in the left column. Option B: rebalance columns to 1fr / 1fr. Weather beside the clock is rejected (weather in two places, clock shrinks 24 %). | Yes: A vs B |
| 3 | AQI row | Always reserve a 30 px slot. States: skeleton (first 15 s) → value → quiet "AQI unavailable". Today the header jumps 20 px when the row appears. | No |
| 4 | "Now" dot | White 14 px dot with a 2 px dark ring on Today's range bar (card and sheet). Needs Today as a row in the card. | Tied to item 1 |
| 5 | Sheets | Measure the page content (`ResizeObserver` on an inner wrapper), set `--sh-h` in px clamped to `innerHeight − 48`, delete every `h:`. Measured dead space today: Lights 69 px, Settings 18–56 px, Lamp 26 px, Play On 25 px. | No |

---

## 1. Weather card: current temperature, AQI, 3 days

### What Apple does
- HIG Widgets, "Balance information density": sparse layouts make a widget seem unnecessary, overly dense layouts are less glanceable; show essential information at a glance and details on a longer look. https://developer.apple.com/design/human-interface-guidelines/widgets
- Same page, visionOS/distance guidance: "When a person views the widget at a distance, display a simplified version … fewer details and a larger type size." A wall panel at 1 m is that case.
- HomeView section: widgets are the small family (one piece of information); the panel's big card is already richer than Apple's small Weather widget. (From general knowledge, not the HIG: Apple's Weather widgets show current temperature + condition + H/L in small, and add either an hourly or a daily strip in medium/large, not both at once on a small surface.)
- Apple puts hourly *and* 10-day in the app, not in the widget. Our equivalent of "the app" is the Weather sheet.

### Current code and evidence
- Card: `PanelForecastCard` lines 1065-1157. Template lines 1099-1103: `.now` (location, 50 px temperature, AQI line, glyph + condition + H/L), `.hours` strip (7 columns), `.days` (4 rows, starts tomorrow).
- Screenshot `now.png`: the dead space is (a) in each hourly column between the glyph and the temperature, because `.pp` (rain %, `height:15px`, line 1088) is reserved even when empty (≥ 20 % only), plus `gap:3px` and the 28 px glyph margin: harness `.hcol` is 95 px tall with 27 px glyph + 15 empty + 23 temperature; (b) `.days` uses `justify-content:space-evenly` (line 1091) so the rows float in whatever is left; (c) the 74 px `min-height` of `.now` collapses to 73 px without AQI and grows to 93 px with it.
- The Weather sheet already contains the hourly strip: `Pages.weather` line ~626 (`.hscroll`, 24 entries, `.hc` columns) and the 10-day list. So "move the hourly strip to the sheet" needs no sheet change, only the card removal. The sheet has no gap to fill.
- Left column geometry (yaml lines 17-21): hero row 286, weather = rows 2+3 = 240 + 18 + 190 = **448 px** in both full and mini mode (Stage mini keeps `"forecast lights"` on row 3, so the left column never moves). Card inner width is 641 − 48 = 593 px.

### Design (verified in a static prototype, `.../scratchpad/h/p_darkaqvalue.png`, `p_lightaqvalue.png`)
Card `.glass` padding `22px 24px 20px`, flex column, still 448 px (the grid slot).
- `.now` (flex, space-between):
  - left: `.loc` 17 px/600 + chevron (unchanged); `.tp` **84 px**/300, letter-spacing −3.5 px, line-height 1, margin-top 6; `.aq` slot (item 3), height 30, margin-top 10.
  - right: glyph **48 px** (was 28), `.cd` **20 px**/600. H/L moves out of the header if Today is a row (see decision below); otherwise keep `H:32° L:22°` at 18 px/500 `--muted`.
  - Header height = 22 + 17ish + 6 + 84 + 10 + 30 ≈ 138 px.
- 1 px rule (`--glass-line`) with 16 px above.
- `.days`: `flex:1; display:flex; flex-direction:column; justify-content:space-around`. Each `.d`: `height:64px`, grid `76px 34px 52px minmax(0,1fr) 52px`, gap 14. Name/low/high **22 px**/600 (was 18), glyph **30 px** (was 26), bar height **8 px** radius 4 (was 6). 3 rows × 64 = 192 px; the remaining ≈ 60 px is split evenly by `space-around`, so the pitch is ≈ 84 px, which looks calm rather than empty because the type is bigger. If it reads too airy, cap `.d` at 72 px and let the extra go to the header (temperature 92 px).
- Tokens: no new colours. Everything stays on `--card-fg/-fg-2`, `--wx-*`, `--glass-line`, `--card-fill`.
- Motion: none new. The card is not a place for movement (nothing loops on the main page).
- Contrast: all new text is ≥ 17 px semibold or larger and uses the same tokens as today (measured 4.9–5.4:1 secondary in light). Re-measure the 22 px muted low temperature in both appearances (needs ≥ 3:1 at that size, today 5.3:1 at 18 px).
- Rain: removing the hourly strip removes the only rain-chance cue on the main page. Optional (owner): when any of the next 6 h has `precipitation_probability ≥ 40`, replace the `H/L` line with "Rain likely at 5 pm" (one line, 18 px, `--wx-rain`). Not required.

### Decision for the owner
"3 days" is ambiguous with Today in the list:
- **Recommended: 3 rows = Today + next 2.** It carries the now-dot (item 4) on the main page, makes the header H/L redundant (today's low/high are in the Today row), and the 10-day list is one tap away. Costs: the card shows 2 future days, not the current 4 (Thu to Sun).
- Alternative: 3 rows = next 3 days (Thu, Fri, Sat), header keeps H/L, dot appears only in the sheet. Cheapest change, no new row type.
- A 4-row "Today + 3" fits the 448 px slot (row 60 px) if the owner wants both, but it is 4 rows, not 3.

### Exact change locations
- `PanelForecastCard._build` CSS lines 1070-1096 (drop `.hours`, `.hcol`, `.hcl`, `.pp`, `.ht` rules; resize `.tp`, `.rt ha-icon`, `.d`, `.dn`, `.dl/.dh`, `.bar`, `.fill`); template lines 1099-1103 (delete the `.hours` skeleton; skeleton days = `days` rows).
- `_paint` lines 1126-1156: delete the hourly block (lines 1128-1139), set `first = 0` if Today is a row. Keep the hourly *subscription* (`this._u1`, line 1105) as a prefetch so the sheet opens with data (`subscribeForecast` caches per entity+type in `FC`); drop only the DOM.
- `_update` lines 1111-1125 (header H/L line 1121-1122).
- `ha-config/dashboards/panel.yaml` lines 56-63: `days: 3`, remove `hours: 7`.
- `DESIGN.md` §1 ("next 4 days", hourly) and `LOG.md`.

### Risks
- Fewer future days on the main page (owner call above).
- Larger glyphs/type make the card text-heavy at 22 px; check "Wednesday"-length names (`Wed`, three letters, fine) and `Partly Cloudy` at 20 px on a 593 px row with a 48 px glyph (fits: about 150 px).
- Portrait: forecast row is 448 px in `panel.yaml` line 32; same card works, but see the portrait note in item 2.

### Verification
Harness render at 1280×800 (landscape) and 800×1280 in both appearances (screenshots), then tablet screencap: no text clipped, no row < 56 px pitch, contrast measured per `docs/HIG-AUDIT.md` §2 (log 22 px muted in both themes).

---

## 2. Space beside the clock

### What Apple does
- Lock Screen/StandBy clock is centred, with date above and widgets below; StandBy "scale[s] up and rearrange[s] text so people can glance from a greater distance" (HIG Widgets, StandBy). The clock is the single focal point.
- HIG Layout: group related items. HIG-AUDIT P1-2 removed the old weather line from the wallpaper for exactly that reason (weather in two places). Putting current weather beside the clock would undo it.
- Owner rule: main page = glance + one tap only (SKILL.md). So no new tappable or informational content for this slot. There is also no calendar/alarm entity today (More/Calendar is parked).

### Measured evidence
Hero cell = 641 × 286 (x 24 to 665). The clock is left-aligned, 228 px, weight 250, letter-spacing −11:

| Clock text | Right edge of digits | Empty width to the right |
|---|---|---|
| 1:00 to 9:59 (and 13:00 to 21:59 in 12 h) | x = 474 | **191 px** (≈ 75 % of the day, 18 of 24 h) |
| 10:00 to 12:59 | x = 602 | 63 px |
| Portrait 800 px: 1-digit / 2-digit | 474 / 602 | 302 / 174 px |

So the "empty" space exists mostly at single-digit hours and is variable, 191 px wide by about 205 px tall (clock glyph box y 82 to 287). Screenshot `now.png` (2:09) shows it; `screens/v4.1-main-mini-dark.png` (12:06) shows none. Mini and full are identical here: Stage keeps the left column fixed (`Stage.set`, lines 323-330: hero spans rows 1-2 in mini, 286 px either way).

Anything placed there has to cope with a width that varies from 63 to 191 px, or sit in its own reserved column.

### Option A (recommended): Lock-Screen composition, centre the date and clock
- No new content. Centre the clock (and the date) in the 641 px column, like the iPadOS Lock Screen: the leftover space is split (about 95 px each side at 1-digit hours, about 20 px at 12:xx), so it reads as margin, not as a hole. The weather card below is full width, so the centred clock sits on a symmetric base.
- Hero CSS (`PanelHeroCard._build`, lines 1002-1022): `.time{justify-content:center; margin:10px 0 0 0}` (the `margin-left:-8px` was an optical left alignment; the −11 px letter-spacing leaves a −11 px trailing edge, so add `padding-left:11px` or `margin-right:-11px` and check visually); `.top` becomes a 3-column grid `1fr auto 1fr` with the date centred, the ⋯ and battery cluster right-aligned in column 3.
- Pixel shift and rolling digits are unaffected (transform/opacity only; hour-digit count changes at 10:00, 13:00/1:00, 22:00/10:00 pm, 0:00 and re-centres the clock; the rolling digits' `old.length !== str.length` branch already repaints without animation).
- Idle face untouched.
- Risks: (1) the longest date ("Wednesday 30 September", about 330 px) leaves (641 − 330)/2 = 155 px per side but the battery + ⋯ cluster is about 170 px when on battery, so they can touch: keep the battery cluster in the same row only if date width + 2 × cluster ≤ 641, otherwise leave the date left-aligned (then the clock alone is centred, which looks inconsistent); decide after a render. (2) The left axis shared by date, clock and card edge is lost. (3) The clock jumps sideways 4 times a day.
- Portrait: same CSS; centring helps most there (302 px empty on the right at 1-digit hours).

### Option B: rebalance the columns only
- `grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)` (607 / 607 instead of 641 / 573). The 12:xx clock needs 578 px (digits end at x = 602 − 24), so it still fits with 29 px spare. Right column gains 34 px (+6 %) for Now Playing and lamps; empty space beside a 1-digit clock drops from 191 to 157 px.
- Locations: yaml line 14 and the portrait override unchanged; `Stage.orig` copies the rows only, so columns are safe.
- Risks: the weather card shrinks 641 → 607 wide (593 → 559 inner, fine for item 1 type); Now Playing art/title layout shifts (title wraps differently, check long titles); it barely fixes the perceived emptiness. Low risk, low gain.

### Considered and rejected
- **Current weather (glyph, temperature, AQI) beside the clock**: needs a 176 px reserved column, so the clock shrinks from 228 to about 177 px (−24 %); duplicates the card's header (weather in two places, HIG-AUDIT P1-2); the card then holds only 3 rows and gets emptier.
- **Next alarm / calendar / battery**: not on the main page by owner rule; no entities.
- **Scale the clock to fill the width by digit count**: 300 px needs a 330 px hero row and the size changes at 10:00.

### Decision for the owner
A or B. Recommendation: A, with a quick render check of the date/battery collision; fall back to B if the owner wants the left axis kept.

### Verification
Harness with a faked clock (`?ch=2`, `?ch=12`) for hours 1, 9, 10, 12 in landscape/portrait, long date, battery visible. Tablet screencap at 2 pm and 12 pm.

---

## 3. AQI row: reserve the space

### What Apple does
- HIG Widgets, previews and placeholders: "combining static interface components with semi-opaque shapes that stand in for dynamic content". HIG Loading: show something as soon as possible. Neither says shimmer; the panel rule is nothing loops on the main page.
- Apple's own Weather AQI tile just shows a value with category; when data is missing the tile is omitted. We do the opposite on purpose (a stable slot) because this is a wall display, not an app.

### Current code and evidence
- `.aq` (lines 1077-1078): `.aq:empty{display:none}`; `_update` lines 1123-1124 sets the innerHTML only when `aqiOf()` returns a value (null if the state is missing, "unavailable", "unknown" or not numeric; line 85).
- Measured: `.now` is 73 px without the row and 93 px with it, so the hourly strip and day list shift down 20 px when it appears (this was `fc .now` in the harness, `aqi=unavailable` vs `aqi=on`).
- Why it happens in practice: `sensor.panel_aqi` is `unavailable` after an HA restart until WAQI polls, and by design when the source value hasn't changed for 4 h (`packages/air.yaml`, `availability` uses `last_changed`; a flat overnight reading will do it). Current state: 67, last changed 14:01 IST. The sheet also hides its section (`.aqw` `display:none`, line 668), which changes the sheet height.

### Design
Slot: `.aq{height:30px; margin-top:10px; display:flex; align-items:center; gap:8px; font-size:17px; font-weight:600}` always present when `config.aqi` is set (no row at all if the card has no `aqi:` key). Content states, crossfading by opacity only (`.35s var(--ease-out)`), no height change:

| State | When | Content |
|---|---|---|
| value | numeric state | 10 px dot in CPCB colour, `AQI 67`, `Satisfactory` (`--muted`) (as today) |
| loading | no value yet and card age < 15 s | skeleton: 10 px circle + 64 px × 14 px + 96 px × 14 px bars (`--card-fill`, radius 7, as `.sk`), same boxes as the final text |
| unavailable | no value after 15 s, or value lost | hollow 10 px dot (`--card-fill`), `AQI unavailable` in `--muted` (sentence case, status copy) |

Rules: keep the last good value for up to 2 min when the entity flips to `unavailable` (same approach as the Spotify hold, v4.1.2) so a single failed poll doesn't flash; never keep it for hours (a stale reading must not look current, hence the sensor's own 4 h rule). Signature check (`this._aqs`) already prevents repaint; extend it to the state name.
Weather sheet: keep the Air Quality section visible. Value → as today; loading → skeleton block; unavailable → the card text "No reading from the {station} station right now." (`--sh-fg-2`). With item 5 the sheet resizes smoothly either way.

### Exact change locations
- `.aq` CSS lines 1077-1078; template line 1100 (`<div class="aq"></div>` becomes the skeleton by default when `config.aqi` is set); `_update` lines 1123-1124; track `this._t0 = performance.now()` in `_build`, last good value + timestamp.
- Sheet: lines 628 and 668 (`.aqw` toggle): replace `w.style.display = q ? "" : "none"` with the three states.
- `aqiOf` (line 85) stays; add `aqiState(hass, ent)` returning `value | loading | unavailable`.

### Risks
- 15 s grace is arbitrary: HA restart can take minutes, so the row would show "AQI unavailable" for a while then fill in (acceptable, no layout shift).
- Colour dot alone must not carry meaning: the category word is always next to it (Color: don't rely on colour alone).

### Verification
Harness: `?aqi=on|unavailable|missing`, plus a delayed injection to check zero layout shift (hourly/day tops identical in all states). Tablet: read-only check of the state via `tools/ha GET /api/states/sensor.panel_aqi`; the unavailable state can be previewed from the harness only (we must not change HA state).

---

## 4. "Now" dot on today's temperature range bar

### What Apple does
- Apple Weather 10-day list: each day has a rounded bar between the low and high labels; **Today's bar carries a dot at the current temperature**. MacRumors: "The white dot on the bar is where the current temperature fits in the forecasted range." (https://www.macrumors.com/how-to/iphone-weather-app-bar/). Apple Support Community threads describe the same dot and the day bars as ranges relative to the whole 10-day span, e.g. https://discussions.apple.com/thread/253179820 and https://discussions.apple.com/thread/254575041.
- HIG Gauges documents the idiom: "a standard gauge displays an indicator that shows the current value's location" on a range, and a temperature gauge can use a colour spectrum. https://developer.apple.com/design/human-interface-guidelines/gauges
- Styling is not specified by Apple. What is observable: a white circle slightly taller than the bar, with a faint dark ring/shadow so it stays visible on the bright part of the gradient; clamped so it never leaves the bar. Apple's bar colour is by absolute temperature band (dark blue below 0 °C to red at 30 °C+; MacRumors), not relative to the bar like ours.

### Current code
- Card and sheet bars: card `.bar`/`.fill` (lines 1092-1094) with `overflow:hidden` on `.bar`; sheet `.rbar`/`.rbar i` (SHEET_CSS lines 465-466). Both fill bars take `--wx-range` over the fill's own width (relative colour, not absolute).
- The card skips Today (`first` in `_paint`, line 1144), so only the sheet's list has a Today row (`dayName(d, i)` line 89, `Pages.weather` line ~645), and neither has the dot.
- Current temperature: `weather.home` attribute `temperature` (met.no, updates about hourly).

### Design (shown in the prototype PNGs)
- Position: `p = clamp((cur − low) / (high − low), 0, 1)`; the dot's x = the fill's left + fill width × p, i.e. in the track's coordinates `left: calc(fillLeft% + fillWidth% × p)` (the prototype uses this). Clamp keeps it inside the fill when the current temperature is above the forecast high.
- Size: bar 8 px (was 6), dot **14 px** circle, fill `#fff` (both appearances, as Apple), ring `0 0 0 2px var(--wx-dot-ring)` plus `0 1px 4px rgba(0,0,0,.35)`. New tokens in `ha-config/themes/panel.yaml`: `wx-dot-ring` Dark `rgba(0,0,0,.45)`, Light `rgba(29,29,31,.55)` (white on `#ffcc00` is only ~1.4:1, so the ring carries the contrast: target ≥ 3:1 ring vs gradient, measure it).
- Track must not clip the dot: remove `overflow:hidden` from `.bar`/`.rbar` (fills already have their own radius).
- Motion: none needed. The value changes at most hourly; set `left` directly (a tiny absolutely-positioned element, no transform-only rule broken at runtime because nothing animates), fade in with `opacity` when it first appears. If a transition is wanted later use `translate` with a measured track width.
- Show it only on the row whose date is today, only when `weather.temperature` is a number and `high > low`.
- Apple-style absolute colour mapping is optional and out of scope (formula if wanted: fill `background-size: calc(10000% / w)`, `background-position: calc(l / (100 − w) × 100%) 0`, with the gradient defined over the whole −/+ temperature scale).

### Exact change locations
- Card: item 1 (Today row, `_paint` lines 1142-1155). Add `ws.attributes.temperature` into the row render and into `sigD`; update the dot in `_update` (the temperature changes without the forecast changing).
- Sheet: `Pages.weather` `paint()` (daily branch lines ~644-648) plus `sync()` (line ~655, where `a.temperature` is already read): render the dot on the row where `dayName === "Today"`, update its `left` in `sync`; CSS lines 465-466.
- Themes: `ha-config/themes/panel.yaml` (both themes). DESIGN.md §5 (new pattern: now-dot).

### Risks
- Daily `templow` for Today may already be a partial-day value in met.no; the dot would then peg at an end. Verify with real data: current state today: low 22, high 32, now 32 (dot at the far right, correct).
- If the current temperature never equals forecast extremes, the dot is always inside; if clamped it touches the end cap. 14 px dot at the bar end overhangs by 3 px: keep the card padding ≥ 24 px (it is) so nothing clips against `.glass { overflow:hidden }`.

### Verification
Harness for current = low, mid, high, above high, below low; both appearances; tablet screencap and ring/gradient contrast measurement with the method in `docs/HIG-AUDIT.md` §2.

---

## 5. Sheets sized to content

### What Apple does
- HIG Sheets: "Present a sheet in a reasonable default size … a size that's appropriate for the content you display"; avoid covering most or all of the window; page/form sheets on iPad are centred over a dimmed background. https://developer.apple.com/design/human-interface-guidelines/sheets
- iPadOS form sheets size to their content, up to a maximum, then scroll. (General knowledge: the system sheet's height tracks the view's preferred content size.)
- HIG Motion/WWDC23: springs, interruptible. HIG-AUDIT P2-8 already listed "sheets weren't sized to their content".

### How `Sheet` sizes and animates today
- Each page renderer returns a hard-coded `h` (px): Lights line 510 (`120 + 112 + 44 + n × 100 + 40 + 76`), Lamp line 545 (620), Settings line 613 (790 or 590), Weather line 652 (940 or 752), Play On line 691 (`196 + sources × 60`).
- `Sheet._chrome()` (line 741) writes `--sh-h` from `top.h`; CSS (SHEET_CSS ~line 351): `.sheet{position:absolute; left:50%; top:50%; width:600px; height:min(var(--sh-h, 600px), calc(100vh - 48px)); translate:-50% -50%; transition: transform var(--dur-sheet) var(--spring-sheet), opacity .22s, height var(--dur-smooth) var(--spring-smooth)}`. So the sheet is centred by the `translate` property and grows/shrinks symmetrically about its centre; the `height` transition is a layout animation (also used on push/back, where `_chrome` runs).
- `.page` is `position:absolute; inset:0; overflow-y:auto; padding:4px 28px 28px` inside `.pages{flex:1}`, so a page can scroll when the sheet is clamped, but its content height can't be read as a size (an absolutely positioned box's `scrollHeight` is at least its own height, so it never reports "less").
- Zoom from origin: `Sheet.open` (line 750-): sets `--ox/--oy/--os` in `_toOrigin` (line 765): `--ox/--oy` = origin rect centre minus viewport centre, `--os = clamp(rect.width / 600, .25, .9)`; adds `.drag` (transition none), forces layout, removes `.drag`, then in `requestAnimationFrame` adds `.open`, so `transform: translate(ox, oy) scale(os)` springs to identity (`--spring-sheet`, 0.5 s, bounce .12). `close()` reverses to the same origin (or `--oy: innerHeight` for swipe). The height is set in `_chrome()` before the first frame, while `.drag` disables transitions, so at open the height never animates. Nothing in the zoom depends on the sheet's height (centred origin, width-based scale).
- `--sh-h` is clamped in CSS, not in JS.

### Measured dead space (harness, real fonts, natural content height vs. declared `h`)
Header = 82 px (76 + 6 padding); the page adds 4 px top and 28 px bottom padding inside the measured natural height.

| Sheet | Natural sheet height | Declared `h` | Effective (cap 752 landscape) | Dead space |
|---|---|---|---|---|
| Lights (4 scenes, 2 lamps) | 523 | 592 | 592 | **69 px** (visible in `screens/v4-lights-sheet-dark.png`: ~100 px blank below the last row) |
| Lamp | 594 | 620 | 620 | 26 px |
| Settings (with brightness) | 734 | 790 | 752 | 18 px landscape, 56 px in portrait |
| Play On (3 devices) | 351 | 376 | 376 | 25 px |
| Weather (with AQI / without) | 1476 / 1299 | 940 / 752 | 752 landscape (scrolls) / 846 portrait (scrolls) | none, but the 940 was a guess; portrait could use up to 1232 |
(`.../scratchpad/h/sh_*.png`, `shp_*.png`; the headless viewport is smaller than 800 px so "actual sheet h" in the raw output is clamped, ignore it.)

Note also that dead space changes with data: AQI hidden removes 177 px of Weather content, the Settings brightness block disappears without the helper entities, Play On depends on the device list that arrives asynchronously.

### Design
1. **Wrap each page's content**: `Sheet._make` builds `<div class="page"><div class="pc">…renderer el…</div></div>` (or the renderers keep returning `el` and `_make` wraps it). `.page` stays the scroller; `.pc` is `display:flow-root`, in normal flow, so `pc.offsetHeight` is the true content height. Nothing inside a page may use `height:100%` (none do today; the `.ld` grid has a fixed 380 px pill).
2. **Fit function** `Sheet._fit(instant)`:
   ```js
   const chrome = header.offsetHeight;            // 82
   const pad = 4 + 28;                            // .page padding (read computed style instead of hard-coding)
   const want = Math.min(chrome + top.pc.offsetHeight + pad, innerHeight - 48);
   sh.style.setProperty("--sh-h", `${Math.ceil(want)}px`);
   ```
   JS clamps (not CSS `min()`), otherwise a transition from 1476 to 523 would sit hidden behind the clamp for most of the spring and then snap. Remove `min(...)` from the `.sheet` height rule (keep a CSS `max-height: calc(100vh - 48px)` as a safety net). Listen to `resize` (portrait/landscape) and refit.
3. **When to fit**: (a) in `open()` after `pg.sync()` and before adding `.open`: `_fit()` with `.drag` still set, so there's no height animation during the zoom; (b) `push()`/`back()`: replace the `_chrome()` `--sh-h` write with `_fit()` (animated by the existing `height` transition, spring-smooth, no bounce); (c) a `ResizeObserver` per page's `.pc` (created in `_make`, disconnected in `destroy`/`back`/`close`): when it fires for the top page, `_fit()`. During the first ~600 ms after `open()` set `sh.classList.add("drag")`-style "no transition" (a flag, not the drag class, so swipe logic is untouched) so data arriving mid-zoom doesn't animate the height; afterwards it animates (e.g. Play On device list arriving, Weather skeleton → data).
4. **Max height and scroll**: unchanged mechanism (`.page{overflow-y:auto}`), clamp at `innerHeight − 48` (752 landscape, 1232 portrait). Optional: when `scrollHeight > clientHeight`, add a 24 px scroll-edge fade (`mask-image: linear-gradient(#000 calc(100% - 24px), transparent)`) so the cut-off isn't mistaken for the end. Weather will always scroll in landscape (1476 vs 752).
5. **Delete every `h:`** (5 places). `title` and `el` stay. The `_chrome` `top.h || 600` fallback goes away.
6. **Spring/zoom stays untouched**: transform and opacity only during the open, no new properties. Height animates only when content changes while open or on push/back, as today. Reduced motion: the `.sheet` height transition is not applied (the reduced-motion block replaces `transition` with opacity only, line ~485), so size changes just snap.
7. **WebView 131**: `ResizeObserver` (Chrome 64), `translate` property (104), `scrollbar-width` (121), `overscroll-behavior` — all available. `interpolate-size`/`calc-size()` (Chrome 129) would allow `height:auto` transitions but only for property changes, not content-driven changes, so it doesn't replace the observer. No `@starting-style` needed.

### Exact change locations
- `SHEET_CSS` `.sheet` rule (~line 351) and `.page` (~line 368); `Sheet._make` (line 739), `_chrome` (741), `open` (750), `push` (774), `back` (782), `close` (790), `ensure` (add `resize` listener); `Pages.lights` 510, `light` 545, `settings` 613, `weather` 652, `devices` 691 (delete `h`). Weather: make the AQI section keep its height (item 3) and remove `display:none` (line 668).
- `DESIGN.md` §2 (sheets size to content up to `innerHeight − 48`, then scroll) and `HIG-AUDIT` P2-8.

### Risks
- **Per-frame cost of animating `height`** on a 600 px wide blurred (`backdrop-filter: blur(40px)`) element on the Snapdragon 695. This already happens on push/back, but content-driven changes add more occurrences. Mitigation: no animation during open; if frame drops show up, make content-driven changes snap (`transition:none` for the height) and crossfade the content.
- Fonts: `Inter` loads before the sheet can open (it's used on the page already). If a measurement happens before fonts settle, the observer corrects it.
- Vertical re-centring: the sheet grows about its centre, so the title/Close button move by Δ/2 when the height changes while open (acceptable; Apple's form sheets are centred too). Avoid thrash: only refit if |Δ| ≥ 1 px.
- A page that renders an images/lists later (Play On) will grow after open; handled by the observer.
- Landscape Weather covers 94 % of the viewport height (HIG: avoid covering most of the window). Optional: a smaller max of `innerHeight − 96` for scrolling sheets (Settings 734 would then scroll by about 30 px, so decide before changing).

### Verification
- Harness (already built): for each sheet, assert `sheet height == chrome + natural` (±1 px) at open, after pushing Lights → Lamp, after a simulated device-list arrival, and after toggling AQI; screenshot both orientations.
- Tablet: screencap every sheet (dark and light), confirm blank band below the last row ≤ the 28 px padding; open/close/push while recording `adb shell dumpsys gfxinfo <fully package> framestats` deltas before/after (read-only) or a screen recording to compare smoothness; swipe-to-dismiss mid-resize still works (`.drag` path).
- Check `prefers-reduced-motion` and Reduce Transparency paths (no height animation, solid sheet).

---

## Owner decisions needed
1. Card rows: "Today + next 2" (recommended, gives the now-dot on the main page) or "next 3"; remove H/L from the header?
2. Clock space: Option A (centre the date and clock) or Option B (columns 1fr / 1fr).
3. Optional: rain-chance line in the header now that the hourly strip leaves the main page.
4. Optional: lower the sheet max height to `innerHeight − 96` (HIG: don't cover most of the window).

## Suggested order (if approved)
Item 5 first (self-contained, fixes the visible dead space), then 3 (AQI slot, a prerequisite for the card's fixed header), then 1 + 4 together (same render code), then 2.
