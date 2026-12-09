/*
 * Home panel frontend module v3 — Apple-grade wall panel (loaded via frontend.extra_module_url). Rules: ~/Projects/android-home-panel/DESIGN.md
 *
 *  custom:panel-hero-card      date + clock (rolling digits) on the wallpaper; long-press clock = Settings sheet
 *  v4.21: swipe down from the top edge = Settings (follows the finger, like Control Center); swipe again = One UI notification shade.
 *         The ⋯ button and its menu are gone (everything in it is in Settings).
 *  custom:panel-forecast-card  weather widget: now (location, temp, glyph, AQI slot) + Today and the next 2 days with a "now" dot; tap = Weather sheet (hourly, 10 days)
 *  v4.13: compact Now Playing on the main page; tap = full player sheet (player + library). v4.12: Now Playing pared back to Apple Music: trio + volume + plain glyphs (library, route, ⋯); Like / Shuffle / Repeat / Sleep Timer in the ⋯ pull-down.
 *  v4.23: Up Next rows are tappable (panel_spotify.play_from_queue).
 *  v4.11: Spotify — shuffle/repeat on the card, Like (Liked Songs), real Up Next + Add to Up Next (custom_components/panel_spotify), Sleep Timer (packages/sleep.yaml).
 *  v4.6: Now Playing — art-tinted card (artColor), seekable 4 px progress bar, shared slider anatomy (thin/medium/fat), Spotify sheet (playlists via browse_media),
 *        idle-face play/pause badge. See docs/research/media.md.
 *  v4.5: lights — whole-tile drag-to-dim, scene highlight hardened, light detail (White | Colour, kelvin slider, wheel), Music scene (album-art tint).
 *  v4.4: sheets size to their content (no `h:`), date + clock centred (Lock Screen), AQI slot reserved, now-dot on Today's range bar.
 *
 * v4 (Phase 5, HIG polish — docs/HIG-AUDIT.md): light appearance = light glass + dark ink via --card-* tokens,
 * weather consolidated into one widget, quiet route button, consistent filled icons, skeleton loading,
 * Reduce Transparency / Increase Contrast support.
 * v4.7: fixed layout — Now Playing never collapses (resting face: last track dimmed + "Resume on <device>"), fixed-size glass lamp tiles
 *       (translucent white fill with two inks, bulb colour on the icon only). The v4.1 mini player / tall tiles (Stage) are gone.
 * v4.1: clock weight 250, StandBy-style red night idle face,
 * "More" removed from Settings.
 *  custom:panel-media-card     Now Playing: artwork, progress, transport, volume + "Play On" route button
 *  custom:panel-lights-card    "Lights · N On" label + lamp tiles (tap = toggle, drag = brightness, hold = controls); scenes are in Settings (v4.22.3)
 *  custom:panel-ambient-card   invisible; idle "Flow" face, pixel shift
 *
 * Battery (Phase 4d): status glyph + % beside the date while on battery, Apple-style "Low Battery" alert at 20/10/5 %
 * (one per crossing, re-armed by connecting power; wakes the idle face), Dynamic Island-style charging pill on plug-in,
 * Low Power (on battery ≤ 20 %: shorter idle delay, still + dimmed idle face; backlight capped by packages/kiosk.yaml).
 *
 * One body-level sheet (form sheet over a dimmed page) with in-sheet navigation: lights › lamp, settings, play-on.
 * Night: the backlight is dimmed by packages/kiosk.yaml (Phase 4c); the idle face additionally softens at night.
 * Motion: springs defined by duration + bounce (WWDC23), compiled to CSS linear(); transitions only (interruptible);
 * only transform/opacity animate; cards update in place. prefers-reduced-motion → crossfades.
 */
const PANEL_VERSION = "4.26";

/* ---------- springs: duration + bounce -> CSS linear() (mass 1, k=(2π/d)², ζ=1-bounce) ---------- */
function spring(d, bounce) {
  const w0 = (2 * Math.PI) / d, z = 1 - bounce;
  const x = z < 1
    ? (t) => { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t)); }
    : (t) => 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  let T = 0.05;
  for (let t = 0; t <= d * 4; t += 0.002) if (Math.abs(1 - x(t)) > 0.002) T = t;
  const n = 40, pts = [];
  for (let i = 0; i < n; i++) pts.push(+x((T * i) / n).toFixed(4));
  pts.push(1);
  return [`linear(${pts.join(",")})`, `${Math.round(T * 1000)}ms`];
}
const SPRINGS = { smooth: [0.5, 0], snappy: [0.35, 0.15], sheet: [0.5, 0.12], bouncy: [0.55, 0.28] };

(() => {
  if (document.getElementById("panel-global-style")) return;
  const vars = Object.entries(SPRINGS).map(([k, [d, b]]) => { const [c, ms] = spring(d, b); return `--spring-${k}:${c};--dur-${k}:${ms};`; }).join("");
  const st = document.createElement("style");
  st.id = "panel-global-style";
  st.textContent = `
    /* v4.24.2: never Android's blue tap highlight or a long-press text selection (it painted a whole tile blue, like a mouse selection) */
    html, body { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    ::selection { background: transparent; }
    @font-face{font-family:"Inter";src:url("/local/panel/InterVariable.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}
    /* v4.6 tokens: on-state (the Home "white tile"), system green / blue, and the two round-button tiers (secondary 44, primary 56) */
    :root{ ${vars} --spring: var(--spring-smooth); --ease-out: cubic-bezier(.22,1,.36,1); --ease-in: cubic-bezier(.4,0,1,1);
      --on-bg: rgba(255,255,255,.96); --on-ink: #1d1d1f; --on-ink-2: rgba(29,29,31,.8); --on-glyph: #ffcc4d; --ok: #34c759; --accent: #0a84ff; --btn-s: 44px; --btn-l: 56px; }`;
  document.head.appendChild(st);
})();

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const haptic = () => { try { navigator.vibrate?.(8); } catch (_) {} };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const r0 = (n) => (n == null || isNaN(n) ? "–" : Math.round(n));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const navigate = (path) => { history.pushState(null, "", path); dispatchEvent(new CustomEvent("location-changed")); };

/* per-device preferences (convenience only; page works without storage) */
const Prefs = {
  d: { idle: 120, nightDim: true },
  get(k) { try { const v = JSON.parse(localStorage.getItem("panel.prefs") || "{}")[k]; return v ?? this.d[k]; } catch (_) { return this.d[k]; } },
  set(k, v) { try { const o = JSON.parse(localStorage.getItem("panel.prefs") || "{}"); o[k] = v; localStorage.setItem("panel.prefs", JSON.stringify(o)); } catch (_) { this.d[k] = v; } Ambient.kick(); Veil.update(); },
};

// Weather glyph tints are theme tokens (--wx-*): pale tints on dark glass, Apple system colours on light glass.
const WXC = { sun: "#fde047", partly: "#fde68a", moon: "#c7d2fe", cloud: "#e5e7eb", rain: "#7dd3fc", storm: "#fde047", snow: "#e0f2fe", alert: "#fca5a5" };
const wxc = (k) => `var(--wx-${k}, ${WXC[k]})`;
const WX = {
  "clear-night": ["mdi:weather-night", wxc("moon")], cloudy: ["mdi:weather-cloudy", wxc("cloud")],
  exceptional: ["mdi:alert-circle-outline", wxc("alert")], fog: ["mdi:weather-fog", wxc("cloud")],
  hail: ["mdi:weather-hail", wxc("snow")], lightning: ["mdi:weather-lightning", wxc("storm")],
  "lightning-rainy": ["mdi:weather-lightning-rainy", wxc("storm")], partlycloudy: ["mdi:weather-partly-cloudy", wxc("partly")],
  pouring: ["mdi:weather-pouring", wxc("rain")], rainy: ["mdi:weather-rainy", wxc("rain")], snowy: ["mdi:weather-snowy", wxc("snow")],
  "snowy-rainy": ["mdi:weather-snowy-rainy", wxc("snow")], sunny: ["mdi:weather-sunny", wxc("sun")],
  windy: ["mdi:weather-windy", wxc("cloud")], "windy-variant": ["mdi:weather-windy-variant", wxc("cloud")],
};
const COND = { "clear-night": "Clear", cloudy: "Cloudy", exceptional: "Alert", fog: "Fog", hail: "Hail", lightning: "Thunderstorms",
  "lightning-rainy": "Thunderstorms", partlycloudy: "Partly Cloudy", pouring: "Heavy Rain", rainy: "Rain", snowy: "Snow",
  "snowy-rainy": "Sleet", sunny: "Sunny", windy: "Windy", "windy-variant": "Windy" };
/* India National AQI (CPCB) categories: sensor.panel_aqi (packages/air.yaml) */
const AQI_CATS = [[50, "Good", "#34c759"], [100, "Satisfactory", "#a3d65c"], [200, "Moderate", "#ffd60a"], [300, "Poor", "#ff9f0a"], [400, "Very Poor", "#ff453a"], [500, "Severe", "#b0263a"]];
const aqiCat = (v) => { const i = AQI_CATS.findIndex((c) => v <= c[0]); return i < 0 ? 5 : i; };
const aqiOf = (hass, ent) => { const st = ent && hass.states[ent]; if (!st || st.state === "" || isNaN(+st.state)) return null; const v = Math.round(+st.state), i = aqiCat(v); return { v, i, name: AQI_CATS[i][1], col: AQI_CATS[i][2], a: st.attributes }; };
/* AQI as a reserved slot with three states (v4.4): value | loading (skeleton, first 15 s after page load) | unavailable.
   A value that flips to unavailable is held for 2 min (one failed poll must not flash), never for hours. Shared by the card and the sheet. */
const AQT = new Map();
function aqiState(hass, ent) {
  let t = AQT.get(ent); if (!t) AQT.set(ent, t = { t0: Date.now(), good: null, at: 0 });
  const q = aqiOf(hass, ent), now = Date.now();
  if (q) { t.good = q; t.at = now; return { mode: "value", q, wait: 0 }; }
  if (t.good && now - t.at < 120000) return { mode: "value", q: t.good, wait: t.at + 120000 - now };
  if (!t.good && now - t.t0 < 15000) return { mode: "loading", q: null, wait: t.t0 + 15000 - now };
  return { mode: "unavailable", q: null, wait: 0, station: t.good?.a.station };
}
/* "now" dot on Today's range bar (Apple Weather): white dot at the current temperature, dark ring carries the contrast */
const NOWDOT_CSS = `
  .nd { position:absolute; top:50%; left:0; width:14px; height:14px; margin:-7px 0 0 -7px; border-radius:50%; background:#fff; pointer-events:none;
        box-shadow: 0 0 0 2px var(--wx-dot-ring, rgba(0,0,0,.45)), 0 1px 4px rgba(0,0,0,.35); opacity:0; transition: opacity .35s var(--ease-out); }
  .nd.on { opacity:1; }`;
/* position of the dot as a % of the track: inside the day's fill, at (now - low) / (high - low), clamped */
const nowDot = (cur, l, t, lo, span) => {
  if (cur == null || isNaN(cur) || !(t > l)) return null;
  const fl = ((l - lo) / span) * 100, fw = Math.max(6, ((t - l) / span) * 100);
  return fl + fw * clamp((cur - l) / (t - l), 0, 1);
};
function placeDot(root, cur) { // root = element that holds the Today row's <b class="nd" data-l data-t data-lo data-span>
  const n = root.querySelector(".nd"); if (!n) return;
  const v = nowDot(cur, +n.dataset.l, +n.dataset.t, +n.dataset.lo, +n.dataset.span);
  if (v == null) { n.classList.remove("on"); return; }
  n.style.left = `${v}%`; if (!n.classList.contains("on")) requestAnimationFrame(() => n.classList.add("on"));
}
const wxIcon = (c, night) => (night && c === "partlycloudy" ? ["mdi:weather-night-partly-cloudy", wxc("moon")] : night && c === "sunny" ? WX["clear-night"] : WX[c] || WX.cloudy);
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const uvLabel = (u) => (u == null ? "" : u < 3 ? "Low" : u < 6 ? "Moderate" : u < 8 ? "High" : u < 11 ? "Very High" : "Extreme");
const dayName = (d, i) => (i === 0 && new Date(d).toDateString() === new Date().toDateString() ? "Today" : new Date(d).toLocaleDateString("en-GB", { weekday: "short" }));
const hourName = (d, i, h24) => (i === 0 ? "Now" : new Date(d).toLocaleTimeString("en-GB", { hour: "numeric", hour12: !h24 }).replace(" ", "").toLowerCase());

const FC = new Map();
function subscribeForecast(hass, entity, type, cb) {
  const key = `${entity}|${type}`;
  let e = FC.get(key);
  if (!e) {
    e = { data: null, listeners: new Set(), tries: 0 };
    FC.set(key, e);
    // Retries forever with backoff: on the tablet the kiosk loads while HA is still starting, and the
    // first subscribe can fail (weather entity not ready). Never give up silently.
    const go = () => {
      const conn = (Panel.hass || hass).connection;
      conn.subscribeMessage((m) => { e.tries = 0; e.data = m.forecast || []; e.listeners.forEach((l) => l(e.data)); },
        { type: "weather/subscribe_forecast", forecast_type: type, entity_id: entity })
        .catch((err) => { e.tries++; console.warn("panel: forecast", type, "retry", e.tries, err); setTimeout(go, Math.min(60000, 2000 * e.tries)); });
    };
    go();
  }
  e.listeners.add(cb);
  if (e.data) cb(e.data);
  return () => e.listeners.delete(cb);
}

/* kelvin -> css rgb (Tanner Helland approximation) */
function kelvinRgb(k) {
  const t = k / 100; let r, g, b;
  r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}
const COLOR_MODES = ["rgb", "rgbw", "rgbww", "hs", "xy"];
const lightRgb = (st) => {
  const a = st?.attributes || {};
  if (a.rgb_color && COLOR_MODES.includes(a.color_mode)) return a.rgb_color;
  if (a.color_temp_kelvin) return kelvinRgb(a.color_temp_kelvin).match(/\d+/g).map(Number);
  return [255, 204, 77];
};
const lightColor = (st) => `rgb(${lightRgb(st).join(",")})`;
const relLum = ([r, g, b]) => { const c = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b); };
const briPct = (st) => (st?.state === "on" ? Math.max(1, Math.round(((st.attributes.brightness ?? 255) / 255) * 100)) : 0);
const lightStatus = (st) => (!st || st.state === "unavailable" ? "No Response" : st.state === "on" ? `${briPct(st)}%` : "Off");
const rgbToHs = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); let h = 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, mx ? (d / mx) * 100 : 0]; };
const hsvCss = (h, s) => { const f = (n) => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1)))); }; return `rgb(${f(5)},${f(3)},${f(1)})`; };
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
/* brightness from a drag: the bottom of the range turns the light off (Control Center); WiZ bulbs cannot go below 10 % */
const BRI_OFF = 5, BRI_MIN = 10;
const setBri = (entity, v) => Panel.hass?.callService("light", v < BRI_OFF ? "turn_off" : "turn_on", v < BRI_OFF ? { entity_id: entity } : { entity_id: entity, brightness_pct: Math.max(BRI_MIN, v) });

/* ---------- scene highlight (v4.5): a scene is active when the lights match its targets (stateless: survives reloads and manual changes) ----------
   match: { light.x: [state, bri %, kelvin] } or { light.x: { state, bri, k, hs: [hue, sat] } }.  Tolerances are global; the most recently triggered
   matching script wins; match_entity (Music) is matched by the entity being "on". "All Off" has no match and never highlights. */
const SCENE_TOL = { bri: 4, k: 200, hue: 12, sat: 12 };
function sceneMatch(s, hass) {
  if (s.match_entity) return hass.states[s.match_entity]?.state === "on";
  if (!s.match) return false;
  return Object.entries(s.match).every(([e, m]) => {
    const o = Array.isArray(m) ? { state: m[0], bri: m[1], k: m[2] } : m, { bri, k, hs } = o;
    const state = o.state === true ? "on" : o.state === false ? "off" : o.state; // YAML 1.1 turns an unquoted on / off into true / false
    const st = hass.states[e]; if (!st || st.state === "unavailable" || st.state !== state) return false;
    if (state !== "on") return true;
    const a = st.attributes;
    if (bri != null && Math.abs(briPct(st) - bri) > SCENE_TOL.bri) return false;
    if (k != null && !(a.color_mode === "color_temp" && Math.abs(a.color_temp_kelvin - k) <= SCENE_TOL.k)) return false;
    if (hs && !(COLOR_MODES.includes(a.color_mode) && a.hs_color && hueDist(a.hs_color[0], hs[0]) <= SCENE_TOL.hue && Math.abs(a.hs_color[1] - hs[1]) <= SCENE_TOL.sat)) return false;
    return true;
  });
}
function activeScene(scenes, hass) { // index of the matching scene that was triggered last, or -1
  let best = -1, at = -1;
  scenes.forEach((s, i) => { if (!sceneMatch(s, hass)) return; const t = Date.parse(hass.states[s.entity]?.attributes.last_triggered || "") || 0; if (best < 0 || t > at) { best = i; at = t; } });
  return best;
}
const segHtml = (cls, labels) => `<div class="seg wide ${cls}" style="--n:${labels.length}"><div class="th"></div>${labels.map((l, i) => `<button data-i="${i}">${esc(l)}</button>`).join("")}</div>`;

/* press + long-press on any element; long-press passes the element rect */
function bindPress(el, { onTap, onLong, longMs = 450 }) {
  let timer = null, long = false, sx = 0, sy = 0, down = false;
  el.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    long = false; down = true; sx = e.clientX; sy = e.clientY; el.classList.add("down");
    if (onLong) timer = setTimeout(() => { long = true; down = false; el.classList.remove("down"); haptic(); onLong(el.getBoundingClientRect()); }, longMs);
  });
  const cancel = () => { clearTimeout(timer); down = false; el.classList.remove("down"); };
  el.addEventListener("pointermove", (e) => { if (down && Math.hypot(e.clientX - sx, e.clientY - sy) > 12) cancel(); });
  el.addEventListener("pointercancel", cancel); el.addEventListener("pointerleave", cancel);
  el.addEventListener("pointerup", () => { const was = down; cancel(); if (was && !long) onTap?.(el.getBoundingClientRect()); });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap?.(el.getBoundingClientRect()); } });
}

/* gesture-driven slider: relative drag, tap-to-position, rubber-band past the ends */
function bindSlider(el, { axis = "x", get, onInput, onCommit, throttle = 300, inset = 0, tap = true, onStart }) { // inset: px at both ends not used by the value (thumb radius); tap:false = drag only (a wiping hand must not seek)
  let start = null, v0 = 0, moved = false, last = 0, p = 0;
  const pos = (e) => (axis === "x" ? e.clientX : e.clientY);
  const abs = (e) => { const r = el.getBoundingClientRect(); return axis === "x" ? ((e.clientX - r.left - inset) / (r.width - 2 * inset)) * 100 : ((r.bottom - inset - e.clientY) / (r.height - 2 * inset)) * 100; };
  const rubber = (over) => {
    if (axis !== "y") return;
    el.style.transformOrigin = over > 0 ? "50% 100%" : "50% 0%";
    el.style.transform = over ? `scaleY(${1 + Math.min(0.07, Math.abs(over) / 500)})` : "";
  };
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); start = pos(e); v0 = get(); moved = false; el.classList.add("drag"); onStart?.(); });
  el.addEventListener("pointermove", (e) => {
    if (start == null) return;
    const r = el.getBoundingClientRect(), size = (axis === "x" ? r.width : r.height) - 2 * inset;
    let d = ((pos(e) - start) / size) * 100; if (axis === "y") d = -d;
    if (Math.abs(pos(e) - start) > 5) moved = true;
    if (!moved) return;
    const raw = v0 + d; p = Math.round(clamp(raw, 0, 100));
    rubber(raw > 100 ? raw - 100 : raw < 0 ? raw : 0);
    onInput(p);
    if (Date.now() - last > throttle) { last = Date.now(); onCommit(p, false); }
  });
  const end = (e) => {
    if (start == null) return;
    start = null; el.classList.remove("drag"); rubber(0);
    if (!moved) { if (!tap) { onCommit(null, true); return; } p = Math.round(clamp(abs(e), 0, 100)); onInput(p); }
    onCommit(p, true);
  };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
}

/* whole-tile gesture (v4.5): tap = onTap, hold 450 ms = onLong, drag along the tile's long side = value 0..100 (Control Center style).
   Slop 10 px decides tap vs drag vs hold; the drag baseline is taken when the slop is crossed (no jump); a mostly perpendicular move cancels
   (lets the sheet scroll); once dragging or held, the other gestures can't fire. Axis: vertical for tall tiles (fill rises from the bottom),
   unless axis "x" / "y" is given (v4.25.8: the Bedroom lamp tiles drag sideways, along their horizontal level bar). */
function bindTile(el, { onTap, onLong, get, onInput, onCommit, onCancel, disabled, throttle = 350, longMs = 450, slop = 10, axis }) {
  let st = "idle", id = null, x0 = 0, y0 = 0, p0 = 0, v0 = 0, v = 0, size = 1, tall = false, timer = null, last = 0;
  const reset = () => { clearTimeout(timer); st = "idle"; id = null; el.classList.remove("down", "drag"); };
  el.addEventListener("pointerdown", (e) => {
    if (st === "held") reset(); // a hold opened a sheet over the tile: its pointerup never arrived
    if (e.button > 0 || !e.isPrimary || st !== "idle" || disabled?.()) return;
    st = "pending"; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; tall = axis ? axis === "y" : el.clientHeight > el.clientWidth * 1.15; el.classList.add("down");
    timer = setTimeout(() => { if (st !== "pending") return; st = "held"; el.classList.remove("down"); haptic(); onLong?.(el.getBoundingClientRect()); }, longMs);
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (st === "pending") {
      if (Math.hypot(dx, dy) < slop) return;
      if (tall ? Math.abs(dy) <= Math.abs(dx) : Math.abs(dx) <= Math.abs(dy)) { reset(); return; }
      clearTimeout(timer); st = "drag"; try { el.setPointerCapture(id); } catch (_) {}
      v0 = v = get(); p0 = tall ? e.clientY : e.clientX; size = tall ? el.clientHeight : el.clientWidth;
      el.classList.remove("down"); el.classList.add("drag"); haptic();
    }
    if (st !== "drag") return;
    const nv = Math.round(clamp(v0 + ((tall ? p0 - e.clientY : e.clientX - p0) / size) * 100, 0, 100));
    if ((nv < BRI_OFF) !== (v < BRI_OFF)) haptic();
    v = nv; onInput(v);
    if (Date.now() - last > throttle) { last = Date.now(); onCommit(v, false); }
  });
  el.addEventListener("pointerup", (e) => { if (e.pointerId !== id) return; const was = st; reset(); if (was === "pending") onTap?.(el.getBoundingClientRect()); else if (was === "drag") onCommit(v, true); });
  el.addEventListener("pointercancel", (e) => { if (e.pointerId !== id) return; const was = st; reset(); if (was === "drag") onCancel?.(); });
  el.addEventListener("pointerleave", (e) => { if (e.pointerId === id && st === "pending" && e.pointerType === "mouse") reset(); });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap?.(el.getBoundingClientRect()); }
    const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
    if (d && get) { e.preventDefault(); const nv = clamp(get() + d, 0, 100); onInput(nv); onCommit(nv, true); }
  });
}

/* ---------- shared CSS ---------- */
/* Regular Liquid Glass for the widget-like cards (HIG Materials: regular variant for text-heavy components).
   Text on it uses the --card-* tokens: white on dark glass, near-black on light glass (Panel Light), so both
   appearances meet 4.5:1. Rim light = 1px inner border, brighter on the top edge, plus a faint diagonal sheen. */
const GLASS = `
  .glass { position:relative; border-radius: var(--panel-radius, 26px); overflow:hidden; isolation:isolate; box-sizing:border-box;
    color: var(--card-fg, #fff); --muted: var(--card-fg-2, rgba(255,255,255,.66));
    background: var(--glass-bg, rgba(255,255,255,.14));
    backdrop-filter: blur(30px) saturate(170%); -webkit-backdrop-filter: blur(30px) saturate(170%);
    box-shadow: inset 0 0 0 1px var(--glass-border, rgba(255,255,255,.14)), inset 0 1px 0 var(--glass-hi, rgba(255,255,255,.3)),
                0 10px 30px var(--glass-shadow, rgba(0,0,0,.18)); }
  .glass::before { content:""; position:absolute; inset:0; border-radius:inherit; pointer-events:none; z-index:-1;
    background: linear-gradient(150deg, var(--glass-sheen, rgba(255,255,255,.12)) 0%, rgba(255,255,255,0) 34%, rgba(255,255,255,0) 74%, rgba(255,255,255,.05) 100%); }
  .glass .muted { color: var(--muted); }
  /* Reduce transparency / Increase contrast (HIG Accessibility, Materials): opaque surface, stronger secondary text */
  @media (prefers-reduced-transparency: reduce) { .glass { background: var(--glass-solid, #24243a); backdrop-filter:none; -webkit-backdrop-filter:none; } }
  @media (prefers-contrast: more) { .glass { --muted: var(--card-fg, #fff); box-shadow: inset 0 0 0 1.5px var(--card-fg-3, rgba(255,255,255,.4)); } }
`;
/* v4.20.11 focus ring: only for real keyboard navigation. A tap leaves focus on the button / weather card, and the WebView's
   default ring (white outline) stayed there until the next tap elsewhere. Rings are off by default; a Tab / arrow key turns them on
   (a custom property on <html>, inherited through every shadow root), any pointer press turns them off again. */
{
  const ring = (on) => document.documentElement.style.setProperty("--panel-focus-ring", on ? "2px solid rgba(255,255,255,.85)" : "none");
  ring(false);
  addEventListener("keydown", (e) => { if (/^(Tab|Arrow)/.test(e.key)) ring(true); }, { capture: true, passive: true });
  addEventListener("pointerdown", () => ring(false), { capture: true, passive: true });
}
const BASE = `
  :host, * { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; } /* v4.24.2: in every shadow root too */
  ::selection { background: transparent; }
  :focus { outline: var(--panel-focus-ring, none); outline-offset: 2px; }
  button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; text-align: inherit; }
  .press { transition: transform var(--dur-snappy) var(--spring-snappy), background-color .35s var(--ease-out), color .35s var(--ease-out), opacity .35s var(--ease-out); }
  .press:active, .press.down { transform: scale(.96); transition-duration: .12s, .35s, .35s, .35s; transition-timing-function: var(--ease-out); }
  .cap { font-size: 13px; font-weight: 600; letter-spacing: .6px; text-transform: uppercase; }
`;
/* ---------- shared slider anatomy (v4.6) ----------
   One capsule slider for every drag control: rounded track (--sl-track), fill from the left (--sl-fill), no thumb, >= 44 px hit area, grows while pressed.
   Tiers: .thin (4 -> 12 px: progress, volume), .med (34 -> 40 px: settings brightness), .fat (the lamp detail pill: 176 px wide, rubber band).
   The track's height (not a scale) animates, so the end caps stay round; its wrapper has a fixed height, so nothing around it moves.
   Contexts set the two colour tokens: cards use --card-fill / --card-strong, sheets --sh-fill / --sh-fg, the pill the lamp colour. */
const SLIDER_CSS = `
  .sld { position:relative; display:flex; align-items:center; min-height: 44px; touch-action:none; cursor:pointer; user-select:none; -webkit-user-select:none; --sl-h: 4px; --sl-h-drag: 12px; }
  .sld .tr { position:relative; width:100%; height: var(--sl-h); border-radius: 999px; background: var(--sl-track); overflow:hidden; transition: height var(--dur-snappy) var(--spring-snappy); }
  .sld.drag .tr { height: var(--sl-h-drag); }
  .sld .fl { position:absolute; inset:0; background: var(--sl-fill); transform-origin: 0 50%; transform: scaleX(0);
             transition: transform var(--dur-smooth) var(--spring-smooth), opacity .3s var(--ease-out), background-color .4s var(--ease-out); }
  .sld.drag .fl { transition: opacity .3s var(--ease-out), background-color .4s var(--ease-out); }
  .sld.med { --sl-h: 34px; --sl-h-drag: 40px; }
  .sld.med .fl { opacity: .92; }
  .sld.fat { display:block; min-height:0; border-radius: 46px; overflow:hidden; background: var(--sl-track); transition: transform var(--dur-bouncy) var(--spring-bouncy); }
  .sld.fat.drag { transition: none; }
  .sld.fat .fl { transform-origin: 50% 100%; transform: scaleY(0); }
  .sld.off { opacity: .35; pointer-events:none; }
  @media (prefers-reduced-motion: reduce) { .sld .tr { transition: none; } }
`;
const HOST = `
  :host { display:block; height:100%; font-family: var(--panel-font, Inter, system-ui, sans-serif); color: var(--panel-fg, #fff);
    font-feature-settings: "tnum" 1, "cv11" 1, "ss01" 1; -webkit-font-smoothing: antialiased;
    translate: var(--pxs-x, 0px) var(--pxs-y, 0px); transition: translate 3s var(--ease-out);
    animation: panel-in var(--dur-smooth) var(--spring-smooth) var(--panel-delay, 0ms) both; }
  @keyframes panel-in { from { opacity:0; transform: scale(.97); } to { opacity:1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { :host { animation: panel-fade .4s ease both; transition: none; } @keyframes panel-fade { from { opacity:0 } } }
  .muted { color: var(--panel-fg-2, rgba(255,255,255,.72)); }
  ${BASE}
`;

/* lamp tile (Home-app accessory tile), shared by the main page and the Lights sheet.
   v4.5: the whole tile is the brightness slider (Control Center idiom): the .fill layer rises with the finger, tap = toggle, hold = controls,
   dragging to the bottom turns the light off.
   v4.7: glass tile; the fill is translucent white (--lamp-fill) with dark ink clipped to it, light ink elsewhere; the bulb colour is on the icon only. */
const TILE_CSS = `
  .lamp { position:relative; display:flex; align-items:center; gap: 14px; box-sizing:border-box; padding: 0 16px; min-height: 88px; width:100%;
          border-radius: 24px; overflow:hidden; user-select:none; -webkit-user-select:none; touch-action: none; cursor:pointer; }
  .lamp.flat { background: var(--sh-fill, rgba(255,255,255,.1)); color: var(--sh-fg); touch-action: pan-y; }
  /* v4.7: the tile stays glass when on (Control Center's brightness module): a faint wash of the bulb's colour, the colour itself only on the icon */
  .lamp.on { background-image: linear-gradient(var(--wash, transparent), var(--wash, transparent)); }
  .lamp.na { opacity: .5; }
  .lamp > :not(.fill) { position:relative; z-index:1; }
  /* the fill is translucent white, clipped to the brightness; it carries a copy of the content in dark ink (.ink), so the text is dark exactly where
     the fill sits behind it and light elsewhere (each ink on its own backdrop) */
  .lamp .fill { position:absolute; inset:0; z-index:2; pointer-events:none; background: var(--lamp-fill, rgba(255,255,255,.72)); opacity:0;
                color: var(--on-ink); clip-path: inset(0 100% 0 0); flex-direction:inherit; align-items:inherit; justify-content:inherit; gap:inherit; padding:inherit;
                transition: clip-path var(--dur-smooth) var(--spring-smooth), opacity .3s var(--ease-out); }
  .lamp .ink { position:absolute; inset:0; display:flex; box-sizing:border-box; flex-direction:inherit; align-items:inherit; justify-content:inherit; gap:inherit; padding:inherit; }
  .lamp.on .fill { opacity:1; }
  .lamp.press.drag { transform: scale(1.02); box-shadow: 0 14px 34px rgba(0,0,0,.28); transition-duration: var(--dur-snappy), .35s, .35s, .35s; transition-timing-function: var(--spring-snappy), var(--ease-out), var(--ease-out), var(--ease-out); }
  .lamp.drag .fill { transition: opacity .3s var(--ease-out); }
  @media (prefers-reduced-motion: reduce) { .lamp.press.drag { transform: none; } }
  .lamp .ic { width: 52px; height: 52px; flex-shrink:0; border-radius: 26px; display:flex; align-items:center; justify-content:center;
              background: var(--card-fill-2, rgba(255,255,255,.16)); transition: background-color .4s var(--ease-out), color .4s var(--ease-out), box-shadow .4s var(--ease-out); }
  .lamp.flat:not(.on) .ic { background: var(--sh-fill-2, rgba(255,255,255,.14)); }
  .lamp .ic ha-icon { --mdc-icon-size: 28px; }
  .lamp.on .ic { background: var(--lc, var(--on-glyph)); color: var(--on-ink); box-shadow: 0 0 10px color-mix(in srgb, var(--lc, transparent) 30%, transparent); } /* the bulb's real colour (WiZ kelvin / rgb); v4.24.1: a faint halo (was a 24 px full-colour glow, owner: too much shine) */
  .lamp .tx { min-width:0; flex:1; }
  .lamp .nm { font-size: 17px; font-weight: 600; letter-spacing: -.2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .lamp .st { font-size: 15px; font-weight: 500; color: var(--muted, rgba(255,255,255,.66)); margin-top: 2px; }
  .lamp.flat .st { color: var(--sh-fg-2); }
  .lamp .fill .st, .lamp.flat .fill .st { color: var(--on-ink-2); }
  .lamp .more { width: 44px; height: 44px; margin-right: -8px; border-radius: 22px; display:flex; align-items:center; justify-content:center; opacity:.55; }
  .lamp .more ha-icon { --mdc-icon-size: 22px; }
  /* v4.24 small square tile (Home's small accessory tile): icon top-left, name + status at the bottom; four in the Bedroom row */
  .lamp.sq { flex-direction:column; align-items:flex-start; justify-content:space-between; gap:0; padding: 12px 12px 11px; }
  .lamp.sq .ic { width: 40px; height: 40px; border-radius: 20px; }
  .lamp.sq .ic ha-icon { --mdc-icon-size: 22px; }
  .lamp.sq .tx { flex:none; width:100%; }
  .lamp.sq .nm { font-size: 16px; }
  .lamp.sq .st { font-size: 14px; margin-top: 1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .lamp.ir .tm { position:absolute; top: 22px; right: 12px; display:none; align-items:center; gap: 3px; font-size: 13px; font-weight: 600; color: var(--muted); }
  .lamp.ir .tm ha-icon { --mdc-icon-size: 15px; }
  .lamp.ir .tm.on { display:flex; }
`;
function lampTile({ entity, name, icon, icon_rotate }, { flat = false, more = false, sq = false, onOpen } = {}) {
  const el = document.createElement("div");
  el.className = `lamp press${flat ? " flat" : " glass"}${sq ? " sq" : ""}`;
  el.setAttribute("role", "button"); el.tabIndex = 0;
  const body = (ink) => `<div class="ic"><ha-icon icon="${esc(icon || "mdi:lightbulb")}"${icon_rotate ? ` style="rotate:${+icon_rotate}deg"` : ""}></ha-icon></div>
    <div class="tx"><div class="nm">${esc(name || entity)}</div><div class="st"></div></div>
    ${!more ? "" : ink ? '<span class="more"><ha-icon icon="mdi:chevron-right"></ha-icon></span>' : '<button class="more" aria-label="Controls"><ha-icon icon="mdi:chevron-right"></ha-icon></button>'}`;
  el.innerHTML = `<div class="fill"><div class="ink" aria-hidden="true">${body(true)}</div></div>${body(false)}`;
  const fill = el.querySelector(".fill"), stEls = [...el.querySelectorAll(".st")], stEl = stEls[1];
  const setSt = (t) => stEls.forEach((s) => { if (s.textContent !== t) s.textContent = t; });
  let pendingUntil = 0, block = 0, dragging = false, shown = 0;
  const unavailable = () => { const s = Panel.hass?.states[entity]; return !s || s.state === "unavailable"; };
  const tint = (st) => { const c = lightRgb(st); el.style.setProperty("--lc", `rgb(${c.join(",")})`); el.style.setProperty("--wash", `rgba(${c.join(",")},.15)`); };
  // fill follows the tile's long side: rises from the bottom on tall tiles, from the left on wide ones
  const paint = (v) => {
    shown = v; const tall = el.clientHeight > el.clientWidth * 1.15;
    fill.style.clipPath = tall ? `inset(${100 - v}% 0 0 0)` : `inset(0 ${100 - v}% 0 0)`;
  };
  const stopMusic = () => { if (MusicSync.cfg?.lamp === entity) MusicSync.stop(); };
  bindTile(el, {
    disabled: unavailable,
    onTap: () => { haptic(); stopMusic(); el.classList.toggle("on"); pendingUntil = Date.now() + 2500; Panel.hass?.callService("light", "toggle", { entity_id: entity }); },
    onLong: (rect) => onOpen?.(rect),
    get: () => shown,
    onInput: (v) => {
      dragging = true; const on = v >= BRI_OFF; el.classList.toggle("on", on); paint(v); setSt(on ? `${v}%` : "Off");
      if (on && el.style.getPropertyValue("--lc") === "transparent") tint(Panel.hass?.states[entity]);
    },
    onCommit: (v, final) => {
      if (final) { dragging = false; block = Date.now() + 2500; pendingUntil = Date.now() + 2500; haptic(); if (v < BRI_OFF) stopMusic(); setBri(entity, v); }
      else if (v >= BRI_OFF) setBri(entity, v);
    },
    onCancel: () => { dragging = false; el.update(Panel.hass); },
  });
  const mb = el.querySelector(".more");
  if (mb) {
    mb.addEventListener("pointerdown", (e) => e.stopPropagation());
    mb.addEventListener("pointerup", (e) => e.stopPropagation());
    mb.addEventListener("click", (e) => { e.stopPropagation(); haptic(); onOpen?.(el.getBoundingClientRect()); });
  }
  el.update = (hass) => {
    const st = hass.states[entity];
    const on = st?.state === "on";
    if (dragging) return;
    if (Date.now() > pendingUntil || on === el.classList.contains("on")) { pendingUntil = 0; el.classList.toggle("on", on); }
    el.classList.toggle("na", !st || st.state === "unavailable");
    el.setAttribute("aria-pressed", String(el.classList.contains("on")));
    if (on) tint(st); else { el.style.setProperty("--lc", "transparent"); el.style.setProperty("--wash", "transparent"); }
    const t = lightStatus(st) + (on && MusicSync.active(hass, entity) ? " · Music" : "");
    if (stEl.textContent !== t) setSt(t);
    el.setAttribute("aria-label", `${name || entity}, ${t}`);
    if (Date.now() > block) paint(on ? Math.round(((st.attributes.brightness ?? 255) / 255) * 100) : 0);
  };
  return el;
}

/* ---------- IR blaster (v4.24, redesigned v4.25): bedroom Samsung AC + Atomberg fan, sent by the ESP32 in esphome/ir-blaster.yaml ----------
   IR is one-way: the board tracks the state (and its receiver follows the real remotes), so what the panel shows is the board's assumed state.
   v4.25 tiles: lamps and fan = tap on/off, hold = sheet, drag sideways = brightness / speed 1-5 (fan since v4.26); AC = tap opens the sheet. "Sending…" while a command is in flight. */
const AC_MODES = [["cool", "Cool"], ["dry", "Dry"], ["fan_only", "Fan"], ["heat_cool", "Auto"]]; // the remote's Heat is not in the design: shown unselected if the remote sets it
const AC_FAN = [["auto", "Auto"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]];
const AC_SWING = [["off", "Off"], ["vertical", "Up and Down"], ["horizontal", "Side to Side"], ["both", "Both"]];
const AC_OPT = ["Normal", "Comfort", "Single User"]; // select.ir_blaster_ac_option: Cool-only presets; picking one also switches the AC to Cool
const AC_TINT = { cool: "#64d2ff", dry: "#63e6be", fan_only: "#d1d1d6", heat_cool: "#b4a7ff", heat: "#ff9f0a" };
const AC_ICON = { cool: "mdi:snowflake", dry: "mdi:water-percent", fan_only: "mdi:fan", heat_cool: "mdi:thermostat-auto", heat: "mdi:fire", off: "mdi:air-conditioner" };
const AC_VERB = { cool: "Cooling to", dry: "Drying at", heat_cool: "Auto at", heat: "Heating to" };
const AC_T = [16, 30];
const FAN_TINT = "#ffd23f";
const timerLabel = (o) => (o === "Off" ? "Never" : o || "");
const IR = {
  inflight: {}, until: {}, tiles: new Set(), _t: null, pt: {},
  pending(dev) { return (this.inflight[dev] || 0) > 0 || (this.until[dev] || 0) > Date.now(); },
  kick() {
    clearTimeout(this._t);
    if (Panel.hass) { this.tiles.forEach((t) => t.update(Panel.hass)); Sheet.sync(); }
    const next = Math.min(...Object.values(this.until).filter((u) => u > Date.now()));
    if (isFinite(next)) this._t = setTimeout(() => this.kick(), next - Date.now() + 30);
  },
  mark(dev, ms) { this.until[dev] = Math.max(this.until[dev] || 0, Date.now() + ms); this.kick(); },
  // one service call; the device shows "Sending…" until the board has answered (at least 700 ms, at most 6 s)
  call(dev, d, s, data) {
    this.inflight[dev] = (this.inflight[dev] || 0) + 1; this.kick();
    const done = () => { this.inflight[dev] = Math.max(0, (this.inflight[dev] || 1) - 1); this.until[dev] = Date.now() + 700; this.kick(); };
    const p = Promise.resolve(Panel.hass?.callService(d, s, data, undefined, false));
    return Promise.race([p, new Promise((r) => setTimeout(r, 6000))]).catch((e) => console.warn("panel: ir", d, s, e)).finally(done);
  },
  // HA's climate.turn_on would pick the first non-off mode (Auto): turn on in the mode last seen instead
  lastMode(m) { try { if (m) localStorage.setItem("panel.acMode", m); return localStorage.getItem("panel.acMode") || "cool"; } catch (_) { return m || "cool"; } },
  bad: (st) => !st || st.state === "unavailable" || st.state === "unknown",
  isOn(cfg, st) { return !IR.bad(st) && (cfg.type === "ac" ? st.state !== "off" : st.state === "on"); },
  speed: (st) => Math.round((st?.attributes.percentage || 0) / 20),
  left(hass, ent) { const s = ent && hass.states[ent]?.state; return s && !/^(Off|unknown|unavailable)$/.test(s) ? s : ""; }, // "1 h 20 min" / "45 min"
  short(t) { const h = /(\d+) h/.exec(t), m = /(\d+) min/.exec(t); return t ? [h && `${h[1]}h`, m && `${m[1]}m`].filter(Boolean).join(" ") : ""; }, // "1h 20m"
  fanMode(cfg, hass) { const m = cfg.mode && hass.states[cfg.mode]?.state; return m === "Boost" || m === "Sleep" ? m : ""; },
  power(cfg, on) {
    if (cfg.type === "ac") return IR.call(cfg.entity, "climate", "set_hvac_mode", { entity_id: cfg.entity, hvac_mode: on ? IR.lastMode() : "off" });
    return IR.call(cfg.entity, "fan", on ? "turn_on" : "turn_off", { entity_id: cfg.entity });
  },
  // taps in a row (a double tap, a nervous finger) send one command: only the last wish is sent, and only if it differs from what the board believes
  setPower(cfg, on) {
    clearTimeout(this.pt[cfg.entity]); this.mark(cfg.entity, 700);
    this.pt[cfg.entity] = setTimeout(() => { if (IR.isOn(cfg, Panel.hass?.states[cfg.entity]) !== on) IR.power(cfg, on); }, 350);
  },
  retry(entity) { Panel.hass?.callService("homeassistant", "update_entity", { entity_id: entity }, undefined, false)?.catch?.(() => {}); },
};
/* Bedroom: what is on (the header's count; Settings' All Devices Off uses irOn). v4.25.1: the Night / All Off buttons are gone. */
const Bed = {
  cfg: null,
  lightsOn(hass) { return (this.cfg?.lights || []).filter((l) => hass.states[l.entity]?.state === "on").map((l) => l.entity); },
  irOn(hass) { return (this.cfg?.climate || []).filter((c) => IR.isOn(c, hass.states[c.entity])); },
  count(hass) { return this.lightsOn(hass).length + this.irOn(hass).length; },
};
function bedTile(cfg, { onOpen } = {}) {
  const kind = cfg.type || "light", ac = kind === "ac", fan = kind === "fan", ent = cfg.entity;
  const el = document.createElement("div");
  el.className = `bt press glass ${kind}`; el.setAttribute("role", "button"); el.tabIndex = 0;
  const icon = ac ? "mdi:air-conditioner" : fan ? cfg.icon || "mdi:ceiling-fan" : cfg.icon || "mdi:lightbulb";
  el.innerHTML = `<div class="tt"><span class="ic"><ha-icon icon="${esc(icon)}"${cfg.icon_rotate ? ` style="rotate:${+cfg.icon_rotate}deg"` : ""}></ha-icon></span>${ac ? '<ha-icon class="chev" icon="mdi:chevron-right"></ha-icon>' : ""}</div>
    <div class="tx"><div class="nm">${esc(cfg.name || ent)}</div><div class="st"></div>
    ${ac ? '<div class="tm"><ha-icon icon="mdi:timer-outline"></ha-icon><span></span></div>' : `<div class="bar">${fan ? "<i></i>".repeat(5) : "<i></i><i></i>"}</div>`}</div>`;
  const ic = el.querySelector(".ic ha-icon"), stEl = el.querySelector(".st"), bar = [...el.querySelectorAll(".bar i")], tm = el.querySelector(".tm");
  let pendingUntil = 0, block = 0, dragging = false, shown = 0, want = null, lt = null;
  let fanSp = 0, dragSp = 0, wantSp = 0, wantUntil = 0; // v4.26 fan drag: the speed shown, the one under the finger, the one sent and until when to trust it over HA
  const st0 = () => Panel.hass?.states[ent];
  const bad = () => (kind === "light" ? !st0() || st0().state === "unavailable" : IR.bad(st0()));
  const setBar = (v) => { shown = v; const w = Math.max(v, 3); bar[0].style.flex = `${w} 0 0`; bar[1].style.flex = `${100 - w} 0 0`; };
  const stopMusic = () => { if (MusicSync.cfg?.lamp === ent) MusicSync.stop(); };
  const lightWish = (on) => { // debounced: taps in a row send one command
    want = on; el.classList.toggle("on", on); pendingUntil = Date.now() + 2500; clearTimeout(lt);
    lt = setTimeout(() => { const cur = Panel.hass?.states[ent]?.state === "on"; if (cur !== want) { if (!want) stopMusic(); Panel.hass?.callService("light", want ? "turn_on" : "turn_off", { entity_id: ent }); } }, 300);
  };
  const open = (r) => { if (Sheet.isOpen || Date.now() - (Sheet._openAt || 0) < 700) return; onOpen?.(r); };
  const tap = (r) => {
    if (bad()) { haptic(); IR.retry(ent); return; } // "Not responding": a tap asks again
    haptic();
    if (ac) { open(r); return; }
    const on = !el.classList.contains("on");
    if (fan) { el.classList.toggle("on", on); pendingUntil = Date.now() + 3000; IR.setPower(cfg, on); }
    else lightWish(on);
  };
  if (kind === "light") {
    bindTile(el, {
      onTap: tap, onLong: (r) => { if (!bad()) open(r); }, axis: "x",
      get: () => shown,
      onInput: (v) => { dragging = true; const on = v >= BRI_OFF; el.classList.toggle("on", on); setBar(v); stEl.textContent = on ? `${v}%` : "Off"; },
      onCommit: (v, final) => { if (final) { dragging = false; block = Date.now() + 2500; pendingUntil = Date.now() + 2500; haptic(); if (v < BRI_OFF) stopMusic(); setBri(ent, v); } else if (v >= BRI_OFF) setBri(ent, v); },
      onCancel: () => { dragging = false; el.update(Panel.hass); },
    });
  } else if (fan) {
    /* v4.26: the fan tile drags sideways like the lamps, over its five pips: 1 to 5 (a tap still turns it off). One IR command on release, only if the speed changed. */
    const pips = (n) => bar.forEach((b, i) => b.classList.toggle("f", i < n));
    bindTile(el, {
      onTap: tap, onLong: (r) => { if (!bad()) open(r); }, axis: "x",
      get: () => (el.classList.contains("on") ? Math.max(fanSp, 1) : 0) * 20,
      onInput: (v) => {
        if (bad()) return; // "Not responding": only a tap (= ask again) does something
        const n = clamp(Math.round(v / 20), 1, 5); dragging = true;
        if (n !== dragSp && dragSp) haptic();
        dragSp = n; el.classList.add("on"); el.classList.remove("bar0", "sending"); pips(n); stEl.textContent = `Speed ${n} of 5`;
      },
      onCommit: (v, final) => {
        if (!final || !dragSp) { if (final) dragging = false; return; } // IR is one-way and every frame is a beep: send only the speed the finger let go on
        const n = dragSp, hass = Panel.hass, st = st0(); dragging = false; dragSp = 0; haptic();
        if (IR.isOn(cfg, st) && IR.speed(st) === n && !IR.fanMode(cfg, hass)) { el.update(hass); return; }
        wantSp = n; wantUntil = pendingUntil = Date.now() + 4000;
        IR.call(ent, "fan", "set_percentage", { entity_id: ent, percentage: n * 20 })
          .then(() => cfg.mode && Panel.hass?.callService("input_select", "select_option", { entity_id: cfg.mode, option: "None" }, undefined, false)?.catch?.(() => {}));
      },
      onCancel: () => { dragging = false; dragSp = 0; el.update(Panel.hass); },
    });
  } else bindPress(el, { onTap: tap });
  el.update = (hass) => {
    const st = hass.states[ent], isBad = bad();
    if (dragging) return;
    const on = kind === "light" ? st?.state === "on" : IR.isOn(cfg, st);
    if (ac && on) IR.lastMode(st.state);
    if (Date.now() > pendingUntil || on === el.classList.contains("on")) { pendingUntil = 0; el.classList.toggle("on", on); }
    const shownOn = el.classList.contains("on") && !isBad;
    const sending = !kind.startsWith("light") && IR.pending(ent);
    el.classList.toggle("na", isBad); el.classList.toggle("sending", sending && !isBad);
    let tint = "", t, lvl = 0, left = "";
    if (isBad) t = "Not responding";
    else if (sending) t = "Sending…";
    else if (kind === "light") { t = shownOn ? lightStatus(st) : "Off"; lvl = shownOn ? briPct(st) : 0; if (on) tint = lightColor(st); }
    else if (fan) {
      const want = Date.now() < wantUntil && !(on && IR.speed(st) === wantSp); if (!want) wantUntil = 0;
      const m = want ? "" : IR.fanMode(cfg, hass), sp = want ? wantSp : IR.speed(st);
      t = !shownOn ? "Off" : m || (sp ? `Speed ${sp} of 5` : "On"); lvl = fanSp = shownOn ? sp : 0; tint = FAN_TINT;
      el.classList.toggle("keep", want);
    }
    else {
      tint = AC_TINT[st?.state] || "";
      if (!shownOn) t = "Off";
      else { const m = st.state, T = st.attributes.temperature; t = m === "fan_only" ? "Fan only" : T == null ? (AC_MODES.find((x) => x[0] === m)?.[1] || m) : `${m === "cool" ? "Cool to" : m === "dry" ? "Dry at" : m === "heat" ? "Heat to" : "Auto at"} ${Math.round(T)}°`; }
      left = on ? IR.short(IR.left(hass, cfg.left)) : "";
    }
    if (!(Date.now() < block)) { if (stEl.textContent !== t) stEl.textContent = t; if (kind === "light") setBar(lvl); }
    if (fan) bar.forEach((b, i) => b.classList.toggle("f", i < lvl));
    el.classList.toggle("bar0", !shownOn);
    el.style.setProperty("--ic", isBad ? "rgba(255,159,10,.22)" : shownOn && tint ? tint : "transparent");
    el.style.setProperty("--ic-ink", isBad ? "#ffb340" : "");
    const icn = isBad ? "mdi:alert-circle-outline" : ac ? AC_ICON[on ? st.state : "off"] || AC_ICON.off : icon;
    if (ic.getAttribute("icon") !== icn) ic.setAttribute("icon", icn);
    if (tm) { tm.classList.toggle("on", !!left && !isBad); if (tm.lastChild.textContent !== `Off in ${left}`) tm.lastChild.textContent = `Off in ${left}`; }
    el.setAttribute("aria-pressed", String(shownOn));
    el.setAttribute("aria-label", `${cfg.name || ent}, ${t}${left ? `, off in ${left}` : ""}${ac ? ". Open controls" : ""}`);
  };
  if (kind !== "light") IR.tiles.add(el);
  return el;
}

/* ---------- global hass + night veil + pixel shift ---------- */
const Panel = {
  hass: null,
  setHass(hs) { if (hs === this.hass) return; this.hass = hs; Sheet.sync(); Battery.sync(hs); },
};
const Veil = { // burn-in pixel shift + night window (backlight itself is dimmed by packages/kiosk.yaml)
  on: false,
  ensure() { if (this.on) return; this.on = true; setInterval(() => this.shift(), 180e3); },
  night() { const H = new Date().getHours(), c = Ambient.cfg || {}; return H >= (c.dim_from ?? 23) || H < (c.dim_until ?? 6); },
  update() { if (Ambient.shown) Ambient.paint(); },
  shift() { // discrete ±3 px shift every 3 min; no continuous animation under the glass
    const r = () => `${Math.round(Math.random() * 6 - 3)}px`;
    document.documentElement.style.setProperty("--pxs-x", r()); document.documentElement.style.setProperty("--pxs-y", r());
  },
};

/* ---------- Music scene (v4.5): tint the Lamp to the album art ----------
   The mode is input_boolean.panel_music_sync (packages/music.yaml: the Music script snapshots the Lamp, an automation stops the mode when the music
   stops and restores it). Only the kiosk's non-admin session drives the lamp (a second browser would fight it). Extraction runs in the page on a 48x48 canvas
   of the same-origin art; the lamp gets only hs_color (brightness stays the user's), stepped over 1.5 s because WiZ bulbs ignore `transition`. */
function artColor(px) { // RGBA pixels -> { h (deg), s (0..1) } of the dominant vivid hue, or null (monochrome / no usable colour)
  const bins = Array.from({ length: 12 }, () => ({ w: 0, x: 0, y: 0, s: 0, n: 0 }));
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 200) continue;
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b), v = mx, sat = mx ? d / mx : 0;
    if (v < 0.15 || (v > 0.93 && sat < 0.12) || sat < 0.1) continue;
    const h = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60, w = sat + 0.15, B = bins[Math.floor(h / 30) % 12], a = (h * Math.PI) / 180;
    B.w += w; B.x += Math.cos(a) * w; B.y += Math.sin(a) * w; B.s += sat * w; B.n++;
  }
  const best = bins.reduce((m, B) => (B.w > m.w ? B : m), bins[0]);
  if (best.n < 24) return null;
  return { h: ((Math.atan2(best.y, best.x) * 180) / Math.PI + 360) % 360, s: best.s / best.w };
}
const MusicSync = {
  cfg: null, gen: 0, wasOn: false, graceUntil: 0, lastSent: null, lastCmd: 0, trackKey: null, hold: null, _t: null,
  runs(hass) { return !!this.cfg && hass.user?.is_admin === false; },
  active(hass, lamp) { return !!this.cfg && (!lamp || lamp === this.cfg.lamp) && hass.states[this.cfg.boolean]?.state === "on"; },
  /* the user took the lamp over (tile, detail view, another scene): end the mode without restoring */
  stop() {
    this.gen++; clearTimeout(this._t);
    const c = this.cfg, h = Panel.hass;
    if (c && h?.states[c.boolean]?.state === "on") h.callService("input_boolean", "turn_off", { entity_id: c.boolean });
  },
  tick(hass, cfg) {
    this.cfg = cfg || null; if (!cfg) return;
    const on = hass.states[cfg.boolean]?.state === "on", now = Date.now();
    if (!on) { if (this.wasOn) { this.wasOn = false; this.gen++; clearTimeout(this._t); this.lastSent = this.hold = this.trackKey = null; } return; }
    if (!this.wasOn) { this.wasOn = true; this.graceUntil = now + 8000; this.lastSent = this.hold = this.trackKey = null; this.lastCmd = now; }
    if (!this.runs(hass)) return;
    const lamp = hass.states[cfg.lamp];
    // external takeover (WiZ app, voice): lamp off, back to white, or a hue that is not what we sent; 4 s after our own command allows for the bulb's echo
    if (lamp && now > this.graceUntil && now - this.lastCmd > 4000) {
      const a = lamp.attributes, ls = this.lastSent;
      if (lamp.state === "off" || (ls?.h != null && lamp.state === "on" && (a.color_mode === "color_temp" || !a.hs_color || hueDist(a.hs_color[0], ls.h) > 12 || Math.abs(a.hs_color[1] - ls.s) > 12))) { this.stop(); return; }
    }
    const mp = hass.states[cfg.entity];
    if (mp?.state !== "playing") return; // paused / unavailable: the lamp keeps its colour (HA ends the mode after 2 min)
    const key = mp.attributes.media_content_id || `${mp.attributes.media_title}|${mp.attributes.media_artist}`;
    if (key !== this.trackKey && mp.attributes.entity_picture) {
      this.trackKey = key; clearTimeout(this._t); const gen = ++this.gen;
      this._t = setTimeout(() => this._extract(mp.attributes.entity_picture, gen, true), 1200); // coalesces skipping through tracks
    }
  },
  _extract(url, gen, retry) {
    const img = new Image();
    img.onload = () => {
      if (gen !== this.gen) return;
      this._apply(artSample(img), gen);
    };
    img.onerror = () => { if (gen === this.gen && retry) this._t = setTimeout(() => this._extract(url, gen, false), 3000); };
    img.src = url;
  },
  async _apply(c, gen) {
    const lamp = this.cfg.lamp, cur = Panel.hass.states[lamp]?.attributes?.hs_color || [30, 60];
    let to; // target {h, s%}
    if (c) { this.hold = c; to = { h: c.h, s: clamp(c.s * 1.4, 0.65, 1) * 100 }; }
    else if (this.hold) return; // monochrome art: keep the current colour
    else { this.lastSent = { k: 2700 }; this.lastCmd = Date.now(); Panel.hass.callService("light", "turn_on", { entity_id: lamp, color_temp_kelvin: 2700 }); return; }
    const from = this.lastSent?.h != null ? this.lastSent : { h: cur[0], s: cur[1] };
    if (this.lastSent?.h != null && hueDist(from.h, to.h) < 6 && Math.abs(from.s - to.s) < 8) return;
    const dh = ((to.h - from.h + 540) % 360) - 180, N = 5;
    for (let i = 1; i <= N; i++) {
      if (gen !== this.gen) return;
      const hs = this.cfg && Panel.hass.states[lamp]; if (hs?.state === "off" && Date.now() > this.graceUntil) { this.stop(); return; }
      const h = (from.h + dh * (i / N) + 360) % 360, s = from.s + (to.s - from.s) * (i / N);
      this.lastSent = { h, s }; this.lastCmd = Date.now();
      Panel.hass.callService("light", "turn_on", { entity_id: lamp, hs_color: [Math.round(h * 10) / 10, Math.round(s * 10) / 10] });
      if (i < N) await new Promise((r) => setTimeout(r, 300));
    }
  },
};

/* ---------- art helpers (v4.6) ----------
   One sampler for everything that reads the cover: the Music scene (lamp hue) and the Now Playing tint both go through artColor(). The proxied art
   is same-origin, so the canvas is not tainted. */
function artSample(img) { // -> { h, s } | null (monochrome or unreadable)
  try { const cv = document.createElement("canvas"); cv.width = cv.height = 48; const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0, 48, 48); return artColor(cx.getImageData(0, 0, 48, 48).data); }
  catch (e) { console.warn("panel: art", e); return null; }
}
const artThumb = (img) => { try { const cv = document.createElement("canvas"); cv.width = cv.height = 272; const w = img.naturalWidth, h = img.naturalHeight, m = Math.min(w, h); cv.getContext("2d").drawImage(img, (w - m) / 2, (h - m) / 2, m, m, 0, 0, 272, 272); return cv.toDataURL("image/jpeg", 0.8); } catch (e) { console.warn("panel: art thumb", e); return ""; } };
const ART_C = new Map(); // art identity (the proxy's cache= value, not its token) -> { h, s } | null
const artKey = (url) => { try { const u = new URL(url, location.href); return u.searchParams.get("cache") || u.pathname; } catch (_) { return url; } };
const artRemember = (key, c) => { if (ART_C.size >= 24) ART_C.delete(ART_C.keys().next().value); ART_C.set(key, c); };

/* Now Playing tint: the art's dominant hue, put into OKLCH, with lightness and chroma CLAMPED per theme so the theme's own ink stays readable
   (the ink never flips with the art; Panel Light = dark ink, Panel Dark = white ink). A guard then darkens (Dark) or lightens (Light) the colour until
   the secondary ink, composited over the tint at its opacity on the worst possible backdrop (white behind the dark theme, black behind the light one),
   reaches 4.6:1. Primary ink is always higher. docs/research/media.md section 1.4. */
const delin = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const contrastRatio = (a, b) => { const x = relLum(a), y = relLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function oklchRgb(L, C, hDeg) { // OKLCH -> sRGB 0..255; chroma is reduced until the colour is inside the gamut
  const t = (hDeg * Math.PI) / 180;
  for (let i = 0; i < 14; i++) {
    const a = C * Math.cos(t), b = C * Math.sin(t);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c.every((v) => v >= -0.001 && v <= 1.001)) return c.map((v) => Math.round(delin(clamp(v, 0, 1))));
    C *= 0.88;
  }
  const g = Math.round(delin(clamp(L ** 3, 0, 1))); return [g, g, g];
}
function oklabHue(rgb) { // hue (deg) of an sRGB colour in OKLab
  const q = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }, [r, g, b] = rgb.map(q);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return ((Math.atan2(0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) * 180) / Math.PI + 360) % 360; // atan2(b, a)
}
const TINT = { dark: { L: [0.36, 0.28], cap: 0.11 }, light: { L: [0.93, 0.9], cap: 0.08 } };
function npTint(art, ink) { // art { h, s } from artColor (HSV hue); ink { dark, fg [r,g,b], a2 (secondary alpha), alpha (tint opacity) } -> [rgb1, rgb2]
  const T = ink.dark ? TINT.dark : TINT.light, worst = ink.dark ? [255, 255, 255] : [0, 0, 0];
  const hue = oklabHue(hsvCss(art.h, 100).match(/\d+/g).map(Number)), C = clamp(0.03 + art.s * 0.16, 0.03, T.cap);
  const mk = (L, h) => {
    let rgb;
    for (let i = 0; i < 60; i++) {
      rgb = oklchRgb(L, C, h);
      const bg = rgb.map((v, k) => ink.alpha * v + (1 - ink.alpha) * worst[k]), fg = ink.fg.map((v, k) => ink.a2 * v + (1 - ink.a2) * bg[k]);
      if (contrastRatio(fg, bg) >= 4.6) break;
      L += ink.dark ? -0.01 : 0.01;
    }
    return rgb;
  };
  return [mk(T.L[0], hue), mk(T.L[1], hue + 25)];
}
function cssRgba(v) { // "#rrggbb" | "rgb(a)(r, g, b[, a])" -> [r, g, b, a]
  v = (v || "").trim(); let m = v.match(/^#([0-9a-f]{6})$/i);
  if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255, 1]; }
  m = v.match(/rgba?\(([^)]+)\)/); if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1];
}

/* ---------- media helpers (v4.6) shared by the card, the Spotify sheet and the idle face ---------- */
const Media = {
  opt: null,
  call(entity, s, d = {}) { return Promise.resolve(Panel.hass?.callService("media_player", s, { entity_id: entity, ...d }, undefined, false)); },
  /* HA only learns of a change on its next poll (10 s fast poll in packages/panel.yaml): ask for a fresh state at +1 s and +4 s */
  /* v4.18.1: panel_spotify.refresh is a direct refresh; update_entity is debounced (first call at once, later ones held for a 10 s cooldown),
     so after a command that itself refreshed, the +1 s / +4 s refreshes used to land ~10 s late and the new song's art showed late */
  refreshSoon(entity) {
    const direct = !!Panel.hass?.services?.panel_spotify?.refresh;
    (direct ? [700, 2000, 4500] : [1000, 4000]).forEach((ms) => setTimeout(() => Promise.resolve(direct
      ? Panel.hass?.callService("panel_spotify", "refresh", {}, undefined, false)
      : Panel.hass?.callService("homeassistant", "update_entity", { entity_id: entity }, undefined, false)).catch(() => {}), ms));
  },
  /* play/pause with an optimistic glyph held for 12 s (like the volume lock) unless the state agrees sooner */
  // v4.8.2: the Now Playing card uses this too (glyph, Paused headline, art scale and progress flip on the tap, not 1-2 s later when HA hears back)
  /* v4.8.3: explicit media_play / media_pause from what the UI shows, never media_play_pause: HA picks play vs pause from its own state,
     which lags Spotify by up to the 10 s poll, so it sent "play" to a playing player -> Spotify 403 "Restriction violated".
     A refusal is only a failure if Spotify is not already in the wanted state (HA reports a 403 as "Unknown error", so check the state). */
  toggle(entity, playing, onFail) {
    const want = !playing; this.opt = { entity, playing: want, at: Date.now(), until: Date.now() + 12000 }; this.refreshSoon(entity);
    return this.call(entity, want ? "media_play" : "media_pause").catch(async (e) => {
      console.warn("panel: media", want ? "play" : "pause", e);
      try { await Panel.hass?.callService("homeassistant", "update_entity", { entity_id: entity }, undefined, false); } catch (_) {}
      await new Promise((r) => setTimeout(r, 400)); // the fresh state reaches the frontend just after the service returns
      if ((Panel.hass?.states[entity]?.state === "playing") === want) return; // already there: not an error
      this.opt = null; onFail?.(e);
    });
  },
  isPlaying(st) { const o = this.opt; if (o && Date.now() < o.until) { if ((st?.state === "playing") === o.playing) this.opt = null; else return o.playing; } return st?.state === "playing"; },
  pending() { const o = this.opt; return o && Date.now() < o.until ? o : null; }, // an optimistic play/pause HA has not confirmed yet
};
const MPF = { PLAY_MEDIA: 512, SHUFFLE_SET: 32768, BROWSE_MEDIA: 131072, REPEAT_SET: 262144 }; // MediaPlayerEntityFeature bits. The Spotify entity only reports them while a device has a session (idle = SELECT_SOURCE only)
const feat = (st, bit) => !!((st?.attributes?.supported_features || 0) & bit);

/* v4.11: custom_components/panel_spotify services (real queue, add to queue, Liked Songs). ask() = a service that returns data */
const SPX = {
  has(s) { return !!Panel.hass?.services?.panel_spotify?.[s]; },
  ask(service, data = {}) { return Panel.hass.connection.sendMessagePromise({ type: "call_service", domain: "panel_spotify", service, service_data: data, return_response: true }).then((r) => r?.response || {}); },
  call(service, data = {}) { return Promise.resolve(Panel.hass.callService("panel_spotify", service, data, undefined, false)); },
  liked: new Map(), // uri -> saved, so a repeat of the same song doesn't ask again
};

/* v4.11: sleep timer (packages/sleep.yaml): timer.panel_sleep + script.panel_sleep_set {minutes: 0 off | -1 end of track | N} */
const SLEEP = {
  timer: "timer.panel_sleep", eot: "input_boolean.panel_sleep_eot",
  opts: [[15, "15 Minutes"], [30, "30 Minutes"], [45, "45 Minutes"], [60, "1 Hour"], [-1, "End of Track"]],
  has(h) { return !!h?.states[this.timer] && !!h?.services?.script?.panel_sleep_set; },
  left(h) { const t = h?.states[this.timer]; if (t?.state !== "active") return null; const f = Date.parse(t.attributes.finishes_at || ""); return f ? Math.max(0, (f - Date.now()) / 1000) : null; },
  isEot(h) { return h?.states[this.eot]?.state === "on"; },
  label(h) { // "" when off
    const l = this.left(h); if (l == null) return "";
    if (this.isEot(h)) return "End of Track";
    const m = Math.max(1, Math.ceil(l / 60)); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
  },
  set(min) { Prefs.set("sleepPick", min); return Promise.resolve(Panel.hass.callService("script", "panel_sleep_set", { minutes: min }, undefined, false)); },
};

/* Spotify browsing + the panel's own memory (what was started from here, for Recent and Up Next). Browse results are cached 5 min (stale-while-revalidate). */
const SP = {
  cache: new Map(), k: "panel.spotify",
  mem() { try { return JSON.parse(localStorage.getItem(this.k) || "{}"); } catch (_) { return this._m || {}; } },
  save(o) { this._m = o; try { localStorage.setItem(this.k, JSON.stringify(o)); } catch (_) {} },
  remember(it, isContext) { // newest first, 5 entries, no duplicates; a playlist or album is also the context Up Next derives from
    const m = this.mem(), r = (m.recent || []).filter((x) => x.id !== it.id); r.unshift({ title: it.title, id: it.id, type: it.type, thumb: it.thumb || "" });
    m.recent = r.slice(0, 5); if (isContext) m.ctx = { id: it.id, type: it.type, title: it.title }; else delete m.ctx; this.save(m);
  },
  source(s) { const m = this.mem(); if (s && m.source !== s) { m.source = s; this.save(m); } return m.source; },
  /* v4.16 shared by the Spotify sheet and the card's back. Play: with no session, select the last used device and wait (<= 9 s) for it;
     a single track plays inside its album (panel_spotify.play_in_album). Throws on failure. */
  async play(ent, it) {
    const st = () => Panel.hass.states[ent];
    if (!feat(st(), MPF.PLAY_MEDIA)) {
      const src = this.mem().source || st()?.attributes.source_list?.[0]; if (!src) throw new Error("no device");
      await Panel.hass.callService("media_player", "select_source", { entity_id: ent, source: src }, undefined, false);
      const t0 = Date.now(); while (!feat(st(), MPF.PLAY_MEDIA) && Date.now() - t0 < 9000) await new Promise((r) => setTimeout(r, 400));
      if (!feat(st(), MPF.PLAY_MEDIA)) throw new Error("no session");
    }
    if (/^spotify:track:/.test(it.id) && Panel.hass.services.panel_spotify?.play_in_album) await Panel.hass.callService("panel_spotify", "play_in_album", { track: it.id }, undefined, false);
    else await Panel.hass.callService("media_player", "play_media", { entity_id: ent, media_content_id: it.id, media_content_type: it.type }, undefined, false);
    this.remember(it, /playlist|album/.test(it.type)); Media.refreshSoon(ent);
  },
  /* v4.23 tap an Up Next row: panel_spotify.play_from_queue (restarts the playlist/album there, or skips to a song queued by hand). Throws on failure. */
  async jump(ent, it, index) {
    await SPX.call("play_from_queue", { uri: it.id, index });
    Media.refreshSoon(ent);
  },
  browse(entity, id, type) {
    return Panel.hass.connection.sendMessagePromise({ type: "media_player/browse_media", entity_id: entity, ...(id ? { media_content_id: id, media_content_type: type || id } : {}) })
      .then((r) => (r.children || []).map((c) => ({ title: c.title, id: c.media_content_id, type: c.media_content_type, thumb: c.thumbnail || "", can_play: !!c.can_play })));
  },
  list(entity, id, type, cb) { // cb(items, stale) now (cached) and again when fresh; cb(null, false, err) on failure
    const c = this.cache.get(id), fresh = c && Date.now() - c.t < 300000;
    if (c) cb(c.items, !fresh);
    if (fresh) return;
    this.browse(entity, id, type).then((items) => { this.cache.set(id, { t: Date.now(), items }); cb(items, false); }).catch((e) => { console.warn("panel: spotify browse", id, e); if (!c) cb(null, false, e); });
  },
};

const LIGHTS = { scenes: [] }; // the lights card's scenes (dashboard config), shown in the Settings sheet
const IDLE_OPTS = [[60, "1 Minute"], [120, "2 Minutes"], [300, "5 Minutes"], [0, "Never"]];
const idleLabel = (v) => (IDLE_OPTS.find((x) => x[0] === v) || [, `${Math.round(v / 60)} Minutes`])[1];
const nightWindow = () => { const c = Ambient.cfg || {}, f = (h) => `${String(h).padStart(2, "0")}:00`; return `${f(c.dim_from ?? 23)} to ${f(c.dim_until ?? 6)}`; };

/* ---------- the sheet: one at a time, pages pushed inside it ---------- */
/* weather page CSS (the Weather sheet and, v4.18, the back of the weather card). Sheet tokens: --sh-fg/-fg-2/-fg-3/-group/-fill/-sep */
const WXP_CSS = `
  .sec { font-size: 13px; font-weight: 600; letter-spacing: .4px; text-transform: uppercase; color: var(--sh-fg-2); margin: 22px 4px 10px; }
  .wnow { text-align:center; margin: -4px 0 6px; }
  .wnow .tp { font-size: 76px; font-weight: 200; letter-spacing: -3px; line-height: 1; margin-left: 18px; }
  .wnow .cd { font-size: 20px; font-weight: 600; margin-top: 6px; }
  .wnow .hl { font-size: 17px; font-weight: 500; color: var(--sh-fg-2); margin-top: 3px; }
  .hscroll { display:flex; gap: 4px; overflow-x:auto; overscroll-behavior: contain; touch-action: pan-x; scrollbar-width:none; padding: 0 12px; }
  .hscroll::-webkit-scrollbar { display:none; }
  .wcard { background: var(--sh-group); border-radius: 20px; padding: 14px 18px; }
  .hc { flex: 0 0 60px; display:flex; flex-direction:column; align-items:center; gap: 4px; }
  .hc .l { font-size: 15px; font-weight: 600; color: var(--sh-fg-2); } .hc:first-child .l { color: var(--sh-fg); }
  .hc ha-icon { --mdc-icon-size: 28px; }
  .hc .p { font-size: 13px; font-weight: 700; color: var(--wx-rain, #7dd3fc); height: 15px; }
  .hc .t { font-size: 19px; font-weight: 600; }
  .dr { display:grid; grid-template-columns: 64px 30px 42px 1fr 42px; align-items:center; gap: 12px; height: 50px; position:relative; }
  .dr + .dr::before { content:""; position:absolute; top:0; left:0; right:0; height:1px; background: var(--sh-sep); transform: scaleY(.5); }
  .dr .n { font-size: 17px; font-weight: 600; } .dr ha-icon { --mdc-icon-size: 26px; }
  .dr .lo { font-size: 17px; font-weight: 600; color: var(--sh-fg-2); text-align:right; } .dr .hi { font-size: 17px; font-weight: 600; }
  .rbar { position:relative; height: 8px; border-radius: 4px; background: var(--sh-fill); }
  .rbar i { position:absolute; top:0; bottom:0; border-radius: 4px; background: var(--wx-range, linear-gradient(90deg, #7dd3fc, #fde047 55%, #fb923c)); }
  ${NOWDOT_CSS}
  .tiles { display:grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .tile { background: var(--sh-group); border-radius: 20px; padding: 14px 18px 16px; }
  .tile .k { font-size: 13px; font-weight: 600; letter-spacing: .4px; text-transform: uppercase; color: var(--sh-fg-2); display:flex; align-items:center; gap: 6px; }
  .tile .k ha-icon { --mdc-icon-size: 16px; }
  .tile .v { font-size: 28px; font-weight: 600; letter-spacing: -.5px; margin-top: 8px; }
  .tile .s { font-size: 15px; font-weight: 500; color: var(--sh-fg-2); margin-top: 2px; }
  .sk { background: var(--sh-fill); border-radius: 8px; }
  .attr { font-size: 12px; color: var(--sh-fg-3); text-align:center; margin-top: 18px; }
  .aqh { display:flex; align-items:baseline; gap: 12px; } .aqv { font-size: 34px; font-weight: 600; letter-spacing: -.8px; } .aqk { font-size: 20px; font-weight: 600; }
  .aqbar { position:relative; height: 6px; border-radius: 3px; margin: 12px 0 14px;
           background: linear-gradient(90deg, #34c759, #a3d65c 25%, #ffd60a 42%, #ff9f0a 58%, #ff453a 75%, #b0263a); }
  .aqbar i { position:absolute; top:50%; width: 12px; height: 12px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 2.5px var(--sh-group), 0 1px 4px rgba(0,0,0,.3);
             transform: translate(-50%, -50%); transition: left var(--dur-smooth) var(--spring-smooth); }
  .aqld, .aqun { display:none; }
  .aqs { font-size: 15px; font-weight: 500; color: var(--sh-fg-2); line-height: 1.45; }
`;
const SHEET_CSS = `
  :host { position:fixed; inset:0; z-index: 9; pointer-events:none; font-family: var(--panel-font, Inter, system-ui, sans-serif);
          color: var(--sh-fg); font-feature-settings: "tnum" 1, "cv11" 1; -webkit-font-smoothing: antialiased;
          --sh-fg: var(--panel-sheet-fg, #fff); --sh-fg-2: var(--panel-sheet-fg-2, rgba(235,235,245,.6)); --sh-fg-3: var(--panel-sheet-fg-3, rgba(235,235,245,.3));
          --sh-bg: var(--panel-sheet-bg, rgba(30,30,34,.74)); --sh-group: var(--panel-sheet-group, rgba(255,255,255,.07));
          --sh-fill: var(--panel-sheet-fill, rgba(118,118,128,.24)); --sh-fill-2: var(--panel-sheet-fill-2, rgba(118,118,128,.32));
          --sh-sep: var(--panel-sheet-sep, rgba(84,84,88,.5)); --sh-thumb: var(--panel-sheet-thumb, #636366);
          --sh-tint: var(--panel-sheet-tint, #409cff);
          --sl-track: var(--sh-fill); --sl-fill: var(--sh-fg); }
  ${BASE}${SLIDER_CSS}
  .dim { position:absolute; inset:0; background: rgba(0,0,0,.35); opacity:0; transition: opacity .35s var(--ease-out); }
  :host(.open) { pointer-events:auto; }
  :host(.open) .dim { opacity:1; }
  .sheet { position:absolute; left:50%; top:50%; width: var(--sh-w, 600px); height: var(--sh-h, 600px); max-height: calc(100vh - 48px); max-width: calc(100vw - 32px);
           translate: -50% -50%; box-sizing:border-box; border-radius: 34px; overflow:hidden; display:flex; flex-direction:column;
           background: var(--sh-bg); backdrop-filter: blur(40px) saturate(180%); -webkit-backdrop-filter: blur(40px) saturate(180%);
           box-shadow: inset 0 1px 0 rgba(255,255,255,.18), inset 0 0 0 1px rgba(255,255,255,.08), 0 30px 80px rgba(0,0,0,.35);
           opacity:0; transform: translate(var(--ox,0px), var(--oy,0px)) scale(var(--osx,.9), var(--osy,.9));
           transition: transform var(--dur-sheet) var(--spring-sheet), opacity var(--op-t, .22s var(--ease-out)), height var(--dur-smooth) var(--spring-smooth), width var(--dur-smooth) var(--spring-smooth); will-change: transform; }
  :host(.open) .sheet { opacity:1; transform: translate(0, var(--dy, 0px)) scale(1); }
  .sheet.nh { transition: transform var(--dur-sheet) var(--spring-sheet), opacity var(--op-t, .22s var(--ease-out)); } /* no height animation while the sheet is zooming in */
  /* v4.25.4 zoom from a tile: the sheet starts on the tile's exact box (scale x/y apart) and its glass shows at once (--op-t);
     the content, squashed while the box grows, fades in a beat later and out first on close (iOS zoom transition) */
  .sheet > header, .sheet > .pages { transition: opacity .2s var(--ease-out) .1s; }
  :host(:not(.open)) .sheet.zoom > header, :host(:not(.open)) .sheet.zoom > .pages { opacity:0; transition: opacity .1s linear; }
  .sheet.drag, .sheet.drag > header, .sheet.drag > .pages { transition: none; } /* the zoom's start state applies instantly (content hidden before the glass shows) */ /* after .nh (v4.21.3): a finger-driven sheet must never animate; .nh used to win and every move sprang */
  .grab { position:absolute; top: 7px; left: 50%; width: 40px; height: 5px; margin-left:-20px; border-radius: 3px; background: var(--sh-fg-3); z-index: 1; }
  .grab::after { content:""; position:absolute; inset: -22px -40px; } /* a 48 px tall, 120 px wide handle (Material: grabber >= 48 dp) */
  .sheet:not(.top) .grab { display:none; } /* v4.22.6: a centred form sheet (opened from a card: lamp controls, Spotify, …) has no grabber on iPad; it closes with ✕ or the dim */
  .sheet.top .grab { top:auto; bottom: 8px; } /* v4.22.2: a sheet that came down from the top has its grabber on the edge you pull (Notification Center) */
  header { flex-shrink:0; height: 76px; display:grid; grid-template-columns: 64px 1fr 64px; align-items:center; padding: 6px 14px 0; touch-action:none; }
  .lead { position:relative; width: var(--btn-s); height: var(--btn-s); border-radius: 22px; background: var(--sh-fill); display:flex; align-items:center; justify-content:center; }
  .lead::after { content:""; position:absolute; inset:-6px; } /* 56 px hit area, like the clock-area ⋯ button */
  .lead ha-icon { --mdc-icon-size: 24px; }
  .ttl { text-align:center; font-size: 19px; font-weight: 600; letter-spacing: -.3px; transition: opacity .2s; }
  .pages { position:relative; flex:1; overflow:hidden; }
  .page { position:absolute; inset:0; overflow-y:auto; overscroll-behavior: contain; padding: 4px 28px 28px; box-sizing:border-box;
          transition: transform var(--dur-smooth) var(--spring-smooth), opacity .3s var(--ease-out); scrollbar-width:none; }
  .page::-webkit-scrollbar { display:none; }
  .pc { display:flow-root; } /* in normal flow, so its height is the content's true height (Sheet._fit measures it) */
  .page.right { transform: translateX(100%); }
  .page.left { transform: translateX(-28%); opacity: 0; }
  .sub { font-size: 15px; font-weight: 500; color: var(--sh-fg-2); text-align:center; margin: -6px 0 18px; }
  .sec { font-size: 13px; font-weight: 600; letter-spacing: .4px; text-transform: uppercase; color: var(--sh-fg-2); margin: 22px 4px 10px; }
  .sec:first-child { margin-top: 6px; }
  .foot { font-size: 13px; font-weight: 500; color: var(--sh-fg-2); margin: 8px 4px 0; line-height: 1.4; }
  /* scenes */
  .scenes { display:grid; grid-template-columns: repeat(var(--sn, 4), 1fr); gap: 10px; }
  .scene { height: 112px; border-radius: 22px; padding: 14px 12px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between;
           background: var(--sh-fill); }
  .scene .si { width: 44px; height: 44px; border-radius: 22px; display:flex; align-items:center; justify-content:center; background: var(--sh-fill-2);
               transition: background-color .4s var(--ease-out), color .4s var(--ease-out); }
  .scene .si ha-icon { --mdc-icon-size: 24px; }
  .scene .sn { font-size: 16px; font-weight: 600; white-space:nowrap; }
  .scene { transition: transform var(--dur-snappy) var(--spring-snappy), background-color .35s var(--ease-out), color .35s var(--ease-out); }
  .scene.active { background: var(--on-bg); color: var(--on-ink); }
  .scene.active .si { background: var(--on-glyph); color: var(--on-ink); }
  .scene.ran { animation: ran var(--dur-bouncy) var(--spring-bouncy); }
  @keyframes ran { from { transform: scale(.9); } to { transform: none; } }
  .lamps { display:flex; flex-direction:column; gap: 12px; }
  ${TILE_CSS}
  .lamp.flat.on, .scene.active, .pw.on { box-shadow: 0 4px 18px rgba(0,0,0,.10); }
  /* light detail (v4.5): brightness pill left; White | Colour on the right */
  .ld { display:grid; grid-template-columns: 176px 1fr; gap: 0 28px; align-items:start; padding-top: 6px; }
  .bv { font-size: 40px; font-weight: 600; letter-spacing: -1px; text-align:center; margin-bottom: 14px; }
  .pill { position:relative; width: 176px; height: 420px; --sl-fill: var(--lc, #fff); }
  .pill ha-icon { position:absolute; left:0; right:0; bottom: 28px; margin:0 auto; width:38px; height:38px; --mdc-icon-size: 38px; color: rgba(29,29,31,.55); pointer-events:none; }
  .pill.off ha-icon { color: var(--sh-fg-2); }
  .opts { display:flex; flex-direction:column; min-width:0; }
  .tabs.two { min-height: 306px; }
  .tabs { margin-top: 18px; } .opts > .seg + .tabs { margin-top: 18px; } .opts > .tabs:first-child { margin-top: 6px; }
  .tab { display:none; } .tab.on { display:block; animation: tabin .28s var(--ease-out) both; }
  @keyframes tabin { from { opacity:0; } }
  .kel { position:relative; height: 56px; touch-action:none; cursor:pointer; }
  .kel .kg { position:absolute; inset:0; border-radius: 28px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); }
  .kel .kt { position:absolute; left: 38px; right: 38px; top:0; bottom:0; }
  .kel .kn { position:absolute; top: 6px; height: 44px; width: 76px; margin-left: -38px; box-sizing:border-box; border-radius: 22px; background:#fff; color:#1d1d1f;
             font-size: 15px; font-weight: 700; display:flex; align-items:center; justify-content:center; box-shadow: 0 3px 10px rgba(0,0,0,.28); pointer-events:none; }
  .kel.drag .kn { transform: scale(1.06); }
  .kps { display:grid; grid-template-columns: repeat(3, 1fr); gap: 14px 8px; margin-top: 22px; }
  .kp { display:flex; flex-direction:column; align-items:center; gap: 6px; min-height: 44px; position:relative; }
  .kp i { width: 48px; height: 48px; border-radius: 24px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.1), 0 3px 10px rgba(0,0,0,.18); position:relative; }
  .kp span { font-size: 13px; font-weight: 600; color: var(--sh-fg-2); }
  .kp.sel span { color: var(--sh-fg); }
  .kp i::after, .fav::after { content:""; position:absolute; inset:-5px; border-radius: 50%; border: 3px solid var(--sh-fg); opacity:0; transform: scale(.85);
               transition: opacity .25s var(--ease-out), transform var(--dur-snappy) var(--spring-snappy); }
  .kp.sel i::after, .fav.sel::after { opacity:1; transform: none; }
  .wheel { position:relative; width: 240px; height: 240px; margin: 0 auto; border-radius: 50%; touch-action:none; cursor:pointer;
           background: radial-gradient(closest-side, #fff, rgba(255,255,255,0)), conic-gradient(from 0deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
           box-shadow: inset 0 0 0 1px rgba(0,0,0,.1), 0 6px 20px rgba(0,0,0,.2); }
  .wheel .wn { position:absolute; left:50%; top:50%; width: 32px; height: 32px; margin: -16px 0 0 -16px; border-radius: 50%; box-sizing:border-box; border: 3px solid #fff;
               box-shadow: 0 0 0 1px rgba(0,0,0,.25), 0 3px 10px rgba(0,0,0,.35); pointer-events:none; transition: transform var(--dur-snappy) var(--spring-snappy); }
  .wheel.drag .wn { transform: scale(1.18); }
  .favs { display:grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-top: 20px; }
  .fav { position:relative; aspect-ratio: 1; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0,0,0,.1), 0 3px 10px rgba(0,0,0,.18); }
  .pw { margin-top: 22px; height: var(--btn-l); border-radius: 28px; display:flex; align-items:center; justify-content:center; gap: 10px; font-size: 17px; font-weight: 600;
        background: var(--sh-fill); }
  .pw ha-icon { --mdc-icon-size: 22px; }
  .pw.on { background: var(--on-bg); color: var(--on-ink); }
  /* grouped list (settings, play on) */
  .group { background: var(--sh-group); border-radius: 20px; overflow:hidden; }
  .row { min-height: 60px; display:flex; align-items:center; gap: 14px; padding: 0 18px; box-sizing:border-box; width:100%; font-size: 17px; font-weight: 500; position:relative; }
  .row + .row::before, .aps + .row::before { content:""; position:absolute; top:0; left: 18px; right:0; height: 1px; background: var(--sh-sep); transform: scaleY(.5); }
  .row .lbl { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .row .ri { --mdc-icon-size: 24px; opacity:.85; }
  .row .chk { --mdc-icon-size: 24px; color: var(--sh-tint); opacity:0; transition: opacity .2s; }
  .row.sel .chk { opacity:1; }
  .row .chev { --mdc-icon-size: 22px; color: var(--sh-fg-3); }
  .row.btn:active { background: var(--sh-fill); }
  .row .val { color: var(--sh-fg-2); }
  .seg { position:relative; display:grid; grid-auto-flow: column; grid-auto-columns: 1fr; height: 44px; padding: 3px; border-radius: 13px; background: var(--sh-fill); }
  .seg.wide { width: 100%; box-sizing:border-box; }
  .seg .th { position:absolute; top:3px; bottom:3px; left:3px; border-radius: 10px; background: var(--sh-thumb); box-shadow: 0 3px 8px rgba(0,0,0,.12), 0 0 0 .5px rgba(0,0,0,.04);
             width: calc((100% - 6px) / var(--n)); transform: translateX(calc(100% * var(--i, 0))); transition: transform var(--dur-snappy) var(--spring-snappy); }
  .seg button { position:relative; z-index:1; font-size: 15px; font-weight: 600; border-radius: 10px; text-align:center; }
  .sw2 { position:relative; width: 64px; height: 39px; border-radius: 20px; background: var(--sh-fill-2); flex-shrink:0; transition: background-color .3s var(--ease-out); }
  .sw2::after { content:""; position:absolute; top: 3px; left: 3px; width: 33px; height: 33px; border-radius: 17px; background: #fff; box-shadow: 0 3px 8px rgba(0,0,0,.18);
                transition: transform var(--dur-snappy) var(--spring-snappy); }
  .sw2.on { background: var(--ok); }
  .sw2.on::after { transform: translateX(25px); }
  .ver { text-align:center; font-size: 12px; color: var(--sh-fg-2); margin-top: 14px; } /* v4.22.4: fg-3 was under 4.5:1 */
  /* v4.24 AC / Fan sheets: the light sheet's anatomy (big value + pill left, options right) */
  .ird .pill, .ird .steps { height: 384px; }
  .ird .pill { --sl-fill: var(--lc, #fff); }
  .ird .ig .sec { margin-top: 18px; }
  .ird .ig:first-child .sec { margin-top: 2px; }
  .ird .soft { opacity: .45; }
  .ird.fanD { align-items: stretch; }
  .ird.fanD .opts .pw { margin-top: auto; }
  .ird .seg.dis .th { opacity: 0; }
  .ird .dim2 { opacity: .35; pointer-events:none; transition: opacity .3s var(--ease-out); }
  .ird .group { margin-top: 22px; }
  .tpm { display:flex; justify-content:center; gap: 16px; margin-top: 14px; }
  .rb { width: var(--btn-l); height: var(--btn-l); border-radius: 50%; background: var(--sh-fill); display:flex; align-items:center; justify-content:center; }
  .rb ha-icon { --mdc-icon-size: 26px; }
  .steps { width: 176px; display:flex; flex-direction:column-reverse; gap: 4px; border-radius: 46px; overflow:hidden; }
  .steps button { flex:1; background: var(--sh-fill); transition: background-color .25s var(--ease-out); }
  .steps button.on { background: var(--sh-fg); }
  .irb { display:grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 6px; }
  .irb .scene { height: 120px; }
  /* v4.25 AC / Fan sheets (designs ACSheet2 / FanSheet2) and the Settings actions */
  .acg { display:grid; grid-template-columns: 240px minmax(0, 1fr); gap: 0 44px; margin-top: 4px; --tn: #64d2ff; }
  @media (max-width: 959px) { .acg { grid-template-columns: 200px minmax(0, 1fr); gap: 0 24px; } }
  .tpc { display:flex; flex-direction:column; align-items:center; justify-content:center; gap: 18px; border-radius: 30px; background: var(--sh-group); padding: 24px 0; transition: opacity .2s; }
  .tv2 { font-size: 92px; font-weight: 250; line-height: 1; letter-spacing: -2px; color: color-mix(in srgb, var(--tn) 62%, var(--sh-fg)); transition: color .3s var(--ease-out); }
  .rb.xl { width: 72px; height: 72px; } .rb.xl ha-icon { --mdc-icon-size: 30px; } .rb.lim { opacity: .3; }
  .acr { display:flex; flex-direction:column; gap: 20px; min-width:0; }
  .acr .ig .sec { margin: 0 0 8px 4px; }
  .acg .seg { height: 52px; padding: 4px; border-radius: 15px; } .acg .seg .th { top:4px; bottom:4px; left:4px; width: calc((100% - 8px) / var(--n)); background: var(--tn); border-radius: 11px; }
  .acg .seg button { font-size: 16px; min-width:0; transition: color .2s; } .acg .seg button.sel { color: #111; }
  .acg .seg.dis .th, .fgd .seg.dis .th { opacity: 0; }
  .acg.off .tpc, .acg.off .ig, .acg.off .tg { opacity: .4; }
  .acg.off .tpc, .acg.off .ig:not(.am) { pointer-events:none; }
  .acf { display:flex; gap: 12px; margin-top: auto; align-items:center; }
  .acf .group { flex: 1 1 0; min-width:0; } .acf .row { min-height: 64px; font-size: 18px; }
  .pwb { margin-top: 0; width: 196px; flex: none; height: 64px; border-radius: 32px; }
  .acf .tg.dim2 { opacity: .4; pointer-events:none; }
  .na .acr, .na .tpc { opacity: .4; pointer-events:none; }
  .fgd { display:grid; grid-template-columns: 200px minmax(0, 1fr); gap: 40px; margin-top: 8px; --tn: var(--on-glyph); }
  .fl2 { display:flex; flex-direction:column; align-items:center; transition: opacity .2s; }
  .sn2 { font-size: 44px; font-weight: 300; line-height: 1; } .sn2 span { font-size: 22px; font-weight: 500; color: var(--sh-fg-2); }
  .fgd .steps { width: 170px; height: 400px; margin-top: 20px; border-radius: 44px; }
  .fgd .steps button.on { background: var(--sh-fg); }
  .fgd.off .fl2, .fgd.off .mds { opacity: .4; }
  .fr { display:flex; flex-direction:column; justify-content:space-between; padding-top: 64px; min-width:0; }
  .fcf { flex-direction:column; align-items:stretch; gap: 20px; margin-top: 0; } .fcf .pwb { width: 100%; }
  .mds { display:grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; transition: opacity .2s; }
  .mdb { height: 112px; border-radius: 22px; background: var(--sh-fill); display:flex; flex-direction:column; align-items:center; justify-content:center; gap: 4px; font-size: 17px; font-weight: 600;
         transition: background-color .2s, color .2s, transform var(--dur-snappy) var(--spring-snappy); }
  .mdb:active { transform: scale(.96); } .mdb ha-icon { --mdc-icon-size: 28px; } .mdb .mn { margin-top: 6px; } .mdb .ms { font-size: 14px; font-weight: 500; color: var(--sh-fg-2); }
  .mdb.on { background: var(--tn); color: #111; } .mdb.on .ms { color: rgba(0,0,0,.62); }
  .acts2 { display:grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
  .act2, .scenes .scene { height: 64px; padding: 0 14px; border-radius: 20px; display:flex; flex-direction:row; align-items:center; justify-content:flex-start; gap: 12px; font-size: 17px; font-weight: 600; background: var(--sh-fill); }
  .act2 .si2, .scenes .scene .si { flex:none; width: 36px; height: 36px; border-radius: 18px; display:flex; align-items:center; justify-content:center; background: var(--sh-fill-2); }
  .act2 ha-icon, .scenes .scene .si ha-icon { --mdc-icon-size: 18px; } .scenes .scene .sn { font-size: 17px; }
  .act2.ran { animation: ran var(--dur-bouncy) var(--spring-bouncy); }
  .scenes { gap: 12px; }
  .scol .seg { height: 52px; } .scol .seg .th { border-radius: 11px; } .scol .seg button.sel { color: var(--sh-fg); }
  .apx .th { background: var(--sh-thumb); }
  /* Settings (v4.22): iPadOS Settings anatomy. Two-line rows, tinted action rows (no chevron: chevrons mean navigation),
     Appearance thumbnails of this panel with radio checks (Display & Brightness). */
  .row.btn { text-align:left; transition: background-color .25s var(--ease-out); }
  .row.btn:active { transition-duration: 0s; }
  .row .lbl { font-feature-settings: "cv11" 1; } /* no tnum on labels: Inter's tabular hyphen spaces out "Auto-Brightness" */
  .row.two { padding-top: 10px; padding-bottom: 10px; min-height: 68px; }
  .row .lbl small { display:block; font-size: 14px; font-weight: 500; color: var(--sh-fg-2); margin-top: 3px; }
  .row.act .lbl { color: var(--sh-tint); }
  .row .val + .chev { margin-left: -8px; }
  .sgrid { display:grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0 24px; align-items:start; } /* v4.22: two columns in landscape, so the page fits and a drag up anywhere closes it (v4.21.6) */
  @media (max-width: 959px) { .sgrid { grid-template-columns: minmax(0, 1fr); } }
  .sgrid .sec:first-child { margin-top: 22px; } /* below the full-width Scenes row */
  .aps { display:grid; grid-template-columns: repeat(2, 160px); justify-content:center; gap: 0 36px; padding: 22px 12px 18px; position:relative; }
  .apc { display:flex; flex-direction:column; align-items:center; gap: 10px; }
  .apt { position:relative; display:block; width: 160px; height: 100px; border-radius: 14px; overflow:hidden; isolation:isolate;
         box-shadow: 0 0 0 1px var(--sh-sep), 0 6px 18px rgba(0,0,0,.16); }
  .apt.light { background: radial-gradient(124px 96px at 0% 0%, #0f7f95 0%, transparent 60%), radial-gradient(124px 110px at 100% 0%, #2f62d8 0%, transparent 60%),
               radial-gradient(138px 110px at 85% 100%, #5b3fc8 0%, transparent 60%), radial-gradient(110px 96px at 0% 100%, #1576c0 0%, transparent 60%),
               linear-gradient(135deg, #1670b8 0%, #3d4fd0 100%); }
  .apt.dark { background: radial-gradient(124px 96px at 0% 0%, #1c2a6b 0%, transparent 62%), radial-gradient(124px 110px at 100% 0%, #3a1f6e 0%, transparent 60%),
              radial-gradient(138px 110px at 85% 100%, #102a52 0%, transparent 60%), radial-gradient(110px 96px at 0% 100%, #2b1450 0%, transparent 60%),
              linear-gradient(135deg, #0b0e22 0%, #120a24 100%); }
  .apt .ad { position:absolute; left: 21px; top: 26px; width: 38px; height: 3px; border-radius: 2px; background: rgba(255,255,255,.75); }
  .apt .ak { position:absolute; left: 0; width: 50%; top: 37px; text-align:center; font-size: 24px; font-weight: 300; letter-spacing: -.6px; color:#fff; line-height: 1; }
  .apt .g { position:absolute; border-radius: 6px; }
  .apt .g1 { left: 52%; right: 6%; top: 9px; height: 26px; }
  .apt .g2 { left: 52%; width: 25%; top: 40px; bottom: 9px; }
  .apt .g3 { right: 6%; width: 14%; top: 40px; bottom: 9px; }
  .apt.light .g { background: rgba(255,255,255,.72); box-shadow: inset 0 0 0 .5px rgba(255,255,255,.9); }
  .apt.dark .g { background: rgba(255,255,255,.12); box-shadow: inset 0 0 0 .5px rgba(255,255,255,.18); }
  .apl { font-size: 15px; font-weight: 600; }
  .rad { width: 26px; height: 26px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--sh-fg-3); display:flex; align-items:center; justify-content:center; color:#fff;
         transition: background-color .25s var(--ease-out), box-shadow .25s var(--ease-out); }
  .rad ha-icon { --mdc-icon-size: 16px; opacity:0; transform: scale(.4); transition: opacity .2s var(--ease-out), transform var(--dur-snappy) var(--spring-snappy); }
  .apc.sel .rad { background: var(--accent); box-shadow: none; }
  .apc.sel .rad ha-icon { opacity:1; transform: none; }
  .aps { transition: opacity .3s var(--ease-out); }
  /* brightness slider (Control Center style fill, inside a grouped row) */
  .brow { gap: 14px; }
  .brow .bi { --mdc-icon-size: 20px; color: var(--sh-fg-2); flex-shrink:0; } .brow .bi.big { --mdc-icon-size: 26px; }
  .bbar { flex:1; }
  .bbar.auto .fl { opacity: .45; }
  .sub:empty { visibility:hidden; }
  /* Spotify sheet (v4.6) */
  .spr { min-height: 64px; gap: 14px; }
  /* v4.13 Now Playing sheet: player left, library right (the library column scrolls on its own) */
  .np { display:grid; grid-template-columns: 580px minmax(0, 1fr); gap: 24px; height: min(640px, calc(100vh - 160px)); }
  .npl { min-height:0; } .npl panel-media-card { height:100%; }
  .npr { min-height:0; overflow-y:auto; overscroll-behavior: contain; scrollbar-width:none; padding-bottom: 8px; }
  .npr::-webkit-scrollbar { display:none; }
  .spr .th { position:relative; width: 48px; height: 48px; border-radius: 10px; background: var(--sh-fill-2); overflow:hidden; flex-shrink:0; display:flex; align-items:center; justify-content:center; }
  .spr .th ha-icon { --mdc-icon-size: 24px; color: var(--sh-fg-2); }
  .spr .th img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:0; transition: opacity .3s var(--ease-out); }
  .spr .th.ld img { opacity:1; }
  .spr .tx { flex:1; min-width:0; display:flex; flex-direction:column; gap: 2px; text-align:left; }
  .spr .nm { font-size: 17px; font-weight: 600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .spr .sb { font-size: 14px; font-weight: 500; color: var(--sh-fg-2); }
  .spr.busy { opacity: .5; }
  .spr .sb.ar { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  /* v4.11 add to Up Next: a quiet 44 px round button at the trailing end of a track row */
  .spr .qa { width: var(--btn-s); height: var(--btn-s); margin-right: -6px; border-radius: 22px; background: var(--sh-fill); flex-shrink:0; display:flex; align-items:center; justify-content:center;
             transition: transform var(--dur-snappy) var(--spring-snappy), background-color .25s var(--ease-out), color .25s var(--ease-out); }
  .spr .qa ha-icon { --mdc-icon-size: 22px; }
  .spr .qa:active { transform: scale(.9); }
  .spr .qa.busy { opacity: .5; }
  .spr .qa.done { background: var(--ok); color: #fff; }
  .nosess .spr .qa { display:none; } /* nothing to add to without a Spotify session */
  .note { text-align:center; font-size: 15px; font-weight: 500; color: var(--sh-fg-2); margin: 12px 4px 0; } .note:empty { display:none; }
  .spempty { padding: 18px; font-size: 15px; font-weight: 500; line-height: 1.4; color: var(--sh-fg-2); }
  .spseg { margin-top: 14px; } .spseg.two button[data-i="2"] { display:none; }
  .tabs .sec { margin-top: 18px; } .tabs .sec:first-child { margin-top: 4px; }
  ${WXP_CSS}
  @media (prefers-reduced-transparency: reduce) { .sheet { background: var(--panel-sheet-solid, #1c1c1e); backdrop-filter:none; -webkit-backdrop-filter:none; } }
  @media (prefers-reduced-motion: reduce) {
    .sheet { transform: none !important; transition: opacity .25s ease; }
    .page { transition: opacity .25s ease; } .page.right, .page.left { transform: none; opacity: 0; }
  }
`;

const DEV_ICON = (n) => /macbook|mac|laptop|pc|computer/i.test(n) ? "mdi:laptop" : /tab|ipad|panel|sm-x/i.test(n) ? "mdi:tablet" : /phone|iphone|pixel/i.test(n) ? "mdi:cellphone" : /tv|cast/i.test(n) ? "mdi:television" : "mdi:speaker";

/* Scene buttons (Home's scene tiles): optimistic 3 s highlight, Music toggles off on a second tap. Used by Settings (v4.22.3) and the Lights sheet. */
/* v4.25 "tap a scene again to clear it": the lamps are snapshotted when a scene is applied from no scene (kept in localStorage), and restored on the second tap */
const SceneUndo = {
  save(hass) {
    const snap = {}; (LIGHTS.lights || []).forEach((l) => { const st = hass.states[l.entity]; if (!st || st.state === "unavailable") return; const a = st.attributes;
      snap[l.entity] = st.state !== "on" ? { off: 1 } : { brightness: a.brightness, ...(a.color_mode === "color_temp" ? { color_temp_kelvin: a.color_temp_kelvin } : a.rgbw_color ? { rgbw_color: a.rgbw_color } : a.hs_color ? { hs_color: a.hs_color } : {}) }; });
    try { localStorage.setItem("panel.sceneUndo", JSON.stringify(snap)); } catch (_) {}
  },
  restore(hass) {
    let snap = null; try { snap = JSON.parse(localStorage.getItem("panel.sceneUndo") || "null"); } catch (_) {}
    if (!snap) return;
    Object.entries(snap).forEach(([e, d]) => hass.callService("light", d.off ? "turn_off" : "turn_on", { entity_id: e, ...(d.off ? {} : d) }));
    try { localStorage.removeItem("panel.sceneUndo"); } catch (_) {}
  },
};
const flash = (b) => { b.classList.remove("ran"); void b.offsetWidth; b.classList.add("ran"); };
function sceneGrid(S) {
  const el = document.createElement("div");
  el.className = "scenes"; el.style.setProperty("--sn", S.length);
  el.innerHTML = S.map((s, i) => `<button class="scene press" data-i="${i}" aria-pressed="false"><div class="si"><ha-icon icon="${esc(s.icon)}"></ha-icon></div><div class="sn">${esc(s.name)}</div></button>`).join("");
  let pend = null, pt = null; // optimistic highlight: the tapped scene shows active at once (3 s) while the bulbs answer
  const hl = (hass) => { const i = pend && Date.now() < pend.until ? pend.i : activeScene(S, hass); el.querySelectorAll(".scene").forEach((b) => { const on = +b.dataset.i === i; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); }); };
  el.querySelectorAll(".scene").forEach((b) => b.addEventListener("click", () => {
    const s = S[+b.dataset.i], hass = Panel.hass; haptic();
    b.classList.remove("ran"); void b.offsetWidth; b.classList.add("ran");
    const was = b.classList.contains("active");
    if (s.toggle && was) { // tapping the active Music scene again ends it (and restores the lamp)
      const off = s.off_entity || s.entity; pend = { i: -1, until: Date.now() + 3000 };
      hass.callService(off.split(".")[0], "turn_on", { entity_id: off });
    } else if (was && !s.toggle && !s.match_entity) { // tapping the active scene again clears it: the lamps go back to what they were before the scene
      pend = { i: -1, until: Date.now() + 3000 }; SceneUndo.restore(hass);
    } else {
      if (!s.match_entity) { if (activeScene(S, hass) < 0) SceneUndo.save(hass); MusicSync.stop(); } // any other scene is a manual takeover
      const night = s.night_variables && Veil.night(), vars = night ? s.night_variables : s.variables;
      pend = { i: +b.dataset.i, until: Date.now() + 3000 };
      hass.callService(s.entity.split(".")[0], "turn_on", { entity_id: s.entity, ...(vars ? { variables: vars } : {}) });
    }
    hl(hass); clearTimeout(pt); pt = setTimeout(() => Panel.hass && hl(Panel.hass), 3100);
  }));
  return { el, sync: hl, destroy() { clearTimeout(pt); } };
}

const Pages = {
  /* Lights: scenes + every lamp (Home's "Lights" category view) */
  lights(p) {
    const el = document.createElement("div"), S = p.scenes || [], sg = sceneGrid(S);
    el.innerHTML = `<div class="sub"></div>${S.length ? `<div class="sec">Scenes</div>` : ""}<div class="sgw"></div><div class="sec">Lights</div><div class="lamps"></div>`;
    el.querySelector(".sgw").replaceWith(sg.el);
    const tiles = (p.lights || []).map((l) => lampTile(l, { flat: true, more: true, onOpen: () => Sheet.push({ type: "light", ...l }) }));
    tiles.forEach((t) => el.querySelector(".lamps").appendChild(t));
    return { title: "Lights", el, destroy: sg.destroy, sync(hass) {
      tiles.forEach((t) => t.update(hass));
      const n = (p.lights || []).filter((l) => hass.states[l.entity]?.state === "on").length;
      el.querySelector(".sub").textContent = n ? `${n} ${n === 1 ? "Light" : "Lights"} On` : "All Off";
      sg.sync(hass);
    } };
  },

  /* one lamp (v4.5): big brightness pill, White | Colour (Colour only on bulbs with a colour mode), kelvin slider + named presets, hue/saturation wheel, favourites, power */
  light(p) {
    const el = document.createElement("div");
    const st0 = Panel.hass.states[p.entity], a = st0?.attributes || {}, modes = a.supported_color_modes || [];
    const kmin = a.min_color_temp_kelvin, kmax = a.max_color_temp_kelvin, hasK = !!(kmin && kmax && modes.includes("color_temp"));
    const colour = modes.some((m) => COLOR_MODES.includes(m));
    const PRE = [["Candle", 2200], ["Warm", 2700], ["Soft", 3500], ["Neutral", 4000], ["Cool", 5000], ["Daylight", 6500]];
    let presets = hasK ? PRE.filter(([, k]) => k >= kmin && k <= kmax) : [];
    const below = hasK ? PRE.filter(([, k]) => k < kmin) : [];
    if (below.length && presets.length && presets[0][1] - kmin > 150) presets.unshift([below[below.length - 1][0], Math.round(kmin / 100) * 100]); // e.g. Tubelight (3000 K min): Warm = 3000
    const FAV = [[255, 69, 58], [255, 159, 10], [48, 209, 88], [100, 210, 255], [10, 132, 255], [255, 55, 95]];
    const grad = hasK ? `linear-gradient(90deg, ${[0, 1, 2, 3, 4, 5].map((i) => kelvinRgb(kmin + ((kmax - kmin) * i) / 5)).join(",")})` : "";
    const icon = `<ha-icon icon="${esc(p.icon || "mdi:lightbulb")}"${p.icon_rotate ? ` style="rotate:${+p.icon_rotate}deg"` : ""}></ha-icon>`;
    el.innerHTML = `<div class="sub"></div><div class="ld">
      <div><div class="bv"></div><div class="pill sld fat" role="slider" aria-label="Brightness"><div class="fl"></div>${icon}</div></div>
      <div class="opts">
        ${colour && hasK ? segHtml("lt", ["White", "Colour"]) : ""}
        <div class="tabs${colour && hasK ? " two" : ""}">
          ${hasK ? `<div class="tab tw on">
            <div class="kel" role="slider" aria-label="Colour temperature" aria-valuemin="${kmin}" aria-valuemax="${kmax}"><div class="kg" style="background:${grad}"></div><div class="kt"><b class="kn"></b></div></div>
            <div class="kps">${presets.map(([n, k]) => `<button class="kp press" data-k="${k}" aria-label="${n} ${k} K"><i style="background:${kelvinRgb(k)}"></i><span>${n}</span></button>`).join("")}</div></div>` : ""}
          ${colour ? `<div class="tab tc${hasK ? "" : " on"}"><div class="wheel" role="application" aria-label="Hue and saturation"><b class="wn"></b></div>
            <div class="favs">${FAV.map((c) => `<button class="fav" data-c="${c}" style="background:rgb(${c})" aria-label="Favourite colour"></button>`).join("")}</div></div>` : ""}
        </div>
        <button class="pw press"><ha-icon icon="mdi:power"></ha-icon><span></span></button>
      </div></div>`;
    const call = (svc, data = {}) => Panel.hass.callService("light", svc, { entity_id: p.entity, ...data });
    const manual = () => { if (MusicSync.cfg?.lamp === p.entity) MusicSync.stop(); }; // choosing a colour / white / power ends the Music mode (brightness alone does not)
    const $ = (s) => el.querySelector(s);
    const drag = { b: false, k: false, w: false }; let block = 0;
    const settle = () => { block = Date.now() + 2500; };
    // brightness pill
    let cur = 0;
    const showB = (v) => { cur = v; $(".pill .fl").style.transform = `scaleY(${v / 100})`; $(".bv").textContent = v >= BRI_OFF ? `${v}%` : "Off"; $(".pill").classList.toggle("off", v < 12); $(".pill").setAttribute("aria-valuenow", v); };
    bindSlider($(".pill"), {
      axis: "y", get: () => cur,
      onInput: (v) => { drag.b = true; showB(v); },
      onCommit: (v, final) => { if (final) { drag.b = false; settle(); haptic(); if (v < BRI_OFF) manual(); setBri(p.entity, v); } else if (v >= BRI_OFF) setBri(p.entity, v); },
    });
    // tabs
    let tab = 0, lastMode = null;
    const setTab = (i) => { tab = i; $(".lt")?.style.setProperty("--i", i); el.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.classList.contains(i ? "tc" : "tw"))); };
    el.querySelectorAll(".lt button").forEach((b) => b.addEventListener("click", () => { haptic(); setTab(+b.dataset.i); }));
    // colour temperature
    let kv = 0, kCur = kmin || 0, kInit = false;
    const showK = (v) => { kv = v; kCur = Math.round((kmin + ((kmax - kmin) * v) / 100) / 50) * 50; const n = $(".kn"); n.style.left = `${v}%`; n.textContent = `${kCur} K`; $(".kel").setAttribute("aria-valuenow", kCur); };
    if (hasK) {
      bindSlider($(".kel"), {
        axis: "x", inset: 38, throttle: 300, get: () => kv,
        onInput: (v) => { drag.k = true; showK(v); },
        onCommit: (v, final) => { if (final) { drag.k = false; settle(); haptic(); } manual(); call("turn_on", { color_temp_kelvin: Math.round((kmin + ((kmax - kmin) * v) / 100) / 50) * 50 }); },
      });
      el.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => { haptic(); manual(); settle(); showK(((+b.dataset.k - kmin) / (kmax - kmin)) * 100); call("turn_on", { color_temp_kelvin: +b.dataset.k }); }));
    }
    // hue / saturation wheel
    let hs = [30, 0];
    const showW = (h, sat) => { hs = [h, sat]; const t = (h * Math.PI) / 180, w = $(".wn"); w.style.left = `${50 + Math.sin(t) * sat / 2}%`; w.style.top = `${50 - Math.cos(t) * sat / 2}%`; w.style.background = hsvCss(h, sat); };
    if (colour) {
      const wheel = $(".wheel"); let wid = null, wlast = 0;
      const at = (e) => { const r = wheel.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        return [(Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360, Math.min(1, Math.hypot(dx, dy) / (r.width / 2)) * 100]; };
      const move = (e, final) => { const [h, sat] = at(e); drag.w = !final; showW(h, sat); manual();
        if (final || Date.now() - wlast > 300) { wlast = Date.now(); call("turn_on", { hs_color: [Math.round(h * 10) / 10, Math.round(sat * 10) / 10] }); } if (final) { settle(); haptic(); } };
      wheel.addEventListener("pointerdown", (e) => { wid = e.pointerId; wheel.setPointerCapture(wid); wheel.classList.add("drag"); move(e, false); });
      wheel.addEventListener("pointermove", (e) => { if (e.pointerId === wid) move(e, false); });
      const end = (e) => { if (e.pointerId !== wid) return; wid = null; wheel.classList.remove("drag"); move(e, true); };
      wheel.addEventListener("pointerup", end); wheel.addEventListener("pointercancel", () => { wid = null; drag.w = false; wheel.classList.remove("drag"); });
      el.querySelectorAll("[data-c]").forEach((b) => b.addEventListener("click", () => { haptic(); manual(); settle(); const c = b.dataset.c.split(",").map(Number), [h, sat] = rgbToHs(c); showW(h, sat); call("turn_on", { rgb_color: c }); }));
    }
    $(".pw").addEventListener("click", () => { haptic(); manual(); call("toggle"); });
    return { title: p.name || a.friendly_name, el, sync(hass) {
      const st = hass.states[p.entity]; if (!st) return;
      const on = st.state === "on", sa = st.attributes, idle = Date.now() > block;
      // the big value already says "Off": the subtitle only adds information (music / white temperature / colour / no response)
      $(".sub").textContent = st.state === "unavailable" ? "No Response" : on ? (MusicSync.active(hass, p.entity) ? "Music" : sa.color_mode === "color_temp" ? `${sa.color_temp_kelvin} K` : "Colour") : "";
      $(".pill").style.setProperty("--lc", on ? lightColor(st) : "#fff");
      if (!drag.b && idle) showB(briPct(st));
      $(".pw").classList.toggle("on", on); $(".pw span").textContent = on ? "Turn Off" : "Turn On";
      if (on && sa.color_mode !== lastMode) { lastMode = sa.color_mode; if (colour && hasK) setTab(COLOR_MODES.includes(sa.color_mode) ? 1 : 0); }
      if (hasK) {
        if (on && sa.color_temp_kelvin && !drag.k && idle) { kInit = true; showK(clamp(((sa.color_temp_kelvin - kmin) / (kmax - kmin)) * 100, 0, 100)); }
        else if (!kInit && !drag.k) { kInit = true; showK(50); }
        el.querySelectorAll("[data-k]").forEach((b) => b.classList.toggle("sel", on && sa.color_mode === "color_temp" && Math.abs(+b.dataset.k - sa.color_temp_kelvin) <= 120));
      }
      if (colour) {
        if (on && sa.hs_color && !drag.w && idle) showW(sa.hs_color[0], sa.hs_color[1]);
        el.querySelectorAll("[data-c]").forEach((b) => { const [h, sat] = rgbToHs(b.dataset.c.split(",").map(Number)); b.classList.toggle("sel", on && COLOR_MODES.includes(sa.color_mode) && !!sa.hs_color && hueDist(sa.hs_color[0], h) <= 10 && Math.abs(sa.hs_color[1] - sat) <= 18); });
      }
    } };
  },

  /* Settings (v4.22): an iPadOS Settings page, modelled on Display & Brightness. Inset grouped lists; Appearance as two
     thumbnails of this panel (Light / Dark) with radio checks + an Automatic switch, as iOS does; Brightness slider +
     Auto-Brightness; Idle Screen with a "Start After" disclosure row (pushes a checked list, like Auto-Lock), Dim at Night
     (StandBy Night Mode) and a tinted action row. Chevrons only on rows that navigate; whole switch rows are the target. */
  settings(p) {
    const el = document.createElement("div");
    const bl = p.backlight || "input_select.panel_backlight_override", bn = p.backlight_pct || "input_number.panel_backlight_pct";
    const hasBL = !!(Panel.hass.states[bl] && Panel.hass.states[bn]);
    const ent = p.appearance || "input_select.panel_appearance";
    const SC = p.scenes || LIGHTS.scenes, sg = sceneGrid(SC);
    el.innerHTML = `${SC.length ? `<div class="sec">Scenes</div><div class="sgw"></div>` : ""}
      <div class="acts2"><button class="act2 press" data-a="lights"><span class="si2"><ha-icon icon="mdi:lightbulb-off-outline"></ha-icon></span>All Lights Off</button><button class="act2 press" data-a="devices"><span class="si2"><ha-icon icon="mdi:power"></ha-icon></span>All Devices Off</button></div>
      <div class="sgrid"><div class="scol">
      ${hasBL ? `<div class="sec">Brightness</div>
      <div class="group">
        <div class="row brow"><ha-icon class="bi" icon="mdi:brightness-5"></ha-icon><div class="bbar sld med" role="slider" aria-label="Brightness"><div class="tr"><div class="fl"></div></div></div><ha-icon class="bi big" icon="mdi:brightness-7"></ha-icon></div>
        <button class="row btn" data-t="bright" role="switch"><span class="lbl">Auto-Brightness</span><span class="sw2 bauto"></span></button>
      </div>
` : ""}
      <div class="sec">Appearance</div>
      ${segHtml("apx", ["Light", "Dark", "Automatic"])}
      </div><div class="scol">
      <div class="sec">Idle Screen</div>
      <div class="group">
        <button class="row btn" data-a="after"><span class="lbl">Start After</span><span class="val iv"></span><ha-icon class="chev" icon="mdi:chevron-right"></ha-icon></button>
        <button class="row btn two" data-t="night" role="switch"><span class="lbl">Dim at Night<small>${nightWindow()}</small></span><span class="sw2 ndim"></span></button>
        <button class="row btn act" data-a="preview"><span class="lbl">Show Idle Screen Now</span></button>
      </div>
      </div></div>
      <div class="ver">Panel ${PANEL_VERSION}</div>`;
    const $ = (s) => el.querySelector(s);
    // v4.22.3 Scenes (the Lights sheet's options) live here now; the lamps themselves stay on the main page only.
    $(".sgw")?.replaceWith(sg.el);
    const sw = (row, on) => { row.querySelector(".sw2").classList.toggle("on", on); row.setAttribute("aria-checked", String(on)); };
    // Appearance: the effective look = the HA automation's rule (Dark if chosen, or Automatic and the sun is down)
    let mode = Panel.hass.states[ent]?.state || "Automatic", pend = 0;
    const OPTS = ["Light", "Dark", "Automatic"];
    const paintApp = () => { const i = OPTS.indexOf(mode), g = $(".apx"); g.style.setProperty("--i", Math.max(i, 0)); g.classList.toggle("dis", i < 0); g.querySelectorAll("button").forEach((b, k) => b.classList.toggle("sel", k === i)); };
    const setMode = (m) => { mode = m; pend = Date.now() + 3000; paintApp(); if (Panel.hass.states[ent]) Panel.hass.callService("input_select", "select_option", { entity_id: ent, option: m }); };
    el.querySelectorAll(".apx button").forEach((b) => b.addEventListener("click", () => { haptic(); setMode(OPTS[+b.dataset.i]); }));
    $("[data-a=lights]").addEventListener("click", (e) => { haptic(); MusicSync.stop(); Panel.hass.callService("script", "turn_on", { entity_id: "script.panel_all_off" }); flash(e.currentTarget); });
    $("[data-a=devices]").addEventListener("click", (e) => { haptic(); Panel.hass.callService("script", "turn_on", { entity_id: "script.panel_all_off" }); MusicSync.stop(); Bed.irOn(Panel.hass).forEach((c) => IR.setPower(c, false)); flash(e.currentTarget); });
    // Brightness (iPadOS Display & Brightness): slider = manual level, Auto-Brightness = the schedule (adaptive by day, dim at night)
    let bDrag = false, bCur = 50, bAuto = true;
    const bShow = (v) => { bCur = v; $(".bbar .fl").style.transform = `scaleX(${clamp(v, 0, 100) / 100})`; $(".bbar").setAttribute("aria-valuenow", v); };
    const bPaint = () => { sw($("[data-t=bright]"), bAuto); $(".bbar").classList.toggle("auto", bAuto); };
    if (hasBL) {
      bindSlider($(".bbar"), {
        get: () => bCur, throttle: 250,
        onInput: (v) => { bDrag = true; bAuto = false; bPaint(); bShow(Math.max(3, v)); },
        onCommit: (v, final) => {
          if (final) { bDrag = false; haptic(); }
          Panel.hass.callService("input_number", "set_value", { entity_id: bn, value: Math.max(3, v) });
          if (Panel.hass.states[bl]?.state !== "Manual") Panel.hass.callService("input_select", "select_option", { entity_id: bl, option: "Manual" });
        },
      });
      $("[data-t=bright]").addEventListener("click", () => {
        haptic(); bAuto = !bAuto; bPaint();
        Panel.hass.callService("input_select", "select_option", { entity_id: bl, option: bAuto ? "Schedule" : "Manual" });
      });
    }
    // Idle Screen
    const paintIdle = () => { $(".iv").textContent = idleLabel(Prefs.get("idle")); sw($("[data-t=night]"), !!Prefs.get("nightDim")); };
    $("[data-a=after]").addEventListener("click", () => { haptic(); Sheet.push({ type: "idle" }); });
    $("[data-t=night]").addEventListener("click", () => { haptic(); Prefs.set("nightDim", !Prefs.get("nightDim")); paintIdle(); });
    $("[data-a=preview]").addEventListener("click", () => { Sheet.close(); setTimeout(() => Ambient.show(true), 350); });
    paintIdle();
    return { title: "Settings", destroy: sg.destroy, wide: innerWidth >= 960 ? 920 : 0, el, sync(hass) {
      const st = hass.states[ent];
      $(".apx").style.opacity = st ? "" : ".4";
      if (st && Date.now() > pend) mode = st.state;
      sg.sync(hass);
      paintApp(); paintIdle(); // paintIdle: back from the Start After list
      if (hasBL && !bDrag) { bAuto = hass.states[bl]?.state !== "Manual"; bPaint(); bShow(+hass.states[bn]?.state || 50); }
    } };
  },

  /* Settings › Start After (v4.22): a checked list, like Auto-Lock. Choosing stays on the page (iOS); Back returns. */
  idle() {
    const el = document.createElement("div");
    el.innerHTML = `<div class="group">${IDLE_OPTS.map(([v]) => `<button class="row btn sel-row" data-v="${v}" role="radio"><span class="lbl">${idleLabel(v)}</span><ha-icon class="chk" icon="mdi:check"></ha-icon></button>`).join("")}</div>`;
    const paint = () => el.querySelectorAll("[data-v]").forEach((b) => { const on = +b.dataset.v === Prefs.get("idle"); b.classList.toggle("sel", on); b.setAttribute("aria-checked", String(on)); });
    el.querySelectorAll("[data-v]").forEach((b) => b.addEventListener("click", () => { haptic(); Prefs.set("idle", +b.dataset.v); paint(); }));
    paint();
    return { title: "Start After", wide: innerWidth >= 960 ? 920 : 0, el, sync() { paint(); } };
  },

  /* v4.25 AC (Samsung, over IR), design ACSheet2: temperature − / + on the left (16–30, clamped, one IR frame per burst of taps); Mode, Fan Speed, Swing and (Cool only)
     Cool Option on the right, all tinted by the mode; Turn Off After (the board's off-timer) and Turn On / Off. Dimmed while the AC is off (choosing a mode turns it on).
     Leaving Cool, or changing the fan speed while an option is on, resets the option to Normal (as the remote does); Comfort sets the blower to Low, Single User sets swing Up and Down. */
  ac(p) {
    const el = document.createElement("div"), E = p.entity, cfg = { type: "ac", entity: E }, W = innerWidth >= 960 ? 920 : innerWidth >= 800 ? 760 : 0;
    const grp = (cls, t, L) => `<div class="ig ${cls}"><div class="sec">${t}</div>${segHtml(cls, L)}</div>`;
    el.innerHTML = `<div class="sub"></div><div class="acg">
      <div class="tpc"><button class="rb xl press" data-d="1" aria-label="Warmer"><ha-icon icon="mdi:plus"></ha-icon></button><div class="tv2" aria-live="polite"></div><button class="rb xl press" data-d="-1" aria-label="Cooler"><ha-icon icon="mdi:minus"></ha-icon></button></div>
      <div class="acr">${grp("am", "Mode", AC_MODES.map((m) => m[1]))}${grp("af", "Fan Speed", AC_FAN.map((m) => m[1]))}${grp("as", "Swing", AC_SWING.map((m) => m[1]))}${p.option ? grp("ao", "Cool Option", AC_OPT) : ""}
        <div class="acf">${p.timer ? `<div class="group tg"><button class="row btn" data-a="timer"><span class="lbl">Turn Off After</span><span class="val tv"></span><ha-icon class="chev" icon="mdi:chevron-right"></ha-icon></button></div>` : ""}
        <button class="pw pwb press"><ha-icon icon="mdi:power"></ha-icon><span></span></button></div></div></div>`;
    const $ = (s) => el.querySelector(s), call = (svc, d) => IR.call(E, "climate", svc, { entity_id: E, ...d });
    const v = { on: false, mode: "cool", t: 24, fan: 0, swing: 0, opt: 0 };
    let block = 0, tT = null, rs = null, pg = null;
    // after a tap the sheet ignores HA for 2.5 s (no jumping back), then re-reads it (v4.24.3)
    const settle = () => { block = Date.now() + 2500; clearTimeout(rs); rs = setTimeout(() => Panel.hass && pg.sync(Panel.hass), 2600); };
    const setSeg = (cls, i) => { const g = $(`.${cls}`); if (!g) return; g.style.setProperty("--i", Math.max(i, 0)); g.classList.toggle("dis", i < 0); g.querySelectorAll("button").forEach((b, k) => b.classList.toggle("sel", k === i)); };
    const paint = () => {
      const tint = v.on ? AC_TINT[v.mode] || AC_TINT.cool : AC_TINT.cool, acg = $(".acg");
      acg.style.setProperty("--tn", tint); acg.classList.toggle("off", !v.on);
      $(".tv2").textContent = `${v.t}°`;
      $("[data-d='1']").classList.toggle("lim", v.t >= AC_T[1]); $("[data-d='-1']").classList.toggle("lim", v.t <= AC_T[0]);
      setSeg("am", v.on ? AC_MODES.findIndex((m) => m[0] === v.mode) : -1);
      setSeg("af", v.fan); setSeg("as", v.swing);
      const ao = $(".ao"); if (ao) { ao.style.display = v.mode === "cool" ? "" : "none"; setSeg("ao", v.opt); }
      $(".pw").classList.toggle("on", !v.on); $(".pw span").textContent = v.on ? "Turn Off" : "Turn On";
    };
    const flushT = () => { if (tT == null) return; clearTimeout(tT); tT = null; const cur = Panel.hass?.states[E]?.attributes.temperature; if (Math.round(cur) !== v.t) call("set_temperature", { temperature: v.t }); };
    const sendT = () => { clearTimeout(tT); tT = setTimeout(flushT, 500); };
    el.querySelectorAll("[data-d]").forEach((b) => b.addEventListener("click", () => {
      const t = clamp(v.t + +b.dataset.d, AC_T[0], AC_T[1]); if (t === v.t) return; // at 16 / 30 nothing changes and nothing is sent
      haptic(); settle(); v.t = t; paint(); sendT();
    }));
    const seg = (cls, L, fn) => el.querySelectorAll(`.${cls} button`).forEach((b) => b.addEventListener("click", () => { const i = +b.dataset.i; haptic(); settle(); fn(i, L[i]); paint(); }));
    seg("am", AC_MODES, (i, [m]) => { if (v.on && v.mode === m) return; v.on = true; v.mode = m; if (m !== "cool") v.opt = 0; call("set_hvac_mode", { hvac_mode: m }); });
    seg("af", AC_FAN, async (i, [f]) => {
      if (v.on === false || v.fan === i && !v.opt) return; const reset = v.opt; v.fan = i; v.opt = 0;
      if (reset && p.option) await IR.call(E, "select", "select_option", { entity_id: p.option, option: "Normal" });
      call("set_fan_mode", { fan_mode: f });
    });
    seg("as", AC_SWING, (i, [s]) => { if (!v.on || v.swing === i) return; v.swing = i; call("set_swing_mode", { swing_mode: s }); });
    if (p.option) seg("ao", AC_OPT.map((o) => [o]), (i, [o]) => {
      if (!v.on || v.opt === i) return; v.opt = i; if (i === 1) v.fan = 1; if (i === 2) v.swing = 1;
      IR.call(E, "select", "select_option", { entity_id: p.option, option: o });
    });
    $("[data-a=timer]")?.addEventListener("click", () => { if (!v.on) return; haptic(); Sheet.push({ type: "irtimer", entity: p.timer, dev: E, wide: W }); });
    $(".pw").addEventListener("click", () => { haptic(); settle(); v.on = !v.on; paint(); IR.setPower(cfg, v.on); });
    return pg = { title: p.title || "AC", el, wide: W, destroy() { flushT(); clearTimeout(rs); }, sync(hass) {
      const st = hass.states[E]; if (!st) return;
      const a = st.attributes, left = IR.short(IR.left(hass, p.left)), bad = IR.bad(st), on = IR.isOn(cfg, st);
      const sub = bad ? "Not responding" : IR.pending(E) ? "Sending…" : !on ? "Off" : `${st.state === "fan_only" ? "Fan only" : `${AC_VERB[st.state] || "Cooling to"} ${Math.round(a.temperature)}°`}${left ? `. Off in ${left}` : ""}`;
      if ($(".sub").textContent !== sub) $(".sub").textContent = sub;
      $(".tv").textContent = left && on ? `${left} left` : "Never";
      $(".tg")?.classList.toggle("dim2", !on);
      el.classList.toggle("na", bad);
      if (Date.now() < block) return;
      v.on = on; if (on) { v.mode = st.state; IR.lastMode(st.state); }
      if (a.temperature != null) v.t = clamp(Math.round(a.temperature), AC_T[0], AC_T[1]);
      v.fan = AC_FAN.findIndex((m) => m[0] === a.fan_mode); v.swing = AC_SWING.findIndex((m) => m[0] === a.swing_mode);
      v.opt = p.option && st.state === "cool" ? Math.max(0, AC_OPT.indexOf(hass.states[p.option]?.state)) : 0;
      paint();
    } };
  },

  /* v4.25 Fan (Atomberg, over IR), design FanSheet2: five-step speed bar, Boost / Sleep (exclusive, tap again to leave, turning one on powers the fan on, picking a speed clears it),
     Turn Off After, Turn On / Off. Boost / Sleep have no state on the fan: the remote's buttons are toggles with no feedback, so the panel keeps the assumed mode in
     input_select.panel_fan_mode (packages/panel.yaml; cleared by an automation when the fan turns off or its speed changes). */
  fan(p) {
    const el = document.createElement("div"), E = p.entity, cfg = { type: "fan", entity: E };
    const mb = (k, icon, n) => (p[k] ? `<button class="mdb press" data-m="${n}" aria-pressed="false"><ha-icon icon="${icon}"></ha-icon><span class="mn">${n}</span><span class="ms"></span></button>` : "");
    el.innerHTML = `<div class="sub"></div><div class="fgd">
      <div class="fl2"><div class="sn2"><b></b><span> of 5</span></div><div class="steps" role="radiogroup" aria-label="Speed">${[1, 2, 3, 4, 5].map((n) => `<button data-n="${n}" role="radio" aria-label="Speed ${n} of 5"></button>`).join("")}</div></div>
      <div class="fr"><div class="mds">${mb("boost", "mdi:fan-plus", "Boost")}${mb("sleep", "mdi:power-sleep", "Sleep")}</div>
        <div class="acf fcf">${p.timer ? `<div class="group tg"><button class="row btn" data-a="timer"><span class="lbl">Turn Off After</span><span class="val tv"></span><ha-icon class="chev" icon="mdi:chevron-right"></ha-icon></button></div>` : ""}
        <button class="pw pwb press"><ha-icon icon="mdi:power"></ha-icon><span></span></button></div></div></div>`;
    const $ = (s) => el.querySelector(s);
    const v = { on: false, sp: 0, mode: "" };
    let block = 0, rs = null, pg = null;
    const settle = () => { block = Date.now() + 2500; clearTimeout(rs); rs = setTimeout(() => Panel.hass && pg.sync(Panel.hass), 2600); };
    const setMode = (m) => p.mode && Panel.hass?.callService("input_select", "select_option", { entity_id: p.mode, option: m || "None" }, undefined, false)?.catch?.(() => {});
    const paint = () => {
      $(".sn2 b").textContent = v.on ? v.sp || "–" : "0";
      el.querySelectorAll("[data-n]").forEach((b) => { const x = v.on && +b.dataset.n <= v.sp; b.classList.toggle("on", x); b.setAttribute("aria-checked", String(v.on && +b.dataset.n === v.sp)); });
      el.querySelectorAll("[data-m]").forEach((b) => { const x = v.on && v.mode === b.dataset.m; b.classList.toggle("on", x); b.setAttribute("aria-pressed", String(x)); b.querySelector(".ms").textContent = x ? "On" : "Off"; });
      $(".fgd").classList.toggle("off", !v.on);
      $(".pw").classList.toggle("on", !v.on); $(".pw span").textContent = v.on ? "Turn Off" : "Turn On";
    };
    el.querySelectorAll("[data-n]").forEach((b) => b.addEventListener("click", () => {
      const n = +b.dataset.n; if (v.on && v.sp === n && !v.mode) return; haptic(); settle(); v.on = true; v.sp = n; v.mode = ""; paint();
      IR.call(E, "fan", "set_percentage", { entity_id: E, percentage: n * 20 }).then(() => setMode(""));
    }));
    el.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", async () => {
      const m = b.dataset.m, was = v.on && v.mode === m; haptic(); settle();
      const btn = p[m.toLowerCase()], wasOn = v.on; v.mode = was ? "" : m; v.on = true; paint();
      if (!wasOn) { await IR.call(E, "fan", "turn_on", { entity_id: E }); await new Promise((r) => setTimeout(r, 500)); }
      await IR.call(E, "button", "press", { entity_id: btn }); settle(); setMode(v.mode);
    }));
    $("[data-a=timer]")?.addEventListener("click", () => { if (!v.on) return; haptic(); Sheet.push({ type: "irtimer", entity: p.timer, dev: E }); });
    $(".pw").addEventListener("click", () => { haptic(); settle(); v.on = !v.on; paint(); IR.setPower(cfg, v.on); });
    return pg = { title: p.title || "Fan", el, destroy() { clearTimeout(rs); }, sync(hass) {
      const st = hass.states[E]; if (!st) return;
      const left = IR.short(IR.left(hass, p.left)), on = IR.isOn(cfg, st), m = IR.fanMode(p, hass), sp = IR.speed(st);
      const sub = IR.bad(st) ? "Not responding" : IR.pending(E) ? "Sending…" : !on ? "Off" : m ? `${m} mode on` : `On at speed ${sp || "?"} of 5`;
      if ($(".sub").textContent !== sub) $(".sub").textContent = sub;
      $(".tv").textContent = left && on ? `${left} left` : "Never";
      $(".tg")?.classList.toggle("dim2", !on);
      if (Date.now() < block) return;
      v.on = on; v.sp = sp; v.mode = on ? m : ""; paint();
    } };
  },

  /* v4.24 "Turn Off After": the board's off-timer (select.*_off_timer) as a checked list, like Start After / Auto-Lock */
  irtimer(p) {
    const el = document.createElement("div"), opts = Panel.hass.states[p.entity]?.attributes.options || [];
    el.innerHTML = `<div class="group">${opts.map((o) => `<button class="row btn" data-v="${esc(o)}" role="radio"><span class="lbl">${esc(timerLabel(o))}</span><ha-icon class="chk" icon="mdi:check"></ha-icon></button>`).join("")}</div>`;
    let pend = null, pt = 0;
    const paint = (hass) => { const cur = Date.now() < pt ? pend : hass.states[p.entity]?.state; el.querySelectorAll("[data-v]").forEach((b) => { const on = b.dataset.v === cur; b.classList.toggle("sel", on); b.setAttribute("aria-checked", String(on)); }); };
    el.querySelectorAll("[data-v]").forEach((b) => b.addEventListener("click", () => { haptic(); pend = b.dataset.v; pt = Date.now() + 2500; paint(Panel.hass); IR.call(p.dev || p.entity, "select", "select_option", { entity_id: p.entity, option: pend }); }));
    return { title: "Turn Off After", el, wide: p.wide, sync: paint };
  },

  /* Weather: the detail behind the main-page weather widget (HIG Widgets: tapping opens the app at the relevant place;
     Charting data: keep the glance simple, let people choose when they want detail). Now, 24 h, all days, conditions. */
  weather(p) {
    const el = document.createElement("div"), h24 = !!p.hour24;
    el.innerHTML = `<div class="wnow"><div class="tp"></div><div class="cd"></div><div class="hl"></div></div>
      <div class="sec">Hourly Forecast</div><div class="wcard" style="padding:14px 0"><div class="hscroll">${'<div class="hc"><div class="sk" style="width:40px;height:96px"></div></div>'.repeat(8)}</div></div>
      <div class="sec dsec">Daily Forecast</div><div class="wcard days">${'<div class="dr"><div class="sk" style="height:14px;grid-column:1/-1"></div></div>'.repeat(5)}</div>
      ${p.aqi ? `<div class="aqw"><div class="sec">Air Quality</div><div class="wcard">
        <div class="aqval"><div class="aqh"><span class="aqv"></span><span class="aqk"></span></div><div class="aqbar"><i></i></div><div class="aqs"></div></div>
        <div class="aqld"><div class="sk" style="width:150px;height:34px"></div><div class="sk" style="height:6px;margin:12px 0 14px;border-radius:3px"></div><div class="sk" style="height:14px;width:90%"></div></div>
        <div class="aqs aqun"></div></div></div>` : ""}
      <div class="sec">Conditions</div><div class="tiles"></div>
      <div class="attr"></div>`;
    const $ = (s) => el.querySelector(s);
    let hourly = null, daily = null, sigH = "", sigD = "";
    const night = (dt) => { const s = Panel.hass.states["sun.sun"]; if (!s) return false; const hf = (d) => d.getHours() + d.getMinutes() / 60, r = hf(new Date(s.attributes.next_rising)), t = hf(new Date(s.attributes.next_setting)); return hf(dt) < r || hf(dt) >= t; };
    const paint = () => {
      if (hourly) {
        const H = hourly.filter((f) => new Date(f.datetime) > Date.now() - 3600e3).slice(0, 24), s = JSON.stringify(H.map((f) => [f.datetime, f.condition, f.temperature, f.precipitation_probability]));
        if (s !== sigH) { sigH = s; $(".hscroll").innerHTML = H.map((f, i) => { const [ic, col] = wxIcon(f.condition === "clear-night" ? "sunny" : f.condition, night(new Date(f.datetime))), pp = f.precipitation_probability;
          return `<div class="hc"><div class="l">${hourName(f.datetime, i, h24)}</div><ha-icon icon="${ic}" style="color:${col}"></ha-icon><div class="p">${pp >= 20 ? pp + "%" : ""}</div><div class="t">${r0(f.temperature)}°</div></div>`; }).join(""); }
      }
      if (daily?.length) {
        const D = daily.slice(0, 10), s = JSON.stringify(D.map((d) => [d.datetime, d.condition, d.temperature, d.templow]));
        if (s !== sigD) { sigD = s; $(".dsec").textContent = `${D.length}-Day Forecast`;
          const lo = Math.min(...D.map((d) => d.templow ?? d.temperature)), hi = Math.max(...D.map((d) => d.temperature)), span = Math.max(1, hi - lo);
          $(".days").innerHTML = D.map((d, i) => { const [ic, col] = wxIcon(d.condition === "clear-night" ? "sunny" : d.condition, false), l = d.templow ?? d.temperature, t = d.temperature;
            return `<div class="dr"><div class="n">${dayName(d.datetime, i)}</div><ha-icon icon="${ic}" style="color:${col}"></ha-icon><div class="lo">${r0(l)}°</div>
              <div class="rbar"><i style="left:${((l - lo) / span) * 100}%;width:${Math.max(6, ((t - l) / span) * 100)}%"></i>${dayName(d.datetime, i) === "Today" ? `<b class="nd" data-l="${l}" data-t="${t}" data-lo="${lo}" data-span="${span}"></b>` : ""}</div><div class="hi">${r0(t)}°</div></div>`; }).join("");
          placeDot($(".days"), Panel.hass.states[p.weather]?.attributes.temperature); }
      }
    };
    let sync0 = () => {}; // cached forecasts call back synchronously, before pg exists
    const u1 = subscribeForecast(Panel.hass, p.weather, "hourly", (d) => { hourly = d; paint(); });
    const u2 = subscribeForecast(Panel.hass, p.weather, "daily", (d) => { daily = d; paint(); sync0(); });
    const pg = { title: p.location || "Weather", el, destroy() { u1(); u2(); clearTimeout(pg._aqt); }, sync(hass) {
      const ws = hass.states[p.weather]; if (!ws) return;
      const a = ws.attributes, t = daily?.[0];
      $(".tp").textContent = `${r0(a.temperature)}°`;
      $(".cd").textContent = COND[ws.state] || ws.state;
      $(".hl").textContent = t ? `H:${r0(t.temperature)}°  L:${r0(t.templow)}°` : "";
      placeDot($(".days"), a.temperature);
      const wind = a.wind_speed != null ? `${r0(a.wind_speed)} ${a.wind_speed_unit || ""}` : "–";
      const tiles = [
        ["mdi:water-percent", "Humidity", a.humidity != null ? `${r0(a.humidity)}%` : "–", a.dew_point != null ? `Dew point ${r0(a.dew_point)}°` : ""],
        ["mdi:weather-windy", "Wind", wind, a.wind_bearing != null ? `From the ${COMPASS[Math.round(a.wind_bearing / 45) % 8]}` : ""],
        ["mdi:white-balance-sunny", "UV Index", a.uv_index != null ? String(r0(a.uv_index)) : "–", uvLabel(a.uv_index)],
        ["mdi:gauge", "Pressure", a.pressure != null ? `${r0(a.pressure)}` : "–", a.pressure_unit || ""],
      ];
      const s = JSON.stringify(tiles);
      if (s !== pg._s) { pg._s = s; $(".tiles").innerHTML = tiles.map(([ic, k, v, sub]) => `<div class="tile"><div class="k"><ha-icon icon="${ic}"></ha-icon>${esc(k)}</div><div class="v">${esc(v)}</div><div class="s">${esc(sub)}</div></div>`).join(""); }
      if (p.aqi) { // India AQI: value, category, position on the CPCB scale (6 equal bands), main pollutant, PM in µg/m³, station. Section always present (loading / unavailable states)
        const st = aqiState(hass, p.aqi), q = st.q, show = (c, on) => ($(c).style.display = on ? "" : "none");
        show(".aqval", st.mode === "value"); show(".aqld", st.mode === "loading"); show(".aqun", st.mode === "unavailable");
        clearTimeout(pg._aqt); if (st.wait) pg._aqt = setTimeout(() => pg.sync(Panel.hass), st.wait + 50);
        if (st.mode === "unavailable") $(".aqun").textContent = `No reading from the ${st.station || "nearest"} station right now.`;
        if (q) { const lo = q.i ? AQI_CATS[q.i - 1][0] : 0, f = (q.i + clamp((q.v - lo) / (AQI_CATS[q.i][0] - lo), 0, 1)) / 6;
          $(".aqv").textContent = q.v; $(".aqk").textContent = q.name; $(".aqk").style.color = q.col; $(".aqbar i").style.left = `${f * 100}%`;
          const pm = (k) => (isNaN(+q.a[k]) ? null : Math.round(+q.a[k]));
          $(".aqs").textContent = `${q.a.dominant || "PM2.5"} is the main pollutant now. PM2.5 ${pm("pm25") ?? "–"} µg/m³ · PM10 ${pm("pm10") ?? "–"} µg/m³. India AQI from the ${q.a.station || "nearest"} station, updated hourly.`; }
      }
      const at = (a.attribution || "").replace(/^Weather forecast from /, "Data: ").replace(/, delivered by .*$/, "") + (p.aqi && aqiState(hass, p.aqi).mode === "value" ? " · Air: CPCB via WAQI" : "");
      if ($(".attr").textContent !== at) $(".attr").textContent = at;
    } };
    sync0 = () => pg.sync(Panel.hass);
    return pg;
  },

  /* Spotify (v4.6): playlists via media_player/browse_media, "Recently Played" tracks, and "Up Next" derived only for a playlist/album started from this panel.
     The panel's own Recent list sits on top of Playlists. Covers load from Spotify's CDN, lazily and only while visible: the one remote-image exception (DESIGN.md §4).
     The entity only reports BROWSE_MEDIA / PLAY_MEDIA while a device has a session (idle = SELECT_SOURCE only), so with no session the sheet says so and
     tapping a row first selects the last used device, waits for the session, then plays. */
  spotify(p) {
    const el = document.createElement("div"), ent = p.entity, PL = "spotify://current_user_playlists", RP = "spotify://current_user_recently_played";
    const kind = (t) => (/playlist/.test(t) ? "Playlist" : /album/.test(t) ? "Album" : /track/.test(t) ? "Track" : /artist/.test(t) ? "Artist" : /episode/.test(t) ? "Episode" : "");
    const realQ = SPX.has("queue"), canQ = SPX.has("add_to_queue");
    el.innerHTML = `<div class="group"><button class="row btn" data-a="dev"><ha-icon class="ri" icon="mdi:speaker-wireless"></ha-icon><span class="lbl dl"></span><ha-icon class="chev" icon="mdi:chevron-right"></ha-icon></button>
</div>
      <div class="note"></div>
      ${segHtml("spseg", ["Playlists", "Recently Played", "Up Next"])}
      <div class="tabs">
        <div class="tab on"><div class="rcw"><div class="sec">Recent</div><div class="group rcg"></div></div><div class="sec">Your Playlists</div><div class="group plg"></div><div class="foot plf"></div></div>
        <div class="tab"><div class="group rpg"></div></div>
        <div class="tab"><div class="group upg"></div><div class="foot">${realQ ? `Add songs with <ha-icon icon="mdi:playlist-plus" style="--mdc-icon-size:16px;vertical-align:-3px"></ha-icon> on a track. Spotify doesn’t let remotes remove or reorder songs.` : "The rest of the playlist you started from this panel."}</div></div>
      </div>`;
    const $ = (s) => el.querySelector(s), seg = $(".spseg");
    const io = new IntersectionObserver((es) => es.forEach((e) => { // covers exist only while their row is on screen: bounded memory on this tablet
      const th = e.target;
      if (e.isIntersecting) { if (!th.querySelector("img") && th.dataset.src) { const im = new Image(); im.decoding = "async"; im.referrerPolicy = "no-referrer"; im.alt = ""; im.onload = () => th.classList.add("ld"); im.onerror = () => im.remove(); im.src = th.dataset.src; th.appendChild(im); } }
      else { th.querySelector("img")?.remove(); th.classList.remove("ld"); }
    }), { rootMargin: "160px 0px" });
    const isQ = (it) => canQ && /^spotify:(track|episode):/.test(it.id || "");
    const rowHtml = (it, i, btn, icon, q) => `<${btn ? "button" : "div"} class="row${btn ? " btn" : ""} spr" data-i="${i}"><span class="th" data-src="${esc(it.thumb)}"><ha-icon icon="${icon}"></ha-icon></span>
      <span class="tx"><span class="nm">${esc(it.title)}</span>${it.artist ? `<span class="sb ar">${esc(it.artist)}</span>` : kind(it.type) ? `<span class="sb">${kind(it.type)}</span>` : ""}</span>
      ${q && isQ(it) ? `<span class="qa" role="button" aria-label="Add to Up Next"><ha-icon icon="mdi:playlist-plus"></ha-icon></span>` : ""}</${btn ? "button" : "div"}>`;
    const fill = (g, items, btn = true, icon = "mdi:playlist-music", q = false) => { // repaint only when the list changed
      const sig = JSON.stringify(items.map((x) => x.id)); if (g._sig === sig) return; g._sig = sig; g._items = items;
      g.querySelectorAll(".th").forEach((t) => io.unobserve(t));
      g.innerHTML = items.length ? items.map((it, i) => rowHtml(it, i, btn, icon, q)).join("") : "";
      g.querySelectorAll(".th").forEach((t) => io.observe(t));
    };
    const skel = (g) => { g._sig = "sk"; g.innerHTML = '<div class="row" style="min-height:64px"><span class="sk" style="width:48px;height:48px;border-radius:10px"></span><span class="sk" style="flex:1;height:16px"></span></div>'.repeat(5); };
    const empty = (g, msg) => { g._sig = "empty:" + msg; g._items = []; g.innerHTML = `<div class="spempty">${esc(msg)}</div>`; };
    let noteT = null;
    const note = (msg) => { $(".note").textContent = msg; clearTimeout(noteT); noteT = setTimeout(() => { $(".note").textContent = ""; }, 4000); };
    // tabs (without the queue service, Up Next only exists while it can be derived)
    let tab = 0, hasUp = false;
    const setTab = (i) => { tab = i; seg.style.setProperty("--i", i); el.querySelectorAll(".tabs > .tab").forEach((t, k) => t.classList.toggle("on", k === i)); if (i === 1) loadRecent(); if (i === 2) loadQueue(); };
    seg.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { haptic(); setTab(+b.dataset.i); }));
    const setUp = (items) => {
      hasUp = realQ || items.length > 0; seg.classList.toggle("two", !hasUp); seg.style.setProperty("--n", hasUp ? 3 : 2);
      if (realQ) return;
      if (hasUp) fill($(".upg"), items, false, "mdi:music-note"); else if (tab === 2) setTab(0);
    };
    setUp([]);
    // playlists, recently played
    const state = () => Panel.hass.states[ent], can = () => feat(state(), MPF.BROWSE_MEDIA);
    const loaded = { pl: false, rp: false }; let alive = true;
    const loadPlaylists = () => {
      if (loaded.pl) return; loaded.pl = true; // an error is not retried until the sheet is reopened
      const g = $(".plg"); if (!g._sig || g._sig.startsWith("empty:")) skel(g);
      SP.list(ent, PL, PL, (items, stale, err) => {
        if (!alive) return;
        if (err) { empty(g, "Couldn’t load your playlists. Try again in a moment."); return; }
        if (!items.length) empty(g, "No playlists to show."); else fill(g, items);
        $(".plf").textContent = items.length >= 48 ? "Showing the first 48 playlists." : "";
      });
    };
    const loadRecent = () => {
      const g = $(".rpg");
      if (!can() && !SP.cache.get(RP)) { if (!g._sig) empty(g, "Recently played tracks appear once Spotify is playing on a device."); return; }
      if (loaded.rp) return; loaded.rp = true;
      if (!g._sig || g._sig.startsWith("empty:")) skel(g);
      SP.list(ent, RP, RP, (items, stale, err) => {
        if (!alive) return;
        if (err) { empty(g, "Couldn’t load your recent tracks. Try again in a moment."); return; }
        const seen = new Set(), uniq = items.filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 24);
        if (!uniq.length) empty(g, "Nothing played recently."); else fill(g, uniq, true, "mdi:music-note", true);
      });
    };
    const paintRecent = () => { const r = SP.mem().recent || []; $(".rcw").style.display = r.length ? "" : "none"; if (r.length) fill($(".rcg"), r, true, "mdi:playlist-music", true); };
    // v4.11 Up Next: Spotify's real queue (panel_spotify.queue), reloaded when the track changes or after an add
    let qKey = null, qSeq = 0;
    const loadQueue = (force) => {
      if (!realQ) return;
      const g = $(".upg"), st = state();
      if (!(st && ["playing", "paused"].includes(st.state) && feat(st, MPF.PLAY_MEDIA))) { qKey = null; empty(g, "Up Next appears once Spotify is playing on a device."); return; }
      const key = st.attributes.media_content_id || ""; if (!force && key === qKey) return; qKey = key;
      if (!g._sig || g._sig.startsWith("empty:")) skel(g);
      const seq = ++qSeq;
      SPX.ask("queue").then((r) => {
        if (!alive || seq !== qSeq) return;
        const items = r.queue || []; if (!items.length) empty(g, "Nothing up next."); else fill(g, items, SPX.has("play_from_queue"), "mdi:music-note");
      }).catch((e) => { console.warn("panel: spotify queue", e); if (alive && seq === qSeq) { qKey = null; empty(g, "Couldn’t load Up Next. Try again in a moment."); } });
    };
    // play: select the last used device first when there is no session, then play_media; close the sheet and ask HA for a fresh state
    let busy = false;
    const play = async (it, row) => {
      if (busy || !it) return; busy = true; haptic(); row?.classList.add("busy");
      try {
        await SP.play(ent, it);
        if (alive && !p.stay) Sheet.close();
      } catch (e) { console.warn("panel: spotify play", e); if (alive) note("Open Spotify on a device, then try again."); }
      finally { busy = false; row?.classList.remove("busy"); }
    };
    // v4.23 jump to an Up Next row
    const jump = async (it, i, row) => {
      if (busy || !it) return; busy = true; haptic(); row?.classList.add("busy");
      try {
        await SP.jump(ent, it, i);
        if (alive && !p.stay) Sheet.close();
      } catch (e) {
        console.warn("panel: spotify jump", e);
        if (alive) { note(/not_in_queue/.test(e?.message || "") ? "That song isn’t up next anymore." : "Spotify couldn’t play that right now."); qKey = null; if (tab === 2) loadQueue(true); }
      } finally { busy = false; row?.classList.remove("busy"); }
    };
    // v4.11 add to Up Next (Spotify adds it after anything already queued by hand, before the rest of the playlist/album)
    const enqueue = async (it, b) => {
      if (!it || b.classList.contains("busy") || b.classList.contains("done")) return; haptic();
      if (!feat(state(), MPF.PLAY_MEDIA)) { note("Start Spotify on a device first."); return; }
      b.classList.add("busy");
      try {
        await SPX.call("add_to_queue", { uri: it.id });
        b.classList.add("done"); b.firstElementChild.setAttribute("icon", "mdi:check"); note(`Added “${it.title}” to Up Next.`);
        setTimeout(() => { b.classList.remove("done"); b.firstElementChild.setAttribute("icon", "mdi:playlist-plus"); }, 2500);
        qKey = null; if (tab === 2) loadQueue(true);
      } catch (e) { console.warn("panel: spotify add to queue", e); note("Spotify couldn’t add that right now."); }
      finally { b.classList.remove("busy"); }
    };
    el.addEventListener("click", (e) => {
      const qa = e.target.closest(".qa"); if (qa) { const r = qa.closest(".spr"); enqueue(r?.parentElement?._items?.[+r.dataset.i], qa); return; }
      const r = e.target.closest("button.spr"); if (r) { const g = r.parentElement, i = +r.dataset.i; if (realQ && g.classList.contains("upg")) jump(g._items?.[i], i, r); else play(g._items?.[i], r); return; }
      if (e.target.closest("[data-a=dev]")) { haptic(); Sheet.push({ type: "devices", entity: ent }); }
    });
    // Up Next without the queue service: the tracks after the current one in the context started from the panel; hidden with shuffle on, or when the track isn't found
    let upKey = null;
    const derive = (hass) => {
      if (realQ) return;
      const st = hass.states[ent], a = st?.attributes || {}, ctx = SP.mem().ctx, cur = a.media_content_id;
      const ok = !!ctx && !!cur && a.shuffle !== true && ["playing", "paused"].includes(st?.state) && feat(st, MPF.BROWSE_MEDIA);
      const key = ok ? `${ctx.id}|${cur}` : ""; if (key === upKey) return; upKey = key;
      if (!ok) { setUp([]); return; }
      SP.list(ent, ctx.id, ctx.type, (items) => { if (!alive || upKey !== key || !items) return; const i = items.findIndex((x) => x.id === cur); setUp(i >= 0 ? items.slice(i + 1, i + 21) : []); });
    };
    return { title: "Spotify", el, destroy() { alive = false; io.disconnect(); clearTimeout(noteT); }, sync(hass) {
      const st = hass.states[ent], a = st?.attributes || {}, active = st && !["off", "idle", "unavailable", "standby"].includes(st.state);
      const dl = active && a.source ? `Playing on ${a.source}` : "Choose a Device"; if ($(".dl").textContent !== dl) $(".dl").textContent = dl;
      el.classList.toggle("nosess", !feat(st, MPF.PLAY_MEDIA));
      paintRecent();
      if (can()) { loadPlaylists(); if (tab === 1) loadRecent(); }
      else if (SP.cache.get(PL)) loadPlaylists();
      else if (!$(".plg")._sig) empty($(".plg"), "Playlists appear once Spotify is playing on a device.");
      derive(hass);
      if (tab === 2) loadQueue();
    } };
  },

  /* v4.13 Now Playing: the full player (a second PanelMediaCard in "full" mode: seek, shuffle/repeat, Like, Sleep Timer, volume) beside the library
     (the Spotify page: Play On, Playlists / Recently Played / Up Next). Opened by tapping the compact card, zooming out of it. */
  nowplaying(p) {
    const el = document.createElement("div"); el.className = "np";
    const card = document.createElement("panel-media-card"); card.setConfig({ entity: p.entity, mode: "full" });
    const lib = Pages.spotify({ entity: p.entity, stay: true });
    const l = document.createElement("div"), r = document.createElement("div"); l.className = "npl"; r.className = "npr";
    l.appendChild(card); r.appendChild(lib.el); el.append(l, r);
    return { title: "", wide: 1180, el, destroy() { lib.destroy?.(); }, sync(h) { card.hass = h; lib.sync(h); } };
  },

  /* v4.11 Sleep Timer (Podcasts / Clock "When Timer Ends: Stop Playing"): N minutes fades out and pauses; End of Track pauses as the song ends */
  sleep() {
    const el = document.createElement("div");
    el.innerHTML = `<div class="sub"></div><div class="group">
        <button class="row btn" data-m="0"><span class="lbl">Off</span><ha-icon class="chk" icon="mdi:check"></ha-icon></button>
        ${SLEEP.opts.map(([m, l]) => `<button class="row btn" data-m="${m}"><span class="lbl">${l}</span><ha-icon class="chk" icon="mdi:check"></ha-icon></button>`).join("")}
      </div><div class="foot">When the timer ends, the music fades out over 30 seconds and pauses. The volume then goes back to where it was.</div>`;
    let pick = null; // optimistic choice until HA's timer agrees (4 s)
    el.querySelector(".group").addEventListener("click", (e) => {
      const r = e.target.closest("[data-m]"); if (!r) return; haptic();
      const m = +r.dataset.m; pick = { m, until: Date.now() + 4000 }; paint(Panel.hass);
      SLEEP.set(m).catch((err) => { console.warn("panel: sleep timer", err); pick = null; paint(Panel.hass); });
    });
    const paint = (hass) => {
      const on = SLEEP.left(hass) != null, st = hass.states[Media.card?._config?.entity];
      let cur = !on ? 0 : SLEEP.isEot(hass) ? -1 : +(Prefs.get("sleepPick") ?? 0) || 0;
      if (on && cur === 0) cur = null; // running, but set elsewhere: no preset to tick
      if (pick && Date.now() < pick.until) cur = pick.m; else pick = null;
      el.querySelectorAll("[data-m]").forEach((r) => r.classList.toggle("sel", +r.dataset.m === cur));
      const eotRow = el.querySelector('[data-m="-1"]'); eotRow.style.display = st?.attributes?.media_duration || SLEEP.isEot(hass) ? "" : "none";
      const lab = SLEEP.label(hass), sub = !on ? "" : SLEEP.isEot(hass) ? "Music pauses at the end of this track." : `Music stops in ${lab}.`;
      const s = el.querySelector(".sub"); if (s.textContent !== sub) s.textContent = sub;
    };
    const t = setInterval(() => paint(Panel.hass), 15000);
    return { title: "Sleep Timer", el, destroy() { clearInterval(t); }, sync: paint };
  },

  /* Play On: Spotify Connect devices (the output-device control of a volume view) */
  devices(p) {
    const el = document.createElement("div");
    el.innerHTML = `<div class="sub">Spotify Connect</div><div class="group"></div><div class="foot">Devices appear here when Spotify is open on them.</div>`;
    let sig = null;
    el.querySelector(".group").addEventListener("click", (e) => {
      const r = e.target.closest("[data-src]"); if (!r) return;
      haptic(); el.querySelectorAll(".row").forEach((x) => x.classList.toggle("sel", x === r));
      Panel.hass.callService("media_player", "select_source", { entity_id: p.entity, source: r.dataset.src });
    });
    return { title: "Play On", el, sync(hass) {
      const a = hass.states[p.entity]?.attributes || {}, srcs = a.source_list || [], s = JSON.stringify(srcs);
      if (s !== sig) {
        sig = s;
        el.querySelector(".group").innerHTML = srcs.length
          ? srcs.map((x) => `<button class="row btn" data-src="${esc(x)}"><ha-icon class="ri" icon="${DEV_ICON(x)}"></ha-icon><span class="lbl">${esc(x)}</span><ha-icon class="chk" icon="mdi:check"></ha-icon></button>`).join("")
          : `<div class="row"><span class="lbl val">No devices online</span></div>`;
      }
      el.querySelectorAll("[data-src]").forEach((x) => x.classList.toggle("sel", x.dataset.src === a.source));
    } };
  },
};

const Sheet = {
  el: null, root: null, stack: [], origin: null, IDLE_MS: 20000, _idleT: null, _down: new Set(),
  get isOpen() { return !!this.el?.classList.contains("open"); },
  /* v4.25.11 (owner): a sheet closes by itself 20 s after the last touch, whatever the idle face is set to ("Never" included).
     Every touch, key or wheel restarts the count; nothing closes while a finger is still down (a long slider drag). */
  _arm() { clearTimeout(this._idleT); if (this.isOpen && !this._down.size) this._idleT = setTimeout(() => { if (this.isOpen && !this._down.size) this.close(); }, this.IDLE_MS); },
  ensure() {
    if (this.el) return;
    this.el = document.createElement("panel-sheet-host");
    document.body.appendChild(this.el);
    this.root = this.el.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>${SHEET_CSS}</style><div class="dim"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sh-ttl"><button class="grab" aria-label="Close"></button>
        <header><button class="lead press" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button><div class="ttl" id="sh-ttl"></div><div></div></header>
        <div class="pages"></div></div>`;
    const $ = (s) => this.root.querySelector(s);
    this.root.addEventListener("click", (e) => { if (Date.now() - (this._openAt || 0) < 400 || Date.now() - (this._bodyDragAt || 0) < 350) { e.stopPropagation(); e.preventDefault(); } }, true); // v4.14.1: no tap-through on open; v4.21.6: nor at the end of a body drag
    $(".dim").addEventListener("click", () => this.close());
    $(".grab").addEventListener("click", (e) => { if (e.detail === 0 && this._fromTop()) { this._from = "pull"; this.close(); } }); // keyboard / switch access
    $(".lead").addEventListener("click", () => { haptic(); this.stack.length > 1 ? this.back() : this.close(); });
    addEventListener("keydown", (e) => { if (e.key === "Escape" && this.isOpen) this.close(); });
    addEventListener("resize", () => this.isOpen && this._fit()); // rotation: the clamp is the window height
    addEventListener("pointerdown", (e) => { if (e.isPrimary) this._down.clear(); this._down.add(e.pointerId); clearTimeout(this._idleT); }, { capture: true, passive: true }); // a new primary touch: any lost pointer has ended
    for (const ev of ["pointerup", "pointercancel"]) addEventListener(ev, (e) => { this._down.delete(e.pointerId); this._arm(); }, { capture: true, passive: true });
    for (const ev of ["keydown", "wheel"]) addEventListener(ev, () => this._arm(), { capture: true, passive: true });
    // swipe down to dismiss: follows the finger, release velocity decides
    const sh = $(".sheet"), hd = $("header");
    let y0 = null, samples = [];
    const dragTarget = (e) => !e.target.closest("button");
    let fromGrab = false;
    const onDown = (e) => { fromGrab = e.currentTarget === $(".grab"); if (!fromGrab && !dragTarget(e)) return; y0 = e.clientY; samples = [[e.timeStamp, 0]]; hd.setPointerCapture(e.pointerId); sh.classList.add("drag"); };
    hd.addEventListener("pointerdown", onDown); $(".grab").addEventListener("pointerdown", onDown);
    hd.addEventListener("pointermove", (e) => {
      if (y0 == null) return;
      const fromTop = this._from === "top" || this._from === "pull"; // v4.21.4: a sheet that dropped from the top goes back up the same way
      const dy = e.clientY - y0, v = dy > 0 || fromTop ? dy : dy / 6; // rubber-band upwards (except for a top sheet)
      sh.style.setProperty("--dy", `${v}px`); $(".dim").style.opacity = String(clamp(1 - dy / 600, 0.3, 1));
      samples.push([e.timeStamp, dy]); if (samples.length > 5) samples.shift();
    });
    const up = (e) => {
      if (y0 == null) return;
      const dy = e.clientY - y0, [t0, d0] = samples[0], vel = (dy - d0) / Math.max(1, e.timeStamp - t0);
      y0 = null; sh.classList.remove("drag"); $(".dim").style.opacity = "";
      const fromTop = this._from === "top" || this._from === "pull";
      if (fromGrab && fromTop && Math.abs(dy) < 8 && e.type === "pointerup") { haptic(); this._from = "pull"; this.close(); return; } // v4.22.4: tapping the grabber closes a top sheet (a non-drag way out, WCAG 2.5.7)
      if (dy > 140 || (vel > 0.5 && dy > 20)) this.close(true);
      else if (fromTop && (dy < -48 || (vel < -0.3 && dy < -12))) { this._from = "pull"; this.close(); } // slides off the top (the header is near the top: little room, so a short push)
      else sh.style.setProperty("--dy", "0px");
    };
    hd.addEventListener("pointerup", up); hd.addEventListener("pointercancel", up);
    // v4.21.6 a sheet that dropped from the top goes back up from anywhere on it (Notification Center): an upward drag on the
    // body follows the finger 1:1 once it passes 10 px; release like the header (48 px or a flick). Not ours: starts on the header
    // (it has its own drag), on a slider, sideways moves, downward moves, or a page that still has content below to scroll to
    // (then the page scrolls and only the header dismisses). _topTouch() turns the page's touch-action off when it cannot scroll,
    // so the WebView never claims the move as a pan.
    let b = null;
    sh.addEventListener("pointerdown", (e) => {
      b = null;
      if (!this._fromTop() || e.button > 0 || e.target.closest("header, .grab, .sld, .kel, .wheel, .hscroll")) return;
      b = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, s: [] };
    });
    sh.addEventListener("pointermove", (e) => {
      if (!b || e.pointerId !== b.id) return;
      const dx = e.clientX - b.x, dy0 = e.clientY - b.y;
      if (!b.on) {
        if ((Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy0)) || dy0 > 12) { b = null; return; }
        if (dy0 > -10) return;
        const pg = this.stack[this.stack.length - 1]?.node;
        if (pg && pg.scrollTop + pg.clientHeight < pg.scrollHeight - 1) { b = null; return; }
        b.on = true; b.y = e.clientY; sh.setPointerCapture(e.pointerId); sh.classList.add("drag");
      }
      const dy = e.clientY - b.y, v = dy < 0 ? dy : dy / 6;
      sh.style.setProperty("--dy", `${v}px`); $(".dim").style.opacity = String(clamp(1 + dy / 600, 0.3, 1));
      b.s.push([e.timeStamp, dy]); if (b.s.length > 5) b.s.shift();
    });
    const bodyUp = (e) => {
      if (!b || e.pointerId !== b.id) return;
      const on = b.on, s0 = b.s[0] || [e.timeStamp, 0], dy = e.clientY - b.y, vel = (dy - s0[1]) / Math.max(1, e.timeStamp - s0[0]);
      b = null; if (!on) return;
      this._bodyDragAt = Date.now(); sh.classList.remove("drag"); $(".dim").style.opacity = "";
      if (e.type !== "pointercancel" && (dy < -48 || (vel < -0.3 && dy < -12))) { this._from = "pull"; this.close(); }
      else sh.style.setProperty("--dy", "0px");
    };
    sh.addEventListener("pointerup", bodyUp); sh.addEventListener("pointercancel", bodyUp);
  },
  _fromTop() { return this.isOpen && (this._from === "top" || this._from === "pull"); },
  _topTouch() { // v4.21.6: on a top sheet, a page that fits has no pan at all, so upward drags reach the body-drag handler
    const top = this.stack[this.stack.length - 1]; if (!top) return;
    const fits = top.node.scrollHeight <= top.node.clientHeight + 1;
    top.node.style.touchAction = (this._from === "top" || this._from === "pull") && fits ? "none" : "";
  },
  /* A page = .page (the scroller / transition node, pg.node) > .pc (normal flow, measured) > the renderer's element (pg.el). */
  _make(page) {
    const pg = Pages[page.type](page), node = document.createElement("div"), pc = document.createElement("div");
    node.className = "page"; pc.className = "pc"; pc.appendChild(pg.el); node.appendChild(pc);
    pg.node = node; pg.pc = pc; pg.page = page;
    // content changes while the page is on top (data arriving, a section appearing) resize the sheet
    if (window.ResizeObserver) { pg.ro = new ResizeObserver(() => { if (this.stack[this.stack.length - 1] === pg) this._fit(); }); pg.ro.observe(pc); }
    return pg;
  },
  _kill(pg) { pg.ro?.disconnect(); pg.destroy?.(); },
  _chrome() {
    const $ = (s) => this.root.querySelector(s), top = this.stack[this.stack.length - 1];
    $(".ttl").textContent = top.title;
    this._w = top.wide || 600; $(".sheet").style.setProperty("--sh-w", `${this._w}px`);
    const deep = this.stack.length > 1;
    $(".lead ha-icon").setAttribute("icon", deep ? "mdi:chevron-left" : "mdi:close");
    $(".lead").setAttribute("aria-label", deep ? "Back" : "Close");
    // v4.22.2: a sheet you swipe down from the top edge is closed the same way (swipe up, or the dim): no ✕, which would suggest a button-only modal. Back stays on pushed pages.
    $(".lead").style.visibility = !deep && (this._from === "top" || this._from === "pull") ? "hidden" : "";
  },
  /* Sheets size to their content (HIG Sheets: a size appropriate for the content): header + page content + page padding,
     clamped to the window minus 24 px margins; beyond that the page scrolls. Height animates (spring-smooth) on push/back and
     when content changes while open, but not during the zoom-in (`nh`). */
  _fit() {
    const top = this.stack[this.stack.length - 1]; if (!top || !this.root) return;
    requestAnimationFrame(() => this._topTouch());
    const sh = this.root.querySelector(".sheet"), cs = getComputedStyle(top.node);
    const want = Math.min(Math.ceil(this.root.querySelector("header").offsetHeight + top.pc.offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)), innerHeight - 48);
    if (Math.abs(want - (this._h || 0)) < 1) return;
    this._h = want; sh.style.setProperty("--sh-h", `${want}px`);
  },
  open(page, rect, from, held) { // from = "top": drop down from above (v4.18.3, Settings) instead of zooming out of rect; held: see pull()
    if (!Panel.hass) return;
    this.ensure();
    const $ = (s) => this.root.querySelector(s), sh = $(".sheet"), pages = $(".pages");
    this.stack.forEach((p) => this._kill(p));
    pages.innerHTML = "";
    const pg = this._make(page);
    this.origin = rect || null; this._from = from || null; this._openAt = Date.now();
    sh.classList.toggle("top", from === "top");
    this.stack = [pg]; pages.appendChild(pg.node); this._chrome(); pg.sync(Panel.hass);
    // zoom out of the source element: start at its centre and roughly its width
    sh.classList.add("drag", "nh");
    this._h = 0; this._fit();
    this._toOrigin(false, true); // after _fit: the zoom start needs the sheet's height
    sh.getBoundingClientRect();
    clearTimeout(this._nh); this._nh = setTimeout(() => sh.classList.remove("nh"), 700);
    Ambient.kick();
    if (held) return;
    sh.classList.remove("drag");
    requestAnimationFrame(() => { sh.style.setProperty("--dy", "0px"); this.el.classList.add("open"); this._arm(); });
  },
  /* v4.21 pull down from the top edge (Control Center / Notification Center): the sheet starts just above the screen and its
     bottom edge follows the finger 1:1 (rubber band past its resting place); the dim fades in with it. On release, the
     distance or a downward flick decides: settle open (sheet spring) or slide back up. Returns { move(dy), end(vel) }. */
  pull(page) {
    if (!Panel.hass) return null;
    this.open(page, null, "top", true);
    const sh = this.root.querySelector(".sheet"), dim = this.root.querySelector(".dim");
    const hide = () => (innerHeight + sh.offsetHeight) / 2 + 16; // centred sheet -> fully above the screen (live: the page may still be growing)
    let d = 0;
    const set = (dy) => {
      d = dy; let off = dy - hide(); if (off > 0) off = off / 5;
      sh.style.setProperty("--dy", `${off}px`); dim.style.opacity = String(clamp(dy / hide(), 0, 1));
    };
    dim.style.transition = "none"; set(0); sh.getBoundingClientRect();
    this.el.classList.add("open"); this._arm(); // the pulling finger is down: counts from its release
    // the page can still grow for a few frames (icons, sections arriving): re-anchor every frame, not only on moves,
    // so the bottom edge stays under a resting finger
    let raf = 0; const tick = () => { set(d); raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick);
    return {
      move: set,
      end: (vel) => {
        cancelAnimationFrame(raf); set(d);
        sh.classList.remove("drag"); dim.style.transition = ""; dim.style.opacity = "";
        // v4.21.4 the last movement decides (Control Center): moving up = back up, moving down = open; a resting finger = how far it came
        const open = vel < -0.15 ? false : vel > 0.15 ? true : d > hide() * 0.4;
        if (open) { haptic(); this._openAt = Date.now(); sh.style.setProperty("--dy", "0px"); return true; }
        this._from = "pull"; this.close(); return false; // slides back up (_toOrigin "pull")
      },
    };
  },
  _toOrigin(swipe, opening) {
    const sh = this.root.querySelector(".sheet"), r = this.origin;
    const set = (x, y, sx, sy = sx, zoom = false) => {
      sh.style.setProperty("--ox", `${x}px`); sh.style.setProperty("--oy", `${y}px`); sh.style.setProperty("--osx", String(sx)); sh.style.setProperty("--osy", String(sy));
      sh.classList.toggle("zoom", zoom);
      // zoom: glass visible within a few frames on open; on close it stays until it has nearly shrunk into the tile
      if (zoom) sh.style.setProperty("--op-t", opening ? ".08s linear" : ".14s linear .26s"); else sh.style.removeProperty("--op-t");
    };
    if (swipe) return set(0, innerHeight, 1);
    if (this._from === "pull") return set(0, -(innerHeight + sh.offsetHeight) / 2 - 16, 1);
    if (this._from === "top" && !REDUCED) return set(0, -72, 0.97);
    if (r && !REDUCED) { // v4.25.4: start on the tile's own box, not a width-based uniform scale (a 920 px AC sheet began as a short strip off the tile)
      const w = this._w || 600, h = this._h || sh.offsetHeight || w;
      return set(r.left + r.width / 2 - innerWidth / 2, r.top + r.height / 2 - innerHeight / 2, clamp(r.width / w, 0.05, 1), clamp(r.height / h, 0.05, 1), true);
    }
    set(0, 24, 0.94);
  },
  push(page) {
    const pages = this.root.querySelector(".pages"), cur = this.stack[this.stack.length - 1], pg = this._make(page);
    pg.node.classList.add("right"); pages.appendChild(pg.node); pg.sync(Panel.hass);
    this.stack.push(pg); this._chrome(); this._fit();
    pg.node.getBoundingClientRect();
    pg.node.classList.remove("right"); cur.node.classList.add("left");
  },
  back() {
    if (this.stack.length < 2) return;
    const top = this.stack.pop(), prev = this.stack[this.stack.length - 1];
    top.node.classList.add("right"); prev.node.classList.remove("left"); prev.sync(Panel.hass); this._chrome(); this._fit();
    this._kill(top); setTimeout(() => top.node.remove(), 600);
  },
  close(swipe) {
    if (!this.isOpen) return;
    clearTimeout(this._idleT);
    // v4.25.6: set the way back (and its fade timing) while still open, flush, then close: WebView 131 otherwise kept the
    // open's 80 ms fade for the close (a custom property inside `transition` changed in the same style pass as the target)
    this._toOrigin(swipe); this.root.querySelector(".sheet").getBoundingClientRect();
    this.el.classList.remove("open");
    const s = this.stack; this.stack = [];
    s.forEach((p) => this._kill(p));
    setTimeout(() => s.forEach((p) => p.node.remove()), 700);
    Ambient.kick();
  },
  sync() { if (this.isOpen && Panel.hass) this.stack.forEach((p) => p.sync(Panel.hass)); },
};


/* ---------- top edge (v4.21): swipe down = Settings, swipe down again = the One UI notification shade ----------
   Android never sees an edge swipe here (framework overlay, device/magisk-panel-noedgeswipe: no status bar or taskbar
   over the kiosk), so the page owns the top edge, like iPadOS (Control Center from the top). A transparent 22 px strip
   (the old status-bar height, 36 px / 1.5) above the page and sheets, below the idle face (a touch there still wakes it)
   and alerts, catches the swipe; touch-action:none so the WebView never turns it into a pan.
   - No sheet, or another sheet: Settings follows the finger (Sheet.pull); release decides.
   - Settings already open: a second swipe (40 px) closes it and asks HA (script.panel_open_shade) to pull the shade down
     (root watcher, device/panel-events.sh). Reduce Motion: Settings simply drops in once the swipe passes 12 px. */
const EdgePull = {
  el: null, page: { type: "settings" },
  ensure(page) {
    if (page) this.page = page;
    if (this.el) return;
    const el = this.el = document.createElement("panel-edge");
    el.style.cssText = "position:fixed;left:0;right:0;top:0;height:22px;z-index:10;touch-action:none;-webkit-tap-highlight-color:transparent";
    document.body.prepend(el); // before the idle face (also z-index 10) so the face stays on top of the strip
    let g = null;
    el.addEventListener("pointerdown", (e) => {
      if (g || e.button > 0 || Alert.isOpen) return;
      el.setPointerCapture(e.pointerId); e.preventDefault();
      g = { id: e.pointerId, y: e.clientY, x: e.clientX, s: [[e.timeStamp, 0]], c: null, mode: null };
    });
    el.addEventListener("pointermove", (e) => {
      if (!g || e.pointerId !== g.id) return;
      const dy = e.clientY - g.y, dx = e.clientX - g.x;
      g.s.push([e.timeStamp, dy]); if (g.s.length > 5) g.s.shift();
      if (!g.mode) {
        if (dy < 12 || Math.abs(dx) > dy) return;
        const set = Sheet.isOpen && Sheet.stack[0]?.page?.type === "settings";
        g.mode = set ? "shade" : REDUCED ? "done" : "pull";
        if (g.mode === "pull") { g.c = Sheet.pull(this.page); if (!g.c) g.mode = "done"; }
        else if (g.mode === "done") Sheet.open(this.page, null, "top");
      }
      if (g.mode === "pull") g.c.move(dy);
      else if (g.mode === "shade" && dy > 40) { g.mode = "done"; this.shade(); }
    });
    const up = (e) => {
      if (!g || e.pointerId !== g.id) return;
      const [t0, d0] = g.s[0], dy = e.clientY - g.y, vel = (dy - d0) / Math.max(1, e.timeStamp - t0);
      if (g.mode === "pull") g.c.end(e.type === "pointercancel" ? 0 : vel);
      g = null;
    };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  },
  shade() {
    haptic(); Sheet.close();
    Promise.resolve(Panel.hass?.callService("script", "panel_open_shade", {}, undefined, false)).catch((e) => console.warn("panel: open shade", e));
  },
};

/* ---------- battery (Phase 4d): glyph, low-battery alert, charging pill, Low Power ---------- */
// Entities come from packages/battery.yaml. Override per dashboard with `battery:` on the ambient card.
// thresholds: one alert each time the level crosses one of these on battery; connecting power re-arms them.
// The first threshold should match LOW_POWER in packages/battery.yaml (binary_sensor.panel_low_power).
const BATT = { level: "sensor.panel_battery", low: "binary_sensor.panel_low_power", thresholds: [20, 10, 5], critical: 5, lowPowerIdle: 60 };
const BOLT = '<svg viewBox="0 0 10 16" aria-hidden="true"><path d="M6.2 0 0 9.1h4.1L3.3 16l6.7-9.6H5.8z"/></svg>';
// v4.8.4: the level is a number inside the body (iOS 16+). The number is drawn twice: light ink over the empty track and dark ink clipped
// to the fill, so it reads across the fill edge (same two-ink idea as the lamp tiles). Charging adds a bolt after the number.
const battGlyph = () => `<span class="bat" role="img"><span class="bb"><span class="bl"></span><span class="bt"><b></b>${BOLT}</span></span><span class="bn"></span></span>`;
const BATT_CSS = `
  .bat { display:inline-flex; align-items:center; gap:.07em; --bf: currentColor; line-height:0; flex-shrink:0; }
  .bat .bb { position:relative; width:2.05em; height:.92em; border-radius:.3em; overflow:hidden; background: color-mix(in srgb, currentColor 52%, transparent); }
  .bat .bl { position:absolute; left:0; top:0; bottom:0; width: calc(100% * var(--lv, 1)); background: var(--bf); transition: width .6s var(--ease-out), background-color .4s var(--ease-out); }
  .bat .bt { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; gap:.04em; color: rgba(0,0,0,.8);
             font-size:.7em; font-weight:650; letter-spacing:-.02em; line-height:1; font-feature-settings: "tnum" 1; }
  .bat .bt b { font-weight:inherit; }
  .bat .bn { width:.1em; height:.32em; margin-left:.05em; border-radius: 0 .12em .12em 0; background: currentColor; opacity:.52; }
  .bat svg { height:.78em; fill: currentColor; display:none; }
  .bat.chg svg { display:block; }
  .bat { --bf: currentColor; } .bat.chg { --bf: #30d158; } .bat.lp { --bf: #ffd60a; } .bat.red { --bf: #ff453a; }
`;
function paintBatt(el, b) { // el = .bat
  if (!el || !b?.ok) return;
  el.style.setProperty("--lv", String(clamp(b.level, 0, 100) / 100));
  const t = String(Math.round(b.level)); el.querySelectorAll(".bt b").forEach((n) => { if (n.textContent !== t) n.textContent = t; });
  el.classList.toggle("chg", b.power);
  el.classList.toggle("lp", !b.power && b.low);                                  // Low Power: yellow (iOS)
  el.classList.toggle("red", !b.power && !b.low && b.level <= BATT.thresholds[0]);
  el.setAttribute("aria-label", `Battery ${b.level}%${b.power ? ", connected" : ""}`);
}

const Battery = {
  s: { ok: false }, lastPower: null, listeners: new Set(),
  cfg() { return { ...BATT, ...(Ambient.cfg?.battery || {}) }; },
  read(h) {
    const c = this.cfg(), st = h.states[c.level], lv = parseFloat(st?.state);
    if (!st || isNaN(lv)) return { ok: false };
    const a = st.attributes, power = !!a.plugged && a.plugged !== "none", low = h.states[c.low];
    return { ok: true, level: Math.round(lv), power, charging: a.status === "charging", full: a.status === "full", holding: !!a.protect_holding,
      low: !power && (low ? low.state === "on" : Math.round(lv) <= c.thresholds[0]) };
  },
  sync(h) {
    const b = this.read(h), p = this.s;
    this.s = b;
    if (b.ok) {
      if (b.power) {
        if (this.lastPower === false) { Alert.dismiss("battery"); Island.charging(b); } // plugged in: confirm, clear the alert
        this.rearm();
      } else this.check(b);
      this.lastPower = b.power;
    }
    if (b.ok !== p.ok || b.level !== p.level || b.power !== p.power || b.low !== p.low || b.charging !== p.charging || b.holding !== p.holding)
      this.listeners.forEach((l) => l(b, p));
  },
  alerted() { try { return JSON.parse(localStorage.getItem("panel.battAlerted") || "[]"); } catch (_) { return this._mem || []; } },
  save(v) { this._mem = v; try { localStorage.setItem("panel.battAlerted", JSON.stringify(v)); } catch (_) {} },
  rearm() { if (this.alerted().length) this.save([]); },
  check(b) { // one alert per threshold crossing (a reload or a sensor blip does not repeat it)
    const c = this.cfg(), done = this.alerted(), hit = c.thresholds.filter((t) => b.level <= t && !done.includes(t));
    if (!hit.length) return;
    this.save([...done, ...hit]);
    const crit = b.level <= c.critical;
    Alert.show({ key: "battery", batt: b, title: "Low Battery",
      body: crit ? `${b.level}% battery remaining.\nThe panel will turn off soon unless it’s connected to power.`
                 : `${b.level}% battery remaining.\nConnect the panel to power.`,
      foot: b.low ? "Low Power is on: the screen is dimmer until the panel is charging." : "" });
  },
};

/* Apple-style alert (HIG Alerts): centred, material, title + short message, one "OK". Not dismissed by tapping outside.
   Sits above the idle face and wakes it. */
const Alert = {
  el: null, root: null, key: null,
  get isOpen() { return !!this.el?.classList.contains("on"); },
  ensure() {
    if (this.el) return;
    this.el = document.createElement("panel-alert-host");
    document.body.appendChild(this.el);
    this.root = this.el.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>
      :host { position:fixed; inset:0; z-index: 14; pointer-events:none; display:flex; align-items:center; justify-content:center; visibility:hidden;
              font-family: var(--panel-font, Inter, system-ui, sans-serif); -webkit-font-smoothing: antialiased; font-feature-settings: "tnum" 1, "cv11" 1;
              color: var(--panel-sheet-fg, #fff); transition: visibility 0s .3s; }
      :host(.on) { pointer-events:auto; visibility:visible; transition: none; }
      ${BASE}${BATT_CSS}
      .dim { position:absolute; inset:0; background: rgba(0,0,0,.35); opacity:0; transition: opacity .3s var(--ease-out); }
      :host(.on) .dim { opacity:1; }
      .al { position:relative; width: 420px; max-width: calc(100vw - 48px); box-sizing:border-box; padding: 30px 26px 22px; border-radius: 34px; text-align:center;
            background: var(--panel-sheet-bg, rgba(30,30,34,.74)); backdrop-filter: blur(40px) saturate(180%); -webkit-backdrop-filter: blur(40px) saturate(180%);
            box-shadow: inset 0 1px 0 rgba(255,255,255,.18), inset 0 0 0 1px rgba(255,255,255,.08), 0 30px 80px rgba(0,0,0,.35);
            opacity:0; transform: scale(1.12); transition: transform .2s var(--ease-out), opacity .2s var(--ease-out); }
      :host(.on) .al { opacity:1; transform:none; transition: transform var(--dur-sheet) var(--spring-sheet), opacity .2s var(--ease-out); }
      :host(.out) .al { transform: scale(.96); }
      .bat { font-size: 30px; margin: 0 0 16px; }
      .bat:not(.chg):not(.lp) { --bf: #ff453a; }
      h2 { margin:0; font-size: 23px; font-weight: 600; letter-spacing: -.3px; }
      p { margin: 8px 6px 0; font-size: 17px; font-weight: 500; line-height: 1.38; white-space: pre-line; text-wrap: balance; color: var(--panel-sheet-fg-2, rgba(235,235,245,.6)); }
      p.ft { font-size: 14px; margin-top: 12px; color: var(--panel-sheet-fg-3, rgba(235,235,245,.3)); }
      p:empty { display:none; }
      .ok { display:block; margin-top: 24px; width:100%; height: 56px; border-radius: 28px; text-align:center; font-size: 18px; font-weight: 600;
            background: var(--panel-sheet-fill, rgba(118,118,128,.24)); }
      @media (prefers-reduced-motion: reduce) { .al, :host(.on) .al { transform:none; transition: opacity .25s ease; } }
      @media (prefers-reduced-transparency: reduce) { .al { background: var(--panel-sheet-solid, #1c1c1e); backdrop-filter:none; -webkit-backdrop-filter:none; } }
    </style><div class="dim"></div>
    <div class="al" role="alertdialog" aria-modal="true" aria-labelledby="t" aria-describedby="b">
      ${battGlyph()}<h2 id="t"></h2><p id="b"></p><p class="ft"></p><button class="ok press">OK</button></div>`;
    this.root.querySelector(".ok").addEventListener("click", () => { haptic(); this.dismiss(); });
    addEventListener("keydown", (e) => { if (this.isOpen && (e.key === "Escape" || e.key === "Enter")) this.dismiss(); });
  },
  show({ key, title, body, foot, batt }) {
    this.ensure();
    const $ = (s) => this.root.querySelector(s);
    this.key = key; $("h2").textContent = title; $("#b").textContent = body; $(".ft").textContent = foot || "";
    $(".bat").style.display = batt ? "" : "none"; paintBatt($(".bat"), batt);
    if (Ambient.shown) Ambient.hide(); // wake the idle face: the alert must be seen
    if (this.isOpen) return;
    clearTimeout(this._t); this.el.classList.remove("out");
    this.el.getBoundingClientRect();
    requestAnimationFrame(() => this.el.classList.add("on"));
  },
  dismiss(key) {
    if (!this.isOpen || (key && key !== this.key)) return;
    this.el.classList.add("out"); this.el.classList.remove("on");
    this._t = setTimeout(() => this.el.classList.remove("out"), 300);
    Ambient.kick();
  },
};

/* Charging confirmation: a Dynamic Island-style black capsule that springs open at the top centre, holds ~3 s, and closes. */
const Island = {
  el: null, root: null, t: null,
  ensure() {
    if (this.el) return;
    this.el = document.createElement("panel-island-host");
    document.body.appendChild(this.el);
    this.root = this.el.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>
      :host { position:fixed; left:0; right:0; top: 16px; z-index: 15; display:flex; justify-content:center; pointer-events:none;
              font-family: var(--panel-font, Inter, system-ui, sans-serif); -webkit-font-smoothing: antialiased; font-feature-settings: "tnum" 1, "cv11" 1; }
      ${BATT_CSS}
      .isl { height: 58px; min-width: 320px; box-sizing:border-box; padding: 0 22px 0 26px; border-radius: 29px; background:#000; color:#fff;
             display:flex; align-items:center; justify-content:space-between; gap: 32px; box-shadow: 0 14px 36px rgba(0,0,0,.32);
             opacity:0; transform: scale(.38, .62); transition: transform var(--dur-smooth) var(--spring-smooth), opacity .22s var(--ease-out) .12s; }
      :host(.on) .isl { opacity:1; transform:none; transition: transform var(--dur-bouncy) var(--spring-bouncy), opacity .14s var(--ease-out); }
      .isl > * { opacity:0; transition: opacity .15s var(--ease-out); }
      :host(.on) .isl > * { opacity:1; transition: opacity .3s var(--ease-out) .14s; }
      .lb { font-size: 19px; font-weight: 600; letter-spacing: -.2px; white-space:nowrap; }
      .rt { display:flex; align-items:center; gap: 10px; font-size: 19px; font-weight: 600; color: #30d158; }
      .bat { font-size: 20px; color:#fff; }
      .isl.nt { justify-content:center; gap: 12px; min-width: 0; padding: 0 28px 0 22px; } .isl.nt .rt { display:none; }
      .ni { display:none; --mdc-icon-size: 24px; color:#fff; } .isl.nt .ni { display:block; }
      @media (prefers-reduced-motion: reduce) { .isl, :host(.on) .isl { transform:none; transition: opacity .3s ease; } }
    </style><div class="isl" role="status" aria-live="polite"><ha-icon class="ni"></ha-icon><span class="lb"></span><span class="rt">${battGlyph()}</span></div>`;
  },
  charging(b) {
    this.ensure();
    const $ = (s) => this.root.querySelector(s);
    $(".isl").classList.remove("nt");
    $(".lb").textContent = b.charging ? "Charging" : b.holding ? "Charging On Hold" : b.full ? "Charged" : "Connected";
    paintBatt($(".bat"), b);
    clearTimeout(this.t);
    this.el.classList.remove("on"); this.el.getBoundingClientRect();
    requestAnimationFrame(() => this.el.classList.add("on"));
    this.t = setTimeout(() => this.el.classList.remove("on"), 3400);
  },
  note(icon, text) { // v4.12: a short confirmation (e.g. Added to Liked Songs), same pill
    this.ensure();
    const $ = (s) => this.root.querySelector(s);
    $(".isl").classList.add("nt"); $(".ni").setAttribute("icon", icon); $(".lb").textContent = text;
    clearTimeout(this.t);
    this.el.classList.remove("on"); this.el.getBoundingClientRect();
    requestAnimationFrame(() => this.el.classList.add("on"));
    this.t = setTimeout(() => this.el.classList.remove("on"), 2200);
  },
};

/* v4.10: volume HUD for the hardware volume keys (device/volume-key.sh -> HA kiosk_panel_volume_key -> input_number.panel_volume_target,
   then input_button.panel_volume_key is pressed once per step). iPadOS landscape style: a horizontal capsule at the top edge (the keys sit on
   the top edge, Vol Up left of Vol Down), fill from the right (Vol Down end) toward Vol Up, rubber-band stretch past 0/100, gone 1.5 s after the last press.
   Over everything, including the idle face. */
const VolHUD = {
  el: null, root: null, t: null, v: null,
  ensure() {
    if (this.el) return;
    this.el = document.createElement("panel-volume-host");
    document.body.appendChild(this.el);
    this.root = this.el.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>
      :host { position:fixed; top: 14px; left: 277px; z-index: 16; pointer-events:none; } /* v4.10.5: Vol Up to Vol Down. Owner tapped each key's centre: x 455 and 622 phys; plus half a key (~40 phys) each side = 277-441 CSS px */
      .hud { position:relative; width: 164px; height: 44px; border-radius: 22px; overflow:hidden; transform-origin: 100% 50%;
             background: rgba(44,44,48,.62); backdrop-filter: blur(30px) saturate(180%); -webkit-backdrop-filter: blur(30px) saturate(180%);
             box-shadow: inset 0 0 0 1px rgba(255,255,255,.08), 0 12px 34px rgba(0,0,0,.3);
             opacity:0; transform: translateY(-58px) scale(.9); transition: transform .3s var(--ease-out, ease), opacity .2s ease; }
      :host(.on) .hud { opacity:1; transform:none; transition: transform var(--dur-bouncy, .5s) var(--spring-bouncy, cubic-bezier(.34,1.4,.64,1)), opacity .12s ease; }
      :host(.on) .hud.str { transform: scale(1.05, .96); transition: transform .12s ease-out; }
      :host(.on.nt) .hud { opacity:.55; }
      .fl { position:absolute; inset:0; background:#fff; transform-origin: 100% 50%; transform: scaleX(0); /* v4.10.6: grows from the Vol Down end (right) toward Vol Up (left) */
            transition: transform .16s var(--ease-out, ease); }
      ha-icon { position:absolute; right: 14px; top:0; bottom:0; margin:auto; height: 22px; --mdc-icon-size: 22px; color:#fff; transition: color .16s; }
      .hud.lit ha-icon { color: rgba(0,0,0,.72); }
      @media (prefers-reduced-motion: reduce) { .hud, :host(.on) .hud { transform:none; transition: opacity .2s ease; } .fl { transition:none; } }
      @media (prefers-reduced-transparency: reduce) { .hud { background:#2c2c30; backdrop-filter:none; -webkit-backdrop-filter:none; } }
    </style><div class="hud" role="status" aria-label="Volume"><div class="fl"></div><ha-icon></ha-icon></div>`;
  },
  show(v) {
    this.ensure();
    const $ = (s) => this.root.querySelector(s), hud = $(".hud"), was = this.v, on = this.el.classList.contains("on");
    v = clamp(Math.round(v), 0, 100); this.v = v;
    $(".fl").style.transform = `scaleX(${v / 100})`;
    $("ha-icon").setAttribute("icon", v === 0 ? "mdi:volume-off" : v < 34 ? "mdi:volume-low" : v < 67 ? "mdi:volume-medium" : "mdi:volume-high");
    hud.classList.toggle("lit", v >= 22); // the fill covers the glyph (14 + 22 px of 164)
    hud.setAttribute("aria-valuenow", v);
    this.el.classList.toggle("nt", Veil.night());
    if (on && was === v && (v === 0 || v === 100) && !REDUCED) { hud.classList.add("str"); setTimeout(() => hud.classList.remove("str"), 140); } // pushed past the end
    if (!on) { this.el.getBoundingClientRect(); requestAnimationFrame(() => this.el.classList.add("on")); }
    clearTimeout(this.t);
    this.t = setTimeout(() => this.el.classList.remove("on"), 1500);
  },
};

/* ---------- card base ---------- */
class PanelBase extends HTMLElement {
  setConfig(c) { this._config = { ...c }; this.style.setProperty("--panel-delay", `${c.delay ?? 0}ms`); if (this._built) { this._built = false; this._root.innerHTML = ""; } this._try(); }
  getCardSize() { return 4; }
  connectedCallback() { if (!this._root) this._root = this.attachShadow({ mode: "open" }); this._try(); this._onConnect?.(); }
  disconnectedCallback() { this._onDisconnect?.(); }
  set hass(hs) { this._hass = hs; Panel.setHass(hs); this._try(); }
  _try() { if (!this._root || !this._config || !this._hass) return; if (!this._built) { this._build(); this._built = true; } this._update(); }
}

/* rolling digits (numericText content transition) */
function roll(el, str, animate) {
  if (el.dataset.v === str) return;
  const old = el.dataset.v || ""; el.dataset.v = str;
  if (!animate || REDUCED || old.length !== str.length) { el.innerHTML = [...str].map((c) => `<span class="dg">${esc(c)}</span>`).join(""); return; }
  [...str].forEach((c, i) => {
    const s = el.children[i]; if (!s || s.textContent === c) return;
    s.classList.add("out");
    setTimeout(() => { s.classList.add("pre"); s.classList.remove("out"); s.textContent = c; void s.offsetWidth; s.classList.remove("pre"); }, 200);
  });
}

/* ---------- hero: date + clock, directly on the wallpaper (Lock Screen / StandBy composition) ----------
   v4: the weather line moved into the weather widget, so all weather lives in one place (HIG Layout: group related items)
   and the clock is the single focal point of this area. Set `weather:` here only if there is no weather card. */
class PanelHeroCard extends PanelBase {
  _onConnect() { clearInterval(this._tick); this._tick = setInterval(() => this._built && this._clock(), 1000); }
  _onDisconnect() { clearInterval(this._tick); this._ud?.(); this._ud = null; }
  _build() {
    this._root.innerHTML = `<style>${HOST}
      .wrap { height:100%; display:flex; flex-direction:column; padding: 0 0 6px; box-sizing:border-box; text-shadow: 0 1px 14px var(--wall-shadow, rgba(0,0,0,.1)); }
      /* Lock Screen composition (v4.4): date and clock centred in the column; the battery status sits in the right-hand third */
      .top { display:grid; grid-template-columns: 1fr auto 1fr; align-items:center; height: 48px; }
      .dg2 { grid-column: 2; display:flex; align-items:center; gap: 14px; }
      .date { font-size: 24px; font-weight: 600; letter-spacing: -.4px; white-space:nowrap; text-align:center; }
      .rt { grid-column: 3; justify-self:end; display:flex; align-items:center; gap: 10px; }
      .bst { display:flex; align-items:center; gap: 8px; font-size: 18px; font-weight: 600; opacity:0; transform: scale(.88); transform-origin: 100% 50%;
             transition: transform var(--dur-smooth) var(--spring-smooth), opacity .3s var(--ease-out); }
      .bst.on { opacity: .92; transform:none; }
      .bst .bat { font-size: 19px; }
      ${BATT_CSS}
      .time { font-size: 196px; font-weight: 250; letter-spacing: -8px; line-height: .9; margin: 10px 11px 0 0; justify-content:center; user-select:none; -webkit-user-select:none;
              text-shadow: 0 4px 24px var(--wall-shadow, rgba(0,0,0,.10)); display:flex; }
      .time .dg { display:inline-block; transition: transform var(--dur-smooth) var(--spring-smooth), opacity .35s var(--ease-out); }
      .time .dg.out { transform: translateY(-28%); opacity: 0; transition: transform .2s var(--ease-in), opacity .18s var(--ease-in); }
      .time .dg.pre { transform: translateY(28%); opacity: 0; transition: none; }
      .time .colon { transform: translateY(-6%); }
      .wx { display:flex; align-items:center; gap: 16px; margin-top: auto; }
      .wx:empty, .wx.off { display:none; }
      .wx ha-icon { --mdc-icon-size: 48px; }
      .wt { font-size: 52px; font-weight: 300; letter-spacing: -2px; }
      .wd { display:flex; flex-direction:column; font-size: 19px; font-weight: 600; line-height: 1.3; }
      .wd .muted { font-weight: 500; font-size: 17px; }
    </style>
    <div class="wrap">
      <div class="top"><div class="dg2"><div class="date"></div></div><div class="rt"><div class="bst" aria-hidden="true">${battGlyph()}</div></div></div>
      <div class="time" role="timer"><span class="hh"></span><span class="colon">:</span><span class="mm"></span></div>
      <div class="wx${this._config.weather ? "" : " off"}"><ha-icon></ha-icon><div class="wt"></div><div class="wd"><div class="cond"></div><div class="muted hl"></div></div></div>
    </div>`;
    const $ = (s) => this._root.querySelector(s);
    const page = { type: "settings", appearance: this._config.appearance, more: this._config.more };
    const settings = (r) => Sheet.open(page, r, "top"); // v4.18.3: drops down from the top
    EdgePull.ensure(page); // v4.21: swipe down from the top edge
    bindPress($(".time"), { onLong: settings, longMs: 600 });
    const w = this._config.weather;
    if (w) this._ud = subscribeForecast(this._hass, w, "daily", (d) => { this._daily = d; this._update(); });
    this._clock(true);
  }
  _batt() { // battery status beside the date: only while on battery (hidden when connected or unknown)
    const b = Battery.s, el = this._root.querySelector(".bst"), on = b.ok && !b.power;
    el.classList.toggle("on", on); el.setAttribute("aria-hidden", String(!on));
    if (!b.ok) return;
    paintBatt(el.querySelector(".bat"), b);
  }
  _clock(force) {
    const now = new Date(), $ = (s) => this._root.querySelector(s);
    const hh = this._config.hour24 ? String(now.getHours()).padStart(2, "0") : String(now.getHours() % 12 || 12);
    roll($(".hh"), hh, !force); roll($(".mm"), String(now.getMinutes()).padStart(2, "0"), !force);
    const d = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    if ($(".date").textContent !== d) $(".date").textContent = d;
  }
  _update() {
    if (!this._built) return;
    const $ = (s) => this._root.querySelector(s), ws = this._hass.states[this._config.weather];
    this._batt();
    if (!ws) return;
    const night = this._hass.states["sun.sun"]?.state === "below_horizon";
    const [icon, col] = wxIcon(ws.state, night);
    $(".wx ha-icon").setAttribute("icon", icon); $(".wx ha-icon").style.color = col;
    $(".wt").textContent = `${r0(ws.attributes.temperature)}°`;
    $(".cond").textContent = `${COND[ws.state] || ws.state}${this._config.location ? ` · ${this._config.location}` : ""}`;
    const t = this._daily?.[0];
    $(".hl").textContent = t ? `H:${r0(t.temperature)}°  L:${r0(t.templow)}°` : "";
  }
}

/* ---------- weather widget: now + air quality + Today and the next 2 days (v4.4) ----------
   One place for weather (HIG Layout: group related items). Header = location, big temperature, condition glyph, AQI slot
   (always reserved: skeleton, value or "unavailable", so nothing shifts); then three day rows, Today first with the "now" dot
   on its range bar (Apple Weather). Viewed from a metre away: fewer details, larger type (HIG Widgets). Hourly lives in the
   Weather sheet (tap), whose forecast is prefetched here. Skeleton shapes while the forecast subscription is connecting. */
class PanelForecastCard extends PanelBase {
  _onDisconnect() { this._u1?.(); this._u2?.(); this._u1 = this._u2 = null; clearTimeout(this._aqt); clearTimeout(this._fbT); this._wp?.destroy?.(); this._wp = null; }
  _idle() { clearTimeout(this._fbT); if (this._flipped) this._fbT = setTimeout(() => this._turn(false), 20000); }
  _turn(to) {
    const g = this._root.querySelector(".glass"); to = to ?? !this._flipped;
    if (this._turning) { this._turnQ = true; return; }
    if (to === !!this._flipped) return;
    g.classList.remove("squeeze"); this._turning = true;
    const swap = () => {
      this._flipped = to; g.classList.toggle("flipped", to); g.setAttribute("aria-label", to ? "Weather summary" : "Weather details");
      // the Weather page on the back (normally already built by prep); it subscribes to the forecasts while it exists
      // closing: the back is only hidden here; it is torn down after the landing (v4.20.6: tearing it down at edge-on stalled the turn ~110 ms)
      if (to) prep();
      this._update(); this._idle();
    };
    // v4.20.6: the Weather page is built while the card turns away (prep), so the swap at edge-on is only a class change
    const prep = () => { if (to && !this._wp && this._turning) { this._wp = Pages.weather({ weather: this._config.weather, location: this._config.location, hour24: this._config.hour24, aqi: this._config.aqi });
      const sc = this._root.querySelector(".wsc"); sc.innerHTML = ""; sc.scrollTop = 0; sc.appendChild(this._wp.el); this._wp.sync(this._hass); } };
    flipCard(g, to, swap, () => {
      this._turning = false;
      if (!this._flipped && this._wp) { this._wp.destroy?.(); this._wp = null; this._root.querySelector(".wsc").innerHTML = ""; }
      if (this._turnQ) { this._turnQ = false; this._turn(); }
    }, prep);
  }
  _build() {
    const nd = this._config.days || 3, aq = !!this._config.aqi;
    this._root.innerHTML = `<style>${HOST}${GLASS}${NOWDOT_CSS}
      .glass { height:100%; padding: 20px 24px; display:flex; flex-direction:column; cursor:pointer; } /* v4.25.13: 20 like Now Playing, so the two captions share a top inset */
      .now { display:flex; justify-content:space-between; align-items:flex-start; padding-bottom: 16px; border-bottom: 1px solid var(--glass-line, rgba(255,255,255,.16)); }
      .loc { font-size: 17px; font-weight: 600; display:flex; align-items:center; gap: 4px; }
      .loc ha-icon { --mdc-icon-size: 15px; color: var(--muted); }
      .tp { font-size: 84px; font-weight: 300; letter-spacing: -3.5px; line-height: 1; margin-top: 6px; }
      .rt { text-align:right; display:flex; flex-direction:column; align-items:flex-end; line-height: 1.25; padding-top: 2px; }
      .rt ha-icon { --mdc-icon-size: 48px; margin-bottom: 6px; display:block; }
      .cd { font-size: 20px; font-weight: 600; }
      .aq { position:relative; height: 30px; margin-top: 10px; }
      .aq > div { position:absolute; left:0; top:0; bottom:0; display:flex; align-items:center; gap: 8px; font-size: 17px; font-weight: 600; white-space:nowrap;
                  opacity:0; transition: opacity .35s var(--ease-out); }
      .aq > div.on { opacity:1; }
      .aq i { width: 10px; height: 10px; border-radius: 50%; flex-shrink:0; }
      .aq .hol { background: transparent; box-shadow: inset 0 0 0 2px var(--card-fill, rgba(255,255,255,.16)); }
      .glass > .days { flex:1; display:flex; flex-direction:column; justify-content:space-around; padding-top: 6px; }
      .d { height: 64px; display:grid; grid-template-columns: 76px 34px 52px minmax(0,1fr) 52px; align-items:center; gap: 14px; }
      .dn { font-size: 22px; font-weight: 600; }
      .d ha-icon { --mdc-icon-size: 30px; }
      .dl, .dh { font-size: 22px; font-weight: 600; text-align:right; }
      .dh { text-align:left; }
      .bar { position:relative; height: 8px; border-radius: 4px; background: var(--card-fill, rgba(255,255,255,.16)); }
      .fill { position:absolute; top:0; bottom:0; border-radius: 4px; background: var(--wx-range, linear-gradient(90deg, #7dd3fc, #fde047 55%, #fb923c)); }
      .sk { background: var(--card-fill, rgba(255,255,255,.16)); border-radius: 7px; }
      .glass { transition: transform var(--dur-snappy) var(--spring-snappy); -webkit-tap-highlight-color: transparent; }
      .glass.squeeze { transform: scale(.97); }
      ${TURN_CSS}
      /* v4.18 back: the Weather page (hourly, 10 days, air quality, conditions) scrolling inside the card; tapping its header flips home */
      .wb { display:none; }
      .glass.flipped > .now, .glass.flipped > .days { display:none; }
      .glass.flipped .wb { display:flex; flex-direction:column; flex:1; min-height:0;
        --sh-fg: var(--card-fg, #fff); --sh-fg-2: var(--muted); --sh-fg-3: var(--card-fg-3, rgba(255,255,255,.4)); --sh-group: var(--card-fill, rgba(255,255,255,.1));
        --sh-fill: var(--card-fill, rgba(255,255,255,.16)); --sh-sep: var(--glass-line, rgba(255,255,255,.16)); }
      .wbh { display:flex; align-items:baseline; gap: 10px; padding-bottom: 4px; flex-shrink:0; }
      .wbh .wl { font-size: 17px; font-weight: 600; } .wbh .wn { font-size: 17px; font-weight: 500; }
      .wsc { flex:1; min-height:0; overflow-y:auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width:none; margin: 0 0 -20px; padding: 0 0 24px; cursor:auto;
        -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - 24px), transparent 100%); }
      .wsc::-webkit-scrollbar { display:none; }
      .wsc .wnow { display:none; }
      @scope (.wsc) { ${WXP_CSS} } /* the page's class names (.days, .aqv, .tp ...) overlap the front's: keep its rules on the back */
      .wsc .sec { margin: 18px 0 8px; } .wsc .wnow + .sec { margin-top: 10px; }
    </style>
    <div class="glass" role="button" tabindex="0" aria-label="Weather details">
      <div class="now"><div><div class="loc"></div><div class="tp"><span class="sk" style="display:inline-block;width:120px;height:68px"></span></div>
        ${aq ? `<div class="aq"><div class="aqv"></div>
          <div class="aql"><i class="sk" style="background:var(--card-fill)"></i><span class="sk" style="width:64px;height:14px"></span><span class="sk" style="width:96px;height:14px"></span></div>
          <div class="aqu muted"><i class="hol"></i>AQI unavailable</div></div>` : ""}</div>
        <div class="rt"><ha-icon></ha-icon><div class="cd"></div></div></div>
      <div class="days">${'<div class="d"><div class="sk" style="height:16px;grid-column:1/-1"></div></div>'.repeat(nd)}</div>
      <div class="wb"><div class="wbh"><span class="wl"></span><span class="wn muted"></span></div><div class="wsc"></div></div></div>`;
    const w = this._config.weather, g = this._root.querySelector(".glass");
    // v4.18 tap = flip (the Weather sheet moved onto the card's back). v4.20.5: a plain tap anywhere flips, the back's scroller included (nothing
    // there is tappable); a scroll or a swipe on the hourly strip never does (a 12 px move, or the browser taking the gesture = pointercancel).
    let down = null, armed = false;
    const cancel = () => { down = null; g.classList.remove("squeeze"); };
    g.addEventListener("pointerdown", (e) => { this._idle(); if (e.button > 0) return; down = { x: e.clientX, y: e.clientY }; if (!this._turning && !e.target.closest(".wsc")) g.classList.add("squeeze"); }); // no squeeze where a scroll may start
    g.addEventListener("pointermove", (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) cancel(); });
    g.addEventListener("pointercancel", cancel); g.addEventListener("pointerleave", cancel);
    g.addEventListener("pointerup", () => { armed = !!down; cancel(); });
    g.addEventListener("click", () => { if (!armed) return; armed = false; haptic(); this._turn(); });
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this._turn(); } });
    // the hourly forecast is prefetched, so the back opens with data
    this._u1 = subscribeForecast(this._hass, w, "hourly", () => {});
    this._u2 = subscribeForecast(this._hass, w, "daily", (d) => { this._daily = d; this._paint(); this._update(); });
  }
  _update() {
    if (!this._built) return;
    const $ = (s) => this._root.querySelector(s), ws = this._hass.states[this._config.weather];
    const loc = this._config.location || ws?.attributes.friendly_name || "Weather";
    if ($(".loc").textContent !== loc) $(".loc").innerHTML = `${esc(loc)}<ha-icon icon="mdi:chevron-right"></ha-icon>`;
    if (this._config.aqi) this._aqi();
    if (!ws) return;
    const night = this._hass.states["sun.sun"]?.state === "below_horizon", [icon, col] = wxIcon(ws.state, night);
    $(".rt ha-icon").setAttribute("icon", icon); $(".rt ha-icon").style.color = col;
    $(".tp").textContent = `${r0(ws.attributes.temperature)}°`;
    $(".cd").textContent = COND[ws.state] || ws.state;
    placeDot($(".days"), ws.attributes.temperature);
    if (this._flipped) { // back header: place, now, today's range
      const t = this._daily?.[0], wn = `${r0(ws.attributes.temperature)}° ${COND[ws.state] || ws.state}${t ? ` · H:${r0(t.temperature)}° L:${r0(t.templow)}°` : ""}`;
      if ($(".wl").textContent !== loc) $(".wl").textContent = loc; if ($(".wn").textContent !== wn) $(".wn").textContent = wn;
      this._wp?.sync(this._hass);
    }
  }
  _aqi() { // fixed 30 px slot: value | loading skeleton | unavailable, crossfading by opacity
    const $ = (s) => this._root.querySelector(s), st = aqiState(this._hass, this._config.aqi), q = st.q;
    const sig = `${st.mode}|${q ? `${q.v}|${q.i}` : ""}`;
    clearTimeout(this._aqt); if (st.wait) this._aqt = setTimeout(() => this._built && this._update(), st.wait + 50);
    if (sig === this._aqs) return;
    this._aqs = sig;
    if (q) $(".aqv").innerHTML = `<i style="background:${q.col}"></i>AQI ${q.v}<span class="muted">${q.name}</span>`;
    $(".aqv").classList.toggle("on", st.mode === "value"); $(".aql").classList.toggle("on", st.mode === "loading"); $(".aqu").classList.toggle("on", st.mode === "unavailable");
  }
  _paint() {
    if (!this._root?.querySelector(".days")) return;
    // Today + the next days (the 10-day list is one tap away)
    const D = (this._daily || []).slice(0, this._config.days || 3);
    const sigD = JSON.stringify(D.map((d) => [d.datetime, d.condition, d.temperature, d.templow]));
    if (sigD !== this._sigD && D.length) {
      this._sigD = sigD;
      const lo = Math.min(...D.map((d) => d.templow ?? d.temperature)), hi = Math.max(...D.map((d) => d.temperature)), span = Math.max(1, hi - lo);
      this._root.querySelector(".days").innerHTML = D.map((d, i) => {
        const [ic, col] = wxIcon(d.condition === "clear-night" ? "sunny" : d.condition, false);
        const l = d.templow ?? d.temperature, t = d.temperature, today = dayName(d.datetime, i) === "Today";
        return `<div class="d"><div class="dn">${dayName(d.datetime, i)}</div>
          <ha-icon icon="${ic}" style="color:${col}"></ha-icon><div class="dl muted">${r0(l)}°</div>
          <div class="bar"><div class="fill" style="left:${((l - lo) / span) * 100}%;width:${Math.max(6, ((t - l) / span) * 100)}%"></div>${today ? `<b class="nd" data-l="${l}" data-t="${t}" data-lo="${lo}" data-span="${span}"></b>` : ""}</div>
          <div class="dh">${r0(t)}°</div></div>`;
      }).join("");
      placeDot(this._root.querySelector(".days"), this._hass.states[this._config.weather]?.attributes.temperature);
    }
  }
}

/* ---------- lights section: "Lights · N On" label + lamp tiles (tap = toggle, drag = brightness, hold = controls). Scenes are in Settings (v4.22.3) ----------
   v4.24: `title` (Bedroom) and `climate` (the IR AC + fan tiles: tap = on/off, hold = their sheet); with more than 2 tiles they are small squares in one row. */
/* v4.25 Bedroom row (design Main2 / TileStates): header with the on-count; four 172 px tiles (v4.25.13: 196 -> 172, the 24 px went to Now Playing) */
const BT_CSS = `
  .wrap { height:100%; display:flex; flex-direction:column; gap: 12px; }
  .hd { display:flex; align-items:center; justify-content:space-between; height: 44px; }
  .hd .l { display:flex; align-items:baseline; gap: 10px; padding-left: 14px; } /* v4.25.13: on the tiles' 14 px content line */
  .hd .t { font-size: 22px; font-weight: 600; letter-spacing: -.3px; } .hd .s { font-size: 17px; font-weight: 500; }
  .grid { flex: 0 0 auto; display:grid; gap: 12px; }
  .bt { height: 172px; padding: 14px; border-radius: 24px; display:flex; flex-direction:column; justify-content:space-between; cursor:pointer; touch-action: manipulation;
        background: var(--bt-off, rgba(255,255,255,.06)); box-shadow: inset 0 0 0 1px var(--bt-off-ring, rgba(255,255,255,.1)); transition: background-color .25s var(--ease-out), box-shadow .25s var(--ease-out), transform var(--dur-snappy) var(--spring-snappy); }
  .bt.light, .bt.fan { touch-action: none; }
  .bt.on { background: var(--bt-on, rgba(255,255,255,.22)); box-shadow: inset 0 0 0 1px var(--bt-on-ring, rgba(255,255,255,.34)); }
  .bt.sending { background: var(--bt-send, rgba(255,255,255,.14)); }
  .bt.na .st { font-size: 14px; }
  .bt.na { box-shadow: none; border: 1px dashed var(--card-fg-3, rgba(255,255,255,.3)); color: var(--card-fg-2); }
  .bt.press.drag { transform: scale(1.02); }
  .tt { display:flex; justify-content:space-between; align-items:flex-start; }
  .bt .ic { width: 44px; height: 44px; border-radius: 22px; display:flex; align-items:center; justify-content:center; background: var(--card-fill-2, rgba(255,255,255,.12)); color: var(--card-fg-2);
            transition: background-color .35s var(--ease-out), color .35s var(--ease-out), box-shadow .35s var(--ease-out); }
  .bt.on:not(.na):not(.bar0) .ic { background: var(--ic); color: #1c1c1e; box-shadow: 0 0 10px color-mix(in srgb, var(--ic) 30%, transparent); }
  .bt.na .ic { background: var(--ic); color: var(--ic-ink); }
  .bt .ic ha-icon { --mdc-icon-size: 22px; }
  .bt.fan .ic ha-icon { --mdc-icon-size: 24px; }
  .bt .chev { --mdc-icon-size: 20px; margin-top: 4px; opacity: .55; }
  .bt .tx { min-width:0; }
  .bt .nm { font-size: 17px; font-weight: 600; line-height: 22px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .bt .st { font-size: 15px; font-weight: 500; line-height: 20px; color: var(--card-fg-2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .bt.on .st { color: var(--bt-on-st, rgba(255,255,255,.8)); }
  .bar { display:flex; gap: 3px; height: 6px; margin-top: 10px; transition: opacity .25s var(--ease-out); }
  .bar i { flex: 1 0 0; height: 6px; border-radius: 3px; background: var(--card-fill, rgba(255,255,255,.2)); }
  .bt.light .bar i:first-child { background: var(--card-strong, #fff); } .bt.light .bar i:last-child { flex: 100 0 0; }
  .bt.fan .bar i { transition: background-color .12s var(--ease-out); }
  .bt.fan .bar i.f { background: var(--card-strong, #fff); }
  .bt.bar0 .bar, .bt.na .bar, .bt.sending:not(.keep) .bar { opacity: 0; }
  .tm { display:none; align-items:center; gap: 5px; margin-top: 2px; height: 14px; font-size: 14px; font-weight: 600; line-height: 14px; color: var(--bt-on-st, var(--card-fg-2)); }
  .tm { white-space:nowrap; } .tm.on { display:flex; } .tm ha-icon { --mdc-icon-size: 14px; }
  .bt.ac .tx { min-height: 58px; } /* v4.25.9: the timer row takes the bar's slot (10 + 6 px), so the AC's name and status sit on the same lines as the other tiles' */
`;
class PanelLightsCard extends PanelBase {
  _build() {
    const L = this._config.lights || [], C = this._config.climate || [];
    LIGHTS.scenes = this._config.scenes || []; // v4.22.3: the scenes live in Settings
    Bed.cfg = this._config; LIGHTS.lights = L;
    this._root.innerHTML = `<style>${HOST}${GLASS}${BT_CSS}</style>
    <div class="wrap"><div class="hd"><div class="l"><span class="t">${esc(this._config.title || "Bedroom")}</span><span class="s muted"></span></div></div>
      <div class="grid" style="grid-template-columns: repeat(${Math.min(L.length + C.length, this._config.columns || 4)}, minmax(0, 1fr))"></div></div>`;
    const $ = (s) => this._root.querySelector(s);
    this._tiles = [...L.map((l) => bedTile({ ...l, type: "light" }, { onOpen: (r) => Sheet.open({ type: "light", ...l }, r) })),
      ...C.map((c) => bedTile(c, { onOpen: (r) => Sheet.open({ ...c }, r) }))];
    this._tiles.forEach((t) => $(".grid").appendChild(t));
  }
  _update() {
    if (!this._built) return;
    MusicSync.tick(this._hass, this._config.music_sync);
    this._tiles.forEach((t) => t.update(this._hass));
    const n = Bed.count(this._hass), s = n ? `${n} on` : "All off", el = this._root.querySelector(".hd .s");
    if (el.textContent !== s) el.textContent = s;
  }
}

/* ---------- now playing ----------
   v4.6: art 272 px, album line, background tinted from the art (npTint), seekable progress bar (drag only), shared slider anatomy,
   a list button next to the route button opens the Spotify sheet. */
/* v4.18 card flip, shared by Now Playing and the weather card: turn to edge-on (ease-in), swap() at 90°, turn back (slight overshoot). Reduce Motion = crossfade.
   Chromium drops or flickers backdrop-filter under 3D transforms, so the turn runs on the opaque --glass-solid. v4.20.6: no snaps. The fill fades to solid while
   the card turns away (the blur is still under it), the blur goes off only at edge-on (invisible), comes back under the still-opaque fill as the card
   settles, and the fill fades back to glass over the landing (it used to snap to solid on the tap and snap back ~150 ms after landing).
   prep() (optional) runs after the turn's first frame: heavy work done there (building the back) runs while the compositor turns the card, not at edge-on. */
const TURN_CSS = `.glass.turning { background: var(--glass-solid, #24243a); will-change: transform; }
  .glass.noblur { backdrop-filter:none; -webkit-backdrop-filter:none; }`;
function flipCard(g, to, swap, done, prep) {
  if (REDUCED) {
    g.style.transition = "opacity .16s ease"; g.style.opacity = "0";
    setTimeout(() => { prep?.(); swap(); g.style.opacity = ""; setTimeout(() => { g.style.transition = ""; done(); }, 180); }, 160);
    return;
  }
  const d = to ? 1 : -1, P = "perspective(1600px) rotateY";
  clearTimeout(g._flipT); g.classList.remove("noblur");
  g.style.transition = "transform .17s cubic-bezier(.55,0,.9,.6), background-color .15s linear"; g.classList.add("turning"); g.style.transform = `${P}(${90 * d}deg)`;
  if (prep) requestAnimationFrame(() => setTimeout(prep, 0));
  setTimeout(() => {
    g.classList.add("noblur"); swap();
    g.style.transition = "none"; g.style.transform = `${P}(${-90 * d}deg)`; g.getBoundingClientRect();
    g.style.transition = "transform .36s cubic-bezier(.2,.9,.3,1.1), background-color .3s cubic-bezier(.3,0,.3,1)"; g.style.transform = `${P}(0deg)`;
    // ~2/3 through the landing the card is nearly flat: blur back on under the opaque fill, then the fill fades to glass while the card settles
    g._flipT = setTimeout(() => {
      g.classList.remove("noblur"); g.classList.remove("turning");
      g._flipT = setTimeout(() => { g.style.transition = ""; g.style.transform = ""; done(); }, 320);
    }, 200);
  }, 172);
}

class PanelMediaCard extends PanelBase {
  _onConnect() { clearInterval(this._t); this._t = setInterval(() => { const o = Media.pending(); if (o !== this._opt) { this._opt = o; this._update(); } else this._progress(); }, 1000); } // repaint when an optimistic play/pause starts (idle face) or lapses
  _onDisconnect() { clearInterval(this._t); }
  // notifyOnError=false: Spotify rejections (e.g. 403 "Restriction violated") are handled here instead of HA's raw error toast.
  _svc(s, d = {}, onFail, quiet) {
    if (!quiet) haptic();
    Media.refreshSoon(this._config.entity);
    return Media.call(this._config.entity, s, d).catch((e) => { console.warn("panel: media", s, e); onFail ? onFail(e) : this._flash("Spotify couldn’t do that right now"); });
  }
  // Apple behaviour: ⏮ restarts the song if >3 s in (or if there is no previous track in this context).
  _prev() {
    const p = this._pos(this._st?.attributes || {}) ?? 0;
    if (p > 3) return this._svc("media_seek", { seek_position: 0 });
    return this._svc("media_previous_track", {}, () => this._svc("media_seek", { seek_position: 0 }, () => this._flash("Nothing to go back to"), true));
  }
  _flash(msg) {
    const el = this._root.querySelector(".cap .on"); if (!el) return;
    clearTimeout(this._flashT); if (this._flashPrev === undefined) this._flashPrev = el.textContent;
    el.textContent = msg; el.classList.add("swap");
    this._flashT = setTimeout(() => { el.textContent = this._flashPrev; this._flashPrev = undefined; el.classList.remove("swap"); }, 2600);
  }
  /* v4.11 shuffle / repeat: optimistic for 8 s (or until HA agrees), like play/pause */
  _modeVal(k) {
    const o = this._mo?.[k], real = k === "shuffle" ? this._st?.attributes.shuffle === true : this._st?.attributes.repeat || "off";
    if (o && Date.now() < o.until && o.v !== real) return o.v;
    if (o) delete this._mo[k];
    return real;
  }
  _mode(k, v) {
    (this._mo ||= {})[k] = { v, until: Date.now() + 8000 }; this._update();
    const svc = k === "shuffle" ? ["shuffle_set", { shuffle: v }] : ["repeat_set", { repeat: v }];
    this._svc(svc[0], svc[1], () => { delete this._mo[k]; this._update(); this._flash("Spotify couldn’t do that right now"); });
  }
  /* v4.15 flip: turn to edge-on (ease-in), swap the layout at 90°, turn back (slight overshoot). Only one layout exists at a time;
     a tap mid-turn is queued and flips back right after. Reduce Motion = crossfade. The back returns to the front after 45 s untouched. */
  _turn(to) {
    const g = this.flipEl(); to = to ?? !this._flipped;
    if (this._turning) { this._turnQ = true; return; }
    if (to === !!this._flipped) return;
    g.classList.remove("squeeze");
    const swap = () => { this._flipped = to; g.classList.toggle("flipped", to); this._likeId = undefined; this._upKey = null; this._update(); this._flipIdle(); };
    const done = () => { this._turning = false; if (this._turnQ) { this._turnQ = false; this._turn(); } };
    this._turning = true;
    flipCard(g, to, swap, done);
  }
  _flipIdle() { clearTimeout(this._fbT); if (this._flipped) this._fbT = setTimeout(() => this._turn(false), 20000); }
  /* v4.16 the back's library. Loaded only while flipped: Up Next = panel_spotify.queue (per track), Recently Played and Playlists = browse_media
     (SP.list, 5 min cache). Rows play on tap (SP.play); tracks get "Add to Up Next". Covers exist only while their row is on screen. */
  _lib(a, active) {
    const L = this._root.querySelector(".lib"); if (!L) return;
    const st = this._st, ent = this._config.entity, sess = feat(st, MPF.PLAY_MEDIA), browse = feat(st, MPF.BROWSE_MEDIA);
    this.flipEl().classList.toggle("nosess", !sess);
    if (!this._flipped) { this._libOn = false; return; }
    if (!this._io) this._io = new IntersectionObserver((es) => es.forEach((e) => {
      const th = e.target;
      if (e.isIntersecting) { if (!th.querySelector("img") && th.dataset.src) { const im = new Image(); im.decoding = "async"; im.referrerPolicy = "no-referrer"; im.alt = ""; im.onload = () => th.classList.add("ld"); im.onerror = () => im.remove(); im.src = th.dataset.src; th.appendChild(im); } }
      else { th.querySelector("img")?.remove(); th.classList.remove("ld"); }
    }), { root: L, rootMargin: "120px 0px" });
    const sec = (k, items, opt) => { // repaint a section only when its list changed
      const w = L.querySelector(`[data-k=${k}]`), ul = w.querySelector(".ul"), sig = JSON.stringify(items.map((x) => x.id));
      w.classList.toggle("none", !items.length); if (ul._sig === sig) return; ul._sig = sig; ul._items = items;
      ul.querySelectorAll(".th").forEach((t) => this._io.unobserve(t));
      const kind = (t) => (/playlist/.test(t) ? "Playlist" : /album/.test(t) ? "Album" : /episode/.test(t) ? "Episode" : "");
      const canQ = SPX.has("add_to_queue");
      ul.innerHTML = items.map((it, i) => `<${opt.tap ? "button" : "div"} class="ur" data-i="${i}"><span class="th" data-src="${esc(it.thumb || "")}"><ha-icon icon="${opt.icon}"></ha-icon></span>
        <span class="tx"><b>${esc(it.title)}</b>${it.artist || kind(it.type) ? `<span class="sb muted">${esc(it.artist || kind(it.type))}</span>` : ""}</span>
        ${opt.q && canQ && /^spotify:(track|episode):/.test(it.id || "") ? `<span class="qa" role="button" aria-label="Add to Up Next"><ha-icon icon="mdi:playlist-plus"></ha-icon></span>` : ""}</${opt.tap ? "button" : "div"}>`).join("");
      ul.querySelectorAll(".th").forEach((t) => this._io.observe(t));
    };
    if (!this._libOn) { // first paint after flipping: wire the taps once
      this._libOn = true;
      if (!L._wired) {
        L._wired = true; L.addEventListener("click", (e) => this._libTap(e));
        this._root.querySelector(".lsg").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) this._setTab(b.dataset.t); });
        // v4.19 swipe left / right on the list = next / previous tab. Horizontal only (the list keeps vertical scrolling: touch-action pan-y);
        // a swipe never counts as a tap on a row.
        let sw = null;
        L.addEventListener("pointerdown", (e) => { sw = { x: e.clientX, y: e.clientY, t: e.timeStamp }; });
        L.addEventListener("pointermove", (e) => {
          if (!sw || sw.done) return;
          const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
          if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } // a vertical scroll
          if (Math.abs(dx) > 48 && Math.abs(dx) > 1.6 * Math.abs(dy)) {
            sw.done = true; this._swipeAt = Date.now();
            const av = this._tabs || [], i = av.indexOf(this._curTab), n = av[i + (dx < 0 ? 1 : -1)];
            if (n) this._setTab(n); else this._nudge(dx < 0 ? -1 : 1); // past the last tab: a small rubber-band
          }
        });
        const end = () => { sw = null; }; L.addEventListener("pointerup", end); L.addEventListener("pointercancel", end);
        this._root.querySelector(".rte").addEventListener("click", (e) => { haptic(); Sheet.open({ type: "devices", entity: this._config.entity }, e.currentTarget.getBoundingClientRect()); });
      }
    }
    if (this._rest) return; // v4.20.4 resting back: no library (hidden in CSS), nothing to load
    // tabs: Up Next only with a session; the last choice is remembered (default Up Next while playing)
    const avail = ["up", "rp", "pl"].filter((k) => k !== "up" || (sess && SPX.has("queue")));
    let tab = this._tab || SP.mem().tab || "up"; if (!avail.includes(tab)) tab = avail[0];
    L.classList.toggle("single", avail.length < 2);
    this._tabs = avail; this._curTab = tab;
    if (L.dataset.tab !== tab) L.dataset.tab = tab;
    const sg = this._root.querySelector(".lsg"); sg.classList.toggle("none", avail.length < 2); sg.style.setProperty("--n", avail.length); sg.style.setProperty("--i", avail.indexOf(tab));
    sg.querySelectorAll("[data-t]").forEach((b) => { b.classList.toggle("hide", !avail.includes(b.dataset.t)); b.classList.toggle("on", b.dataset.t === tab); b.setAttribute("aria-selected", String(b.dataset.t === tab)); });
    // Up Next (needs a session)
    const qk = active && sess && SPX.has("queue") ? a.media_content_id || "" : null;
    if (qk !== this._upKey) {
      this._upKey = qk;
      if (qk == null) sec("up", [], {});
      else SPX.ask("queue").then((r) => { if (this._upKey === qk) sec("up", (r.queue || []).slice(0, 10), { tap: SPX.has("play_from_queue"), icon: "mdi:music-note" }); })
        .catch((e) => { console.warn("panel: card up next", e); if (this._upKey === qk) this._upKey = null; });
    }
    // Recently Played and Playlists (browse needs a session; the 5 min cache covers the gaps)
    const RP = "spotify://current_user_recently_played", PL = "spotify://current_user_playlists";
    const load = (id, k, fn) => { if (!browse && !SP.cache.get(id)) return; if (this._libT?.[k] && Date.now() - this._libT[k] < 60000) return; (this._libT ||= {})[k] = Date.now();
      SP.list(ent, id, id, (items, stale, err) => { if (!err && items && this._flipped) fn(items); }); };
    load(RP, "rp", (items) => { const seen = new Set(); sec("rp", items.filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 15), { tap: true, q: true, icon: "mdi:music-note" }); });
    if (!browse && !SP.cache.get(RP)) sec("rp", SP.mem().recent || [], { tap: true, q: true, icon: "mdi:playlist-music" }); // no session: what was started from this panel (kept on the tablet); a tap wakes the last device
    load(PL, "pl", (items) => sec("pl", items, { tap: true, icon: "mdi:playlist-music" }));
    const shown = L.querySelector(`[data-k=${tab}] .ul`)._items, n = L.querySelector(".lnote");
    const msg = tab === "pl" && !browse && !SP.cache.get(PL) ? "Your playlists appear once Spotify is playing on a device."
      : shown && !shown.length ? { up: "Nothing up next.", rp: "Nothing played recently.", pl: "No playlists to show." }[tab] : "";
    if (n.textContent !== msg && !this._noteT) n.textContent = msg;
  }
  /* v4.19 switch tab (segment tap or swipe): the new list slides in from the side it lies on */
  _setTab(t) {
    const L = this._root.querySelector(".lib"), av = this._tabs || [], from = av.indexOf(this._curTab), to = av.indexOf(t);
    if (!L || t === this._curTab || to < 0) return;
    haptic(); this._tab = t; const m = SP.mem(); m.tab = t; SP.save(m); L.scrollTop = 0; this._update();
    if (!REDUCED) L.animate([{ transform: `translateX(${to > from ? 44 : -44}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" });
    else L.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
  }
  _nudge(d) { if (REDUCED) return; this._root.querySelector(".lib").animate([{ transform: "none" }, { transform: `translateX(${d * 14}px)` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.3,.7,.3,1)" }); }
  _libNote(msg) { const n = this._root.querySelector(".lnote"); n.textContent = msg; clearTimeout(this._noteT); this._noteT = setTimeout(() => { this._noteT = null; n.textContent = ""; this._update(); }, 3500); }
  async _libTap(e) {
    if (Date.now() - (this._swipeAt || 0) < 450) return; // the click that ends a swipe
    const ent = this._config.entity, qa = e.target.closest(".qa"), row = e.target.closest(".ur"); if (!row) return;
    const it = row.parentElement._items?.[+row.dataset.i]; if (!it) return;
    if (qa) { // Add to Up Next
      if (qa.classList.contains("done")) return; haptic();
      try { await SPX.call("add_to_queue", { uri: it.id }); qa.classList.add("done"); qa.firstElementChild.setAttribute("icon", "mdi:check");
        setTimeout(() => { qa.classList.remove("done"); qa.firstElementChild.setAttribute("icon", "mdi:playlist-plus"); }, 2500); this._upKey = undefined; this._update(); }
      catch (err) { console.warn("panel: card add to queue", err); this._libNote("Spotify couldn’t add that right now."); }
      return;
    }
    if (row.tagName !== "BUTTON" || this._libBusy) return;
    this._libBusy = true; haptic(); row.classList.add("busy");
    if (row.closest("[data-k=up]")) { // v4.23 jump to an Up Next row
      try { await SP.jump(ent, it, +row.dataset.i); this._root.querySelector(".lib").scrollTo({ top: 0, behavior: REDUCED ? "auto" : "smooth" }); }
      catch (err) { console.warn("panel: card jump", err); this._libNote(/not_in_queue/.test(err?.message || "") ? "That song isn’t up next anymore." : "Spotify couldn’t play that right now."); this._upKey = undefined; this._update(); }
      finally { this._libBusy = false; row.classList.remove("busy"); }
      return;
    }
    try { await SP.play(ent, it); this._root.querySelector(".lib").scrollTo({ top: 0, behavior: REDUCED ? "auto" : "smooth" }); }
    catch (err) { console.warn("panel: card play", err); this._libNote("Open Spotify on a device, then try again."); }
    finally { this._libBusy = false; row.classList.remove("busy"); }
  }
  _paintModes(active) {
    if (!this._full && !this._flipped) return;
    const $ = (s) => this._root.querySelector(s), sh = this._modeVal("shuffle"), rp = this._modeVal("repeat"), bs = $("[data-a=shuffle]"), br = $("[data-a=repeat]");
    bs.classList.toggle("act", sh); bs.setAttribute("aria-pressed", String(sh)); bs.classList.toggle("off", !(active && feat(this._st, MPF.SHUFFLE_SET)));
    br.classList.toggle("act", rp !== "off"); br.classList.toggle("off", !(active && feat(this._st, MPF.REPEAT_SET)));
    const ri = rp === "one" ? "mdi:repeat-once" : "mdi:repeat"; if (br.firstElementChild.getAttribute("icon") !== ri) br.firstElementChild.setAttribute("icon", ri);
    br.setAttribute("aria-label", rp === "one" ? "Repeat one" : rp === "all" ? "Repeat all" : "Repeat off");
    const z = $(".slp"); z.classList.toggle("lit", !!SLEEP.label(this._hass)); z.classList.toggle("hide", !SLEEP.has(this._hass));
  }
  _paintLike() {
    const b = this._root.querySelector(".lk"), on = this._liked === true;
    b.classList.toggle("hide", !this._likeId); b.classList.toggle("lit", on); b.classList.toggle("wait", !!this._likeId && this._liked == null);
    b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? "Remove from Liked Songs" : "Add to Liked Songs");
    b.firstElementChild.setAttribute("icon", on ? "mdi:heart" : "mdi:heart-outline");
  }
  /* v4.11 Like (Liked Songs): status from panel_spotify.library_status per song (cached); saving needs user-library-modify, which HA's Spotify link doesn't grant until re-linked */
  _likeSync(a, active) {
    const id = (this._full || this._flipped) && active && SPX.has("library_status") && /^spotify:(track|episode):/.test(a.media_content_id || "") ? a.media_content_id : null;
    if (id === this._likeId) return;
    this._likeId = id; this._liked = id && SPX.liked.has(id) ? SPX.liked.get(id) : null; this._paintLike();
    if (!id || this._liked != null) return;
    SPX.ask("library_status", { uri: id }).then((r) => { SPX.canSave = !!r.can_save; SPX.liked.set(id, !!r.saved); if (this._likeId === id) { this._liked = !!r.saved; this._paintLike(); } })
      .catch((e) => console.warn("panel: liked status", e));
  }
  _like() {
    const id = this._likeId; if (!id || this._liked == null) return; haptic();
    if (SPX.canSave === false) { this._flash("Re-link Spotify in Home Assistant to use Like"); return; }
    const want = !this._liked, b = this._root.querySelector(".lk");
    this._liked = want; SPX.liked.set(id, want); this._paintLike();
    if (want && !REDUCED) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
    SPX.call("set_saved", { uri: id, saved: want }).catch((e) => {
      console.warn("panel: like", e); SPX.liked.set(id, !want);
      if (this._likeId === id) { this._liked = !want; this._paintLike(); }
      if (/needs_library_access/.test(e?.message || "")) { SPX.canSave = false; this._flash("Re-link Spotify in Home Assistant to use Like"); } else this._flash("Spotify couldn’t do that right now");
    });
  }
  _sleepPaint() {
    const z = this._root.querySelector(".zz"), lab = SLEEP.label(this._hass), on = !!lab && !this._rest;
    z.classList.toggle("on", on); if (on && z.lastElementChild.textContent !== lab) z.lastElementChild.textContent = lab;
  }
  _build() {
    this._root.innerHTML = `<style>${HOST}${GLASS}${SLIDER_CSS}
      .glass { height:100%; padding: 20px 24px 20px; display:flex; flex-direction:column; --sl-track: var(--card-fill, rgba(255,255,255,.2)); --sl-fill: var(--card-strong, rgba(255,255,255,.92)); }
      /* art tint (v4.6): two gradient layers that crossfade; colours are clamped per theme by npTint() so the theme's ink always reads */
      .tint { position:absolute; inset:0; z-index:-2; border-radius:inherit; overflow:hidden; pointer-events:none; }
      .tint i { position:absolute; inset:0; opacity:0; transition: opacity 1.2s var(--ease-out); }
      .tint i.lit { opacity: var(--np-tint, .88); }
      @media (prefers-reduced-motion: reduce) { .tint i { transition-duration: .4s; } }
      .cap { display:flex; align-items:center; gap:7px; min-width:0; height: 20px; }
      .cap ha-icon { --mdc-icon-size: 17px; color: var(--spotify, #1ed760); flex-shrink:0; }
      .glass.tinted.lt .cap ha-icon { color: var(--card-fg-2); } /* the brand green is ~2.5:1 on a pale tint: use the secondary ink for the glyph */
      .cap .hl { flex-shrink:0; }
      /* the device it's playing on, right-aligned in sentence case (widgets: source at the top trailing corner) */
      .cap .on { flex:1; min-width:0; text-align:right; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-transform:none; letter-spacing:0; font-weight: 500; font-size: 15px; }
      .top { display:flex; gap: 20px; margin-top: 16px; align-items:center; }
      .art { width: 272px; height: 272px; flex-shrink:0; border-radius: 18px; position:relative; overflow:hidden; background: var(--card-fill-2, rgba(255,255,255,.12));
             box-shadow: 0 16px 40px rgba(0,0,0,.28); transition: transform var(--dur-smooth) var(--spring-smooth); }
      .art.paused { transform: scale(.92); }
      .art div { position:absolute; inset:0; background-size:cover; background-position:center; opacity:0; transition: opacity .8s var(--ease-out); }
      .art div.on { opacity:1; }
      .art ha-icon { position:absolute; inset:0; margin:auto; width:72px; height:72px; --mdc-icon-size: 72px; opacity:.4; }
      /* v4.20 nothing playing: the Spotify logo instead of the last song's cover */
      .art.logo ha-icon { width: 112px; height: 112px; --mdc-icon-size: 112px; opacity:1; color: var(--spotify, #1ed760); }
      .meta { flex:1; min-width:0; align-self:flex-end; margin-bottom: -4px; } /* v4.12.1: anchored to the art's bottom edge (Music widget / Lock Screen), not centred; -4 px = descender, so the last line sits on the art's edge */
      .t { font-size: 24px; font-weight: 700; letter-spacing:-.4px; line-height:1.15; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
      .ar { font-size: 19px; font-weight: 500; margin-top: 6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .al { font-size: 15px; font-weight: 500; margin-top: 3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .al:empty { display:none; }
      .swap { animation: swap var(--dur-smooth) var(--spring-smooth); }
      @keyframes swap { from { opacity:0; transform: translateY(8px); } to { opacity:1; transform:none; } }
      /* progress (thin tier): 4 px at rest, 12 px while dragging; seek on release; drag only, a wiping hand never seeks. The 44 px hit area is an overlay, not layout. */
      .prog { margin-top: 20px; }
      .prog .sld { min-height: 0; height: 12px; }
      .prog .sld::before { content:""; position:absolute; inset:-16px 0; }
      .prog .sld .fl { transition: transform 1s linear; }
      .prog .sld.drag .fl { transition: none; }
      .times { display:flex; justify-content:space-between; font-size: 13px; font-weight: 600; margin-top: 4px; transition: color .2s var(--ease-out); }
      .prog:has(.drag) .times { color: var(--card-fg, #fff); font-weight: 700; }
      .ctl { flex:1; display:flex; align-items:center; justify-content:center; }
      .ctl .mid { display:flex; align-items:center; justify-content:center; gap: 40px; min-width:0; }
      /* v4.13 two modes. Compact (main page): art, song, a display-only progress line and the trio; a tap anywhere else squeezes the card
         (press feedback) and the full player zooms out of it. Full (inside the Now Playing sheet): everything. */
      .glass.cmp { transition: transform var(--dur-snappy) var(--spring-snappy); -webkit-tap-highlight-color: transparent; }
      .glass.cmp.squeeze { transform: scale(.96); }
      .glass.cmp:not(.flipped) .vol, .glass.cmp:not(.flipped) .sm, .glass.cmp:not(.flipped) .cb { display:none; }
      .glass.cmp:not(.flipped) .prog { pointer-events:none; }
      .glass.cmp .prog { margin-top: 16px; }
      /* v4.14 compact: the art (272, the pre-v4.13 size) centred, the song under it on one line each (Lock Screen / Music on iPhone) */
      .glass.cmp .top { flex-direction:column; align-items:center; gap: 14px; margin-top: 14px; }
      .glass.cmp .meta { flex:none; align-self:stretch; text-align:center; margin-bottom: 0; }
      .glass.cmp .t { font-size: 22px; -webkit-line-clamp: 1; word-break: break-all; }
      .glass.cmp .ar { font-size: 17px; margin-top: 3px; }
      .glass.cmp .al { display:none; }
      /* v4.15 the back of the card (tap flips it): small art + song in a row, seek, shuffle/repeat, volume with Library and Play On, Up Next (3).
         Same elements as the front, re-laid-out at the flip's midpoint, so there is never a second copy to keep in sync. */
      .glass.cmp.flipped .top { flex-direction:row; align-items:center; gap: 14px; }
      .glass.cmp.flipped .art { width: 64px; height: 64px; border-radius: 10px; box-shadow: 0 4px 12px rgba(0,0,0,.25); }
      .glass.cmp.flipped .art.paused { transform:none; }
      .glass.cmp.flipped .art ha-icon { width: 28px; height: 28px; --mdc-icon-size: 28px; }
      .glass.cmp.flipped .art.logo ha-icon { width: 36px; height: 36px; --mdc-icon-size: 36px; }
      .glass.cmp.flipped .meta { flex:1; align-self:center; text-align:left; }
      .glass.cmp.flipped .t { font-size: 19px; }
      .glass.cmp.flipped .ar { font-size: 15px; margin-top: 2px; }
      .glass.cmp.flipped .cap .on { display:none; }
      .glass.cmp.flipped .ctl { flex:none; display:grid; grid-template-columns: var(--btn-s) minmax(0, 1fr) var(--btn-s); align-items:center; margin-top: 10px; }
      .glass.cmp.flipped .vol { margin-top: 10px; }
      /* v4.16 the back's library: everything under the volume row scrolls (Up Next, Recently Played, Playlists); the controls above stay put */
      .lib { display:none; }
      .glass.cmp.flipped .lib { display:block; flex:1; min-height:0; margin: 6px 0 -20px; padding: 6px 0 24px; overflow-y:auto; overscroll-behavior: contain;
        touch-action: pan-y; scrollbar-width:none; -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 14px, #000 calc(100% - 24px), transparent 100%); }
      .lib::-webkit-scrollbar { display:none; }
      /* v4.17 one list at a time behind a segmented control (Up Next | Recent | Playlists), pinned above the scroller: no long scroll to reach Playlists */
      .ls { display:none; } .uh { display:none; }
      .lib[data-tab=up] [data-k=up], .lib[data-tab=rp] [data-k=rp], .lib[data-tab=pl] [data-k=pl] { display:block; }
      .lsg { display:none; }
      .glass.cmp.flipped .lsg { display:grid; grid-auto-flow: column; grid-auto-columns: 1fr; position:relative; flex-shrink:0; height: 38px; padding: 3px; margin-top: 14px;
        border-radius: 12px; background: var(--card-fill, rgba(255,255,255,.12)); }
      .lsg button { position:relative; z-index:1; font-size: 14px; font-weight: 600; text-align:center; border-radius: 9px; color: var(--muted); transition: color .2s var(--ease-out); }
      .lsg button.on { color: var(--card-fg, #fff); }
      .lsg button.hide { display:none; }
      .glass.cmp.flipped .lsg.none { display:none; }
      .lib.single .uh { display:block; margin: 10px 0 4px; font-size: 13px; font-weight: 600; letter-spacing: .4px; text-transform: uppercase; } /* one list, no tab bar: its own heading (Recently Played) */
      .lsg .sth { position:absolute; top:3px; bottom:3px; left:3px; width: calc((100% - 6px) / var(--n, 3)); border-radius: 9px; background: var(--card-fill-2, rgba(255,255,255,.2));
        box-shadow: 0 2px 6px rgba(0,0,0,.12); transform: translateX(calc(100% * var(--i, 0))); transition: transform var(--dur-snappy) var(--spring-snappy); }
      /* v4.17 resting back: no empty volume row or progress gap; Play On moves up beside the caption, Resume sits under the song */
      .cbb.rte { display:none; } .glass.cmp.flipped.rest .cbb.rte { display:flex; }
      .glass.cmp.flipped.rest .vol, .glass.cmp.flipped.rest .prog { display:none; }
      /* v4.20.4 resting back: no library at all (just Play On and Resume), Resume centred in the space; the whole card is free to tap to flip home */
      .glass.cmp.flipped.rest .lib, .glass.cmp.flipped.rest .lsg { display:none; }
      .glass.cmp.flipped.rest .ctl { margin: auto 0; }
      .ur { display:flex; align-items:center; gap: 12px; height: 52px; width:100%; border-radius: 10px; text-align:left; }
      button.ur:active { background: var(--card-fill-2, rgba(255,255,255,.12)); }
      .ur.busy { opacity:.5; }
      .ur .th { position:relative; width: 40px; height: 40px; border-radius: 6px; flex-shrink:0; overflow:hidden; background: var(--card-fill-2, rgba(255,255,255,.12));
                display:flex; align-items:center; justify-content:center; }
      .ur .th ha-icon { --mdc-icon-size: 20px; color: var(--muted); }
      .ur .th img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:0; transition: opacity .3s var(--ease-out); }
      .ur .th.ld img { opacity:1; }
      .ur .tx { flex:1; min-width:0; }
      .ur b, .ur .sb { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .ur b { font-size: 15px; font-weight: 600; } .ur .sb { font-size: 13px; font-weight: 500; }
      .ur .qa { width: var(--btn-s); height: var(--btn-s); margin-right: -10px; border-radius: 22px; flex-shrink:0; display:flex; align-items:center; justify-content:center; color: var(--muted);
                transition: transform var(--dur-snappy) var(--spring-snappy), color .25s var(--ease-out); }
      .ur .qa:active { transform: scale(.9); background: var(--card-fill-2, rgba(255,255,255,.12)); }
      .ur .qa ha-icon { --mdc-icon-size: 22px; }
      .ur .qa.done { color: var(--ok, #30d158); }
      .glass.nosess .ur .qa { display:none; }
      .lnote { font-size: 14px; font-weight: 500; padding: 8px 0; }
      .lnote:empty { display:none; }
      .glass.cmp.flipped .lst { display:none; } /* the library is right here */
      ${TURN_CSS}
      .glass.full .cap .on, .glass.full .lst, .glass.full .route { display:none; }
      .glass.full .art { width: 300px; height: 300px; }
      .glass.full .ctl { display:grid; grid-template-columns: var(--btn-s) minmax(0, 1fr) var(--btn-s); align-items:center; }
      /* v4.14.2: pinned columns, so hiding shuffle/repeat on the resting face can't slide the trio / Resume into the 44 px shuffle slot */
      .ctl > [data-a=shuffle] { grid-column: 1; } .ctl .mid { grid-column: 2; } .ctl > [data-a=repeat] { grid-column: 3; }
      .glass.rest .slp { visibility:hidden; } /* no sleep timer with nothing playing */
      .glass.full.rest .vol { display:none; } /* resting face in the player: Resume centred in the free space, no empty volume row */
      .glass.full .vol { padding-bottom: 4px; }
      /* full: shuffle / repeat flank the transport; filled ink when on */
      .ib.sm { width: var(--btn-s); height: var(--btn-s); border-radius: 12px; color: var(--card-fg-2); transition: background-color .25s var(--ease-out), color .25s var(--ease-out); }
      .ib.sm ha-icon { --mdc-icon-size: 24px; }
      .ib.sm.act { background: var(--card-fg, #fff); color: var(--card-bg-ink, #1d1d1f); }
      /* full: Like and Sleep Timer at the caption's trailing end (Music's star and ⋯ beside the title) */
      .cb { margin-left:auto; display:flex; gap: 6px; margin-right: -8px; }
      .cbb { width: var(--btn-s); height: var(--btn-s); margin: -12px 0; border-radius: 22px; display:flex; align-items:center; justify-content:center; color: var(--card-fg-2); }
      .cbb ha-icon { --mdc-icon-size: 24px; color: inherit; transition: transform var(--dur-bouncy) var(--spring-bouncy); }
      .cbb:active { background: var(--card-fill-2, rgba(255,255,255,.12)); }
      .cbb.lit { color: var(--card-fg, #fff); } /* not ".on": .cap .on is the device label, hidden in full mode */
      .cbb.hide { visibility:hidden; }
      .cbb.wait { opacity:.4; }
      .lk.pop ha-icon { animation: lkpop var(--dur-bouncy) var(--spring-bouncy); }
      @keyframes lkpop { from { transform: scale(.6); } to { transform: none; } }
      /* v4.11 sleep timer running: moon + time left after the headline */
      .cap .zz { display:none; align-items:center; gap: 4px; flex-shrink:0; text-transform:none; letter-spacing:0; font-weight: 600; font-size: 15px; }
      .cap .zz.on { display:flex; }
      .cap .zz ha-icon { --mdc-icon-size: 16px; color: inherit; }
      .ib { width: var(--btn-l); height: var(--btn-l); border-radius: 28px; display:flex; align-items:center; justify-content:center; }
      .ib ha-icon { --mdc-icon-size: 36px; }
      .ib.play { width: 64px; height: 64px; border-radius: 32px; }
      .ib.play ha-icon { --mdc-icon-size: 52px; }
      .ib:active, .ib.down { background: var(--card-fill-2, rgba(255,255,255,.12)); }
      .ib.off { opacity:.35; pointer-events:none; }
      .vol { display:flex; align-items:center; gap: 12px; }
      .vol > ha-icon { --mdc-icon-size: 22px; color: var(--muted); flex-shrink:0; }
      .vol .sld { flex:1; }
      /* round buttons, two tiers: secondary 44 (list, route) and primary 56 (route when it is the next step) */
      /* v4.12: plain glyph buttons (Apple Music's lyrics / AirPlay / queue row): no filled discs; 44 px hit area, a fill only while pressed */
      .rb { width: var(--btn-s); height: var(--btn-s); border-radius: 22px; display:flex; align-items:center; justify-content:center; flex-shrink:0; color: var(--card-fg-2); }
      .rb ha-icon { --mdc-icon-size: 24px; }
      .rb:active { background: var(--card-fill-2, rgba(255,255,255,.12)); }
      /* route button: quiet while music plays (the device is named in the header); it becomes the filled, prominent button only when nothing is playing,
         because choosing a device is then the next step (HIG Buttons, Writing) */
      .route.cta { width: var(--btn-l); height: var(--btn-l); border-radius: 28px; background: var(--card-fg, #fff); color: var(--card-bg-ink, #1d1d1f); }
      .route.cta ha-icon { --mdc-icon-size: 28px; }
      /* v4.7 resting face: with nothing playing the card keeps its full size (the layout never changes shape) and shows the last track, dimmed,
         with "Resume on <device>" as the one prominent button, as the Lock Screen and Control Center do */
      .resume { display:none; height: var(--btn-l); max-width: 100%; box-sizing:border-box; padding: 0 26px 0 18px; border-radius: 28px; align-items:center; gap: 6px;
                background: var(--card-fg, #fff); color: var(--card-bg-ink, #1d1d1f); font-size: 17px; font-weight: 600; letter-spacing: -.2px; }
      .resume ha-icon { --mdc-icon-size: 30px; flex-shrink:0; }
      .resume span { min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .resume.busy { opacity:.55; pointer-events:none; }
      .glass.rest .resume { display:flex; }
      .glass.rest .ib { display:none; }
      .art, .meta { transition: transform var(--dur-smooth) var(--spring-smooth), opacity .6s var(--ease-out); }
      .glass.rest .art:not(.logo) { opacity:.6; }
      /* v4.20.1 resting card: just the Spotify logo and Resume (no song); front = logo + Resume as one block centred under the caption;
         back = no logo row, Resume right under the caption */
      .glass.rest .meta { display:none; }
      .glass.cmp.rest .prog { display:none; }
      .glass.cmp.rest:not(.flipped) .top { margin-top: auto; }
      .glass.cmp.rest:not(.flipped) .ctl { flex:none; margin: 32px 0 auto; }
      /* v4.20.7 playing front: the spare height used to go only to the transport row (.ctl flex:1, centred), so the art sat 14 px under the caption
         and the trio floated in a ~120 px band with the biggest gap at the bottom. Now the block is fixed rhythm (art 16 title, 18 progress, 22 trio)
         and the spare height is split above the art and below the trio (auto margins), so the art comes down and the trio stops floating. */
      .glass.cmp:not(.flipped):not(.rest) .top { margin-top: auto; padding-top: 16px; gap: 16px; }
      .glass.cmp:not(.flipped):not(.rest) .prog { margin-top: 16px; }
      /* v4.25.10: the trio's 64 px boxes already add ~10 px of air above the glyphs, so a 22 px margin read as a ~42 px hole under the times;
         6 px makes the times-to-glyph gap match the title-to-progress gap, and the height it frees goes to the art */
      .glass.cmp:not(.flipped):not(.rest) .ctl { flex:none; margin: 2px 0 auto; }
      /* v4.25.13: the trio's 64 px box hides ~17 px of air under the glyphs, so 8 px of padding gives an optical bottom inset of ~24, like the sides */
      .glass.cmp:not(.flipped):not(.rest) { padding-bottom: 8px; }
      /* v4.25.3: the v4.25 Bedroom row made this card ~80 px shorter, which pushed the trio off the bottom; a smaller art keeps it on the front */
      .glass.cmp:not(.flipped):not(.rest) .art { width: 248px; height: 248px; }
      .glass.cmp.flipped.rest .top { display:none; }
      .glass.rest .meta { opacity:.75; }
      .glass.rest .vol > ha-icon, .glass.rest .vol .sld { visibility:hidden; }
    </style>
    <div class="glass"><div class="tint"><i class="t1"></i><i class="t2"></i></div>
      <div class="cap muted"><ha-icon icon="mdi:spotify"></ha-icon><span class="hl"></span><span class="zz" aria-label="Sleep timer"><ha-icon icon="mdi:power-sleep"></ha-icon><span></span></span><span class="on"></span>
        <span class="cb"><button class="cbb lk press hide" aria-label="Add to Liked Songs" aria-pressed="false"><ha-icon icon="mdi:heart-outline"></ha-icon></button>
          <button class="cbb slp press" aria-label="Sleep Timer"><ha-icon icon="mdi:power-sleep"></ha-icon></button>
          <button class="cbb rte press" aria-label="Play On"><ha-icon icon="mdi:speaker-wireless"></ha-icon></button></span></div>
      <div class="top">
        <div class="art paused"><ha-icon icon="mdi:music-note"></ha-icon><div class="a1"></div><div class="a2"></div></div>
        <div class="meta"><div class="t"></div><div class="ar muted"></div><div class="al muted"></div></div>
      </div>
      <div class="prog"><div class="sld thin" role="slider" aria-label="Playback position"><div class="tr"><div class="fl"></div></div></div><div class="times muted"><span class="cur"></span><span class="dur"></span></div></div>
      <div class="ctl">
        <button class="ib sm press" data-a="shuffle" aria-label="Shuffle" aria-pressed="false"><ha-icon icon="mdi:shuffle-variant"></ha-icon></button>
        <div class="mid">
          <button class="ib press" data-a="prev" aria-label="Previous"><ha-icon icon="mdi:rewind"></ha-icon></button>
          <button class="ib play press" data-a="play" aria-label="Play or pause"><ha-icon icon="mdi:play"></ha-icon></button>
          <button class="ib press" data-a="next" aria-label="Next"><ha-icon icon="mdi:fast-forward"></ha-icon></button>
          <button class="resume press"><ha-icon icon="mdi:play"></ha-icon><span></span></button>
        </div>
        <button class="ib sm press" data-a="repeat" aria-label="Repeat"><ha-icon icon="mdi:repeat"></ha-icon></button>
      </div>
      <div class="vol"><ha-icon icon="mdi:volume-low"></ha-icon><div class="sld thin" role="slider" aria-label="Volume"><div class="tr"><div class="fl"></div></div></div><ha-icon icon="mdi:volume-high"></ha-icon>
        <button class="rb lst press" aria-label="Spotify library"><ha-icon icon="mdi:playlist-music"></ha-icon></button>
        <button class="rb route press" aria-label="Play on"><ha-icon icon="mdi:speaker-wireless"></ha-icon></button></div>
      <div class="lsg" role="tablist"><i class="sth"></i><button data-t="up" role="tab">Up Next</button><button data-t="rp" role="tab">Recent</button><button data-t="pl" role="tab">Playlists</button></div>
      <div class="lib">
        <div class="ls none" data-k="up"><div class="uh muted">Up Next</div><div class="ul"></div></div>
        <div class="ls none" data-k="rp"><div class="uh muted">Recently Played</div><div class="ul"></div></div>
        <div class="ls none" data-k="pl"><div class="uh muted">Playlists</div><div class="ul"></div></div><div class="lnote muted"></div></div>
    </div>`;
    const $ = (s) => this._root.querySelector(s);
    this._root.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () =>
      ({ play: () => { haptic(); const fail = () => { this._update(); this._flash("Spotify couldn’t do that right now"); }; Media.toggle(this._config.entity, Media.isPlaying(this._st), fail); this._update(); }, prev: () => this._prev(), next: () => this._svc("media_next_track"),
         shuffle: () => this._mode("shuffle", !this._modeVal("shuffle")), repeat: () => this._mode("repeat", { off: "all", all: "one", one: "off" }[this._modeVal("repeat")] || "all") })[b.dataset.a]()));
    const full = (this._full = this._config.mode === "full"), g = $(".glass");
    g.classList.add(full ? "full" : "cmp");
    $(".lk").addEventListener("click", () => this._like());
    $(".slp").addEventListener("click", () => { haptic(); const pg = { type: "sleep", entity: this._config.entity }; Sheet.isOpen ? Sheet.push(pg) : Sheet.open(pg, $(".slp").getBoundingClientRect()); });
    if (!full) { // compact: tap anywhere but a button = squeeze, then the full player zooms out of the card
      let down = null;
      const cancel = () => { down = null; g.classList.remove("squeeze"); };
      g.addEventListener("pointerdown", (e) => { this._flipIdle(); if (e.button > 0 || e.target.closest("button, .sld")) return; down = { x: e.clientX, y: e.clientY }; if (!this._turning) g.classList.add("squeeze"); });
      g.addEventListener("pointermove", (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) cancel(); });
      g.addEventListener("pointercancel", cancel); g.addEventListener("pointerleave", cancel);
      // v4.14.1: open on "click", not pointerup. Opening at pointerup put the sheet under the finger before the click fired,
      // so the click landed on the sheet (a Recent row) and played it.
      let armed = false;
      g.addEventListener("pointerup", () => { armed = !!down; cancel(); });
      g.addEventListener("click", (e) => { if (!armed || e.target.closest("button, .sld, .lib")) return; armed = false; haptic(); this._turn(); }); // v4.15: flip (v4.13-4.14 opened the Now Playing sheet)
    }
    $(".route").addEventListener("click", () => { haptic(); Sheet.open({ type: "devices", entity: this._config.entity }, $(".route").getBoundingClientRect()); });
    const lib = (r) => Sheet.open({ type: "spotify", entity: this._config.entity }, r);
    $(".lst").addEventListener("click", () => { haptic(); lib($(".lst").getBoundingClientRect()); });
    $(".resume").addEventListener("click", () => this._resume());
    if (!full) Media.card = this; // the main-page card is the one the idle face, menus and volume keys talk to
    this._last = SP.mem().last || null;
    this._vol = 0;
    const showVol = (v) => { this._vol = v; $(".vol .fl").style.transform = `scaleX(${v / 100})`; };
    this._showVol = showVol;
    bindSlider($(".vol .sld"), { axis: "x", get: () => this._vol, onInput: (v) => { this._vdrag = true; showVol(v); },
      onCommit: (v, final) => { if (final) { this._vdrag = false; this._vlock = Date.now() + 2500; } this._hass.callService("media_player", "volume_set", { entity_id: this._config.entity, volume_level: v / 100 }); }, throttle: 400 });
    // seek: the bar follows the finger, the seek is sent once on release, then the position is held (12 s) until HA reports a newer one
    bindSlider($(".prog .sld"), { axis: "x", tap: false, throttle: Infinity, onStart: haptic, get: () => { const d = this._st?.attributes.media_duration, p = this._pos(this._st?.attributes || {}); return d && p != null ? clamp((p / d) * 100, 0, 100) : 0; },
      onInput: (v) => { this._pdrag = true; const d = this._st?.attributes.media_duration || 0; this._showProg(d, (v / 100) * d); },
      onCommit: (v, final) => {
        if (!final) return;
        this._pdrag = false;
        const d = this._st?.attributes.media_duration;
        if (v == null || !d) { this._progress(); return; }
        const pos = Math.round(((v / 100) * d) * 10) / 10; haptic();
        this._hold = { pos, at: Date.now(), until: Date.now() + 12000 };
        this._svc("media_seek", { seek_position: pos }, () => { this._hold = null; this._flash("Spotify couldn’t do that right now"); }, true);
        this._progress();
      } });
  }
  flipEl() { return this._root?.querySelector(".glass"); }
  // the device Resume plays on: where the last track played if Spotify still lists it, else the last used one, else the first listed
  _resumeSrc() { const list = this._st?.attributes.source_list || []; return [this._last?.source, SP.mem().source].find((x) => x && list.includes(x)) || list[0] || this._last?.source || ""; }
  // Resume with no Spotify session: select the device (Spotify moves its last queue there), wait for the session (<= 9 s), then play
  async _resume() {
    const b = this._root.querySelector(".resume"), ent = this._config.entity, state = () => this._hass.states[ent];
    if (b.classList.contains("busy")) return; b.classList.add("busy"); haptic();
    try {
      if (!feat(state(), MPF.PLAY_MEDIA)) {
        const src = this._resumeSrc(); if (!src || !(state()?.attributes.source_list || []).includes(src)) throw new Error("no device");
        await this._hass.callService("media_player", "select_source", { entity_id: ent, source: src }, undefined, false);
        const t0 = Date.now(); while (!feat(state(), MPF.PLAY_MEDIA) && Date.now() - t0 < 9000) await new Promise((r) => setTimeout(r, 400));
        if (!feat(state(), MPF.PLAY_MEDIA)) throw new Error("no session");
      }
      if (state()?.state !== "playing") await Media.call(ent, "media_play");
      Media.refreshSoon(ent);
    } catch (e) { console.warn("panel: resume", e); this._flash("Open Spotify on a device, then try again"); }
    finally { b.classList.remove("busy"); }
  }
  _saveLast() { const m = SP.mem(); m.last = this._last; SP.save(m); }
  _pos(a) {
    if (a.media_position == null) return null;
    const now = Date.now(), playing = Media.isPlaying(this._st), dur = a.media_duration, h = this._hold, upd = a.media_position_updated_at ? new Date(a.media_position_updated_at).getTime() : 0;
    // optimistic play/pause not yet confirmed by HA: freeze the bar at the tap (pause) or run it from the tap (play)
    const o = Media.pending(), haPlaying = this._st?.state === "playing";
    let p = a.media_position;
    if (o && o.playing !== haPlaying) {
      if (o.playing) p += (now - o.at) / 1000;            // tapped play: HA's paused position, running since the tap
      else if (upd) p += (o.at - upd) / 1000;              // tapped pause: where HA's playing position was at the tap
    } else if (playing && upd) p += (now - upd) / 1000;
    p = Math.min(p, dur || p);
    if (h) { // a seek was just sent: show where it landed until HA reports a position newer than the seek (or 12 s pass), so the bar never snaps back
      if (now > h.until || upd > h.at + 800) this._hold = null;
      else return Math.min(h.pos + (playing ? (now - h.at) / 1000 : 0), dur || Infinity);
    }
    return p;
  }
  _fmt(s) { if (s == null) return "–:––"; s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
  _showProg(d, p) {
    const $ = (s) => this._root.querySelector(s);
    $(".prog .fl").style.transform = `scaleX(${d && p != null ? clamp(p / d, 0, 1) : 0})`;
    const c = this._fmt(p), du = d ? `\u2212${this._fmt(d - (p || 0))}` : "–:––";
    if ($(".cur").textContent !== c) $(".cur").textContent = c;
    if ($(".dur").textContent !== du) $(".dur").textContent = du;
    const sl = $(".prog .sld"); sl.setAttribute("aria-valuemin", "0"); sl.setAttribute("aria-valuemax", String(Math.round(d || 0))); sl.setAttribute("aria-valuenow", String(Math.round(p || 0)));
    sl.setAttribute("aria-valuetext", `${c} of ${this._fmt(d)}`);
  }
  _progress() {
    if (!this._built) return;
    this._sleepPaint();
    if (!this._st || this._pdrag) return;
    const a = this._st.attributes, p = this._pos(a);
    this._showProg(a.media_duration, p);
    // v4.7.1: when the track should have ended, ask HA for Spotify's state now (+1 s, +4 s) instead of waiting for the 10 s poll.
    // Once per track run: the key is the track + its start time, so a seek or a repeat of the same track re-arms it. Two extra API calls per song (vs 360/h from the 10 s poll).
    if (this._st.state === "playing" && a.media_duration && p != null && p >= a.media_duration - 0.5) {
      const upd = Date.parse(a.media_position_updated_at || "") || 0, key = `${a.media_content_id}|${Math.round(upd / 1000 - (a.media_position || 0))}`;
      if (key !== this._endKey) { this._endKey = key; Media.refreshSoon(this._config.entity); }
    }
  }
  /* tint from the art: recomputed only when the art, the theme's ink or the transparency/contrast settings change */
  _tint() {
    const g = this.flipEl(), $ = (s) => this._root.querySelector(s); if (!g) return;
    const c = this._artC, hc = matchMedia("(prefers-contrast: more)").matches;
    let sig = "off", ink = null;
    if (c && !hc && this._art && !this._rest) {
      const cs = getComputedStyle(g), fg = cssRgba(cs.getPropertyValue("--card-fg")) || [255, 255, 255, 1], f2 = cssRgba(cs.getPropertyValue("--card-fg-2")) || [fg[0], fg[1], fg[2], 0.7];
      ink = { dark: relLum(fg) > 0.5, fg, a2: f2[3], alpha: matchMedia("(prefers-reduced-transparency: reduce)").matches ? 1 : 0.88 };
      sig = `${this._artK}|${ink.dark}|${ink.alpha}`;
    }
    if (sig === this._tsig) return; this._tsig = sig;
    const on = !!ink; g.classList.toggle("tinted", on); g.classList.toggle("lt", on && !ink.dark);
    if (!on) { $(".t1").classList.remove("lit"); $(".t2").classList.remove("lit"); return; }
    const [c1, c2] = npTint(c, ink), nxt = this._tf ? $(".t1") : $(".t2"), prv = this._tf ? $(".t2") : $(".t1"); this._tf = !this._tf;
    nxt.style.background = `linear-gradient(155deg, rgb(${c1}) 0%, rgb(${c2}) 100%)`; g.style.setProperty("--np-tint", String(ink.alpha));
    nxt.classList.add("lit"); prv.classList.remove("lit");
  }
  _update() {
    if (!this._built) return;
    // ride out short Spotify outages (API timeouts mark the entity "unavailable" for one 30 s poll): keep the last good state for 2 min
    const raw = this._hass.states[this._config.entity];
    if (raw && raw.state !== "unavailable") this._good = { st: raw, t: Date.now() };
    const held = raw?.state === "unavailable" && this._good && Date.now() - this._good.t < 120000;
    const st = (this._st = held ? this._good.st : raw), a = st?.attributes || {}, $ = (s) => this._root.querySelector(s);
    const playing = Media.isPlaying(st), active = st && !["off", "idle", "unavailable", "standby"].includes(st.state); // optimistic after a tap (Media.toggle)
    // remember the last track (art as a small JPEG: HA's art proxy stops serving it once the session ends) for the resting face
    if (active && a.media_title) {
      const id = a.media_content_id || a.media_title;
      if (this._last?.id !== id || this._last.source !== a.source) {
        this._last = { id, title: a.media_title, artist: a.media_artist || "", album: a.media_album_name && a.media_album_name !== a.media_title ? a.media_album_name : "", source: a.source || "", art: this._last?.id === id ? this._last.art : "" };
        this._saveLast();
      }
    }
    const L = this._last, rest = (this._rest = !active && !!L?.title);
    this.flipEl().classList.toggle("rest", rest);
    if (rest) { const t = `Resume on ${this._resumeSrc() || "Spotify"}`, sp = $(".resume span"); if (sp.textContent !== t) { sp.textContent = t; $(".resume").setAttribute("aria-label", t); } }
    const hl = playing ? "Now Playing" : active ? "Paused" : "Spotify"; // v4.20.1: no song shown at rest, so no "Last Played"
    if ($(".hl").textContent !== hl) $(".hl").textContent = hl;
    { const cap = active && a.source ? a.source : ""; if (this._flashPrev !== undefined) this._flashPrev = cap; else if ($(".on").textContent !== cap) $(".on").textContent = cap; }
    if (active && a.source) SP.source(a.source);
    $(".play ha-icon").setAttribute("icon", playing ? "mdi:pause" : "mdi:play");
    $(".art").classList.toggle("paused", !playing);
    for (const b of this._root.querySelectorAll("[data-a=prev],[data-a=next]")) b.classList.toggle("off", !active);
    this._paintModes(active); this._likeSync(a, active); this._lib(a, active);
    $(".route").classList.toggle("cta", !active && !rest);
    const art = active ? a.entity_picture || null : null; // v4.20: no cover with nothing playing (the Spotify logo shows instead of the last song's art)
    { const lg = !art, ic = $(".art ha-icon"); $(".art").classList.toggle("logo", lg); const want = lg ? "mdi:spotify" : "mdi:music-note"; if (ic.getAttribute("icon") !== want) ic.setAttribute("icon", want); }
    if (art !== this._art) {
      this._art = art;
      const nxt = this._flip ? $(".a1") : $(".a2"), prv = this._flip ? $(".a2") : $(".a1");
      this._flip = !this._flip;
      if (art) {
        const key = artKey(art); this._artK = key;
        const img = new Image();
        img.onload = () => {
          if (this._art !== art) return;
          nxt.style.backgroundImage = `url('${art}')`; nxt.classList.add("on"); prv.classList.remove("on");
          this._artC = ART_C.has(key) ? ART_C.get(key) : (artRemember(key, artSample(img)), ART_C.get(key));
          if (active && this._last && !this._last.art && this._last.id === (a.media_content_id || a.media_title)) { const d = artThumb(img); if (d) { this._last.art = d; this._saveLast(); } }
          this._tint();
        };
        img.src = art;
      } else { nxt.classList.remove("on"); prv.classList.remove("on"); this._artC = null; this._tint(); }
    } else if (this._artC) this._tint(); // the theme can change under the same art (sunset)
    const title = active ? a.media_title || "" : rest ? L.title : "Not Playing", artist = active ? a.media_artist || "" : rest ? L.artist : "Choose a speaker to start",
      album = active ? (a.media_album_name && a.media_album_name !== a.media_title ? a.media_album_name : "") : rest ? L.album : "";
    if ($(".t").textContent !== title) {
      $(".t").textContent = title; $(".ar").textContent = artist; $(".al").textContent = album;
      if (this._seen && !REDUCED) for (const el of [$(".t"), $(".ar"), $(".al")]) { el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap"); }
    } else if ($(".al").textContent !== album) $(".al").textContent = album;
    if (!this._vdrag && !(this._vlock > Date.now())) this._showVol(Math.round((a.volume_level ?? 0) * 100));
    $(".prog").style.visibility = active ? "" : "hidden";
    $(".prog .sld").classList.toggle("off", !(active && a.media_duration));
    this._seen = true;
    this._progress();
  }
}

/* ---------- ambient "Flow" face ---------- */
const Ambient = {
  el: null, root: null, cfg: null, hass: null, timer: null, shown: false, users: 0,
  palettes: { // v4.20.12-13 (owner): morning = Sunrise Coral, day = Cobalt, evening = Twilight; deeper, neighbouring hues so screen-blended overlaps no longer wash out to white
    morning: ["#e06a4a", "#c2445e", "#d08a3a", "#8a3f7a"], day: ["#2f5fe0", "#4a3fc8", "#1c78c0", "#2a3a9e"],
    evening: ["#3b4fc4", "#7a3fb0", "#b84a78", "#24408f"], night: ["#1e1b6b", "#3b1d6e", "#0f3a6b", "#4b1f5e"],
  },
  attach(cfg, hass) {
    this.cfg = cfg; this.hass = hass; this.users++;
    Veil.ensure();
    if (!this.el) {
      this.el = document.createElement("panel-ambient-host");
      document.body.appendChild(this.el);
      this.root = this.el.attachShadow({ mode: "open" });
      this.root.innerHTML = `<style>
        :host { position:fixed; inset:0; z-index: 10; pointer-events:none; opacity:0; visibility:hidden; transition: opacity 1.4s var(--ease-out), visibility 0s 1.4s;
                font-family: var(--panel-font, Inter, system-ui, sans-serif); color:#fff; -webkit-font-smoothing: antialiased; font-feature-settings: "tnum" 1; }
        :host(.on) { opacity:1; visibility:visible; pointer-events:auto; transition: opacity 1.4s var(--ease-out); }
        :host(.leaving) { opacity:0; transition: opacity .45s var(--ease-out); }
        .flow { position:absolute; inset:0; background:#05060a; overflow:hidden; }
        .b { position:absolute; width: 90vmax; height: 90vmax; border-radius: 50%; opacity:.85; mix-blend-mode: screen; will-change: transform;
             background: radial-gradient(circle at 50% 50%, var(--c) 0%, transparent 62%); animation-play-state: paused; }
        :host(.on) .b { animation-play-state: running; }
        .b1 { left:-25vmax; top:-30vmax; animation: m1 46s ease-in-out infinite alternate; }
        .b2 { right:-30vmax; top:-20vmax; animation: m2 58s ease-in-out infinite alternate; }
        .b3 { left:-10vmax; bottom:-45vmax; animation: m3 52s ease-in-out infinite alternate; }
        .b4 { right:-20vmax; bottom:-35vmax; animation: m4 64s ease-in-out infinite alternate; }
        @keyframes m1 { to { transform: translate(28vmax, 18vmax) scale(1.25); } }
        @keyframes m2 { to { transform: translate(-30vmax, 22vmax) scale(.85); } }
        @keyframes m3 { to { transform: translate(24vmax, -26vmax) scale(1.15); } }
        @keyframes m4 { to { transform: translate(-26vmax, -18vmax) scale(1.3); } }
        .vign { position:absolute; inset:0; background: radial-gradient(transparent 55%, rgba(0,0,0,.35)); }
        .face { position:absolute; left: 7vw; bottom: 9vh; transform: scale(1.05); transition: transform 1.6s var(--spring-smooth), opacity 1.2s; animation: fdrift 300s ease-in-out infinite alternate; }
        :host(.on) .face { transform: none; }
        :host(.leaving) .face { transform: scale(1.08); }
        @keyframes fdrift { 0%{translate:0 0} 50%{translate:2vw -3vh} 100%{translate:-1vw -1vh} }
        .time { font-size: 262px; font-weight: 250; letter-spacing: -12.5px; line-height: .84; margin-left: -11px; }
        .date { font-size: 30px; font-weight: 600; letter-spacing: -.4px; margin-bottom: 14px; opacity:.92; } /* date above the time, as on the main page and the Lock Screen */
        .wx { display:flex; align-items:center; gap: 12px; font-size: 26px; font-weight: 500; margin-top: 18px; opacity:.85; }
        .wx ha-icon { --mdc-icon-size: 34px; }
        /* v4.20.9 (owner: v4.20.8's top-right badge was worse) back at bottom-right, mirroring the face (right 7vw = its left 7vw), centred on the weather
           row (wx row ~34 px tall at the face's 9vh bottom: 17 - 38 = -21). Kept clear of the time by width, not height: the time is 262 px (v4.20.10; 290 before v4.20.9,
           tabular digits so always ~618 px wide, a four-digit time ends ~x 754 CSS) and the badge is capped at 31vw (left edge >= ~x 794), ~40 px apart; where the drifts close that gap they also open ~42 px vertically. */
        .np { position:absolute; right: 7vw; bottom: calc(9vh - 21px); display:flex; align-items:center; gap: 16px; max-width: 31vw; opacity:.92; transition: opacity .8s; animation: ndrift 340s ease-in-out infinite alternate; }
        @keyframes ndrift { 0%{translate:0 0} 50%{translate:-1.6vw 2.2vh} 100%{translate:1vw 1vh} } /* burn-in: the static badge drifts like the face, out of phase */
        .np .tx { min-width:0; flex:1; }
        .np .npb { width: 64px; height: 64px; border-radius: 32px; flex-shrink:0; display:flex; align-items:center; justify-content:center; cursor:pointer; border:0; padding:0; color:inherit; font:inherit; outline:none;
                   background: color-mix(in srgb, currentColor 18%, transparent); transition: transform var(--dur-snappy) var(--spring-snappy), background-color .35s var(--ease-out); -webkit-tap-highlight-color: transparent; }
        .np .npb:active { transform: scale(.94); }
        .np .npb ha-icon { --mdc-icon-size: 36px; }
        .np img { width: 76px; height: 76px; border-radius: 12px; box-shadow: 0 12px 30px rgba(0,0,0,.35); object-fit:cover; }
        .np .t { font-size: 20px; font-weight: 700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .np .a { font-size: 16px; font-weight: 500; opacity:.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        :host(.dim) .face { opacity:.42; }
        :host(.dim) .np { opacity:.6; } /* a control: a little brighter than the face */
        :host(.dim) .b { opacity:.45; }
        :host(.still) .b { animation-play-state: paused; }   /* Low Power: no continuous animation */
        /* Night (Dim at Night, dim_from–dim_until): StandBy-style deep-red monochrome. Colour fields off (black, nothing animating
           behind the face); the face keeps its slow drift + the page pixel shift, so it stays burn-in safe. */
        :host(.red) .flow { background:#000; }
        :host(.red) .b, :host(.red) .vign { display:none; }
        :host(.red) .face, :host(.red) .np { color: #ff3324; opacity: .58; }
        :host(.red) .np img { display:none; }
        .date { display:flex; align-items:center; gap: 22px; }
        @media (prefers-reduced-motion: reduce) { .b, .face, .np { animation:none; } }
        @media (max-width: 900px) { .time { font-size: 200px; letter-spacing: -10px; } .np { bottom:auto; top: 9vh; max-width: 60vw; } } /* portrait: too narrow to share the bottom band */
      </style>
      <div class="flow"><div class="b b1"></div><div class="b b2"></div><div class="b b3"></div><div class="b b4"></div><div class="vign"></div></div>
      <div class="face"><div class="date"><span class="dt"></span></div><div class="time"></div><div class="wx"><ha-icon></ha-icon><span></span></div></div>
      <div class="np"><img alt=""><div class="tx"><div class="t"></div><div class="a"></div></div><button class="npb" aria-label="Play or pause"><ha-icon icon="mdi:pause"></ha-icon></button></div>`;
      this.el.addEventListener("pointerdown", (e) => { if (e.composedPath().some((n) => n.classList?.contains("npb"))) return; /* the play/pause badge does not wake the face */ e.preventDefault(); e.stopPropagation(); this.hide(); }, true);
      this.root.querySelector(".npb").addEventListener("click", () => { const mp = this.hass?.states[this.cfg.media]; if (!mp) return; haptic(); Media.toggle(this.cfg.media, Media.isPlaying(mp)); this.paint(); });
      const reset = () => this.kick();
      for (const ev of ["pointerdown", "keydown", "wheel"]) addEventListener(ev, reset, { capture: true, passive: true });
      setInterval(() => this.shown && this.paint(), 5000);
      Battery.listeners.add((b, p) => { if (b.low !== p.low) this.kick(); if (this.shown) this.paint(); });
    }
    this.kick();
  },
  detach() { this.users = Math.max(0, this.users - 1); if (!this.users) { clearTimeout(this.timer); this.hide(true); } },
  kick() {
    clearTimeout(this.timer); if (!this.users || !this.cfg) return;
    let s = Prefs.get("idle") ?? this.cfg.idle_seconds ?? 120;
    if (Battery.s.low && s > 0) s = Math.min(s, Battery.cfg().lowPowerIdle); // Low Power: idle face sooner ("Never" is respected)
    if (s > 0) this.timer = setTimeout(() => this.show(), s * 1000);
  },
  period() { const H = new Date().getHours(); return H >= 22 || H < 5 ? "night" : H < 10 ? "morning" : H < 17 ? "day" : "evening"; },
  show(force) {
    // v4.9.1: "shown" without the .on class (a paint that threw, or a hide cut short) must not block the next show
    if ((this.shown && this.el?.classList.contains("on")) || !this.el || (Alert.isOpen && !force)) { this.kick(); return; }
    // v4.22.4: a sheet left untouched for the whole idle delay closes first (a wall panel must never keep a dimmed sheet up for hours)
    if (Sheet.isOpen && !force) { Sheet.close(); clearTimeout(this.timer); this.timer = setTimeout(() => this.show(), 500); return; }
    this.shown = true; try { this.paint(); } catch (e) { console.warn("panel: idle face paint", e); }
    this.el.classList.remove("leaving"); requestAnimationFrame(() => this.el.classList.add("on"));
  },
  hide(now) {
    if (!this.shown) { this.kick(); return; }
    this.shown = false; if (!now) haptic();
    this.el.classList.add("leaving");
    setTimeout(() => { this.el.classList.remove("on", "leaving"); }, now ? 0 : 450);
    this.kick();
  },
  paint() {
    const $ = (s) => this.root.querySelector(s), now = new Date(), cols = this.palettes[this.period()];
    this.root.querySelectorAll(".b").forEach((b, i) => b.style.setProperty("--c", cols[i]));
    const H = now.getHours();
    const b = Battery.s;
    const red = !!Prefs.get("nightDim") && Veil.night();
    this.el.classList.toggle("red", red);
    this.el.classList.toggle("dim", red || !!b.low);
    this.el.classList.toggle("still", !!b.low);
    $(".time").textContent = `${this.cfg.hour24 ? String(H).padStart(2, "0") : H % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
    $(".date .dt").textContent = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const ws = this.hass?.states[this.cfg.weather];
    if (ws) { const [ic] = wxIcon(ws.state, this.hass.states["sun.sun"]?.state === "below_horizon"); $(".wx ha-icon").setAttribute("icon", ic); $(".wx span").textContent = `${r0(ws.attributes.temperature)}° ${COND[ws.state] || ""}`; }
    // the badge shows while playing, and while paused for up to collapse_after (it is the only way to resume); then it hides, so a forgotten pause leaves nothing static up all night
    const mp = this.hass?.states[this.cfg.media], playing = Media.isPlaying(mp), cap = (Media.card?._config.collapse_after ?? 600) * 1000;
    const vis = !!mp && (playing || mp.state === "playing" || (mp.state === "paused" && !!mp.attributes.source && Date.now() - new Date(mp.last_changed).getTime() < cap));
    $(".np").style.opacity = vis ? "" : "0"; $(".np").style.pointerEvents = vis ? "" : "none";
    if (vis) {
      const src = mp.attributes.entity_picture || ""; if ($(".np img").getAttribute("src") !== src) $(".np img").src = src;
      $(".np .t").textContent = mp.attributes.media_title || ""; $(".np .a").textContent = mp.attributes.media_artist || "";
      const ic = playing ? "mdi:pause" : "mdi:play"; if ($(".npb ha-icon").getAttribute("icon") !== ic) $(".npb ha-icon").setAttribute("icon", ic);
    }
  },
};

class PanelAmbientCard extends HTMLElement {
  setConfig(c) { this._config = c; }
  set hass(hs) {
    this._hass = hs; Panel.setHass(hs);
    if (this._on) { if (!this._attached) { this._attached = true; Ambient.attach(this._config, hs); } Ambient.hass = hs; Ambient.cfg = this._config; }
    // v4.8: power key (single press) -> device/power-key.sh re-wakes the screen -> HA presses input_button.panel_screensaver -> idle face
    const ss = hs.states["input_button.panel_screensaver"]?.state;
    if (this._ss !== undefined && ss !== this._ss && this._on && !Alert.isOpen) Ambient.show(true);
    this._ss = ss;
    // v4.10: volume keys -> HA sets the target, then presses panel_volume_key -> HUD + the Now Playing slider follows at once
    const vk = hs.states["input_button.panel_volume_key"]?.state;
    if (this._vk !== undefined && vk !== this._vk && this._on) {
      const v = +hs.states["input_number.panel_volume_target"]?.state;
      if (!isNaN(v)) { VolHUD.show(v); const c = Media.card; if (c?._showVol && !c._vdrag) { c._vlock = Date.now() + 3000; c._showVol(v); } }
    }
    this._vk = vk;
  }
  connectedCallback() { this.style.display = "none"; this._on = true; if (this._hass && !this._attached) { this._attached = true; Ambient.attach(this._config, this._hass); } }
  disconnectedCallback() { this._on = false; if (this._attached) { this._attached = false; Ambient.detach(); } }
  getCardSize() { return 0; }
}

for (const [n, c] of [["panel-hero-card", PanelHeroCard], ["panel-forecast-card", PanelForecastCard], ["panel-lights-card", PanelLightsCard],
  ["panel-media-card", PanelMediaCard], ["panel-ambient-card", PanelAmbientCard]]) customElements.get(n) || customElements.define(n, c);
window.__panel = { Sheet, EdgePull, Ambient, VolHUD, Prefs, Veil, Battery, Alert, Island, Media, SP, npTint, version: PANEL_VERSION };
window.customCards = window.customCards || [];
window.customCards.push(
  { type: "panel-hero-card", name: "Panel: clock & weather" }, { type: "panel-forecast-card", name: "Panel: forecast" },
  { type: "panel-lights-card", name: "Panel: lights & scenes" }, { type: "panel-media-card", name: "Panel: now playing" },
  { type: "panel-ambient-card", name: "Panel: ambient Flow face" });
console.info(`%c PANEL %c ${PANEL_VERSION} `, "background:#0a84ff;color:#fff;border-radius:4px 0 0 4px;padding:2px 6px", "background:#1d1d1f;color:#fff;border-radius:0 4px 4px 0;padding:2px 6px");
