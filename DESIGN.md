# Panel design rules (v4.7; Phase 5 HIG polish, first written in Phase 4b)

The full HIG audit, with a finding and link per HIG page, is in `docs/HIG-AUDIT.md`.

These are the rules the wall panel (1280×800 landscape, about 1 m viewing distance) follows. Each one comes from Apple's own guidance (sources at the end).
`panel.js` implements them, and new cards should follow them too.

## 1. Hierarchy: a calm main page, details one level deeper
- **The main page shows only things you glance at or tap once.** That means date + clock (on the wallpaper), one weather widget, Now Playing, and the lamps (tap = on/off).
- **Each topic lives in one place** (HIG Layout: group related items). All weather is in the weather widget (location, big temperature, condition glyph, an AQI line, then three day rows: Today and the next 2; Today's bar carries the *now* dot, see §5). The hourly strip is in the Weather sheet only: from a metre away the widget shows fewer details in larger type (HIG Widgets).
  Tapping the widget opens the **Weather sheet** (24 h, every day the source gives, humidity, wind, UV and pressure), as a widget opens its app (HIG Widgets, Charting data).
  Everything else is progressive disclosure, as on HomeView ("shows more information as you move closer") and in the Home app (category → accessory → control).
- **The main page has one fixed layout (v4.7; replaces the v4.1 mini player).** Apple keeps the layout fixed and changes only what is inside each card. Now Playing is always the big card. When nothing plays (no Spotify session), it shows a **resting face**: the last track (title, artist, album and a 272 px JPEG of the art kept in the kiosk's localStorage, because HA's art proxy stops serving once the session ends), dimmed, captioned "Last Played", with one prominent **Resume on <device>** button (the Lock Screen / Control Center idiom). Resume selects the device the track last played on (or the last used / first listed one), waits up to 9 s for the session, then plays. Lamp tiles have a **fixed size** (136 px tall) and never stretch.
- **No dead ends:** the "More" page is not linked from the UI (v4.1). It returns as a sheet only when it has real content.
- **Scenes live in the Lights sheet**, opened from the "Lights ›" section header, the same way Home's *Lights* category view does it. A scene shows as "on" when every accessory matches its target state, which is how Home highlights scenes (v4.5: tolerances of ±4 % brightness / ±200 K, the most recently triggered matching scene wins, the tapped scene highlights at once, All Off never highlights). **Music** is a scene whose "on" is its mode switch; tapping it again ends it and restores the Lamp.
- **Per-accessory controls** (brightness, white temperature, colour) open by long-pressing a lamp tile, or from a row in the Lights sheet. This is Home's long-press control. **Lamp tiles are sliders (v4.5, owner decision):** the whole tile is the brightness control, in the idiom of Control Center's brightness module. The fill rises with the finger (from the bottom on tall tiles, from the left on wide ones), tap = toggle, hold = controls, dragging to the bottom/left edge turns the light off. This goes beyond Home (where tiles are not sliders) but keeps its tap and hold. **Tiles are glass (v4.7)**, like every other card, as Control Center's brightness module: the fill is translucent white (`lamp-fill` token: .72 dark, .96 light), the content is drawn twice so the ink is dark exactly where the fill is behind it and light elsewhere (dark status ink >= 4.5:1 on the dark-theme fill over the darkest wallpaper), only the icon circle takes the bulb's real colour (WiZ kelvin or rgb) with a soft glow, and an on tile gets a 15 % wash of that colour. Off = plain glass, grey icon. The light detail view has the big vertical brightness slider, a White | Colour segmented control (Colour only on colour bulbs), a kelvin slider with named presets clipped to the bulb's range, a CSS conic-gradient hue/saturation wheel and six fixed favourites (HIG Sliders, Color wells).
- **Appearance is automatic** (it follows the sun). HIG Dark Mode says to *avoid offering an app-specific appearance setting*, so the only override sits in **Settings**, opened from a quiet ⋯ button beside the date or by long-pressing the clock. It is never a main-page control.
- **Media device choice** sits behind a route button next to the volume slider. HIG Sliders says a volume view *includes the control for the audio output device*, so there's no chip row on the main page.
- **Spotify library is one level deeper (v4.6):** a list button (`mdi:playlist-music`) beside the route button opens the **Spotify sheet**, as Apple Music puts Library and Up Next behind a button on Now Playing. The sheet has *Playlists* (a "Recent" group of what was started from this panel, then your playlists from `media_player/browse_media`), *Recently Played* (tracks, de-duplicated) and *Up Next* (only while it can be derived: a playlist or album started from this panel, shuffle off, the current track found in it; there is no custom queue component). The header row names the device and pushes *Play On*. Tapping a row plays it, closes the sheet and asks HA for a fresh state at +1 s and +4 s. The Spotify entity only offers browsing and play_media while a device has a session (idle = select source only), so with no session the sheet says so and a tap first selects the last used device.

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
- **The Now Playing card is tinted from its artwork (v4.6)**, as Apple Music tints its Now Playing screen (HIG Color: *consider how artwork affects nearby colors*). The same `artColor()` that drives the Music scene gives the dominant vivid hue; `npTint()` puts it into OKLCH and **clamps** lightness and chroma per theme (Dark: L 0.28 to 0.36, chroma at most 0.11; Light: L 0.90 to 0.93, chroma at most 0.08), as a two-stop gradient at 88 % opacity that crossfades over 1.2 s. The ink never flips with the art. A guard then moves the lightness until the secondary ink, composited over the tint on the worst backdrop (white behind Dark, black behind Light), reaches 4.6:1, so every text on the card is >= 4.5:1 whatever the cover (measured on the tablet: 5.1 to 5.9 secondary, 10 to 13 primary, 7 covers x 2 themes). Black-and-white art gets no tint (plain glass). Reduce Transparency makes the tint opaque, Increase Contrast turns it off, and in Light the Spotify glyph is drawn in the secondary ink (the brand green is about 2.5:1 on a pale tint). The idle face does **not** take the art palette, and the night face stays red.
- **Everything is local, with one exception (v4.6).** Fonts, icons and the wallpaper ship with the panel; there are no CDNs or remote images. The single exception is the **Spotify sheet's playlist and track covers**, which come straight from Spotify's CDN (`image-cdn-ak.spotifycdn.com`, `i.scdn.co`): HA hands them over as remote URLs and its image proxy has no route for Spotify browse items. They are small (48 px), created only while their row is on screen (an IntersectionObserver adds and removes the `<img>`, so memory stays bounded: about +40 MB in the WebView with the 48-row list scrolled end to end, freed when the sheet closes), sent without a referrer, and fail soft to a glyph tile. The Now Playing art is **not** remote: it comes through HA's same-origin proxy.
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
- **Buttons:** only the most likely action is prominent. The Now Playing route button is a quiet fill while music plays and the filled primary button only when nothing is playing. Chrome buttons on the wallpaper (⋯) are 44 px circles with a 56 px hit area, the same shape as the sheet's Close button. **⋯ is HIG's More button (v4.9):** it opens a pull-down menu (Show Idle Screen Now; Dim at Night ✓; Auto-Brightness ✓; Settings), never a screen directly. Long-pressing the clock still opens Settings in one step.
- **One slider anatomy (v4.6):** every drag control is the same capsule: rounded track (`--sl-track`), fill from the left (`--sl-fill`), no thumb, a hit area of at least 44 px, and it grows while pressed (`--spring-snappy`). Three tiers: **thin** (progress and volume: 4 px, 12 px while dragging), **medium** (Settings brightness: 34 px, 40 px dragging) and **fat** (the lamp detail pill: 176 px wide, rubber band). Cards map the tokens to `--card-fill` / `--card-strong`, sheets to `--sh-fill` / `--sh-fg`, the pill to the lamp colour. The track's height animates (not a scale, which would squash the end caps); its wrapper has a fixed height so nothing around it moves. The lamp tiles (v4.5) are whole-tile sliders and keep their own look. The shared CSS is `SLIDER_CSS`; the gesture is `bindSlider`.
- **Seek (v4.6):** the progress bar is drag only (a wiping hand must not skip in the song, so no tap-to-seek). It follows the finger, the times brighten, and the seek is sent once on release; the position is then held for up to 12 s until HA reports a newer one, so the bar never snaps back.
- **Round buttons, two tiers (v4.6):** 44 px for secondary controls (Close, ⋯, list, route, row chevrons; Close and ⋯ have a 56 px hit area) and 56 / 64 px for primary ones (skip 56, play 64, the route button while it is the next step, the lamp sheet's power pill 56). "On" colours are tokens, not hard-coded white: `--on-bg` / `--on-ink` / `--on-glyph` (the Home "white tile"), `--ok` (switch green), `--accent` (check blue).
- **Copy:** Title Case for titles, buttons, segments, list rows, scene names and alert titles. Sentence case for status, footers, messages and errors (iOS convention, HIG Writing: one style per element type).
  Don't repeat information (the lamp sheet's subtitle is blank when the big value already says "Off").
- **Loading:** show skeleton shapes (`--card-fill`) for content that's still connecting. Never leave a blank card (HIG Loading, Widgets placeholders).
- **Reserve space for data that may be missing** (v4.4): the AQI line is a fixed 30 px slot with three states that crossfade by opacity (skeleton for the first 15 s, then the value, else a quiet "AQI unavailable"), so nothing below it ever shifts. A value that flips to unavailable is held 2 min, never longer.
- **Now dot** (v4.4, Apple Weather): on Today's range bar a 14 px white dot sits at the current temperature, positioned inside the day's fill and clamped to it, with a 2 px dark ring (`--wx-dot-ring`, in both themes) so it stays visible on the bright part of the gradient (ring ≥ 3:1 against the gradient). Only on the Today row, in the card and the sheet.
- **Clock area** (v4.4, Lock Screen composition): date and clock are centred in the left column; the battery + ⋯ cluster stays in the right third of the date row. Checked at 10:58 and 1:11 with the longest date ("Wednesday 30 September", 33 px clear of the battery cluster), landscape and portrait.

## 6. Ambient and burn-in
- **Pixel shift** is a discrete ±3 px move of the whole page every 3 min with a smooth spring. It is not a continuous animation, which would re-rasterise the glass every frame.
- **Idle face:** date above the time (same order as the main page and the Lock Screen). After N s (set in Settings: 1/2/5 min or off) the "Flow" face shows, a full-screen clock over slow colour fields with no glass on top. Tap to wake. **Power key (v4.8.1):** one press shows the idle face at once, with no blink (the key is remapped so Android never turns the screen off by itself). A double press turns the screen off, a press while the screen is off wakes it, and holding the key opens the One UI power menu.
- **Night idle face** (Settings → Dim at Night, default on, `dim_from`–`dim_until` = 23:00–06:00): StandBy-style **deep-red monochrome**. The clock, date and weather are #ff3324 at 58 %, there's no album art, and the colour fields are off (black, nothing animating behind the face).
  It stays burn-in safe through the face's slow drift and the page pixel shift. The daytime face is unchanged (HIG Widgets: StandBy/HomeView Night Mode renders in red).
- **Now Playing badge on the idle face (v4.6):** art, title, artist and a 64 px **play/pause button** at its right end. Tapping the button toggles playback and does **not** wake the face (every other touch does); the glyph flips at once and is held for 12 s unless HA agrees sooner, and HA is asked for a fresh state at +1 s and +4 s. The badge shows while playing and while paused for up to `collapse_after` (10 min; it is the only way to resume), then hides so a forgotten pause leaves nothing static up all night. It drifts slowly like the face (340 s, out of phase) for burn-in, and is a little brighter than the face (60 %) when the face is dimmed because it is a control. No photo slideshow (owner declined).

## 7. Battery (Phase 4d)
- **Show battery only when it matters:** the battery glyph beside the date, only while on battery (v4.8.4: the level is a number **inside** the glyph, as in iOS 16+, in one dark ink over a white fill and a light-grey (52 %) track, as iOS dark mode does (v4.9.3, owner: two-colour digits that split at the fill edge looked cut); there is no separate "NN%"). **Not on the idle face** (owner decision v4.8.4). Never shown on power, so there's no nagging at the 80 % "Protect battery" cap. Glyph colours as iOS: white, **yellow in Low Power**, green + bolt when connected.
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
