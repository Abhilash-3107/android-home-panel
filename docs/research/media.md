# Media UI research: Now Playing tint, progress bar and control style, Spotify browsing, idle-screen extras

Status: implemented in v4.6.0 (see LOG.md Phase 9; the photo slideshow of section 4.3 was declined and is not built). Findings from the build: the Spotify entity only offers BROWSE_MEDIA / PLAY_MEDIA while a device has a session (idle = SELECT_SOURCE only); `browse_media` and `update_entity` work for the non-admin Panel user; the kiosk renders with `com.google.android.webview`. Original status: research only, nothing implemented or deployed. Written 2026-12-02 against panel.js v4.3.1, HA Core 2026.11.3, tablet SM-X210.
Line numbers refer to `ha-config/www/panel/panel.js` as of v4.3.1 (1510 lines). They will drift once edits start, so use the function names.

Evidence labels used below: **[verified]** = I ran it against the live HA or tablet, or read the source. **[inferred]** = follows from verified facts but wasn't run. **[unverified]** = needs a test before relying on it.

Read first (done): `.claude/skills/panel-apple-design/SKILL.md`, `DESIGN.md`, `docs/HIG-AUDIT.md`, tail of `LOG.md`, and in panel.js: `bindSlider` (150), `lampTile` (216-289), `Stage` (315), Settings page (559), `Pages.devices` (682), `Sheet` (704), `PanelMediaCard` (1202-1377), `Ambient` (1380-1492).

## Owner decisions needed (summary)

| # | Decision | My recommendation |
|---|---|---|
| D1 | Now Playing layout: art 272 px with a narrower (about 220 px) title column, or keep the art at 236 px and only re-space | Art 272 px, title 24 px, clamp 3 lines (section 1.2) |
| D2 | Tint strength and whether the Flow idle face also uses the art palette | Tint at 88 % opacity on the card; leave the idle face alone for now |
| D3 | Progress bar: tap-to-seek on or off | Off. Drag only, so a wiping hand never skips in the song |
| D4 | Control style: unify the *anatomy* of all sliders (capsule, no thumb, same grow-on-press, same tokens), keep two size tiers (thin on cards, fat in sheets) | Yes. Do not make the main-page sliders fat (section 2.3) |
| D5 | Spotify queue: v1 shows an "Up Next" only when it can be derived (playlist/album the panel started). Optionally v2: a ~60-line custom component that reads the real queue | v1 now; decide on v2 after seeing v1 (section 3.4) |
| D6 | Playlist thumbnails come from Spotify's CDN (the one remote-image exception to "everything local") or the list is text and glyph only | Allow the CDN thumbnails, documented in DESIGN.md |
| D7 | Where the Spotify sheet opens from (a list button beside the route button, or tapping the art / the mini player) | List button beside the route button, plus tap on the mini-player art |
| D8 | Slideshow: which photos, where they live, whether the clock shrinks over a photo | `/local/panel/photos/` + manifest, resized on the Mac; clock 180 px over photos (section 4.2) |
| D9 | Idle badge: keep the play/pause badge visible while paused (needed to resume) and for how long | Visible while paused for `collapse_after` (10 min), then hides |

---

## 1. Now Playing card: close the gap, bigger art, tinted background

### 1.1 What Apple does
- **Apple Music (iOS/iPadOS Now Playing)** tints the whole Now Playing background from the artwork and keeps text white; the scrubber and volume bar are thin and white. This is product behaviour. The HIG has no page that specifies it, so I cite the general rules instead.
- **HIG Color** (https://developer.apple.com/design/human-interface-guidelines/color): "Consider how artwork and translucency affect nearby colors. Variations in artwork sometimes warrant changes to nearby colors to maintain visual continuity and prevent interface elements from becoming overpowering or underwhelming." and "Make sure all your app's colors work well in light, dark, and increased contrast contexts."
- **HIG Dark Mode** (https://developer.apple.com/design/human-interface-guidelines/dark-mode): contrast "no lower than 4.5:1"; "for custom foreground and background colors, strive for 7:1, especially in small text."
- **HIG Materials**: regular glass for text-heavy widgets; dim bright content behind text. Already encoded in DESIGN.md §4.
- **HIG Widgets / HomeView**: the cards are widgets, "balance density", "overly dense layouts are less glanceable". A larger art reduces density by removing the empty band.

### 1.2 The gap: measurement and fix
Measured on the real tablet (`screencap` at 14:10, 1920x1200 = 1280x800 CSS px at 1.5x): the card is about 560 x 542 CSS px (grid: 286 + 18 + 240 = 544 px tall).
Two empty regions, both visible in the screenshot:
1. **Above the title, right of the art**: the meta block is `align-items:flex-end` (line 1236), so the title and artist sit at the bottom of the art and the top-right 130 px is empty.
2. **Between the time labels and the transport row**: `.ctl{flex:1}` (line 1252) absorbs all leftover height, about 63 px of dead space around 64 px buttons.

Height budget (card 544, padding 20+20 → 504 usable):

| row | now | proposed |
|---|---|---|
| caption `.cap` + `.top` margin | 20 + 16 | 20 + 16 |
| art | 236 | **272** |
| progress block (bar hit-area + times) | 22 + 6 + 7 + 16 = 51 | 48 (see 2.2: the 44 px hit area is a `::before` overlay, not layout) |
| transport `.ctl` (flex:1) | ~127 (64 button) | **~96** (64 button, 16 px air above and below) |
| volume row | 52 | 52 |

272 gives the transport row 16 px of air each side, so the dead band disappears. The art grows from 236 to 272 (+15 % edge, +33 % area).

Column widths: card 560, padding 24+24, art 272, gap 20 → title column about **216 px**.
- `.t` 26 px → **24 px**, weight 700, `-webkit-line-clamp:3` (kept). "Temporary (feat. Don Toliver)" wraps to 3 lines in 216 px. Longer titles ellipsise at 3 lines. [inferred; check with the longest titles in the plan]
- `.ar` stays 19 px, one line.
- Add a third text tier `.al` (album, `media_album_name`, 15 px, `--muted`, one line, shown when present). [verified attribute exists: `media_album_name: 'Since I Have A Lover'`.] This fills the top of the column: with `.meta` switched to `align-self:center` (centred on the art), title, artist and album form one block instead of a bottom-hugging pair. Optional; D1.
- Art `border-radius` 16 → 18 (concentric with the 26 px card, 20 px padding is not applied, so keep it visually proportional). Shadow unchanged.
- `.art.paused{transform:scale(.92)}` stays (spring). At 272 px the paused scale leaves a 11 px margin each side, fine.
- Mini mode is unchanged (`.glass.mini .art` = 96 px).

Alternative considered and rejected: art 300 px on top, text below. Needs about 120 px more height than the card has. Alternative: move the caption into the meta column to save 36 px. That loses the HIG "source at the top trailing corner" pattern the owner already accepted in v4.0.

### 1.3 Tint: extraction (client side)
**What HA gives [verified]:** `entity_picture` is `/api/media_player_proxy/media_player.spotify?token=…&cache=…`. I fetched it: `200 image/jpeg`, 640x640, `Cache-Control: max-age=3600`, same origin as the dashboard, no CORS needed. A same-origin image does not taint a canvas, so `getImageData` works. (The readback itself was not run on the device: [inferred] from the same-origin rule.) HA's Spotify entity sets `_attr_media_image_remotely_accessible = False`, which is why the URL is proxied.

**Where to hook:** `_update()` lines 1359-1366 already create `new Image()` and wait for `onload`. Reuse that same `Image` (no second decode): in `onload`, run `Palette.from(img)`.

**WebView 131 support [verified from the installed package; features are standard]:** `com.android.webview` 131.0.6778.260 is installed (the tablet also lists a `com.google.android.webview` 158.0.8127.92; `dumpsys webviewupdate` printed nothing, so which one Fully Kiosk uses is unconfirmed; design for 131). Used APIs, all ≤ Chrome 111: `createImageBitmap(img, {resizeWidth:32, resizeHeight:32, resizeQuality:"low"})`, `OffscreenCanvas` / canvas 2D `getImageData`, CSS `oklch()` / `color-mix()` (not needed if the JS does the maths), plain gradients and opacity transitions.

**Algorithm (pure functions, no deps, about 70 lines):**
1. Downsample to 32x32 (1024 px). Skip pixels with alpha < 200.
2. Convert to OKLab. k-means, k = 4, 8 iterations, deterministic seed (fixed initial picks), about 1 ms on this SoC [inferred].
3. Score each cluster `pop * (chroma² + 0.0001)`. Chroma-squared weighting is needed: with plain population weighting a mostly-white cover wins and the tint comes out grey (verified on the cover that was playing during this research: 70 % near-white, 17 % pale green; population scoring picks white, chroma² scoring picks the green).
4. `c1` = best score. `c2` = best remaining cluster with OKLab distance > 0.08 from `c1`; if none, `c2` = `c1` with L ±0.06 and hue +25°.
5. If the best chroma < 0.02 (black-and-white or grey art): **no tint**, fall back to the plain theme glass. A neutral tint would just make the card grey.
6. Cache per image identity in a `Map` (max 24): key = the `cache=` query value if present, else the URL without `token`. Store the raw OKLab pair, not the clamped result, so a theme switch can recompute without redecoding.

### 1.4 Tint: contrast handling in both themes
The ink stays **theme-driven**, never flipped by art (owner rule: Panel Light = dark ink, Panel Dark = white ink; DESIGN.md §4). So readability is guaranteed by clamping the tint, not the text.

Clamp in OKLCH at apply time (reads `--card-fg` from the computed style to know which theme it is in):

| | Panel Dark (ink `#fff`, secondary 70 %) | Panel Light (ink `#1d1d1f`, secondary 72 %) |
|---|---|---|
| lightness window | L 0.25 to 0.40 | L 0.90 to 0.95 |
| chroma cap | 0.11 | 0.08 |
| tint layer opacity α | 0.88 | 0.88 |
| worst-case backdrop assumed for the guard | white | black |

Guard loop (runs once per art or theme change): compose `bg = α·tint + (1-α)·worstBackdrop`; compute WCAG contrast of the **secondary ink composited over bg** against bg; while it is < 4.6, step L by 0.01 toward the safe end (darker in Dark, lighter in Light), up to 60 steps. This makes the 4.5:1 rule for the 13-17 px secondary text (times, device, artist) a hard guarantee, and primary ink lands at 7.4:1 or better (the HIG "strive for 7:1").

Prototype results (Python port of exactly this algorithm, run in the scratchpad; pure colours as stress inputs; the contrast shown is the worst-case backdrop):

| input colour | Dark: L after clamp, secondary / primary ink | Light: L after clamp, secondary / primary ink |
|---|---|---|
| yellow (255,230,0) | 0.36, 4.7 / 7.5 | 0.92, 5.1 / 10.1 |
| white | 0.36, 4.7 / 7.5 | 0.95, 5.3 / 11.1 |
| black | 0.25, 6.3 / 10.9 | 0.90, 4.9 / 9.6 |
| red (220,20,30) | 0.38, 4.7 / 7.7 | 0.90, 4.7 / 8.9 |
| Spotify green | 0.35, 4.7 / 7.7 | 0.90, 5.0 / 9.8 |
| cyan (0,230,255) | 0.34, 4.6 / 7.6 | 0.90, 5.0 / 9.8 |
| mid blue (40,80,200) | 0.37, 4.7 / 7.5 | 0.90, 4.9 / 9.4 |
| the real cover seen during research (pale green on white) | 0.36, 4.6 / 7.4 | 0.90, 4.9 / 9.7 |

Everything else:
- **Non-text icons** (Spotify glyph in the caption): `--spotify` `#1aa34a` on a pale-green Light tint is about 2.5:1 [inferred from relative luminance, not measured]. Brand marks are exempt from WCAG text contrast, but to keep the HIG 3:1 for symbols: in Light, when a tint is active, draw the glyph in `--card-fg-2`. Check in the plan.
- **Reduce Transparency**: α = 1 (opaque tint, same clamp). **Increase Contrast** (`prefers-contrast: more`): no tint at all (plain glass, ink as today). Both mirror the existing media queries in `GLASS` (lines 195-196).
- **Theme switch at sunset/sunrise**: recompute from the cached raw palette when the `--card-fg` signature changes; crossfade (below).
- **Missing or failed art** (paused > 10 min, non-Spotify source, image error): tint fades out, plain glass.

### 1.5 Tint: rendering and motion
- Replace the `.bg` layer (lines 1226-1230; a 60 px-blurred copy of the art, 30 %/20 % opacity, masked under the caption) with two stacked gradient layers `.tint.t1` / `.tint.t2` (z-index -2, `inset:0`, `border-radius:inherit`).
  Gradient: `linear-gradient(155deg, c1 0%, c2 100%)`, final colours already clamped. Tokens: add `np-tint: "0.88"` to both themes (replaces `np-art`).
- This removes a `filter: blur(60px)` on an oversized layer, so the card gets cheaper to raster, not more expensive. The legibility mask is no longer needed because the clamp guarantees contrast over the entire surface. Keep the sheen `::before` and rim light.
- Crossfade between the two layers by toggling `opacity` (`transition: opacity 1.2s var(--ease-out)`, same cadence as the current `.bg` and the art flip at line 1362). Transform/opacity only, interruptible, nothing loops. Reduced motion: 0.4 s fade (same mechanism, shorter duration).
- Mini player (`.glass.mini`) shows the tint too when art is available (the mask override at line 1281 goes away).
- The art box-shadow and `.art.paused` scale are unchanged.

### 1.6 Optional extras (not required)
- Pass the same palette to `Ambient` so the Flow face blobs match the music (`Ambient.palettes` at line 1382). Pure upside, tiny code, but it changes the idle look. D2.

### 1.7 Where to change
| what | where |
|---|---|
| New `Palette` util (extract, OKLab maths, clamp, guard, cache) | new block before `PanelMediaCard`, e.g. after `kelvinRgb` (line 122) |
| Replace `.bg` CSS and DOM with `.tint` layers | `_build()` CSS lines 1226-1230; DOM line 1286; `.glass.mini .bg` line 1281; `.glass.morph > :not(.bg)` lines 1283-1284 (rename the selector) |
| Art size, title size, meta alignment, album line, ctl spacing | `.top`, `.art`, `.meta`, `.t`, `.prog`, `.ctl` CSS (lines 1236-1252); add `.al` element in DOM (line 1290) and set it in `_update()` next to `.ar` (line 1369) |
| Hook extraction into the art load | `_update()` lines 1359-1366 (`img.onload`) |
| Recompute on theme change | `_update()` (cheap signature compare) |
| Theme token | `ha-config/themes/panel.yaml`: add `np-tint`, drop `np-art` (both themes) |

### 1.8 Risks
- Title column at 216 px is tight. Long titles lose the end at 3 lines. Mitigation: clamp, and the album line is optional.
- k-means on 1024 px each track change is trivial, but the 640 px JPEG decode is already paid by the existing `new Image()`.
- A very saturated cover still produces a coloured card; the clamp keeps it readable but not neutral. That is the intended Apple-like look. If it feels loud, lower the chroma cap (Dark 0.11 → 0.08).
- Spotify green and the `Now Playing` caption on the tint (see 1.4).

### 1.9 Verification plan
1. Port the algorithm to JS and unit-test it in Node: the 8 stress colours above in both themes must give secondary-ink contrast ≥ 4.6 at worst-case backdrop; fail the run otherwise.
2. Mac Chrome at 1280x800 against the tablet's HA: override `entity_picture` through a small dev hook (`window.__panel.Palette.preview(url)`) and screenshot 12 covers (white, black, yellow, red, green, blue, B&W photo, pastel, neon, dark navy, beige, multicolour).
3. Real tablet: with whatever is playing, take `screencap` in Panel Dark and Panel Light (`input_select.panel_appearance`, back to Automatic afterwards). Measure contrast from device pixels as in HIG-AUDIT §2: median under each text box (caption, device, album, artist, times) against its ink. Target ≥ 4.5 secondary, ≥ 7 primary.
4. Check the empty-gap fix: no vertical run of > 28 CSS px without content between the art and the volume row.
5. Edge states: nothing playing (mini), paused, art load error, track change mid-crossfade, theme switch while playing, long title (4+ lines), reduced transparency / reduced motion (if reachable).
6. `adb shell dumpsys gfxinfo` on the kiosk app before and after: janky frames should not increase (the blur layer is gone).

---

## 2. Progress bar and the "settings control style"

### 2.1 What Apple does
- **Apple Music / Control Center behaviour (observed, not in the HIG):** the scrubber and volume bars are thin at rest and grow thicker while touched, with the time labels brightening. The track fills with colour to the touch point; there is no thumb.
- **HIG Sliders** (https://developer.apple.com/design/human-interface-guidelines/sliders): "As a slider's value changes, the portion of track between the minimum value and the thumb fills with color"; optional left/right icons; "Consider giving live feedback as the value of a slider changes"; "Customize a slider's appearance if it adds value". It also says not to use a slider for audio volume in an app and to use the volume view with the output-device control instead, which the panel already does with the route button.
- **HIG Progress indicators**: a determinate bar fills a track from the leading side. A playback bar is determinate; when it is also draggable it is a slider.
- The growth ratio and the "drag only" scrubbing are Apple Music behaviour. The HIG states neither.

### 2.2 Progress bar design
Today (lines 1248-1251, 1292, 1334-1343): `.track` 6 px, `.pf` scaleX with a 1 s linear transition, **not interactive at all** (no seek). Seeking is a new capability: `media_player.media_seek` is in the entity's supported features [verified: `supported_features` 444983 includes SEEK; the existing `_prev()` already calls `media_seek`].

Spec:

| | rest | dragging |
|---|---|---|
| track height | **4 px** (`--sl-h`) | **12 px** (scaleY(3) from the centre, `--spring-snappy`) |
| fill | `--card-strong` | same, no transition (`.drag .pf{transition:none}`) |
| times (13 px, `.muted`) | `--muted` | colour → `--card-fg`, weight 600 → 700, 0.2 s ease-out |
| hit area | 44 px tall via `.pbar::before{content:"";position:absolute;inset:-20px 0}`; layout footprint stays 4 px so the gap fix in 1.2 holds | |
| haptic | `haptic()` on touch-down and on release (same as the other sliders) | |

- Radius: the existing sliders scaleY a rounded track (volume `.vt` 8 px → ×1.75, lamp bar ×1.6). Scaling a 4 px bar by 3 squashes the end caps into 2x6 ellipses. To keep the ends round, set `border-radius:2px` and live with a slightly squarer cap while grown, **or** transition `height` on a `contain: layout paint` element (cheap, but breaks the "transform/opacity only" rule). Recommend scaleY plus a visual check; fall back to the height transition only if the caps look wrong.
- **Seeking behaviour:** use `bindSlider` (line 150) with a new option `tap:false` (skip the tap-to-position branch in `end()` line 174) and `onCommit` ignoring non-final calls: seek **once on release**, not while dragging (Spotify rate limits, 0.5 to 1 s API latency). During the drag, the bar and both time labels follow the finger locally.
- `_progress()` (1 Hz tick) must skip while `this._pdrag`. After release, hold an optimistic position `{pos, until: now+12s}`; ignore HA's stale `media_position` until it reports a `media_position_updated_at` newer than the seek. Today a seek would snap back for up to 10 s (HA only learns of it on the next poll; the 10 s fast-poll automation `panel_spotify_fast_poll` is in `packages/panel.yaml`). Cheap improvement: 1 s after any media control call, call `homeassistant.update_entity` on the player (this also makes play/pause feedback quicker, see 4.4).
- Disable (opacity .35, no pointer events) when `media_duration` is missing or the state is not playing/paused.
- Failure: `_svc("media_seek", …)` already shows the inline "Spotify couldn't do that right now" flash. Reuse it.
- Accessibility: `role="slider"`, `aria-valuenow/min/max` in seconds, `aria-valuetext` "1:06 of 2:57".
- D3: tap-to-seek off by default. A wall panel gets brushed constantly.

### 2.3 The "settings control style" and every place that differs
**What the Settings sheet uses (lines 428-446, 559-619; screenshot `screens/v4.2-settings-brightness-dark.png`):** iOS-settings anatomy on `--sh-*` tokens:
- grouped inset rows, 20 px radius group, 60 px rows, hairline separators, 17 px labels;
- **Control Center capsule slider** `.bbar`: 34 px tall, fully rounded, fill from the left in `--sh-fg` at 92 %, **no thumb**, end icons (`mdi:brightness-5` / `-7`), 0.3 s opacity cue for Automatic, springs from `--dur-smooth`; it does not grow on drag;
- segmented control `.seg` (44 px, 3 px inset thumb, `--spring-snappy`);
- iOS switch `.sw2` 64x39, green `#34c759` on, white knob;
- chevron rows, blue `#0a84ff` check on selection.

**Where the rest of the UI differs from it:**

| # | control | where | how it differs from the settings style | unify to |
|---|---|---|---|---|
| 1 | Volume slider | `.vs/.vt/.vf`, lines 1260-1264 | thin 8 px track, grows ×1.75, `--card-*` tokens, end icons present | thin tier of the shared slider (4 → 12) |
| 2 | Lamp tile brightness bar | `.lamp .bri/.bt/.bf`, lines 235-241, tall variant 14 px | 10 px, grows ×1.6, fill uses the lamp colour, own `box-shadow`-less rule | medium tier (10 → 16) or the thin tier; fill colour stays the lamp colour (meaning) |
| 3 | Progress bar | lines 1249-1250 | 6 px, not interactive, never grows | thin tier (new, 2.2) |
| 4 | Lamp detail pill | `.pill`, lines 399-405 | vertical 168x380 capsule (this one **is** Control Center style), fill = lamp colour, bouncy rubber band | keep; align the rubber-band spring and press scale with the shared slider |
| 5 | Growth factors | 1.75 (volume), 1.6 (lamp), none (settings, progress) | four different behaviours for the same gesture | one factor per tier, one spring (`--spring-snappy`) |
| 6 | Fill and track tokens | settings `--sh-fg` / `--sh-fill`; cards `--card-strong` / `--card-fill` | two token families for the same role | add `--sl-track` / `--sl-fill` mapped per context |
| 7 | "On" language | `.lamp.on`, `.scene.active`, `.pw.on` use hard-coded `rgba(255,255,255,.94-.96)` + `#1d1d1f` (lines 220, 388, 416); the switch uses green; the check is blue; Spotify is green | four on-state colours, three of them hard-coded (violates the "never hard-code white" rule in the skill) | keep the Home-app "white tile" meaning for accessories but move the values to tokens (`--on-bg`, `--on-ink`); keep switch green and check blue as iOS does, but tokenise `#34c759` / `#0a84ff` |
| 8 | Round buttons | `.lead` 48, `.more` 44, ⋯ 44 (+56 hit), `.route` 52, `.ib` 64, `.pw` 60 high pill, `.sw` 56 | six sizes for the same "circular glyph button" shape | two tiers: 44 (secondary) and 56/64 (primary), as DESIGN.md §5 already states |
| 9 | Segmented control and switch | only in Settings | n/a (no duplicates on cards), but any future toggle on a card must use `.sw2` or a toggle tile, never a new style | document |
| 10 | Row styling in new sheets | `.group/.row` | the new Spotify sheet must reuse it (section 3) | reuse |
| 11 | The hidden More view | `dashboards/panel.yaml` Mushroom/tile cards | different visual language, URL-only | leave (unlinked), note |

**Recommended unification (D4):** one `Slider` primitive: capsule track (radius = h/2), fill from min, no thumb, optional end icons, ≥ 44 px hit area, grow-on-press using `--spring-snappy`, rubber band, haptic at start/end, tokens `--sl-track`, `--sl-fill`, `--sl-h`, `--sl-h-drag`.
Three tiers:
- **thin** (progress, volume): 4 → 12 px;
- **medium** (lamp tile bar): 10 → 16 px (tall mode 14 → 20);
- **fat** (settings, lamp pill): 34 px / 168 px, no growth, 1.02 press scale.

Do **not** make the main-page sliders fat: Apple uses both (Control Center fat, Music thin), and a 34 px volume bar would cost about 26 px of height in the very card whose gap we are closing.

Implementation: CSS in `BASE`/`HOST` (shared by all cards) and `SHEET_CSS` (separate shadow root, so the rules must be duplicated or generated from one template string, as `TILE_CSS` already is: line 216/393); factor `bindSlider` call sites (`lampTile` 268, `light` 537, Settings 591, media volume 1309). Visual regression: compare before/after screenshots of all four sliders in both themes.

### 2.4 Where to change (progress bar)
`PanelMediaCard._build()` CSS 1248-1251 and DOM 1292; wiring next to the volume slider 1305-1310; `_progress()` 1334-1343 (skip while dragging, optimistic hold); `bindSlider` 150-178 (`tap` option). No HA config changes.

### 2.5 Risks
- Seeking is new and Spotify can reject it (no active device, restricted device): handled by the inline flash.
- Optimistic hold can show a wrong position if the seek failed silently: clear the hold when the next fresh position disagrees by > 3 s.
- A 4 px bar at 1 m is thin: still 6 physical px; times and the grow state carry the information. Check on the tablet.

### 2.6 Verification plan
Screenshots at rest, mid-drag and after release in both themes; seek to 0:30 and to near the end on the real tablet and confirm the position holds, then corrects; drag with the finger leaving the bar vertically (should keep tracking: pointer capture is already used); drag rubber-band at both ends; contrast of the 13 px times at rest and while dragging; confirm other sliders look the same after the shared-slider refactor.

---

## 3. Spotify browsing sheet: recent playlists and the queue

### 3.1 What Apple does
- **Apple Music** exposes Library (Playlists, Recently Added) and the **Up Next** queue from the Now Playing screen (a list button at the lower right of the player).
- **HIG Sheets** (https://developer.apple.com/design/human-interface-guidelines/sheets) and **Modality**: one sheet at a time, form sheet centred on a dimmed background, Close on the leading edge, swipe to dismiss, size to content. The panel's `Sheet` already implements this.
- **HIG Segmented controls**: few segments, nouns, equal width. **HIG Lists and tables**: grouped inset rows. **HIG Loading**: show placeholders immediately. **HIG Writing**: next step on empty states, no "oops".
- **HIG Playing audio**: permit rerouting. The sheet must stay consistent with the route button (devices).
- DESIGN.md hierarchy rule: everything beyond glance + one tap is one level deeper, i.e. a sheet.

### 3.2 What HA Core 2026.11 exposes for Spotify (verified)
Entity: `media_player.spotify`, HA 2026.11.3.

**Supported features [verified live]:** `supported_features = 444983` = PAUSE, SEEK, VOLUME_SET, PREVIOUS_TRACK, NEXT_TRACK, PLAY_MEDIA, SELECT_SOURCE, PLAY, SHUFFLE_SET, BROWSE_MEDIA, REPEAT_SET. There is **no** MEDIA_ENQUEUE, CLEAR_PLAYLIST or any queue feature. The source (`media_player.py` in core/dev) agrees: no queue feature, no `get_queue`.

**browse_media over the WebSocket [verified live with `tools/ha_ws.py`, admin token]:**
```json
{"type":"media_player/browse_media","entity_id":"media_player.spotify"}
{"type":"media_player/browse_media","entity_id":"…","media_content_id":"spotify://current_user_playlists","media_content_type":"spotify://current_user_playlists"}
```
- The root returns one node, "Media Library", with 8 children: `current_user_playlists` (Playlists), `current_user_followed_artists`, `current_user_saved_albums`, `current_user_saved_tracks` (Liked songs), `current_user_saved_shows`, `current_user_recently_played`, `current_user_top_artists`, `current_user_top_tracks`. (This matches `BrowsableMedia` in `browse_media.py`.) New Releases and Categories are not offered (the Feb 2026 Spotify change removed `/browse/new-releases` and `/browse/categories`; see below).
- **Playlists:** 48 children, each `{title, media_content_id:"spotify:playlist:<id>", media_content_type:"spotify://playlist", can_play:true, can_expand:true, thumbnail}`. The cap of 48 is hard-coded in `spotifyaio` (`get_playlists_for_current_user`, `limit=48`, no offset). HA exposes **no pagination**, so a library with more than 48 playlists is silently truncated. [verified: the call returned exactly 48]
- **Recently played:** `current_user_recently_played` returns **tracks only**, 48 of them, with **no de-duplication** (this account's list had 48 items, 40 unique; one track appears four times in a row) and **no playlist/album context** (the Spotify API's `context` field is dropped by HA). So "recent playlists" cannot be read from HA directly.
- **Playlist contents:** `spotify:playlist:0TEKVraDDjGIOUJN6Qbfap` returned its tracks. `spotify:playlist:36RYJiKaqDW6GwMATuQYFF` ("pacific northwest") returned **no children**. This is Spotify's February 2026 Development Mode change: playlist items are "only available for playlists the user owns or collaborates on" (migration guide: https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide). Followed playlists made by others open empty, but they still **play** fine (context playback is not affected, only listing items).
- **Thumbnails [verified]:** children carry **remote** URLs (`https://image-cdn-ak.spotifycdn.com/image/<hash>`, `https://i.scdn.co/image/<hash>`). HA's websocket handler does not rewrite them to its proxy. The browse-image proxy `/api/media_player_proxy/<entity>/browse_media/<type>/<id>` returns **404** for Spotify (I tried it). So the panel can only show these by loading the CDN URL directly (D6). Latency of the playlists call: about 0.6 s end to end including `uv` start-up.
- **Permissions:** the `media_player/browse_media` handler has no `require_admin` (source read). The kiosk logs in as the non-admin "Panel" user, so the call should work for it, but I ran it as admin. **[unverified for the Panel user]**: verify early in implementation.

**play_media [source read, not executed because it changes state]:** `media_player.play_media` with `media_content_id: "spotify:playlist:<id>"` and `media_content_type: "spotify://playlist"` (or plain `playlist`). The integration strips the `spotify://` prefix. Tracks and episodes go out as `uris:[id]`; playlist, album, artist and show go out as `context_uri`; Liked Songs maps to `spotify:user:<id>:collection`. Query strings are stripped from URLs. `open.spotify.com/...` links are accepted (documented example). If nothing is playing and devices exist, it uses the **first device in Spotify's list**, which may not be the one the user wants: the panel should `select_source` first (the existing Play On flow, lines 682-701). The docs add: Spotify cannot start playback on a device it does not already know (a closed app does not appear in `source_list`). `source_list` today: `['My Mac', 'My Mac']` [verified].
- `enqueue: "add"` is handled for tracks/episodes (`add_to_queue`), other types raise. Whether the service layer lets `enqueue` through without MEDIA_ENQUEUE is **[unverified]** (not executed).

**Polling and scopes:** the integration polls at least every 30 s (docs), the panel adds a 10 s `update_entity` automation. Granted scopes include `user-read-playback-state`, `user-read-recently-played`, `playlist-read-private`, `playlist-read-collaborative`, `user-library-read`, `user-modify-playback-state` (`const.py`).

### 3.3 The queue: not available in Core, and why
- `spotifyaio.SpotifyClient` has `add_to_queue` and **no** `get_queue` (a bare `# Get queue` comment, no implementation). The HA entity has no queue feature and exposes no queue attribute or browse category. **The queue cannot be read through the core Spotify integration.** [verified from source; confirmed by the live feature bits and the 8-category root listing]
- The Spotify Web API itself still documents `GET /v1/me/player/queue` (https://developer.spotify.com/documentation/web-api/reference/get-queue). It returns the current item plus at most **20** upcoming items, no pagination. It is not on the February 2026 removed list, but the guide does not print the full "still available" list and developers report 403s on it in Development Mode, so it is **[unverified]** whether this account's app can call it.
- The token HA holds does have the needed scope (`user-read-playback-state`).

### 3.4 Best alternatives, in order
**A. v1 (recommended now, pure panel, no new HA code): derived "Up Next".**
When the panel itself starts a playlist or album, it remembers `{context_uri, name}` (in `Prefs` / localStorage). When the sheet opens, it browses that context (`media_player/browse_media`, id = the context URI), finds the current `media_content_id` in the children and lists the tracks after it, titled "Up Next from <playlist>". Limits, stated honestly in the UI by only showing it when it can be derived:
- only for contexts the panel started (HA does not tell us the context of what is playing; the entity has no playlist attribute [verified: attributes list has none]);
- only owned/collaborative playlists and albums (Feb 2026 rule), at most 48 items (no pagination);
- wrong when shuffle is on (then hide it; `shuffle` is in the attributes [verified]), or when the user queued tracks manually.
If it cannot be derived, the "Up Next" segment is not shown at all (no dead-end empty state).

**B. v2 (optional, true queue): a tiny custom component, about 60 lines, read-only.**
`ha-config/custom_components/panel_spotify_queue/` registers a websocket command `panel/spotify_queue` that reuses the core Spotify config entry's already refreshed OAuth session and calls `GET https://api.spotify.com/v1/me/player/queue`. Returns `{currently_playing, queue[≤20]}`. Pros: real data (includes manually queued tracks), no second OAuth app. Cons: relies on integration internals (`entry.runtime_data`, `OAuth2Session`) that can change between HA releases; deploy needs an HA restart; the endpoint's availability in this Development Mode app is unverified; max 20 items; no remove/clear in Spotify's API at all. `tools/deploy-config` already tars the whole `ha-config/`, so the folder would deploy with no tooling change. D5.

**C. Rejected:** SpotifyPlus (HACS; `get_player_queue_info`) needs its own Spotify developer app and OAuth, duplicating the integration the owner already set up. Music Assistant (Spotify provider with a real queue) changes the whole audio architecture and does not run in the tablet's chroot comfortably.

### 3.5 Sheet design
New `Pages.spotify` (registered next to `Pages.devices`, line 682). Opened via `Sheet.open({type:"spotify", entity}, originRect)`. Deeper pages use `Sheet.push` (for example Playlist contents).

- **Entry point (D7):** a 52 px quiet round button `mdi:playlist-music` next to the route button in the volume row (Apple Music puts the queue/list button in the same lower-right place). The volume slider shrinks by about 66 px. In the mini player, tapping the art opens the sheet (there the route button stays the prominent "next step" when no device is active).
- **Header:** title "Spotify", subtitle row "Playing on <device> ›" that pushes `Pages.devices` (reuse; this also resolves the "which device" problem before play).
- **Segmented control** `.seg.wide` (reuse) with: **Playlists | Recent**, plus **Up Next** only when derivable (3.4 A). Nouns, equal width, per HIG.
- **Playlists tab:**
  - "Recent" group at the top: the last 5 playlists *started from this panel* (`Prefs.recentPlaylists`; HA cannot supply recency, see 3.2). Hidden until non-empty.
  - "Your Playlists" group: the 48 from `current_user_playlists`, in Spotify's returned order. Whether that order tracks recency is **[unverified]**: compare with the Spotify app before promising "recent". Footnote only if the list hits 48: "Showing the first 48 playlists." (sentence case).
  - Row: 64 px high, 48 px thumbnail (radius 10) or a glyph tile if thumbnails are off, title 17 px / 600, subtitle "Playlist" in `--sh-fg-2`. Tap = play (context). Press state as other rows (`.row.btn:active`).
- **Recent tab:** `current_user_recently_played`, de-duplicated by `media_content_id` keeping the first occurrence, capped at 24. Row = 48 px album art, title, and (if present) artist is not provided by `BrowseMedia`: only the title is. So rows show the title only. [verified fields: title, id, thumbnail]. Tap = play that track (`uris:[id]`, plays that single track, then Spotify's autoplay decides: Spotify behaviour, **[unverified]** here).
- **After tapping to play:** call `select_source` first if no active device (use the last used source from `Prefs`, else push Play On), then `play_media`, close the sheet (`Sheet.close()`), and call `update_entity` at +1 s and +4 s so Now Playing appears quickly instead of waiting up to 10 s. Failure → inline flash like `PanelMediaCard._svc` (no toasts; `notifyOnError=false`).
- **Loading:** skeleton rows (`.sk`) immediately; browse results cached in memory for 5 min (stale-while-revalidate). Request on sheet open, abort on `destroy()`.
- **Sizes:** sheet 600 wide, `h` = min(content, 752); the `.page` already scrolls (`overflow-y:auto`). With 48 rows at 64 px the list is long; fine with native momentum scrolling (`touch-action: pan-y` on the page, not `none`).
- **Motion:** existing sheet zoom from the origin button; tab switch = crossfade of the lists (no horizontal slide), `--spring-smooth`.
- **Thumbnail memory:** 48 CDN images at up to 640 px each decode large. The tablet has about 86 MB free RAM of 3.4 GB [verified: `free -m`]. Use `loading="lazy" decoding="async"`, render at 48 px (96 physical px), and only create `<img>` for rows within about 2 screens (windowed list). **[unverified]**: measure with `dumpsys meminfo` after scrolling the whole list.
- **D6 text:** if thumbnails are not allowed, rows get a 48 px tile with `mdi:playlist-music` on `--sh-fill`; nothing else changes.

### 3.6 Where to change
| what | where |
|---|---|
| `Pages.spotify` (+ `Pages.spotifyList` if the playlist contents page is built) | after `Pages.devices` (line 701), inside the `Pages` object |
| Entry button + wiring | `_build()` DOM line 1299 and handlers line 1304 (copy the route button pattern); mini mode CSS line 1272 (hide or keep) |
| Sheet height / CSS for thumbnails, tabs | `SHEET_CSS` (lines 346-486, add near the grouped list rules 417-438) |
| Recent playlists store, last source | `Prefs.d` (line 62) |
| Post-play refresh | new `Media.refreshSoon(entity)` helper (also used by seek and idle play/pause) |
| Docs | DESIGN.md §1 (new sheet) and §4 (the one remote-image exception, if allowed), SKILL.md building-blocks row for `Pages` |

New HA config: none for v1. v2 adds `ha-config/custom_components/panel_spotify_queue/` (manifest.json, `__init__.py`) and a restart.

### 3.7 Risks
- Truncation at 48 playlists / 48 recent tracks (spotifyaio limit, no pagination exposed).
- Spotify API churn: Feb 2026 Development Mode already removed endpoints and gated playlist items by ownership; more changes are possible. Everything here fails soft (empty list, no crash).
- Playback targets only devices already known to Spotify.
- Recent tracks only: no "recent playlists" source in HA.
- Remote thumbnails break the "everything local" rule and cost memory (D6).
- Panel user permission for `browse_media` unverified.

### 3.8 Verification plan
1. As the Panel user (kiosk session) confirm the browse call succeeds; if it is rejected, fall back to hiding the entry button.
2. Real tablet: open the sheet with Spotify playing, idle and with no source; confirm skeleton → list within about 1 s; scroll all 48 rows while watching `dumpsys meminfo` for the kiosk process.
3. Tap a playlist with the MacBook device active: music must start on that device; with no active device, the Play On push must appear.
4. Compare the playlist order with the Spotify app's order (decides whether the list can be called "recent").
5. Up Next: start an owned playlist from the panel and confirm the following tracks match Spotify's; turn shuffle on and confirm the tab disappears.
6. Both themes and a long title in a row; Reduce Transparency fallback.
7. If v2 is built: compare the 20 items with the Spotify app's queue, including a manually queued track.

---

## 4. Idle screen extras: play/pause on the badge and a local photo slideshow

### 4.1 What Apple does
- **Apple HomeView** has a **Photos face**: "Relive your favourite memories with the stunning Photos face... a digital picture frame, showing a single image or a rotating gallery" (https://www.apple.com/in/apple-homeview/). StandBy has a Photos view that shuffles photos slowly with the time overlaid (iOS 17 documentation via MacRumors / Cult of Mac). Media controls appear as a widget on StandBy; the Apple page does not describe Now Playing on faces, so the play/pause control is my extension following the Music widget idea.
- **HIG Widgets** (https://developer.apple.com/design/human-interface-guidelines/widgets, HomeView section): "offer ... an extra large widget to let people decorate their surroundings with something visually rich, like artwork or photography"; "Limit usage of rich images or color to convey meaning in StandBy"; in low light StandBy renders in monochrome red. The panel already does the red night face (owner decision), so photos must be **off** in the night window.
- **HIG Buttons**: custom buttons need a press state; **Accessibility**: 44 pt minimum (the panel uses ≥ 56 px for primary controls).

### 4.2 Play/pause on the idle badge
Today: `.np` (lines 1419-1423, DOM 1444) is a non-interactive badge: art, title, artist. Any pointer-down anywhere on the face wakes the panel (capture handler, line 1445, `e.preventDefault(); e.stopPropagation(); this.hide()`). The badge is hidden unless `state === "playing"` (line 1489-1490).

Design:
- Add a 64 px round `button.npb` (glyph `mdi:pause`/`mdi:play`, 36 px, `--card-*`-free: the face is always white ink on dark, `color:inherit`) at the right end of the badge: `[art 76] [title/artist] [play/pause 64]`. Style: filled circle `rgba(255,255,255,.16)` (the face uses fixed whites; it never follows the theme tokens), press state `scale(.96)` via the same `.press` rule as the cards. In red night mode the circle and glyph inherit the red ink, like the rest of the face.
- **Wake rule:** in the capture handler (line 1445) check `e.composedPath().some(n => n.classList?.contains("npb"))`: if so, `preventDefault(); stopPropagation()` and toggle playback **without** calling `hide()`. The window-level capture listener (line 1447) still calls `kick()`, which restarts the idle timer but, because the face is already shown, does not hide it. Haptic on tap.
- **Service call:** `Panel.hass.callService("media_player","media_play_pause",{entity_id: cfg.media}, undefined, false)`, with `.catch` swallowing silently (the idle face has no error UI) and a 1 s then 4 s `update_entity` (the 10 s poll would otherwise leave the glyph stale). Flip the glyph optimistically and hold it for 12 s unless the state agrees (same pattern as `_vlock` for volume).
- **Visibility (D9):** show the badge while `playing`, and while `paused` for up to `collapse_after` (600 s, the same value that collapses the card to the mini player). Today the badge disappears when paused, which would remove the only way to resume. After 10 min paused it hides, so a forgotten pause does not leave a static badge up all night.
- **Burn-in:** the `.np` badge is static (only `.face` drifts, `fdrift` 300 s alternate, line 1411). Give `.np` the same slow drift with a different keyframe phase. The page-level pixel shift (`--pxs-*`, `Veil.shift` every 180 s) does not apply inside the ambient host, so the drift is the only protection. A play button adds a high-contrast static shape, so the drift matters more than before.
- Dim state (`:host(.dim) .np{opacity:.42}`, line 1423): the button inherits it. At 0.42 the glyph contrast is low, but it is a control, so raise the badge to `.6` when playing. Measure.
- Touch target 64 px (≥ 56 rule). Distance from the screen edge: the badge sits `right:6vw`, fine.
- Where to change: CSS lines 1419-1423 and 1430-1431; DOM line 1444; handler line 1445; `paint()` lines 1488-1490 (state, glyph, visibility); a shared `Media.toggle()` so the card and the face call one function.

### 4.3 Photo slideshow (optional, local only)
**Where photos live — options:**

| | A. `/local/panel/photos/` + `manifest.json` (recommended) | B. HA media source ("My media") |
|---|---|---|
| served by | HA `/local/` static (`www/panel/photos/`), no auth, LAN only | `/media/local/...` with signed URLs (`media_source/resolve_media`, default 1 h expiry) |
| listing | static `manifest.json` written by a Mac script | live: websocket `media_source/browse_media` on `media-source://media_source/local/photos` |
| image size control | **resized on the Mac before upload** (sips/ImageMagick), EXIF GPS stripped | whatever the owner uploads (12 MP phone JPEGs unless resized) |
| adding photos | run the script, push by adb | upload in HA's Media UI from any device (admin) |
| works for the non-admin kiosk user | yes (`/local` needs no token) | browse is not admin-gated in core, but unverified for the Panel user |
| status today | folder and manifest **do not exist** (`/local/panel/photos/manifest.json` → 404, verified) | "My media" is present in `media_source/browse_media` (verified) but the media directory does not exist (`Media directory does not exist.`, `.homeassistant/media` missing, verified) |

Recommendation: **A**, because the tablet has little free RAM (about 86 MB of 3.4 GB free, verified), and a 4000x3000 JPEG decodes to roughly 48 MB. Resizing on the Mac to about 1920 px on the long edge (JPEG q80, about 250 KB) removes that risk and any dependence on HA's API. B stays a possible later option for "upload from the phone".

Facts that shape A:
- `/local/*` is served with `Cache-Control: public, max-age=2678400` (31 days, verified on `panel.js`). Use content-hash file names (`a1b2c3.jpg`) and fetch `manifest.json` with `cache: "reload"` plus a `?t=` query.
- `tools/deploy-config` tars `ha-config/` and extracts it over the config dir (extraction does not delete extras), and its **backup** tar excludes only `www/community`, `tts`, db and logs. Photos should therefore live **outside** `ha-config/` (pushed once with `adb push` / a new `tools/photos-sync`), and `deploy-config` should add `--exclude=www/panel/photos` to the backup, or each of the 10 retained backups carries the photos (100 photos x 250 KB x 10 = 250 MB).
- New `tools/photos-sync <folder>`: resize (sips is on macOS), strip metadata, name by content hash, write `manifest.json` `{"v":1,"photos":[{"f":"a1b2c3.jpg","w":1920,"h":1200}]}`, `adb push` to `/data/debian/home/homeassistant/.homeassistant/www/panel/photos/`, `chown 8123`. About 40 lines of shell/Python.
- A zero-script alternative is HA's `folder` sensor (`file_list` attribute). It is **unverified** in 2026.11 (not in the loaded components list), and it needs a YAML or UI entry, so I do not recommend it.

**Slideshow behaviour:**
- Shown only on the **day** idle face. In the night window (`Veil.night()` with Dim at Night on) the red monochrome face stays, as the owner decided. Also off in Low Power (`Battery.s.low`) so nothing animates and the screen stays cheap.
- Order: shuffled once per idle session (no immediate repeats). Interval 45 s. Transition: 2 s crossfade between two stacked `<img>`/`div` layers (opacity only). **No Ken Burns** (continuous transform under a full-screen layer on a Snapdragon 695 is exactly the cost the DESIGN.md "nothing loops" rule avoids). Preload only the next image (`Image.decode()`), keep at most 2 in memory.
- Fit: `object-fit: cover` on 1280x800, with `object-position` from the manifest when a face/subject point is known (optional later).
- The Flow blobs are not rendered while photos are shown (they animate with `mix-blend-mode:screen`; removing them while photos play is a net power win).
- **Overlay legibility:** the clock (290 px at the moment) is too big over a photo. Over photos use a 180 px clock, date 26 px, weather 22 px, bottom-left, with a scrim `radial-gradient(ellipse at 15% 90%, rgba(0,0,0,.55), transparent 65%)`. Adaptive part: when the next photo loads, sample its bottom-left region at 16x16 on a canvas (same-origin, so not tainted) and set the scrim opacity from 0.35 to 0.7 by mean luminance. Target ≥ 4.5:1 for the date and weather, ≥ 3:1 for the clock (large text), measured as in HIG-AUDIT §2 on a white-sky photo and a snow photo. The NP badge gets its own scrim at the bottom right.
- **Burn-in safety:** the screen is an LCD, so permanent burn-in is unlikely, but image retention is possible with static overlays. Safeguards: photos change every 45 s; the overlay keeps the existing `fdrift` (300 s) drift; the badge gets the same drift (4.2); the page keeps its discrete pixel shift when awake; the slideshow ends at the night window; a tap wakes it.
- **Settings toggle:** in the **Idle Screen** group (Pages.settings, line 574-580), add a row **Photos** with the existing `.sw2` switch, default **off** (owner said optional). The row is hidden when the manifest has no photos (no dead toggle). Footer text: "Shows your photos on the idle screen during the day. The clock and Now Playing stay on top." Stored in `Prefs.photos` (add to `Prefs.d`, line 62). The Settings sheet is already 790 px (above the 752 px cap, so it scrolls): one more row adds 61 px; either accept the scroll or reduce the Appearance footer (the one the user needs least).

### 4.4 Where to change
| what | where |
|---|---|
| Badge button, drift, wake exception | `Ambient.attach` CSS 1419-1423, DOM 1444, pointerdown 1445; `paint()` 1488-1490 |
| Photos layer, manifest loader, scrim, clock sizing, night/low-power rules | `Ambient` CSS 1398-1440, DOM 1442-1444, `paint()` 1473-1491 (`show()` 1461 triggers the loader) |
| `Prefs.photos` | line 62 |
| Settings row | `Pages.settings` HTML 574-580 and handlers near `sw` 607-609 |
| Photo prep tool | new `tools/photos-sync`; backup exclude in `tools/deploy-config` (backup `tar` line) |
| Shared media helper (`refreshSoon`, `toggle`) | near `PanelMediaCard._svc` (line 1206) or as a small `Media` object before the cards |
| Docs | DESIGN.md §6, SKILL.md (`Ambient` row), LOG.md |

New HA config: none (static files under `www/panel/photos/`). No new integration.

### 4.5 Risks
- RAM: the tablet has little free memory. Mitigation: resize on the Mac, max 2 decoded images, off in Low Power.
- Privacy: photos on a wall panel are visible to guests; the GPS stripping and the opt-in default are deliberate. The folder is readable by anyone on the LAN without authentication (`/local/` has none). That is already true for `panel.js`; photos are more sensitive. Owner decision on whether to accept it, or use option B (signed URLs).
- The 31-day cache on `/local/` (use hashed names).
- A static play button in the idle face (mitigated by drift and by hiding after `collapse_after`).
- "Photos while music plays": the Now Playing badge is on top of the photo, readable through the scrim; the album art in the badge could be mistaken for a photo. Keep the rounded square and the title text.

### 4.6 Verification plan
1. Badge: with music playing, show the idle face (Settings → Show Idle Screen Now), tap the button: playback toggles and the face stays; tap elsewhere: it wakes. Confirm the glyph follows state within about 2 s thanks to `update_entity`. Paused: badge remains, button resumes; after `collapse_after` it hides (shorten the value temporarily by config, not code).
2. Hit area: finger test at arm's length; screenshot with the dim state to measure glyph contrast.
3. Photos: push 20 resized photos; run a 30 minute soak watching `dumpsys meminfo` and `gfxinfo` (no growth, no jank), then check the night window flips to the red face with no photo, and Low Power stops the slideshow (use the battery simulation from LOG Phase 5 test notes).
4. Contrast: bright-sky and snow photos with the scrim; measure date, weather, clock text against the pixels behind.
5. Settings: toggle persists across reload; row hidden with no manifest.
6. Backups: run `tools/deploy-config none` and check the backup tarball size with photos present.

---

## 5. Suggested build order and housekeeping
1. Shared helpers first: `Slider` CSS tiers + `bindSlider` `tap:false`, `Media.refreshSoon/toggle`, `Palette`.
2. Now Playing layout + tint (section 1), then progress bar (section 2): these touch the same CSS block (`PanelMediaCard._build`), so one change set.
3. Spotify sheet v1 (section 3), then the idle badge (4.2), then photos (4.3, own change set because it needs the Mac tool and the backup exclude).
4. For each: bump `PANEL_VERSION` (line 25) and `?v=` in `configuration.yaml`, update DESIGN.md, the `panel-apple-design` skill, `docs/HIG-AUDIT.md` if findings change, and LOG.md, as the previous phases did. Screenshots into `screens/` with a version prefix; reset `input_select.panel_appearance` to Automatic after theme tests.

## 6. What I could not verify (honest list)
- Canvas `getImageData` on the proxied art on the device (same-origin, so expected to work).
- Which WebView package Fully Kiosk actually uses (131 is installed; a 158 package is also listed).
- `media_player/browse_media` as the non-admin Panel user.
- Spotify `GET /me/player/queue` for this account's Development Mode app.
- `play_media` with `enqueue: add` through the service layer, and playlist/track playback itself (not executed: it changes state).
- Whether `current_user_playlists` order follows recency.
- Memory behaviour with 48 remote thumbnails or with a photo slideshow on this tablet.
- Contrast of the Spotify green glyph on pale tints (estimated, not measured).

## Sources
- HIG: Color, Dark Mode, Sliders, Progress indicators, Playing audio, Widgets (HomeView), Sheets, Segmented controls, Materials, Accessibility: https://developer.apple.com/design/human-interface-guidelines/ (read from the JSON at `developer.apple.com/tutorials/data/design/human-interface-guidelines/<page>.json`).
- Apple HomeView (Photos face): https://www.apple.com/in/apple-homeview/
- HA Spotify integration source: https://github.com/home-assistant/core/tree/dev/homeassistant/components/spotify (`media_player.py`, `browse_media.py`, `const.py`); docs: https://www.home-assistant.io/integrations/spotify/
- spotifyaio client (limits, no `get_queue`): https://github.com/joostlek/python-spotify
- Spotify Web API Feb 2026 Development Mode changes: https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide ; queue endpoint: https://developer.spotify.com/documentation/web-api/reference/get-queue
- HA `media_player` websocket handler (no admin requirement): https://github.com/home-assistant/core/blob/dev/homeassistant/components/media_player/__init__.py
