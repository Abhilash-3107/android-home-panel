# HIG audit of the wall panel (Phase 5, panel v3.2.1 → v4.0.3)

Device: SM-X210, 1280×800 CSS px landscape, about 1 m viewing distance, Chromium WebView 131.
Method: I read the HIG pages below from Apple's JSON sources (December 2026 versions, including the October 2026 HomeView additions to *Widgets*) and audited real-tablet screenshots (`screens/audit-before-*.png`).
Contrast was measured from device pixels: the screenshot median under each text box against the text colour, using the WCAG formula the HIG Accessibility page cites.

---

## 1. Findings from the HIG (what applies to a glanceable wall panel)

### Foundations
| HIG page | Finding | What it means here |
|---|---|---|
| [Materials](https://developer.apple.com/design/human-interface-guidelines/materials) | Liquid Glass is a *functional layer* for controls and navigation. Don't use it in the content layer. Use it sparingly. Use **regular** glass for text-heavy components and **clear** glass only over rich media, adding a **35 % dim** if the content behind it is bright. Use thicker materials for small text. Vibrancy has label tiers (label / secondary / tertiary). | Our cards behave like **widgets on a Home Screen**, and widgets do get Liquid Glass in the Clear appearance (see Widgets). They carry text, so they need the **regular** variant. Sheets and alerts need a thicker material. The page should stay at ≤ 4 glass surfaces. |
| [Color](https://developer.apple.com/design/human-interface-guidelines/color) | Liquid Glass has no colour of its own; it takes colour from what's behind it. Apply colour sparingly. Never rely on colour alone. Use system colours for their meaning, and check light, dark and increased contrast. | Colour only for lamp colour, weather glyphs, Spotify, and battery state. On light glass, weather tints must become the *light* system colours (orange, indigo, blue). |
| [Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode) | Avoid an app-specific appearance setting. The app must look good in **both** modes. Use base vs elevated surfaces. Check minimum contrast in both. | The Automatic appearance stays. The Light appearance must really be light (dark ink on light material), not white text on a pale wallpaper. |
| [Typography](https://developer.apple.com/design/human-interface-guidelines/typography) | Defaults are 17 pt body, 11 pt minimum. Avoid light weights except at large sizes. Minimise typefaces. Express hierarchy with weight, size and colour. At the Large size: Title1 28, Title2 22, Title3 20, Headline 17 semibold, Footnote 13, Caption 12. | Thin 200 only for the clock and temperatures. At arm's length (×1.25) nothing on the main page goes below 13 px. |
| [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) | Order content by importance. **Group related items.** Use progressive disclosure. Differentiate controls from content. Align for scanning. | Weather was split between a line on the wallpaper and a card. Group it into one widget. |
| [Motion](https://developer.apple.com/design/human-interface-guidelines/motion) | Use motion purposefully, keep it brief and precise, avoid it in frequent interactions, make it optional, and let people cancel it. | Already followed (springs, transitions, reduced motion). No new motion is needed beyond press feedback on the weather widget. |
| [Icons](https://developer.apple.com/design/human-interface-guidelines/icons) · [SF Symbols](https://developer.apple.com/design/human-interface-guidelines/sf-symbols) | Keep all interface icons visually consistent, match icon weight to adjacent text, and optically centre. Outline is the common variant, while the containing view decides outline vs fill (accessory tiles and scenes use fill). Use familiar icons for familiar actions. | The lamp tile glyph was filled but the tube was outline, and scene icons were mixed. Transport used "skip to end" glyphs (⏮⏭) where Apple's Now Playing uses `backward.fill` / `forward.fill`. |
| [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) | Contrast ≥ **4.5:1** up to 17 pt, ≥ 3:1 at 18 pt+ or bold. Controls 44×44 pt (min 28). Spacing between controls matters as much as size. Support Reduce Transparency, Increase Contrast and Reduce Motion. | Light mode failed badly (see P1-1). Added `prefers-reduced-transparency` and `prefers-contrast` handling. |
| [Writing](https://developer.apple.com/design/human-interface-guidelines/writing) | Choose a capitalisation style **per element type** and keep to it. Be concise and action-oriented. Use possessives sparingly. Give **clear next steps on empty screens**. Error messages go close to the problem, without "oops". | The copy is largely consistent with iOS conventions already (Title Case for titles, buttons, segments and rows; sentence case for status, footers and messages). The empty Now Playing state now makes its next step (the route button) the prominent control. |
| [Branding](https://developer.apple.com/design/human-interface-guidelines/branding) | Brand elements shouldn't compete with content. | The Spotify glyph is small and stays in the caption only. |
| [Inclusion](https://developer.apple.com/design/human-interface-guidelines/inclusion) · [Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy) | Write plainly. Keep personal information off shared surfaces. | The device name ("My Mac") is shown. That's acceptable on a private home panel; noted. |
| [Images](https://developer.apple.com/design/human-interface-guidelines/images) | Make sure artwork reads in both appearances. | Album-art wash behind Now Playing made small text fall to 2.5:1 in dark mode. Fixed with a legibility gradient. |

### Patterns
| HIG page | Finding | Applied |
|---|---|---|
| [Loading](https://developer.apple.com/design/human-interface-guidelines/loading) | Show something right away. The best loading finishes before people notice it. | The weather widget and Weather sheet show skeleton shapes until the forecast arrives (the kiosk often loads before HA is ready). |
| [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) | Match feedback to significance. Integrate status into the interface. Alerts are only for critical information. | This was already right: battery status is inline, there's an alert at 20/10/5 %, and the charging pill is transient. |
| [Modality](https://developer.apple.com/design/human-interface-guidelines/modality) · [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) | Present one sheet at a time, prefer a form sheet on iPad, support swipe to dismiss, put Close on the leading edge, use a grabber only if resizable, and size the sheet to its content. | Already right. Fixed: the Play On sheet had about 80 px of empty space at the bottom. The lamp sheet said "Off" three times (title area, subtitle, big value), so the subtitle is now blank when it adds nothing. |
| [Charting data](https://developer.apple.com/design/human-interface-guidelines/charting-data) | Keep a chart simple and let people choose when they want more detail. | Main page: the next 4 days. The Weather sheet holds every day the source provides, plus conditions. |
| [Playing audio](https://developer.apple.com/design/human-interface-guidelines/playing-audio) · [Sliders](https://developer.apple.com/design/human-interface-guidelines/sliders) | Permit rerouting. A volume view includes the output-device control. | The route button by the volume slider stays. |
| [Settings](https://developer.apple.com/design/human-interface-guidelines/settings) | Keep settings minimal and put them where people expect. | Settings stays behind ⋯. "More" goes to a placeholder page (see proposals). |
| [Going full screen](https://developer.apple.com/design/human-interface-guidelines/going-full-screen) · [Launching](https://developer.apple.com/design/human-interface-guidelines/launching) | Hide chrome while keeping essential controls available, launch instantly, restore state. | Kiosk is already full screen. The first paint is the real layout (skeletons instead of blanks). |
| [Managing notifications](https://developer.apple.com/design/human-interface-guidelines/managing-notifications) | Represent urgency honestly. | Only Low Battery interrupts. Unchanged. |

### Components
| HIG page | Finding | Applied |
|---|---|---|
| [Widgets](https://developer.apple.com/design/human-interface-guidelines/widgets) (incl. **Apple HomeView** section, Oct 2026) | **The north star.** HomeView's Home Screen uses small-family widgets that share the iPhone appearance: light, dark, **clear (Liquid Glass)** or tinted. Balance density ("overly dense layouts are less glanceable"). Margins are **16 pt** standard and 11 pt for tight groupings. Keep corner radii concentric. Text ≥ 11 pt. Use placeholders while loading. Tapping opens the app at the right place. Animate data updates (≤ 2 s). At a distance, show fewer details with larger type (visionOS thresholds). | The cards are treated as widgets. The weather widget mirrors Apple Weather's medium/large widget (location, temperature, condition, H/L, hourly, days), and a tap opens the Weather sheet. Light appearance = light widgets with dark text. |
| [Live Activities](https://developer.apple.com/design/human-interface-guidelines/live-activities) | The compact presentation shows only the most important information, uses concentric margins, and transitions in ≤ 2 s. Don't draw attention to the island. | The charging pill already follows this. Unchanged. |
| [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) | Use sparingly. Short title, informative text only if it adds value. "OK" only for purely informational alerts. | Low Battery qualifies as informational. Unchanged. |
| [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) | Give the **most likely action** the prominent style, and use style (not size) to distinguish it. Every custom button needs a press state. | The route button was a solid white disc all the time, the brightest thing on the screen. It's now quiet while playing and prominent only when nothing is playing (then it *is* the likely action). |
| [Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles) | Use the switch style only in list rows; elsewhere use a button that toggles. | Already followed: lamp tiles are toggle buttons, and Dim at Night is a switch in a list row. Added `aria-pressed`. |
| [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls) | Few segments, nouns, text-only, equal widths. | Already followed. |
| [Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) · [Labels](https://developer.apple.com/design/human-interface-guidelines/labels) · [Menus](https://developer.apple.com/design/human-interface-guidelines/menus) · [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) · [Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers) · [Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers) | Grouped rows with inset separators. Toolbar buttons are circular glass buttons with symbol glyphs. | The ⋯ button is now the same circular shape as the sheet's Close button (filled circle, plain `ellipsis`-style glyph), not an outlined "ellipsis.circle" glyph floating on the wallpaper. |
| [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) | Use these for apps with several peer sections. | **Not applicable.** The panel is one screen plus sheets, which is right for a glance surface. Adding a tab bar would add chrome without adding value. |
| [Gauges](https://developer.apple.com/design/human-interface-guidelines/gauges) · [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) | Use determinate indicators when possible and keep them moving. | Track progress and temperature range bars are already determinate. |
| [Designing for iPadOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-ipados) · [visionOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-visionos) | Viewing distance drives size and density. Glass adapts to what's behind it. | Type and targets are already sized for arm's length. |
| [Apple HomeView](https://www.apple.com/in/apple-homeview/) | Faces (Flow, Weather, Home Modular), "the closer you get, the more you see", Home Modular = "a clear and concise look at your home accessories". | Main page = Home Modular. Flow = the idle face. Detail lives in sheets. |

---

## 2. Audit of v3.2.1 (before) — prioritised

Screenshots: `screens/audit-before-main-dark.png`, `audit-before-main-light.png`, `audit-before-lights-sheet*.png`, `audit-before-lamp-controls.png`, `audit-before-playon.png`, plus `tablet-v3.2.1-live.png`.

### P1 — must fix
1. **The Light appearance failed contrast everywhere.** White text on 16 % white glass over a bright cyan/blue wallpaper measured: "FORECAST" caption **2.1:1**, hour labels 2.2, day names 2.6, Now Playing caption **1.6**, artist 2.4, lamp "Off" 2.5. On the wallpaper, the date measured 2.4:1 and "All Off" 3.6:1 (targets: 4.5, or 3.0 for large text). *(Accessibility, Dark Mode, Materials)*
2. **Weather was in two places.** The current temperature, condition and H/L were on the wallpaper, the forecast was in a card below, and Today's H/L appeared twice. Two weather focal points competed with the clock. *(Layout: group related items; Widgets: balance density)*
3. **The solid white route button was the brightest element on the page while music played,** yet it's a secondary action. *(Buttons: prominence for the most likely action)*
4. **Now Playing small text over the album-art wash** fell to 2.5–4.1:1 in dark mode, depending on the artwork. *(Materials: dim bright content; Accessibility)*

### P2 — should fix
5. **No loading state.** The forecast card stayed blank until the subscription succeeded, which happens after every HA restart. *(Loading, Widgets: placeholders)*
6. **Icons were inconsistent:** filled lamp + outline tube, mixed scene glyphs, ⏮⏭ "skip" glyphs instead of Apple's ◀◀ ▶▶, and an outlined ⋯-in-circle that didn't match the filled Close button. *(Icons, SF Symbols)*
7. **The lamp sheet said "Off" three times** (title, subtitle, value). *(Writing: concise)*
8. **Sheets weren't sized to their content.** Play On had about 80 px of dead space. *(Sheets)*
9. **The Now Playing caption mixed styles:** "NOW PLAYING · My Mac" put uppercase caps and a sentence-case device name in one run. *(Writing: one style per element type)*
10. **No Reduce Transparency or Increase Contrast handling.** *(Accessibility, Materials)*
11. **The idle face put the date below the time,** while the main page (and the Lock Screen) put it above. *(Consistency)*
12. **Unavailable lamps looked identical to "Off"** apart from the "No Response" text. *(Color: don't rely on a single cue)*

### P3 — nice to have
13. **Inconsistent card padding** (forecast 18/24/16, media 22/24/20). Normalised to about 20/24 (the widget margin of 16 pt × 1.25).
14. **The precipitation label was 12 px,** below the arm's-length minimum (13). Fixed.
15. **The More page is a Mushroom debug page** (sun, weather, automation, input_select tiles) in a different visual language. It's a placeholder. *(see Proposals)*
16. **The empty Now Playing state is large and sparse** (a 236 px empty art tile). *(Widgets: "sparse layouts can make the widget seem unnecessary")* See Proposals.
17. **Copy:** "Show Idle Screen Now" and "Spotify Connect" are fine. "Colour" is British spelling, which is consistent with the en-GB date format, so it's kept.

Kept as they were (already HIG-aligned): spring motion tokens, one sheet at a time, zoom-from-origin, swipe to dismiss, the alert and pill design, battery behaviour, 56 px primary targets, tabular numbers, 4 backdrop-filter layers, and nothing looping on the main page.

### Contrast after (v4.0.3, measured on the tablet)
| text | Light before | Light after | Dark after |
|---|---|---|---|
| date (on wallpaper) | 2.4 | **5.1** | 14.8 |
| weather H/L (secondary) | 3.0 | **5.2** | 8.6 |
| hour labels (secondary) | 2.2 | **5.4** | 7.9 |
| day low temps (secondary) | 2.3 | **5.3** | 7.1 |
| Now Playing device (secondary) | 1.6 | **5.3** | **6.1** (was 2.5 over bright art) |
| artist (secondary) | 2.4 | **4.9** | 5.2 |
| track times 13 px | 2.7 | **4.7** | 6.1 |
| lamp "Off" | 2.5 | **5.1** | 7.6 |
| "All Off" (on wallpaper) | 3.6 | **4.6** | 8.1 |

---

## 3. What should move: keep / move / remove

| Element (main page) | Decision | Rationale |
|---|---|---|
| Date + clock | **Keep**, now alone on the wallpaper (Lock Screen / StandBy composition) | It's the single focal point at a distance. *Layout: order by importance* |
| Weather line on the wallpaper | **Moved into the weather widget** (implemented) | *Layout: group related items.* One weather place, as on HomeView's Weather face and widget |
| Forecast card | **Keep as a weather widget**: header (location, temperature, condition, H/L), hourly strip, next 4 days (today dropped, since it's in the header). **Tap → Weather sheet** with 24 h, all days, and humidity / wind / UV / pressure (implemented) | *Widgets: balance density; tap opens detail. Charting: simple first, detail on demand* |
| Now Playing (playing) | **Keep**. The route button is now quiet and the device name sits top-right | *Buttons, Widgets (source at the top trailing corner)* |
| Now Playing (nothing playing) | Route button becomes the prominent CTA (implemented). **Collapsing to a mini player = proposal** (below) | *Writing: next step on blank screens; Widgets: sparse layouts* |
| "Lights ›" + lamp tiles | **Keep** (owner decision: tap toggle, brightness bar, hold = controls) | *Home Modular face* |
| ⋯ (Settings) | **Keep**, restyled as a circular button matching Close | *Toolbars/Buttons consistency* |
| Battery status | **Keep** (only on battery) | Owner decision |
| More page | **Proposal: remove the entry until it has real content, or turn it into a sheet** | *Writing: no dead ends; Modality: one surface type* |
| Scenes | **Stay in the Lights sheet** (owner decision) | — |
| A tab bar or sidebar? | **No** | Single glance surface; *Tab bars* is for apps with peer sections |

---

## 4. Implemented in v4.0.0 → 4.0.3 (mapped to the HIG)
| Change | HIG |
|---|---|
| **Light appearance rebuilt:** light regular glass (68 % white, blur 30, saturate 170) with dark ink (`--card-fg` #1d1d1f, `--card-fg-2` 72 %). Deeper light wallpaper so white wallpaper text passes. Light system colours for weather glyphs and the range bar | Materials (regular), Dark Mode (both modes), Accessibility (4.5:1), Color (system colours) |
| Card colour **tokens** (`--card-fg/-fg-2/-fg-3/-fill/-fill-2/-strong`, `--wx-*`, `--np-art`, `--wall-*`) instead of hard-coded white | Color: adaptive colours |
| Glass rim refined: inset 1 px rim + brighter top edge + a softer sheen token | Materials (Liquid Glass edge highlight) |
| **Weather widget** (one place for weather), skeletons while loading, press feedback, **Weather sheet** | Layout, Widgets, Loading, Charting data |
| **Hero** = date + clock only, a subtle wallpaper text shadow, ⋯ as a 44 px circular button (56 px hit area) | Layout, Buttons, Toolbars |
| **Now Playing:** device top-right in sentence case, ◀◀ ▶▶ transport glyphs, quiet route button (prominent only when idle), a legibility gradient fades the art wash under the caption, art wash 30 % dark / 20 % light | Buttons, Icons, Images, Materials (dimming) |
| **Icons:** filled family for accessories and scenes (lamp, fluorescent tube, sofa, lightbulb-on, night) | Icons/SF Symbols consistency |
| **Lamp tile:** `na` state (50 %) when unavailable, `aria-pressed`, secondary text from tokens | Color (more than one cue), Accessibility |
| **Sheets:** blank lamp subtitle when off, Play On sized to content, `destroy()` teardown for subscriptions, Reduce Transparency fallback (also for the alert) | Sheets, Writing, Accessibility |
| `prefers-reduced-transparency` → opaque glass. `prefers-contrast: more` → primary-ink secondary text + stronger rim | Accessibility, Materials |
| **Idle face:** date above the time (matches the main page and the Lock Screen) | Consistency |
| Precipitation 12 → 13 px. Card padding normalised | Typography, Widgets margins |

## 5. Proposals needing owner approval (not implemented)
1. **Mini player when nothing is playing.** Collapse Now Playing to a compact strip (transport + route) and give the freed height to the Lights area.
   Mock: `screens/proposal-idle-miniplayer-mock.jpg` (it also shows scenes on the main page, which **conflicts with the owner decision "scenes live in the Lights sheet"**; without scenes, the freed space would just make the lamp tiles taller).
   This changes the main-page layout dynamically, so it needs approval. *(Widgets: sparse layouts; HomeView: Home Modular face)*
2. **Remove the "More" row from Settings** (and the `more` view) until calendar and new devices exist, or turn More into a sheet that uses the same grouped-list design as Settings. Today it leads to a debug page in a different visual language. *(Writing: no dead ends; consistency)*
3. **Clock weight 200 → 250** for more legibility across the room in Light (white on the mid-blue wallpaper is 5:1 now, so this is optional). *(Typography: avoid light weights)*
4. **Night red-tint mode** for the idle face, as HomeView/StandBy do below an ambient light threshold. This needs the light sensor via the root bridge. *(Widgets: Night Mode vibrant rendering)*

## 6. Not verified
- `prefers-reduced-transparency` / `prefers-contrast` were not exercised on the tablet (One UI's "Reduce transparency and blur" may not reach WebView 131). The CSS is inert if the query never matches.
- The charging pill was captured only mid-contraction in this pass. Its code is unchanged from Phase 4d (`screens/battery-7-plugged-charging-pill.png`).
- Lamp tiles in the **on** state on the new light glass were not captured (I didn't change light state, per the rules). The on-state styling is unchanged: an opaque white tile with the lamp colour.
- Portrait 800×1280 was checked in Mac Chrome only (`screens/v4-portrait-chrome.jpg`); the tablet is locked to landscape.
