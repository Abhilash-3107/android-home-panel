# Panel design rules (v4, Phase 5 HIG polish; first written in Phase 4b)

The full HIG audit, with a finding and link per HIG page, is in `docs/HIG-AUDIT.md`.

These are the rules the wall panel (1280×800 landscape, about 1 m viewing distance) follows. Each one comes from Apple's own guidance (sources at the end).
`panel.js` implements them, and new cards should follow them too.

## 1. Hierarchy: a calm main page, details one level deeper
- **The main page shows only things you glance at or tap once.** That means date + clock (on the wallpaper), one weather widget, Now Playing, and the lamps (tap = on/off).
- **Each topic lives in one place** (HIG Layout: group related items). All weather is in the weather widget (location, big temperature, condition glyph, an AQI line, then three day rows: Today and the next 2; Today's bar carries the *now* dot, see §5). The hourly strip is in the Weather sheet only: from a metre away the widget shows fewer details in larger type (HIG Widgets).
  Tapping the widget opens the **Weather sheet** (24 h, every day the source gives, humidity, wind, UV and pressure), as a widget opens its app (HIG Widgets, Charting data).
  Everything else is progressive disclosure, as on HomeView ("shows more information as you move closer") and in the Home app (category → accessory → control).
- **The main page has two layouts (v4.1).** While music plays, Now Playing is the big card. When nothing plays (idle, off, no device, or paused > 10 min), it collapses to a **mini player** (art, title, play, Play On) and the **lamp tiles take the freed height**, becoming tall tiles with a 64 px icon, 24 px name and a thicker brightness bar.
  It expands again as soon as playback starts. The left column (date, clock, weather) never moves. The morph is a FLIP on transform/opacity with `--spring-sheet`; the card content crossfades (HIG Widgets: avoid sparse layouts; HomeView Home Modular).
- **No dead ends:** the "More" page is not linked from the UI (v4.1). It returns as a sheet only when it has real content.
- **Scenes live in the Lights sheet**, opened from the "Lights ›" section header, the same way Home's *Lights* category view does it. A scene shows as "on" when every accessory matches its target state, which is how Home highlights scenes (v4.5: tolerances of ±4 % brightness / ±200 K, the most recently triggered matching scene wins, the tapped scene highlights at once, All Off never highlights). **Music** is a scene whose "on" is its mode switch; tapping it again ends it and restores the Lamp.
- **Per-accessory controls** (brightness, white temperature, colour) open by long-pressing a lamp tile, or from a row in the Lights sheet. This is Home's long-press control. **Lamp tiles are sliders (v4.5, owner decision):** the whole tile is the brightness control, in the idiom of Control Center's brightness module. The fill rises with the finger (from the bottom on tall tiles, from the left on wide ones), tap = toggle, hold = controls, dragging to the bottom/left edge turns the light off. This goes beyond Home (where tiles are not sliders) but keeps its tap and hold. The fill is the lamp colour mixed towards white until its luminance is >= .35, so the dark ink never leaves 6.4:1 (status text >= 4.5:1). The light detail view has the big vertical brightness slider, a White | Colour segmented control (Colour only on colour bulbs), a kelvin slider with named presets clipped to the bulb's range, a CSS conic-gradient hue/saturation wheel and six fixed favourites (HIG Sliders, Color wells).
- **Appearance is automatic** (it follows the sun). HIG Dark Mode says to *avoid offering an app-specific appearance setting*, so the only override sits in **Settings**, opened from a quiet ⋯ button beside the date or by long-pressing the clock. It is never a main-page control.
- **Media device choice** sits behind a route button next to the volume slider. HIG Sliders says a volume view *includes the control for the audio output device*, so there's no chip row on the main page.

## 2. Sheets
- **A sheet is as tall as its content** (HIG Sheets: a size appropriate for the content), up to the window height minus 48 px, then the page scrolls. Pages declare no height: `Sheet._fit()` measures header + page content (ResizeObserver) and sets `--sh-h`; it animates with `--spring-smooth` on push/back and when content changes while open, never during the zoom-in. Keep page content in normal flow (no `height:100%`).
- Use a centred form sheet (about 600 wide) over a **dimmed** background (35 % black). Don't put a full-screen blur behind it: HIG prefers the page/form sheet "centered on a dimmed background", and a full-screen blur is also expensive.
- Show **one sheet at a time.** Going deeper (Lights → Colour Lamp) pushes a page *inside* the sheet with a Back chevron, and never stacks a second sheet.
- Close by **swiping down** (it follows the finger, and velocity decides), tapping the dimmed area, the leading ✕ button, or Esc. HIG puts Close on the leading edge and says to support swipe-to-dismiss. Sheets are brief and occasional.
- The sheet zooms out of the element that opened it (the iOS 18 zoom transition) and goes back the same way.

## 3. Motion
- **Springs are defined by duration and bounce** (WWDC23 *Animate with springs*), turned into CSS `linear()` curves at load time with the closed-form damped-spring solution (mass 1, stiffness = (2π/d)², damping ratio = 1 − bounce).
  The CSS duration is the spring's settling time.

  | token | duration / bounce | use |
  |---|---|---|
  | `--spring-smooth` | 0.5 s / 0 | default: layout, fades, page push |
  | `--spring-snappy` | 0.35 s / 0.15 | press feedback, toggles, segmented thumbs |
  | `--spring-sheet` | 0.5 s / 0.12 | sheet zoom in and out |
  | `--spring-bouncy` | 0.55 s / 0.28 | rare: confirming a scene ran, the slider's rubber band |

  Bounce stays ≤ 0.3. Apple advises against going much above 0.4.
- **Motion has a purpose and stays brief.** Use it for cause and effect only: press scales to 0.96, state colour crossfades, digits roll when the minute changes, artwork crossfades.
  Nothing loops on the main page (HIG: avoid motion in frequent interactions, no gratuitous motion).
- **Everything can be interrupted.** CSS transitions (not keyframes) retarget from their current value, and a sheet can be closed mid-animation.
- **Gestures drive the motion:** sliders move relative to the finger with rubber-banding past the ends, and sheet drag-to-dismiss follows the finger.
- Only `transform`, `opacity` and `scale`/`translate` are animated. Cards update in place and never rebuild their `innerHTML` on a state change.
- `prefers-reduced-motion` swaps movement for crossfades, and nothing essential depends on motion (HIG: make motion optional).

## 4. Materials
- **Glass belongs to the functional layer and is used sparingly** (HIG Materials). The main page has 4 glass surfaces: forecast, Now Playing, and 2 lamp tiles. The clock sits directly on the wallpaper.
  Fewer `backdrop-filter` layers also suits the Snapdragon 695.
- Main-page cards are **widgets** (HIG Widgets, HomeView section). They use the **regular** variant (blur 30 px plus a tint) because they carry text. Sheets and alerts use a thicker, more opaque glass, the dark-mode "elevated" surface.
- **Light appearance = light glass with dark ink** (68 % white; `--card-fg` #1d1d1f, `--card-fg-2` 72 %), like light-mode widgets. Dark appearance = 8 % white glass with white ink.
  Never put white text on light glass: it measured 1.6–2.7:1 in v3. Card CSS takes every colour from the theme tokens `--card-fg/-fg-2/-fg-3/-fill/-fill-2/-strong`, `--wx-*` (weather tints: pale on dark, Apple system colours on light), `--np-art` and `--wall-*`. No hard-coded white.
- Text on the wallpaper (date, clock, "Lights") stays white, so the light wallpaper must keep white text ≥ 4.5:1 (it was deepened in v4).
- **Artwork behind text gets a legibility gradient:** the Now Playing art wash is masked out under the caption line (cf. scroll-edge effect) and capped at 30 % (dark) / 20 % (light).
- **Rim light:** an inset 1 px rim plus a brighter top edge and a faint diagonal sheen (`--glass-sheen`). There's no outer border.
- **Reduce Transparency** (`prefers-reduced-transparency`) swaps in opaque `--glass-solid` / `--panel-sheet-solid`. **Increase Contrast** (`prefers-contrast: more`) turns secondary text into primary ink.
- Text on glass uses vibrancy-like opacity tiers: primary 100 %, secondary about 70 %, tertiary about 45 %.
- Corner radii are concentric (Liquid Glass): card 26 → inner controls 26 − padding, and pills are fully rounded.

## 5. Layout and typography
- The grid uses 24 px outer margins and 18 px gutters. Touch targets are ≥ 44 pt × 1.25 for arm's length, so **≥ 56 px** for the main controls and ≥ 44 px for secondary ones.
- **Typography uses Inter (local), weight for hierarchy:** the clock is **250** weight (v4.1; it was 200, too thin across a room — HIG: avoid light weights) at 228 px on the main page and 290 px on the idle face, card titles 13 px semibold uppercase in secondary colour (Apple Weather style), primary values 17–24 px semibold, and tabular numbers everywhere.
  Thin weights are only used at display sizes (HIG Typography).
- **Colour is restrained:** colour appears only where it carries meaning, such as the lamp's actual colour on its icon, weather glyphs, Spotify green, and the switch's system green.
- **Contrast is measured, not assumed:** every text ≥ 4.5:1 in **both** appearances (≥ 3:1 at ≥ 24 px or bold 19 px+), measured from a real-tablet screenshot (pixel median vs text colour). The v4 numbers are in docs/HIG-AUDIT.md §2.
- **The Tubelight glyph is rotated -45 deg** (`icon_rotate` in the dashboard config) because the MDI tube is drawn diagonally and there is no horizontal one in the set.
- **Icons use one family:** accessories and scenes take filled MDI glyphs (`lamp`, `lightbulb-fluorescent-tube`, `sofa`, `lightbulb-on`, `weather-night`); chrome glyphs are plain (`dots-horizontal`, `close`, `chevron-*`).
  Transport uses ◀◀ ▶▶ (`mdi:rewind` / `mdi:fast-forward`, Apple's backward.fill / forward.fill), not ⏮⏭.
- **Buttons:** only the most likely action is prominent. The Now Playing route button is a quiet fill while music plays and the filled primary button only when nothing is playing. Chrome buttons on the wallpaper (⋯) are 44 px circles with a 56 px hit area, the same shape as the sheet's Close button.
- **Copy:** Title Case for titles, buttons, segments, list rows, scene names and alert titles. Sentence case for status, footers, messages and errors (iOS convention, HIG Writing: one style per element type).
  Don't repeat information (the lamp sheet's subtitle is blank when the big value already says "Off").
- **Loading:** show skeleton shapes (`--card-fill`) for content that's still connecting. Never leave a blank card (HIG Loading, Widgets placeholders).
- **Reserve space for data that may be missing** (v4.4): the AQI line is a fixed 30 px slot with three states that crossfade by opacity (skeleton for the first 15 s, then the value, else a quiet "AQI unavailable"), so nothing below it ever shifts. A value that flips to unavailable is held 2 min, never longer.
- **Now dot** (v4.4, Apple Weather): on Today's range bar a 14 px white dot sits at the current temperature, positioned inside the day's fill and clamped to it, with a 2 px dark ring (`--wx-dot-ring`, in both themes) so it stays visible on the bright part of the gradient (ring ≥ 3:1 against the gradient). Only on the Today row, in the card and the sheet.
- **Clock area** (v4.4, Lock Screen composition): date and clock are centred in the left column; the battery + ⋯ cluster stays in the right third of the date row. Checked at 10:58 and 1:11 with the longest date ("Wednesday 30 September", 33 px clear of the battery cluster), landscape and portrait.

## 6. Ambient and burn-in
- **Pixel shift** is a discrete ±3 px move of the whole page every 3 min with a smooth spring. It is not a continuous animation, which would re-rasterise the glass every frame.
- **Idle face:** date above the time (same order as the main page and the Lock Screen). After N s (set in Settings: 1/2/5 min or off) the "Flow" face shows, a full-screen clock over slow colour fields with no glass on top. Tap to wake.
- **Night idle face** (Settings → Dim at Night, default on, `dim_from`–`dim_until` = 23:00–06:00): StandBy-style **deep-red monochrome**. The clock, date, weather and battery are #ff3324 at 58 %, there's no album art, and the colour fields are off (black, nothing animating behind the face).
  It stays burn-in safe through the face's slow drift and the page pixel shift. The daytime face is unchanged (HIG Widgets: StandBy/HomeView Night Mode renders in red).

## 7. Battery (Phase 4d)
- **Show battery only when it matters:** "NN% + glyph" beside the date (and on the idle face) only while on battery. Never shown on power, so there's no nagging at the 80 % "Protect battery" cap. Glyph colours as iOS: white, **yellow in Low Power**, green + bolt when connected.
- **Low Battery is an alert, not a sheet** (HIG Alerts: brief title, one-sentence message, a single "OK", not dismissed by tapping outside). Show one per threshold crossing (20/10/5 %), re-armed by connecting power. It wakes the idle face, and connecting power dismisses it.
- **Plug-in feedback is a transient Dynamic Island-style capsule** (top centre, black, ~3 s, `--spring-bouncy`). It's never modal.
- **Low Power** (on battery ≤ 20 %) cuts what costs power on an LCD: the backlight (capped by HA), the idle face's continuous animation (paused), and the idle delay (≤ 60 s).

## Sources
- **Full per-page HIG audit with links: `docs/HIG-AUDIT.md`** (Materials, Color, Dark Mode, Typography, Layout, Motion, Icons, SF Symbols, Accessibility, Writing, Loading, Feedback, Modality, Charting data, Playing audio, Sheets, Alerts, Buttons, Sliders, Toggles, Segmented controls, Widgets incl. HomeView, Live Activities, …)
- HIG Widgets (HomeView: widgets share the iPhone light/dark/clear/tinted appearances; balance density; 16 pt margins; placeholders): https://developer.apple.com/design/human-interface-guidelines/widgets
- HIG Accessibility (4.5:1 ≤ 17 pt, 3:1 ≥ 18 pt or bold; 44 pt controls; Reduce Transparency): https://developer.apple.com/design/human-interface-guidelines/accessibility
- HIG Buttons (prominent style for the most likely action): https://developer.apple.com/design/human-interface-guidelines/buttons
- HIG Icons (visual consistency, weight matching): https://developer.apple.com/design/human-interface-guidelines/icons
- HIG Writing (one capitalisation style per element type; next steps on empty screens): https://developer.apple.com/design/human-interface-guidelines/writing
- HIG Loading: https://developer.apple.com/design/human-interface-guidelines/loading
- HIG Motion: https://developer.apple.com/design/human-interface-guidelines/motion
- HIG Materials (Liquid Glass, regular/clear, dimming layer 35 %): https://developer.apple.com/design/human-interface-guidelines/materials
- HIG Sheets (one at a time, swipe to dismiss, form sheet on a dimmed background, Close on the leading edge): https://developer.apple.com/design/human-interface-guidelines/sheets
- HIG Dark Mode (no app-specific appearance setting, Auto, contrast 4.5:1/7:1, base vs elevated): https://developer.apple.com/design/human-interface-guidelines/dark-mode
- HIG Layout: https://developer.apple.com/design/human-interface-guidelines/layout
- HIG Typography: https://developer.apple.com/design/human-interface-guidelines/typography
- HIG Color: https://developer.apple.com/design/human-interface-guidelines/color
- HIG Toggles: https://developer.apple.com/design/human-interface-guidelines/toggles
- HIG Alerts (title + short message, OK for acknowledgement, use sparingly): https://developer.apple.com/design/human-interface-guidelines/alerts
- HIG Sliders (volume view includes the output-device control): https://developer.apple.com/design/human-interface-guidelines/sliders
- Designing for iPadOS (viewing distance sets size/density, minimise modals): https://developer.apple.com/design/human-interface-guidelines/designing-for-ipados
- WWDC23 *Animate with springs* (duration + bounce, perceptual duration, velocity, bounce ≤ 0.4): https://developer.apple.com/videos/play/wwdc2023/10158/
- WWDC18 *Designing Fluid Interfaces* (interruptible, gesture-driven, rubber-banding): https://developer.apple.com/videos/play/wwdc2018/803/
- Apple HomeView (faces, Home Modular, progressive disclosure by proximity): https://www.apple.com/in/apple-homeview/
