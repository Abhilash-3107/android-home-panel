# Panel design rules (v3, Phase 4b)

These are the rules the wall panel (1280×800 landscape, about 1 m viewing distance) follows. Each one comes from Apple's own guidance (sources at the end).
`panel.js` implements them, and new cards should follow them too.

## 1. Hierarchy: a calm main page, details one level deeper
- **The main page shows only things you glance at or tap once.** That means time/date, weather now plus the forecast, Now Playing, and the lamps (tap = on/off).
  Everything else is progressive disclosure, as on HomeView ("shows more information as you move closer") and in the Home app (category → accessory → control).
- **Scenes live in the Lights sheet**, opened from the "Lights ›" section header, the same way Home's *Lights* category view does it. A scene shows as "on" when every accessory matches its target state, which is how Home highlights scenes.
- **Per-accessory controls** (brightness, white temperature, colour) open by long-pressing a lamp tile, or from a row in the Lights sheet. This is Home's long-press control.
- **Appearance is automatic** (it follows the sun). HIG Dark Mode says to *avoid offering an app-specific appearance setting*, so the only override sits in **Settings**, opened from a quiet ⋯ button beside the date or by long-pressing the clock. It is never a main-page control.
- **Media device choice** sits behind a route button next to the volume slider. HIG Sliders says a volume view *includes the control for the audio output device*, so there's no chip row on the main page.

## 2. Sheets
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
- Main-page cards use the regular variant (blur 30 px plus a luminosity tint) because they carry text. Sheets use a thicker, more opaque glass, the dark-mode "elevated" surface.
- Text on glass uses vibrancy-like opacity tiers: primary 100 %, secondary about 70 %, tertiary about 45 %.
- Corner radii are concentric (Liquid Glass): card 26 → inner controls 26 − padding, and pills are fully rounded.

## 5. Layout and typography
- The grid uses 24 px outer margins and 18 px gutters. Touch targets are ≥ 44 pt × 1.25 for arm's length, so **≥ 56 px** for the main controls and ≥ 44 px for secondary ones.
- **Typography uses Inter (local), weight for hierarchy:** the clock is 200 weight at 190 px, card titles 13 px semibold uppercase in secondary colour (Apple Weather style), primary values 17–24 px semibold, and tabular numbers everywhere.
  Thin weights are only used at display sizes (HIG Typography).
- **Colour is restrained:** colour appears only where it carries meaning, such as the lamp's actual colour on its icon, weather glyphs, Spotify green, and the switch's system green.
  Light and dark wallpapers keep white text above 4.5:1 on the glass tint (HIG Color/Dark Mode).

## 6. Ambient and burn-in
- **Pixel shift** is a discrete ±3 px move of the whole page every 3 min with a smooth spring. It is not a continuous animation, which would re-rasterise the glass every frame.
- **Idle face:** after N s (set in Settings: 1/2/5 min or off) the "Flow" face shows, a full-screen clock over slow colour fields with no glass on top. Tap to wake.
- **Night dim** (Settings, default on, 23:00–06:00) puts a 30 % black veil over the page and lowers the Flow face to 42 %.

## 7. Battery (Phase 4d)
- **Show battery only when it matters:** "NN% + glyph" beside the date (and on the idle face) only while on battery. Never shown on power, so there's no nagging at the 80 % "Protect battery" cap. Glyph colours as iOS: white, **yellow in Low Power**, green + bolt when connected.
- **Low Battery is an alert, not a sheet** (HIG Alerts: brief title, one-sentence message, a single "OK", not dismissed by tapping outside). Show one per threshold crossing (20/10/5 %), re-armed by connecting power. It wakes the idle face, and connecting power dismisses it.
- **Plug-in feedback is a transient Dynamic Island-style capsule** (top centre, black, ~3 s, `--spring-bouncy`). It's never modal.
- **Low Power** (on battery ≤ 20 %) cuts what costs power on an LCD: the backlight (capped by HA), the idle face's continuous animation (paused), and the idle delay (≤ 60 s).

## Sources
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
