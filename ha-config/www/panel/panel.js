/*
 * Home panel frontend module v3 — Apple-grade wall panel (loaded via frontend.extra_module_url). Rules: ~/Projects/tablet-panel/DESIGN.md
 *
 *  custom:panel-hero-card      date + clock (rolling digits) on the wallpaper; ⋯ / long-press clock = Settings sheet
 *  custom:panel-forecast-card  weather widget: now (location, temp, glyph, AQI slot) + Today and the next 2 days with a "now" dot; tap = Weather sheet (hourly, 10 days)
 *  v4.4: sheets size to their content (no `h:`), date + clock centred (Lock Screen), AQI slot reserved, now-dot on Today's range bar.
 *
 * v4 (Phase 5, HIG polish — docs/HIG-AUDIT.md): light appearance = light glass + dark ink via --card-* tokens,
 * weather consolidated into one widget, quiet route button, consistent filled icons, skeleton loading,
 * Reduce Transparency / Increase Contrast support.
 * v4.1: mini player + tall lamp tiles when nothing is playing (Stage), clock weight 250, StandBy-style red night idle face,
 * "More" removed from Settings.
 *  custom:panel-media-card     Now Playing: artwork, progress, transport, volume + "Play On" route button
 *  custom:panel-lights-card    "Lights ›" section (opens Lights sheet with scenes) + lamp tiles (tap = toggle, hold = controls)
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
const PANEL_VERSION = "4.4.0";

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
    @font-face{font-family:"Inter";src:url("/local/panel/InterVariable.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}
    :root{ ${vars} --spring: var(--spring-smooth); --ease-out: cubic-bezier(.22,1,.36,1); --ease-in: cubic-bezier(.4,0,1,1); }`;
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
const lightColor = (st) => {
  const a = st?.attributes || {};
  if (a.rgb_color && COLOR_MODES.includes(a.color_mode)) return `rgb(${a.rgb_color.join(",")})`;
  if (a.color_temp_kelvin) return kelvinRgb(a.color_temp_kelvin);
  return "#ffcc4d";
};
const briPct = (st) => (st?.state === "on" ? Math.max(1, Math.round(((st.attributes.brightness ?? 255) / 255) * 100)) : 0);
const lightStatus = (st) => (!st || st.state === "unavailable" ? "No Response" : st.state === "on" ? `${briPct(st)}%` : "Off");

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
function bindSlider(el, { axis = "x", get, onInput, onCommit, throttle = 300 }) {
  let start = null, v0 = 0, moved = false, last = 0, p = 0;
  const pos = (e) => (axis === "x" ? e.clientX : e.clientY);
  const abs = (e) => { const r = el.getBoundingClientRect(); return axis === "x" ? ((e.clientX - r.left) / r.width) * 100 : ((r.bottom - e.clientY) / r.height) * 100; };
  const rubber = (over) => {
    if (axis !== "y") return;
    el.style.transformOrigin = over > 0 ? "50% 100%" : "50% 0%";
    el.style.transform = over ? `scaleY(${1 + Math.min(0.07, Math.abs(over) / 500)})` : "";
  };
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); start = pos(e); v0 = get(); moved = false; el.classList.add("drag"); });
  el.addEventListener("pointermove", (e) => {
    if (start == null) return;
    const r = el.getBoundingClientRect(), size = axis === "x" ? r.width : r.height;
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
    if (!moved) { p = Math.round(clamp(abs(e), 0, 100)); onInput(p); }
    onCommit(p, true);
  };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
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
const BASE = `
  button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; text-align: inherit; }
  .press { transition: transform var(--dur-snappy) var(--spring-snappy), background-color .35s var(--ease-out), color .35s var(--ease-out), opacity .35s var(--ease-out); }
  .press:active, .press.down { transform: scale(.96); transition-duration: .12s, .35s, .35s, .35s; transition-timing-function: var(--ease-out); }
  .cap { font-size: 13px; font-weight: 600; letter-spacing: .6px; text-transform: uppercase; }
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

/* lamp tile (Home-app accessory tile), shared by the main page and the Lights sheet */
const TILE_CSS = `
  .lamp { position:relative; display:flex; align-items:center; gap: 14px; box-sizing:border-box; padding: 0 16px; min-height: 88px; width:100%;
          border-radius: 24px; user-select:none; -webkit-user-select:none; touch-action: manipulation; }
  .lamp.flat { background: var(--sh-fill, rgba(255,255,255,.1)); }
  .lamp.on { background: rgba(255,255,255,.96); color: #1d1d1f; --muted: rgba(29,29,31,.62); }
  .lamp.na { opacity: .5; }
  .lamp .ic { width: 52px; height: 52px; flex-shrink:0; border-radius: 26px; display:flex; align-items:center; justify-content:center;
              background: var(--card-fill-2, rgba(255,255,255,.16)); transition: background-color .4s var(--ease-out), color .4s var(--ease-out); }
  .lamp.flat:not(.on) .ic { background: var(--sh-fill-2, rgba(255,255,255,.14)); }
  .lamp .ic ha-icon { --mdc-icon-size: 28px; }
  .lamp.on .ic { background: var(--lc, #ffcc4d); color: #1d1d1f; }
  .lamp .tx { min-width:0; flex:1; }
  .lamp .nm { font-size: 17px; font-weight: 600; letter-spacing: -.2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .lamp .st { font-size: 15px; font-weight: 500; color: var(--muted, rgba(255,255,255,.66)); margin-top: 2px; }
  .lamp.flat .st { color: var(--sh-fg-2); } .lamp.flat.on .st { color: rgba(29,29,31,.62); }
  .lamp .more { width: 44px; height: 44px; margin-right: -8px; border-radius: 22px; display:flex; align-items:center; justify-content:center; opacity:.55; }
  .lamp .more ha-icon { --mdc-icon-size: 22px; }
  .lamp.withbar { flex-direction:column; align-items:stretch; justify-content:center; gap: 8px; padding: 12px 16px 10px; }
  .lamp .row { display:flex; align-items:center; gap: 14px; min-width:0; }
  .lamp .bri { height: 30px; display:flex; align-items:center; touch-action:none; cursor:pointer; }
  .lamp .bt { width:100%; height: 10px; border-radius: 5px; background: var(--card-fill, rgba(255,255,255,.2)); overflow:hidden; transition: transform var(--dur-snappy) var(--spring-snappy); }
  .lamp.on .bt { background: rgba(0,0,0,.1); }
  .lamp .bri.drag .bt { transform: scaleY(1.6); }
  .lamp .bf { height:100%; width:100%; transform-origin: 0 50%; transform: scaleX(0); background: var(--card-strong, rgba(255,255,255,.75)); transition: transform var(--dur-smooth) var(--spring-smooth); }
  .lamp.on .bf { background: var(--lc, #ffcc4d); filter: saturate(1.25) brightness(.92); }
  .lamp .bri.drag .bf { transition: none; }
  .lamp.withbar:has(.bri:active) { transform: none !important; }
`;
function lampTile({ entity, name, icon }, { flat = false, more = false, bar = false, onOpen } = {}) {
  const el = document.createElement("div");
  el.className = `lamp press${flat ? " flat" : " glass"}${bar ? " withbar" : ""}`;
  el.setAttribute("role", "button"); el.tabIndex = 0;
  const head = `<div class="ic"><ha-icon icon="${esc(icon || "mdi:lightbulb")}"></ha-icon></div>
    <div class="tx"><div class="nm">${esc(name || entity)}</div><div class="st"></div></div>
    ${more ? '<button class="more" aria-label="Controls"><ha-icon icon="mdi:chevron-right"></ha-icon></button>' : ""}`;
  el.innerHTML = bar ? `<div class="row">${head}</div><div class="bri" role="slider" aria-label="Brightness"><div class="bt"><div class="bf"></div></div></div>` : head;
  let pendingUntil = 0;
  bindPress(el, {
    onTap: () => { haptic(); el.classList.toggle("on"); pendingUntil = Date.now() + 2500; Panel.hass?.callService("light", "toggle", { entity_id: entity }); },
    onLong: (rect) => onOpen?.(rect),
  });
  const mb = el.querySelector(".more");
  if (mb) {
    mb.addEventListener("pointerdown", (e) => e.stopPropagation());
    mb.addEventListener("pointerup", (e) => e.stopPropagation());
    mb.addEventListener("click", (e) => { e.stopPropagation(); haptic(); onOpen?.(el.getBoundingClientRect()); });
  }
  // brightness bar: drag (or tap a point) to set brightness; 0 turns the light off
  let bv = 0, bdrag = false, block = 0;
  const bri = el.querySelector(".bri"), bf = el.querySelector(".bf");
  const showBri = (v) => { bv = v; bf.style.transform = `scaleX(${v / 100})`; };
  if (bri) {
    bindSlider(bri, { axis: "x", get: () => bv, throttle: 350,
      onInput: (v) => { bdrag = true; showBri(v); },
      onCommit: (v, final) => {
        if (final) { bdrag = false; block = Date.now() + 2500; haptic(); el.classList.toggle("on", v > 0); pendingUntil = Date.now() + 2500; }
        if (v <= 0) Panel.hass?.callService("light", "turn_off", { entity_id: entity });
        else Panel.hass?.callService("light", "turn_on", { entity_id: entity, brightness_pct: Math.max(1, v) });
      } });
    for (const ev of ["pointerdown", "pointermove", "pointerup", "pointercancel", "click"]) bri.addEventListener(ev, (e) => e.stopPropagation());
  }
  el.update = (hass) => {
    const st = hass.states[entity];
    const on = st?.state === "on";
    if (Date.now() > pendingUntil || on === el.classList.contains("on")) { pendingUntil = 0; el.classList.toggle("on", on); }
    el.classList.toggle("na", !st || st.state === "unavailable");
    el.setAttribute("aria-pressed", String(el.classList.contains("on")));
    el.style.setProperty("--lc", on ? lightColor(st) : "transparent");
    const s = el.querySelector(".st"), t = lightStatus(st);
    if (s.textContent !== t) s.textContent = t;
    if (bri && !bdrag && Date.now() > block) showBri(on ? Math.round(((st.attributes.brightness ?? 255) / 255) * 100) : 0);
  };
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

const nightWindow = () => { const c = Ambient.cfg || {}, f = (h) => `${String(h).padStart(2, "0")}:00`; return `${f(c.dim_from ?? 23)} to ${f(c.dim_until ?? 6)}`; };

/* ---------- main-page layout modes (v4.1) ----------
   "full": Now Playing is the big card (music playing, or paused only briefly).
   "mini": nothing is playing → Now Playing collapses to a mini player (art, title, play, Play On) and the lights take
   the freed height (HIG Widgets: avoid sparse layouts; HomeView Home Modular). The left column never moves.
   The grid belongs to layout-card, so the mode swaps its rows/areas inline and restores the originals for "full".
   Motion: FLIP on inner elements (the cards' hosts keep their panel-in fill), transform/opacity only, --spring-sheet. */
const Stage = {
  mode: null, media: null, lights: null, orig: null,
  grid() { let g = this.media; while (g && !(g instanceof Element && getComputedStyle(g).display === "grid")) g = g.parentElement || g.getRootNode?.()?.host; return g; },
  set(mode, cfg = {}) {
    if (mode === this.mode || !this.media) return;
    const g = this.grid(); if (!g) return;
    const first = this.mode == null; this.mode = mode;
    if (!this.orig) this.orig = { rows: g.style.gridTemplateRows, areas: g.style.gridTemplateAreas, cs: getComputedStyle(g).gridTemplateRows.split(" ") };
    const mg = this.media.flipEl?.(), lw = this.lights?.flipEl?.(), b1 = mg?.getBoundingClientRect(), b2 = lw?.getBoundingClientRect();
    const H = cfg.mini_height || 132, cs = this.orig.cs, gap = parseFloat(getComputedStyle(g).rowGap) || 18;
    if (mode === "mini") {
      if (matchMedia("(max-width: 900px)").matches) g.style.gridTemplateRows = `${cs[0]} ${H}px ${cs[2]} ${cs[3]}`;
      else { g.style.gridTemplateRows = `${H}px ${parseFloat(cs[0]) - gap - H}px minmax(0, 1fr)`; g.style.gridTemplateAreas = '"hero media" "hero lights" "forecast lights"'; }
    } else { g.style.gridTemplateRows = this.orig.rows; g.style.gridTemplateAreas = this.orig.areas; }
    this.media.setMini?.(mode === "mini"); this.lights?.setTall?.(mode === "mini");
    if (first) return;
    this.media.morph?.();
    if (REDUCED) return;
    const flip = (el, b, scale) => {
      if (!el || !b) return; const a = el.getBoundingClientRect(); if (!a.height) return;
      el.style.transition = "none"; el.style.transformOrigin = "50% 0";
      el.style.transform = `translateY(${b.top - a.top}px)${scale ? ` scaleY(${b.height / a.height})` : ""}`;
      el.getBoundingClientRect();
      el.style.transition = "transform var(--dur-sheet) var(--spring-sheet)"; el.style.transform = "";
      setTimeout(() => { el.style.transition = ""; el.style.transformOrigin = ""; }, 900);
    };
    flip(mg, b1, true); flip(lw, b2, false);
  },
};

/* ---------- the sheet: one at a time, pages pushed inside it ---------- */
const SHEET_CSS = `
  :host { position:fixed; inset:0; z-index: 9; pointer-events:none; font-family: var(--panel-font, Inter, system-ui, sans-serif);
          color: var(--sh-fg); font-feature-settings: "tnum" 1, "cv11" 1; -webkit-font-smoothing: antialiased;
          --sh-fg: var(--panel-sheet-fg, #fff); --sh-fg-2: var(--panel-sheet-fg-2, rgba(235,235,245,.6)); --sh-fg-3: var(--panel-sheet-fg-3, rgba(235,235,245,.3));
          --sh-bg: var(--panel-sheet-bg, rgba(30,30,34,.74)); --sh-group: var(--panel-sheet-group, rgba(255,255,255,.07));
          --sh-fill: var(--panel-sheet-fill, rgba(118,118,128,.24)); --sh-fill-2: var(--panel-sheet-fill-2, rgba(118,118,128,.32));
          --sh-sep: var(--panel-sheet-sep, rgba(84,84,88,.5)); --sh-thumb: var(--panel-sheet-thumb, #636366); }
  ${BASE}
  .dim { position:absolute; inset:0; background: rgba(0,0,0,.35); opacity:0; transition: opacity .35s var(--ease-out); }
  :host(.open) { pointer-events:auto; }
  :host(.open) .dim { opacity:1; }
  .sheet { position:absolute; left:50%; top:50%; width: 600px; height: var(--sh-h, 600px); max-height: calc(100vh - 48px); max-width: calc(100vw - 32px);
           translate: -50% -50%; box-sizing:border-box; border-radius: 34px; overflow:hidden; display:flex; flex-direction:column;
           background: var(--sh-bg); backdrop-filter: blur(40px) saturate(180%); -webkit-backdrop-filter: blur(40px) saturate(180%);
           box-shadow: inset 0 1px 0 rgba(255,255,255,.18), inset 0 0 0 1px rgba(255,255,255,.08), 0 30px 80px rgba(0,0,0,.35);
           opacity:0; transform: translate(var(--ox,0px), var(--oy,0px)) scale(var(--os,.9));
           transition: transform var(--dur-sheet) var(--spring-sheet), opacity .22s var(--ease-out), height var(--dur-smooth) var(--spring-smooth); will-change: transform; }
  :host(.open) .sheet { opacity:1; transform: translate(0, var(--dy, 0px)) scale(1); }
  .sheet.drag { transition: none; }
  .sheet.nh { transition: transform var(--dur-sheet) var(--spring-sheet), opacity .22s var(--ease-out); } /* no height animation while the sheet is zooming in */
  .grab { position:absolute; top: 7px; left: 50%; width: 40px; height: 5px; margin-left:-20px; border-radius: 3px; background: var(--sh-fg-3); }
  header { flex-shrink:0; height: 76px; display:grid; grid-template-columns: 64px 1fr 64px; align-items:center; padding: 6px 14px 0; touch-action:none; }
  .lead { width: 48px; height: 48px; border-radius: 24px; background: var(--sh-fill); display:flex; align-items:center; justify-content:center; }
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
  .scenes { display:grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  .scene { height: 112px; border-radius: 22px; padding: 14px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between;
           background: var(--sh-fill); }
  .scene .si { width: 44px; height: 44px; border-radius: 22px; display:flex; align-items:center; justify-content:center; background: var(--sh-fill-2);
               transition: background-color .4s var(--ease-out), color .4s var(--ease-out); }
  .scene .si ha-icon { --mdc-icon-size: 24px; }
  .scene .sn { font-size: 16px; font-weight: 600; }
  .scene.active { background: rgba(255,255,255,.94); color:#1d1d1f; }
  .scene.active .si { background: #ffcc4d; color: #1d1d1f; }
  .scene.ran { animation: ran var(--dur-bouncy) var(--spring-bouncy); }
  @keyframes ran { from { transform: scale(.9); } to { transform: none; } }
  .lamps { display:flex; flex-direction:column; gap: 12px; }
  ${TILE_CSS}
  .lamp.on .more { color:#1d1d1f; }
  .lamp.flat.on, .scene.active, .pw.on { box-shadow: 0 4px 18px rgba(0,0,0,.10); }
  /* light detail */
  .ld { display:grid; grid-template-columns: 168px 1fr; gap: 0 36px; align-items:start; padding-top: 6px; }
  .bv { font-size: 40px; font-weight: 600; letter-spacing: -1px; text-align:center; margin-bottom: 14px; }
  .pill { position:relative; width: 168px; height: 380px; border-radius: 44px; overflow:hidden; background: var(--sh-fill); touch-action:none;
          transition: transform var(--dur-bouncy) var(--spring-bouncy); }
  .pill.drag { transition: none; }
  .pill .pf { position:absolute; inset:0; background: var(--lc, #fff); transform-origin: 50% 100%; transform: scaleY(0);
              transition: transform var(--dur-smooth) var(--spring-smooth), background-color .4s var(--ease-out); }
  .pill.drag .pf { transition: background-color .4s; }
  .pill ha-icon { position:absolute; left:0; right:0; bottom: 26px; margin:0 auto; width:36px; height:36px; --mdc-icon-size: 36px; color: rgba(29,29,31,.55); pointer-events:none; }
  .pill.off ha-icon { color: var(--sh-fg-2); }
  .opts { display:flex; flex-direction:column; }
  .sws { display:flex; flex-wrap:wrap; gap: 12px; }
  .sw { width: 56px; height: 56px; border-radius: 28px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08), 0 3px 10px rgba(0,0,0,.18); position:relative; }
  .sw::after { content:""; position:absolute; inset:-5px; border-radius: 50%; border: 3px solid var(--sh-fg); opacity:0; transform: scale(.85);
               transition: opacity .25s var(--ease-out), transform var(--dur-snappy) var(--spring-snappy); }
  .sw.sel::after { opacity:1; transform: none; }
  .pw { margin-top: 26px; height: 60px; border-radius: 30px; display:flex; align-items:center; justify-content:center; gap: 10px; font-size: 17px; font-weight: 600;
        background: var(--sh-fill); }
  .pw ha-icon { --mdc-icon-size: 22px; }
  .pw.on { background: rgba(255,255,255,.94); color:#1d1d1f; }
  /* grouped list (settings, play on) */
  .group { background: var(--sh-group); border-radius: 20px; overflow:hidden; }
  .row { min-height: 60px; display:flex; align-items:center; gap: 14px; padding: 0 18px; box-sizing:border-box; width:100%; font-size: 17px; font-weight: 500; position:relative; }
  .row + .row::before { content:""; position:absolute; top:0; left: 18px; right:0; height: 1px; background: var(--sh-sep); transform: scaleY(.5); }
  .row .lbl { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .row .ri { --mdc-icon-size: 24px; opacity:.85; }
  .row .chk { --mdc-icon-size: 24px; color: #0a84ff; opacity:0; transition: opacity .2s; }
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
  .sw2.on { background: #34c759; }
  .sw2.on::after { transform: translateX(25px); }
  .ver { text-align:center; font-size: 12px; color: var(--sh-fg-3); margin-top: 22px; }
  /* brightness slider (Control Center style fill, inside a grouped row) */
  .brow { gap: 14px; }
  .brow .bi { --mdc-icon-size: 20px; color: var(--sh-fg-2); flex-shrink:0; } .brow .bi.big { --mdc-icon-size: 26px; }
  .bbar { flex:1; position:relative; height: 34px; border-radius: 17px; background: var(--sh-fill); overflow:hidden; touch-action: none; cursor: pointer; }
  .bbar .bf { position:absolute; inset:0; background: var(--sh-fg); opacity: .92; transform-origin: 0 50%; transform: scaleX(.5);
              transition: transform var(--dur-smooth) var(--spring-smooth), opacity .3s var(--ease-out); }
  .bbar.drag .bf { transition: opacity .3s; }
  .bbar.auto .bf { opacity: .45; }
  .sub:empty { visibility:hidden; }
  /* weather sheet */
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
  @media (prefers-reduced-transparency: reduce) { .sheet { background: var(--panel-sheet-solid, #1c1c1e); backdrop-filter:none; -webkit-backdrop-filter:none; } }
  @media (prefers-reduced-motion: reduce) {
    .sheet { transform: none !important; transition: opacity .25s ease; }
    .page { transition: opacity .25s ease; } .page.right, .page.left { transform: none; opacity: 0; }
  }
`;

const DEV_ICON = (n) => /macbook|mac|laptop|pc|computer/i.test(n) ? "mdi:laptop" : /tab|ipad|panel|sm-x/i.test(n) ? "mdi:tablet" : /phone|iphone|pixel/i.test(n) ? "mdi:cellphone" : /tv|cast/i.test(n) ? "mdi:television" : "mdi:speaker";

const Pages = {
  /* Lights: scenes + every lamp (Home's "Lights" category view) */
  lights(p) {
    const el = document.createElement("div");
    el.innerHTML = `<div class="sub"></div>
      ${p.scenes?.length ? `<div class="sec">Scenes</div><div class="scenes">${p.scenes.map((s, i) => `
        <button class="scene press" data-i="${i}"><div class="si"><ha-icon icon="${esc(s.icon)}"></ha-icon></div><div class="sn">${esc(s.name)}</div></button>`).join("")}</div>` : ""}
      <div class="sec">Lights</div><div class="lamps"></div>`;
    const tiles = (p.lights || []).map((l) => lampTile(l, { flat: true, more: true, onOpen: () => Sheet.push({ type: "light", ...l }) }));
    tiles.forEach((t) => el.querySelector(".lamps").appendChild(t));
    el.querySelectorAll(".scene").forEach((b) => b.addEventListener("click", () => {
      const s = p.scenes[+b.dataset.i]; haptic();
      b.classList.remove("ran"); void b.offsetWidth; b.classList.add("ran");
      Panel.hass.callService(s.entity.split(".")[0], "turn_on", { entity_id: s.entity });
    }));
    const match = (s, hass) => s.match && Object.entries(s.match).every(([e, [state, bri, k]]) => {
      const st = hass.states[e]; if (!st || st.state !== state) return false;
      if (state !== "on") return true;
      return (bri == null || Math.abs(briPct(st) - bri) <= 4) && (k == null || (st.attributes.color_mode === "color_temp" && Math.abs(st.attributes.color_temp_kelvin - k) <= 200));
    });
    return { title: "Lights", el, sync(hass) {
      tiles.forEach((t) => t.update(hass));
      const n = (p.lights || []).filter((l) => hass.states[l.entity]?.state === "on").length;
      el.querySelector(".sub").textContent = n ? `${n} ${n === 1 ? "Light" : "Lights"} On` : "All Off";
      el.querySelectorAll(".scene").forEach((b) => b.classList.toggle("active", !!match(p.scenes[+b.dataset.i], hass)));
    } };
  },

  /* one lamp: big brightness pill (fills with the lamp's colour), white + colour swatches, power */
  light(p) {
    const el = document.createElement("div");
    const st0 = Panel.hass.states[p.entity], a = st0?.attributes || {};
    const kmin = a.min_color_temp_kelvin, kmax = a.max_color_temp_kelvin;
    const ks = kmin ? [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((kmin + (kmax - kmin) * f) / 100) * 100) : [];
    const colour = (a.supported_color_modes || []).some((m) => COLOR_MODES.includes(m));
    const C = [[255, 69, 58], [255, 159, 10], [255, 214, 10], [48, 209, 88], [100, 210, 255], [10, 132, 255], [94, 92, 230], [255, 55, 95]];
    el.innerHTML = `<div class="sub"></div><div class="ld">
      <div><div class="bv"></div><div class="pill"><div class="pf"></div><ha-icon icon="${esc(p.icon || "mdi:lightbulb")}"></ha-icon></div></div>
      <div class="opts">
        ${ks.length ? `<div class="sec">White</div><div class="sws">${ks.map((k) => `<button class="sw" data-k="${k}" style="background:${kelvinRgb(k)}" aria-label="${k} K"></button>`).join("")}</div>` : ""}
        ${colour ? `<div class="sec">Colour</div><div class="sws">${C.map((c) => `<button class="sw" data-c="${c}" style="background:rgb(${c})" aria-label="colour"></button>`).join("")}</div>` : ""}
        <button class="pw press"><ha-icon icon="mdi:power"></ha-icon><span></span></button>
      </div></div>`;
    const call = (svc, data = {}) => Panel.hass.callService("light", svc, { entity_id: p.entity, ...data });
    const $ = (s) => el.querySelector(s);
    let dragging = false, cur = 0;
    const show = (v) => { cur = v; $(".pf").style.transform = `scaleY(${v / 100})`; $(".bv").textContent = v ? `${v}%` : "Off"; $(".pill").classList.toggle("off", v < 12); };
    bindSlider($(".pill"), {
      axis: "y", get: () => cur,
      onInput: (v) => { dragging = true; show(v); },
      onCommit: (v, final) => { if (final) { dragging = false; haptic(); } v <= 0 ? call("turn_off") : call("turn_on", { brightness_pct: v }); },
    });
    el.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => { haptic(); call("turn_on", { color_temp_kelvin: +b.dataset.k }); }));
    el.querySelectorAll("[data-c]").forEach((b) => b.addEventListener("click", () => { haptic(); call("turn_on", { rgb_color: b.dataset.c.split(",").map(Number) }); }));
    $(".pw").addEventListener("click", () => { haptic(); call("toggle"); });
    return { title: p.name || a.friendly_name, el, sync(hass) {
      const st = hass.states[p.entity]; if (!st) return;
      const on = st.state === "on", sa = st.attributes;
      // the big value already says "Off": the subtitle only adds information (white temperature / colour / no response)
      $(".sub").textContent = st.state === "unavailable" ? "No Response" : on ? (sa.color_mode === "color_temp" ? `${sa.color_temp_kelvin} K` : "Colour") : "";
      $(".pill").style.setProperty("--lc", on ? lightColor(st) : "#fff");
      if (!dragging) show(briPct(st));
      $(".pw").classList.toggle("on", on); $(".pw span").textContent = on ? "Turn Off" : "Turn On";
      el.querySelectorAll("[data-k]").forEach((b) => b.classList.toggle("sel", on && sa.color_mode === "color_temp" && Math.abs(+b.dataset.k - sa.color_temp_kelvin) < 260));
      el.querySelectorAll("[data-c]").forEach((b) => b.classList.toggle("sel", on && COLOR_MODES.includes(sa.color_mode) && b.dataset.c === sa.rgb_color?.join(",")));
    } };
  },

  /* Settings: appearance override (automatic by default), idle screen, night dim, more */
  settings(p) {
    const el = document.createElement("div");
    const APP = ["Automatic", "Light", "Dark"], IDLE = [[60, "1 min"], [120, "2 min"], [300, "5 min"], [0, "Never"]];
    const seg = (cls, labels) => `<div class="seg wide ${cls}" style="--n:${labels.length}"><div class="th"></div>${labels.map((l, i) => `<button data-i="${i}">${esc(l)}</button>`).join("")}</div>`;
    const bl = p.backlight || "input_select.panel_backlight_override", bn = p.backlight_pct || "input_number.panel_backlight_pct";
    const hasBL = !!(Panel.hass.states[bl] && Panel.hass.states[bn]);
    el.innerHTML = `
      <div class="sec">Appearance</div>${seg("app", APP)}
      <div class="foot">Automatic switches to Dark at sunset and to Light at sunrise.</div>
      ${hasBL ? `<div class="sec">Brightness</div>
      <div class="group">
        <div class="row brow"><ha-icon class="bi" icon="mdi:brightness-5"></ha-icon><div class="bbar" role="slider" aria-label="Brightness"><div class="bf"></div></div><ha-icon class="bi big" icon="mdi:brightness-7"></ha-icon></div>
        <div class="row"><span class="lbl">Automatic</span><button class="sw2 bauto" aria-label="Automatic brightness"></button></div>
      </div>
      <div class="foot">Automatic adjusts to the room by day and dims the screen in the evening and at night. Moving the slider turns it off until the next change.</div>` : ""}
      <div class="sec">Idle Screen</div>${seg("idle", IDLE.map((x) => x[1]))}
      <div class="group" style="margin-top:12px">
        <div class="row"><span class="lbl">Dim at Night</span><button class="sw2" aria-label="Dim at night"></button></div>
        <button class="row btn" data-a="preview"><span class="lbl">Show Idle Screen Now</span><ha-icon class="chev" icon="mdi:chevron-right"></ha-icon></button>
      </div>
      <div class="foot">The idle screen appears when the panel hasn't been touched. Dim at Night turns it a dim red from ${nightWindow()}, like StandBy at night.</div>
      <div class="ver">Panel ${PANEL_VERSION}</div>`;
    const ent = p.appearance || "input_select.panel_appearance";
    el.querySelectorAll(".app button").forEach((b) => b.addEventListener("click", () => {
      haptic(); el.querySelector(".app").style.setProperty("--i", b.dataset.i);
      if (Panel.hass.states[ent]) Panel.hass.callService("input_select", "select_option", { entity_id: ent, option: APP[+b.dataset.i] });
    }));
    // Brightness (iPadOS Display & Brightness): slider = manual level, Automatic = the schedule (adaptive by day, dim at night)
    let bDrag = false, bCur = 50, bAuto = true;
    const bShow = (v) => { bCur = v; el.querySelector(".bf").style.transform = `scaleX(${clamp(v, 0, 100) / 100})`; el.querySelector(".bbar").setAttribute("aria-valuenow", v); };
    const bPaint = () => { el.querySelector(".bauto").classList.toggle("on", bAuto); el.querySelector(".bbar").classList.toggle("auto", bAuto); };
    if (hasBL) {
      bindSlider(el.querySelector(".bbar"), {
        get: () => bCur, throttle: 250,
        onInput: (v) => { bDrag = true; bAuto = false; bPaint(); bShow(Math.max(3, v)); },
        onCommit: (v, final) => {
          if (final) { bDrag = false; haptic(); }
          Panel.hass.callService("input_number", "set_value", { entity_id: bn, value: Math.max(3, v) });
          if (Panel.hass.states[bl]?.state !== "Manual") Panel.hass.callService("input_select", "select_option", { entity_id: bl, option: "Manual" });
        },
      });
      el.querySelector(".bauto").addEventListener("click", () => {
        haptic(); bAuto = !bAuto; bPaint();
        Panel.hass.callService("input_select", "select_option", { entity_id: bl, option: bAuto ? "Schedule" : "Manual" });
      });
    }
    const paintIdle = () => el.querySelector(".idle").style.setProperty("--i", Math.max(0, IDLE.findIndex((x) => x[0] === Prefs.get("idle"))));
    el.querySelectorAll(".idle button").forEach((b) => b.addEventListener("click", () => { haptic(); Prefs.set("idle", IDLE[+b.dataset.i][0]); paintIdle(); }));
    const sw = el.querySelector(".sw2");
    const paintSw = () => sw.classList.toggle("on", !!Prefs.get("nightDim"));
    sw.addEventListener("click", () => { haptic(); Prefs.set("nightDim", !Prefs.get("nightDim")); paintSw(); });
    el.querySelector("[data-a=preview]").addEventListener("click", () => { Sheet.close(); setTimeout(() => Ambient.show(true), 350); });
    // v4.1: the "More" row is gone until More has real content (it may return as a sheet); /dashboard-panel/more still works by URL.
    paintIdle(); paintSw();
    return { title: "Settings", el, sync(hass) {
      const st = hass.states[ent];
      el.querySelector(".app").style.opacity = st ? "" : ".4";
      if (st) el.querySelector(".app").style.setProperty("--i", Math.max(0, APP.indexOf(st.state)));
      if (hasBL && !bDrag) { bAuto = hass.states[bl]?.state !== "Manual"; bPaint(); bShow(+hass.states[bn]?.state || 50); }
    } };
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
  el: null, root: null, stack: [], origin: null,
  get isOpen() { return !!this.el?.classList.contains("open"); },
  ensure() {
    if (this.el) return;
    this.el = document.createElement("panel-sheet-host");
    document.body.appendChild(this.el);
    this.root = this.el.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>${SHEET_CSS}</style><div class="dim"></div>
      <div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>
        <header><button class="lead press" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button><div class="ttl"></div><div></div></header>
        <div class="pages"></div></div>`;
    const $ = (s) => this.root.querySelector(s);
    $(".dim").addEventListener("click", () => this.close());
    $(".lead").addEventListener("click", () => { haptic(); this.stack.length > 1 ? this.back() : this.close(); });
    addEventListener("keydown", (e) => { if (e.key === "Escape" && this.isOpen) this.close(); });
    addEventListener("resize", () => this.isOpen && this._fit()); // rotation: the clamp is the window height
    // swipe down to dismiss: follows the finger, release velocity decides
    const sh = $(".sheet"), hd = $("header");
    let y0 = null, samples = [];
    const dragTarget = (e) => !e.target.closest("button");
    const onDown = (e) => { if (!dragTarget(e)) return; y0 = e.clientY; samples = [[e.timeStamp, 0]]; hd.setPointerCapture(e.pointerId); sh.classList.add("drag"); };
    hd.addEventListener("pointerdown", onDown); $(".grab").addEventListener("pointerdown", onDown);
    hd.addEventListener("pointermove", (e) => {
      if (y0 == null) return;
      const dy = e.clientY - y0, v = dy > 0 ? dy : dy / 6; // rubber-band upwards
      sh.style.setProperty("--dy", `${v}px`); $(".dim").style.opacity = String(clamp(1 - dy / 600, 0.3, 1));
      samples.push([e.timeStamp, dy]); if (samples.length > 5) samples.shift();
    });
    const up = (e) => {
      if (y0 == null) return;
      const dy = e.clientY - y0, [t0, d0] = samples[0], vel = (dy - d0) / Math.max(1, e.timeStamp - t0);
      y0 = null; sh.classList.remove("drag"); $(".dim").style.opacity = "";
      if (dy > 140 || (vel > 0.5 && dy > 20)) this.close(true); else sh.style.setProperty("--dy", "0px");
    };
    hd.addEventListener("pointerup", up); hd.addEventListener("pointercancel", up);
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
    const deep = this.stack.length > 1;
    $(".lead ha-icon").setAttribute("icon", deep ? "mdi:chevron-left" : "mdi:close");
    $(".lead").setAttribute("aria-label", deep ? "Back" : "Close");
  },
  /* Sheets size to their content (HIG Sheets: a size appropriate for the content): header + page content + page padding,
     clamped to the window minus 24 px margins; beyond that the page scrolls. Height animates (spring-smooth) on push/back and
     when content changes while open, but not during the zoom-in (`nh`). */
  _fit() {
    const top = this.stack[this.stack.length - 1]; if (!top || !this.root) return;
    const sh = this.root.querySelector(".sheet"), cs = getComputedStyle(top.node);
    const want = Math.min(Math.ceil(this.root.querySelector("header").offsetHeight + top.pc.offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)), innerHeight - 48);
    if (Math.abs(want - (this._h || 0)) < 1) return;
    this._h = want; sh.style.setProperty("--sh-h", `${want}px`);
  },
  open(page, rect) {
    if (!Panel.hass) return;
    this.ensure();
    const $ = (s) => this.root.querySelector(s), sh = $(".sheet"), pages = $(".pages");
    this.stack.forEach((p) => this._kill(p));
    pages.innerHTML = "";
    const pg = this._make(page);
    this.stack = [pg]; pages.appendChild(pg.node); this._chrome(); pg.sync(Panel.hass);
    this.origin = rect || null;
    // zoom out of the source element: start at its centre and roughly its width
    sh.classList.add("drag", "nh");
    this._toOrigin();
    this._h = 0; this._fit();
    sh.getBoundingClientRect();
    sh.classList.remove("drag");
    clearTimeout(this._nh); this._nh = setTimeout(() => sh.classList.remove("nh"), 700);
    Ambient.kick();
    requestAnimationFrame(() => { sh.style.setProperty("--dy", "0px"); this.el.classList.add("open"); });
  },
  _toOrigin(swipe) {
    const sh = this.root.querySelector(".sheet"), r = this.origin;
    if (swipe) { sh.style.setProperty("--ox", "0px"); sh.style.setProperty("--oy", `${innerHeight}px`); sh.style.setProperty("--os", "1"); return; }
    if (r && !REDUCED) {
      sh.style.setProperty("--ox", `${r.left + r.width / 2 - innerWidth / 2}px`); sh.style.setProperty("--oy", `${r.top + r.height / 2 - innerHeight / 2}px`);
      sh.style.setProperty("--os", String(clamp(r.width / 600, 0.25, 0.9)));
    } else { sh.style.setProperty("--ox", "0px"); sh.style.setProperty("--oy", "24px"); sh.style.setProperty("--os", ".94"); }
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
    this.el.classList.remove("open");
    this._toOrigin(swipe);
    const s = this.stack; this.stack = [];
    s.forEach((p) => this._kill(p));
    setTimeout(() => s.forEach((p) => p.node.remove()), 700);
    Ambient.kick();
  },
  sync() { if (this.isOpen && Panel.hass) this.stack.forEach((p) => p.sync(Panel.hass)); },
};


/* ---------- battery (Phase 4d): glyph, low-battery alert, charging pill, Low Power ---------- */
// Entities come from packages/battery.yaml. Override per dashboard with `battery:` on the ambient card.
// thresholds: one alert each time the level crosses one of these on battery; connecting power re-arms them.
// The first threshold should match LOW_POWER in packages/battery.yaml (binary_sensor.panel_low_power).
const BATT = { level: "sensor.panel_battery", low: "binary_sensor.panel_low_power", thresholds: [20, 10, 5], critical: 5, lowPowerIdle: 60 };
const BOLT = '<svg viewBox="0 0 10 16" aria-hidden="true"><path d="M6.2 0 0 9.1h4.1L3.3 16l6.7-9.6H5.8z"/></svg>';
const battGlyph = () => `<span class="bat" role="img"><span class="bb"><span class="bl"></span>${BOLT}</span><span class="bn"></span></span>`;
const BATT_CSS = `
  .bat { display:inline-flex; align-items:center; gap:.07em; --bf: currentColor; line-height:0; flex-shrink:0; }
  .bat .bb { position:relative; width:2.15em; height:1.02em; }
  .bat .bb::before { content:""; position:absolute; inset:0; border-radius:.33em; border:.085em solid currentColor; opacity:.42; }
  .bat .bl { position:absolute; left:.16em; top:.16em; bottom:.16em; width: calc((100% - .32em) * var(--lv, 1)); min-width:.12em; border-radius:.19em;
             background: var(--bf); transition: background-color .4s var(--ease-out); }
  .bat .bn { width:.11em; height:.36em; border-radius: 0 .12em .12em 0; background: currentColor; opacity:.42; }
  .bat svg { position:absolute; inset:0; margin:auto; height:.84em; fill:#fff; stroke: rgba(0,0,0,.55); stroke-width: 1.4px; paint-order: stroke; display:none; }
  .bat.chg svg { display:block; }
  .bat.chg { --bf: #30d158; } .bat.lp { --bf: #ffd60a; } .bat.red { --bf: #ff453a; }
`;
function paintBatt(el, b) { // el = .bat
  if (!el || !b?.ok) return;
  el.style.setProperty("--lv", String(clamp(b.level, 0, 100) / 100));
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
      .bat { font-size: 17px; color:#fff; }
      @media (prefers-reduced-motion: reduce) { .isl, :host(.on) .isl { transform:none; transition: opacity .3s ease; } }
    </style><div class="isl" role="status" aria-live="polite"><span class="lb"></span><span class="rt"><span class="pc"></span>${battGlyph()}</span></div>`;
  },
  charging(b) {
    this.ensure();
    const $ = (s) => this.root.querySelector(s);
    $(".lb").textContent = b.charging ? "Charging" : b.holding ? "Charging On Hold" : b.full ? "Charged" : "Connected";
    $(".pc").textContent = `${b.level}%`; paintBatt($(".bat"), b);
    clearTimeout(this.t);
    this.el.classList.remove("on"); this.el.getBoundingClientRect();
    requestAnimationFrame(() => this.el.classList.add("on"));
    this.t = setTimeout(() => this.el.classList.remove("on"), 3400);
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
      /* Lock Screen composition (v4.4): date and clock centred in the column; the battery + ⋯ cluster sits in the right-hand third */
      .top { display:grid; grid-template-columns: 1fr auto 1fr; align-items:center; height: 48px; }
      .date { grid-column: 2; font-size: 24px; font-weight: 600; letter-spacing: -.4px; white-space:nowrap; text-align:center; }
      /* quiet circular button, same shape as the sheet's Close button (no backdrop-filter: keeps the main page at 4 glass layers) */
      .opt { width: 44px; height: 44px; border-radius: 22px; display:flex; align-items:center; justify-content:center; background: var(--wall-fill, rgba(255,255,255,.14)); }
      .opt::after { content:""; position:absolute; inset:-6px; } /* 56 px hit area */
      .opt { position:relative; }
      .rt { grid-column: 3; justify-self:end; display:flex; align-items:center; gap: 10px; }
      .bst { display:flex; align-items:center; gap: 8px; font-size: 18px; font-weight: 600; opacity:0; transform: scale(.88); transform-origin: 100% 50%;
             transition: transform var(--dur-smooth) var(--spring-smooth), opacity .3s var(--ease-out); }
      .bst.on { opacity: .92; transform:none; }
      .bst .bat { font-size: 16px; }
      ${BATT_CSS}
      .opt ha-icon { --mdc-icon-size: 24px; }
      .time { font-size: 228px; font-weight: 250; letter-spacing: -11px; line-height: .9; margin: 10px 11px 0 0; justify-content:center; user-select:none; -webkit-user-select:none;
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
      <div class="top"><div class="date"></div><div class="rt"><div class="bst" aria-hidden="true"><span class="pc"></span>${battGlyph()}</div>
        <button class="opt press" aria-label="Settings"><ha-icon icon="mdi:dots-horizontal"></ha-icon></button></div></div>
      <div class="time" role="timer"><span class="hh"></span><span class="colon">:</span><span class="mm"></span></div>
      <div class="wx${this._config.weather ? "" : " off"}"><ha-icon></ha-icon><div class="wt"></div><div class="wd"><div class="cond"></div><div class="muted hl"></div></div></div>
    </div>`;
    const $ = (s) => this._root.querySelector(s);
    const settings = (r) => Sheet.open({ type: "settings", appearance: this._config.appearance, more: this._config.more }, r);
    $(".opt").addEventListener("click", () => { haptic(); settings($(".opt").getBoundingClientRect()); });
    bindPress($(".time"), { onLong: settings, longMs: 600 });
    const w = this._config.weather;
    if (w) this._ud = subscribeForecast(this._hass, w, "daily", (d) => { this._daily = d; this._update(); });
    this._clock(true);
  }
  _batt() { // battery status beside the date: only while on battery (hidden when connected or unknown)
    const b = Battery.s, el = this._root.querySelector(".bst"), on = b.ok && !b.power;
    el.classList.toggle("on", on); el.setAttribute("aria-hidden", String(!on));
    if (!b.ok) return;
    const t = `${b.level}%`; if (el.querySelector(".pc").textContent !== t) el.querySelector(".pc").textContent = t;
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
  _onDisconnect() { this._u1?.(); this._u2?.(); this._u1 = this._u2 = null; clearTimeout(this._aqt); }
  _build() {
    const nd = this._config.days || 3, aq = !!this._config.aqi;
    this._root.innerHTML = `<style>${HOST}${GLASS}${NOWDOT_CSS}
      .glass { height:100%; padding: 22px 24px 20px; display:flex; flex-direction:column; cursor:pointer; }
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
      .days { flex:1; display:flex; flex-direction:column; justify-content:space-around; padding-top: 6px; }
      .d { height: 64px; display:grid; grid-template-columns: 76px 34px 52px minmax(0,1fr) 52px; align-items:center; gap: 14px; }
      .dn { font-size: 22px; font-weight: 600; }
      .d ha-icon { --mdc-icon-size: 30px; }
      .dl, .dh { font-size: 22px; font-weight: 600; text-align:right; }
      .dh { text-align:left; }
      .bar { position:relative; height: 8px; border-radius: 4px; background: var(--card-fill, rgba(255,255,255,.16)); }
      .fill { position:absolute; top:0; bottom:0; border-radius: 4px; background: var(--wx-range, linear-gradient(90deg, #7dd3fc, #fde047 55%, #fb923c)); }
      .sk { background: var(--card-fill, rgba(255,255,255,.16)); border-radius: 7px; }
      .glass.press:active, .glass.press.down { transform: scale(.98); }
    </style>
    <div class="glass press" role="button" tabindex="0" aria-label="Weather details">
      <div class="now"><div><div class="loc"></div><div class="tp"><span class="sk" style="display:inline-block;width:120px;height:68px"></span></div>
        ${aq ? `<div class="aq"><div class="aqv"></div>
          <div class="aql"><i class="sk" style="background:var(--card-fill)"></i><span class="sk" style="width:64px;height:14px"></span><span class="sk" style="width:96px;height:14px"></span></div>
          <div class="aqu muted"><i class="hol"></i>AQI unavailable</div></div>` : ""}</div>
        <div class="rt"><ha-icon></ha-icon><div class="cd"></div></div></div>
      <div class="days">${'<div class="d"><div class="sk" style="height:16px;grid-column:1/-1"></div></div>'.repeat(nd)}</div></div>`;
    const w = this._config.weather, g = this._root.querySelector(".glass");
    bindPress(g, { onTap: (r) => { haptic(); Sheet.open({ type: "weather", weather: w, location: this._config.location, hour24: this._config.hour24, aqi: this._config.aqi }, r); } });
    // the hourly forecast is only prefetched (the Weather sheet shows it), so the sheet opens with data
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

/* ---------- lights section: "Lights ›" header opens the Lights sheet; lamp tiles ---------- */
class PanelLightsCard extends PanelBase {
  _build() {
    const L = this._config.lights || [];
    this._root.innerHTML = `<style>${HOST}${GLASS}${TILE_CSS}
      .wrap { height:100%; display:flex; flex-direction:column; gap: 10px; }
      .hd { display:flex; align-items:center; gap: 4px; height: 44px; padding: 0 6px; align-self:flex-start; border-radius: 22px; }
      .hd .t { font-size: 22px; font-weight: 700; letter-spacing: -.4px; }
      .hd ha-icon { --mdc-icon-size: 26px; opacity: .6; margin-top: 1px; }
      .hd .s { font-size: 17px; font-weight: 500; margin-left: 8px; }
      .grid { flex:1; display:grid; grid-template-columns: repeat(${Math.min(L.length, this._config.columns || 2)}, 1fr); gap: 14px; }
      .lamp { height: 100%; }
      /* tall tiles when Now Playing is a mini player: icon top, name + status + a larger brightness bar at the bottom */
      .wrap.tall .lamp.withbar { justify-content: space-between; padding: 22px 22px 18px; gap: 14px; }
      .wrap.tall .lamp .row { flex: 1; flex-direction: column; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .wrap.tall .lamp .ic { width: 64px; height: 64px; border-radius: 32px; }
      .wrap.tall .lamp .ic ha-icon { --mdc-icon-size: 34px; }
      .wrap.tall .lamp .tx { flex: 0 0 auto; width: 100%; }
      .wrap.tall .lamp .nm { font-size: 24px; letter-spacing: -.4px; }
      .wrap.tall .lamp .st { font-size: 18px; margin-top: 4px; }
      .wrap.tall .lamp .bri { height: 44px; }
      .wrap.tall .lamp .bt { height: 14px; border-radius: 7px; }
    </style>
    <div class="wrap"><button class="hd press" aria-label="Lights and scenes"><span class="t">Lights</span><ha-icon icon="mdi:chevron-right"></ha-icon><span class="s muted"></span></button>
      <div class="grid"></div></div>`;
    const $ = (s) => this._root.querySelector(s);
    const openAll = (r) => Sheet.open({ type: "lights", lights: L, scenes: this._config.scenes || [] }, r);
    $(".hd").addEventListener("click", () => { haptic(); openAll($(".hd").getBoundingClientRect()); });
    this._tiles = L.map((l) => lampTile(l, { bar: this._config.brightness_bar !== false, onOpen: (r) => Sheet.open({ type: "light", ...l }, r) }));
    this._tiles.forEach((t) => $(".grid").appendChild(t));
    Stage.lights = this; this.setTall(Stage.mode === "mini");
  }
  flipEl() { return this._root?.querySelector(".wrap"); }
  setTall(on) { this._root?.querySelector(".wrap")?.classList.toggle("tall", on); }
  _update() {
    if (!this._built) return;
    this._tiles.forEach((t) => t.update(this._hass));
    const n = (this._config.lights || []).filter((l) => this._hass.states[l.entity]?.state === "on").length;
    const s = n ? `${n} On` : "All Off", el = this._root.querySelector(".hd .s");
    if (el.textContent !== s) el.textContent = s;
  }
}

/* ---------- now playing ---------- */
class PanelMediaCard extends PanelBase {
  _onConnect() { clearInterval(this._t); this._t = setInterval(() => this._progress(), 1000); }
  _onDisconnect() { clearInterval(this._t); }
  // notifyOnError=false: Spotify rejections (e.g. 403 "Restriction violated") are handled here instead of HA's raw error toast.
  _svc(s, d = {}, onFail, quiet) {
    if (!quiet) haptic();
    return Promise.resolve(this._hass.callService("media_player", s, { entity_id: this._config.entity, ...d }, undefined, false))
      .catch((e) => { console.warn("panel: media", s, e); onFail ? onFail(e) : this._flash("Spotify couldn’t do that right now"); });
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
  _build() {
    this._root.innerHTML = `<style>${HOST}${GLASS}
      .glass { height:100%; padding: 20px 24px 20px; display:flex; flex-direction:column; }
      .bg { position:absolute; inset:-60px; z-index:-2; background-size:cover; background-position:center; filter: blur(60px) saturate(160%);
            opacity:0; transition: opacity 1.2s var(--ease-out);
            /* legibility: the art wash fades out under the header line (cf. HIG scroll-edge effect), so small text stays >= 4.5:1 */
            -webkit-mask-image: linear-gradient(180deg, transparent 60px, #000 220px); mask-image: linear-gradient(180deg, transparent 60px, #000 220px); }
      .bg.show { opacity: var(--np-art, .3); }
      .cap { display:flex; align-items:center; gap:7px; min-width:0; height: 20px; }
      .cap ha-icon { --mdc-icon-size: 17px; color: var(--spotify, #1ed760); flex-shrink:0; }
      .cap .hl { flex-shrink:0; }
      /* the device it's playing on, right-aligned in sentence case (widgets: source at the top trailing corner) */
      .cap .on { flex:1; min-width:0; text-align:right; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-transform:none; letter-spacing:0; font-weight: 500; font-size: 15px; }
      .top { display:flex; gap: 22px; margin-top: 16px; align-items:flex-end; }
      .art { width: 236px; height: 236px; flex-shrink:0; border-radius: 16px; position:relative; overflow:hidden; background: var(--card-fill-2, rgba(255,255,255,.12));
             box-shadow: 0 16px 40px rgba(0,0,0,.28); transition: transform var(--dur-smooth) var(--spring-smooth); }
      .art.paused { transform: scale(.92); }
      .art div { position:absolute; inset:0; background-size:cover; background-position:center; opacity:0; transition: opacity .8s var(--ease-out); }
      .art div.on { opacity:1; }
      .art ha-icon { position:absolute; inset:0; margin:auto; width:72px; height:72px; --mdc-icon-size: 72px; opacity:.4; }
      .meta { flex:1; min-width:0; padding-bottom: 6px; }
      .t { font-size: 26px; font-weight: 700; letter-spacing:-.5px; line-height:1.15; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
      .ar { font-size: 19px; font-weight: 500; margin-top: 6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .swap { animation: swap var(--dur-smooth) var(--spring-smooth); }
      @keyframes swap { from { opacity:0; transform: translateY(8px); } to { opacity:1; transform:none; } }
      .prog { margin-top: 22px; }
      .track { height: 6px; border-radius: 3px; background: var(--card-fill, rgba(255,255,255,.2)); overflow:hidden; }
      .pf { height:100%; width:100%; background: var(--card-strong, rgba(255,255,255,.92)); border-radius:3px; transform-origin: 0 50%; transform: scaleX(0); transition: transform 1s linear; }
      .times { display:flex; justify-content:space-between; font-size: 13px; font-weight: 600; margin-top: 7px; }
      .ctl { flex:1; display:flex; align-items:center; justify-content:center; gap: 44px; }
      .ib { width: 64px; height: 64px; border-radius: 32px; display:flex; align-items:center; justify-content:center; }
      .ib ha-icon { --mdc-icon-size: 40px; }
      .ib.play ha-icon { --mdc-icon-size: 52px; }
      .ib:active, .ib.down { background: var(--card-fill-2, rgba(255,255,255,.12)); }
      .ib.off { opacity:.35; pointer-events:none; }
      .vol { display:flex; align-items:center; gap: 14px; }
      .vol > ha-icon { --mdc-icon-size: 22px; color: var(--muted); flex-shrink:0; }
      .vs { flex:1; height: 44px; display:flex; align-items:center; touch-action:none; cursor:pointer; }
      .vt { width:100%; height: 8px; border-radius: 4px; background: var(--card-fill, rgba(255,255,255,.2)); overflow:hidden; transition: transform var(--dur-snappy) var(--spring-snappy); }
      .vs.drag .vt { transform: scaleY(1.75); }
      .vf { height:100%; width:100%; background: var(--card-strong, rgba(255,255,255,.92)); transform-origin: 0 50%; transform: scaleX(0); transition: transform var(--dur-smooth) var(--spring-smooth); }
      .vs.drag .vf { transition: none; }
      /* route button: a quiet glyph button while playing (the device is named in the header); it becomes the filled,
         prominent button only when nothing is playing, because choosing a device is then the next step (HIG Buttons, Writing) */
      .route { width: 52px; height: 52px; border-radius: 26px; display:flex; align-items:center; justify-content:center; background: var(--card-fill-2, rgba(255,255,255,.14)); flex-shrink:0; }
      .route ha-icon { --mdc-icon-size: 26px; }
      .route.cta { background: var(--card-fg, #fff); color: var(--card-bg-ink, #1d1d1f); }
      /* mini player (nothing playing): art, title, play, Play On in one row */
      .glass.mini { flex-direction: row; align-items: center; gap: 14px; padding: 18px 20px 18px 18px; }
      .glass.mini .cap, .glass.mini .prog, .glass.mini [data-a=prev], .glass.mini [data-a=next], .glass.mini .vol > ha-icon, .glass.mini .vs { display:none; }
      .glass.mini .top { flex: 1; min-width: 0; margin: 0; align-items: center; gap: 16px; }
      .glass.mini .art, .glass.mini .art.paused { width: 96px; height: 96px; border-radius: 12px; box-shadow: 0 8px 20px rgba(0,0,0,.22); transform: none; }
      .glass.mini .art ha-icon { width: 40px; height: 40px; --mdc-icon-size: 40px; }
      .glass.mini .meta { padding: 0; }
      .glass.mini .t { font-size: 20px; letter-spacing: -.3px; -webkit-line-clamp: 1; }
      .glass.mini .ar { font-size: 16px; margin-top: 3px; }
      .glass.mini .ctl { flex: 0 0 auto; gap: 0; }
      .glass.mini .vol { gap: 0; }
      .glass.mini .bg { -webkit-mask-image: none; mask-image: none; }
      /* content crossfades while the card morphs (the glass itself scales via FLIP) */
      .glass.morph > :not(.bg) { opacity: 0; transition: none; }
      .glass.unmorph > :not(.bg) { transition: opacity .32s var(--ease-out) .08s; }
    </style>
    <div class="glass"><div class="bg"></div>
      <div class="cap muted"><ha-icon icon="mdi:spotify"></ha-icon><span class="hl"></span><span class="on"></span></div>
      <div class="top">
        <div class="art paused"><ha-icon icon="mdi:music-note"></ha-icon><div class="a1"></div><div class="a2"></div></div>
        <div class="meta"><div class="t"></div><div class="ar muted"></div></div>
      </div>
      <div class="prog"><div class="track"><div class="pf"></div></div><div class="times muted"><span class="cur"></span><span class="dur"></span></div></div>
      <div class="ctl">
        <button class="ib press" data-a="prev" aria-label="Previous"><ha-icon icon="mdi:rewind"></ha-icon></button>
        <button class="ib play press" data-a="play" aria-label="Play or pause"><ha-icon icon="mdi:play"></ha-icon></button>
        <button class="ib press" data-a="next" aria-label="Next"><ha-icon icon="mdi:fast-forward"></ha-icon></button>
      </div>
      <div class="vol"><ha-icon icon="mdi:volume-low"></ha-icon><div class="vs" role="slider" aria-label="Volume"><div class="vt"><div class="vf"></div></div></div><ha-icon icon="mdi:volume-high"></ha-icon>
        <button class="route press" aria-label="Play on"><ha-icon icon="mdi:speaker-wireless"></ha-icon></button></div>
    </div>`;
    const $ = (s) => this._root.querySelector(s);
    this._root.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () =>
      ({ play: () => this._svc("media_play_pause"), prev: () => this._prev(), next: () => this._svc("media_next_track") })[b.dataset.a]()));
    $(".route").addEventListener("click", () => { haptic(); Sheet.open({ type: "devices", entity: this._config.entity }, $(".route").getBoundingClientRect()); });
    Stage.media = this; Stage.mode = null; Stage.orig = null; // a rebuilt dashboard has a new grid element
    this._vol = 0;
    const showVol = (v) => { this._vol = v; $(".vf").style.transform = `scaleX(${v / 100})`; };
    this._showVol = showVol;
    bindSlider($(".vs"), { axis: "x", get: () => this._vol, onInput: (v) => { this._vdrag = true; showVol(v); },
      onCommit: (v, final) => { if (final) { this._vdrag = false; this._vlock = Date.now() + 2500; } this._hass.callService("media_player", "volume_set", { entity_id: this._config.entity, volume_level: v / 100 }); }, throttle: 400 });
  }
  flipEl() { return this._root?.querySelector(".glass"); }
  setMini(on) { this._root?.querySelector(".glass")?.classList.toggle("mini", on); }
  morph() {
    const g = this.flipEl(); if (!g) return;
    g.classList.remove("unmorph"); g.classList.add("morph"); g.getBoundingClientRect();
    clearTimeout(this._mt); this._mt = setTimeout(() => { g.classList.add("unmorph"); g.classList.remove("morph"); this._mt = setTimeout(() => g.classList.remove("unmorph"), 500); }, 140);
  }
  // full while playing (or paused for less than `collapse_after` s); mini when idle/off/no device or paused for long
  _mode() {
    if (this._config.mini === false) return "full";
    const st = this._st; if (!st) return "mini";
    if (st.state === "playing") return "full";
    if (st.state === "paused" && st.attributes.source) return Date.now() - new Date(st.last_changed).getTime() < (this._config.collapse_after ?? 600) * 1000 ? "full" : "mini";
    return "mini";
  }
  _pos(a) {
    if (a.media_position == null) return null;
    let p = a.media_position;
    if (this._st?.state === "playing" && a.media_position_updated_at) p += (Date.now() - new Date(a.media_position_updated_at)) / 1000;
    return Math.min(p, a.media_duration || p);
  }
  _fmt(s) { if (s == null) return "–:––"; s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
  _progress() {
    if (!this._built) return;
    Stage.set(this._mode(), this._config);
    if (!this._st) return;
    const a = this._st.attributes, p = this._pos(a), d = a.media_duration, $ = (s) => this._root.querySelector(s);
    $(".pf").style.transform = `scaleX(${d && p != null ? clamp(p / d, 0, 1) : 0})`;
    const c = this._fmt(p), du = d ? `-${this._fmt(d - (p || 0))}` : "–:––";
    if ($(".cur").textContent !== c) $(".cur").textContent = c;
    if ($(".dur").textContent !== du) $(".dur").textContent = du;
  }
  _update() {
    if (!this._built) return;
    // ride out short Spotify outages (API timeouts mark the entity "unavailable" for one 30 s poll): keep the last good state for 2 min
    const raw = this._hass.states[this._config.entity];
    if (raw && raw.state !== "unavailable") this._good = { st: raw, t: Date.now() };
    const held = raw?.state === "unavailable" && this._good && Date.now() - this._good.t < 120000;
    const st = (this._st = held ? this._good.st : raw), a = st?.attributes || {}, $ = (s) => this._root.querySelector(s);
    const playing = st?.state === "playing", active = st && !["off", "idle", "unavailable", "standby"].includes(st.state);
    const hl = playing ? "Now Playing" : active ? "Paused" : "Spotify";
    if ($(".hl").textContent !== hl) $(".hl").textContent = hl;
    { const cap = active && a.source ? a.source : ""; if (this._flashPrev !== undefined) this._flashPrev = cap; else if ($(".on").textContent !== cap) $(".on").textContent = cap; }
    $(".play ha-icon").setAttribute("icon", playing ? "mdi:pause" : "mdi:play");
    $(".art").classList.toggle("paused", !playing);
    for (const b of this._root.querySelectorAll("[data-a=prev],[data-a=next]")) b.classList.toggle("off", !active);
    $(".route").classList.toggle("cta", !active);
    const art = active ? a.entity_picture : null;
    if (art !== this._art) {
      this._art = art;
      const nxt = this._flip ? $(".a1") : $(".a2"), prv = this._flip ? $(".a2") : $(".a1");
      this._flip = !this._flip;
      if (art) { const img = new Image(); img.onload = () => { if (this._art !== art) return; nxt.style.backgroundImage = `url('${art}')`; nxt.classList.add("on"); prv.classList.remove("on"); $(".bg").style.backgroundImage = `url('${art}')`; $(".bg").classList.add("show"); }; img.src = art; }
      else { nxt.classList.remove("on"); prv.classList.remove("on"); $(".bg").classList.remove("show"); }
    }
    const title = active ? a.media_title || "" : "Not Playing", artist = active ? a.media_artist || "" : "Choose a speaker to start";
    if ($(".t").textContent !== title) {
      $(".t").textContent = title; $(".ar").textContent = artist;
      if (this._seen && !REDUCED) for (const el of [$(".t"), $(".ar")]) { el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap"); }
    }
    if (!this._vdrag && !(this._vlock > Date.now())) this._showVol(Math.round((a.volume_level ?? 0) * 100));
    $(".prog").style.visibility = active ? "" : "hidden";
    this._seen = true;
    this._progress();
  }
}

/* ---------- ambient "Flow" face ---------- */
const Ambient = {
  el: null, root: null, cfg: null, hass: null, timer: null, shown: false, users: 0,
  palettes: {
    morning: ["#ffb199", "#ff6fae", "#7c83ff", "#55d6ff"], day: ["#34d1bf", "#2f80ed", "#7f5af0", "#00c2ff"],
    evening: ["#ff7a59", "#c2418a", "#5b3fd1", "#ffb03a"], night: ["#1e1b6b", "#3b1d6e", "#0f3a6b", "#4b1f5e"],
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
        .time { font-size: 290px; font-weight: 250; letter-spacing: -14px; line-height: .84; margin-left: -12px; }
        .date { font-size: 30px; font-weight: 600; letter-spacing: -.4px; margin-bottom: 14px; opacity:.92; } /* date above the time, as on the main page and the Lock Screen */
        .wx { display:flex; align-items:center; gap: 12px; font-size: 26px; font-weight: 500; margin-top: 18px; opacity:.85; }
        .wx ha-icon { --mdc-icon-size: 34px; }
        .np { position:absolute; right: 6vw; bottom: 10vh; display:flex; align-items:center; gap: 16px; max-width: 34vw; opacity:.92; transition: opacity .8s; }
        .np img { width: 76px; height: 76px; border-radius: 12px; box-shadow: 0 12px 30px rgba(0,0,0,.35); object-fit:cover; }
        .np .t { font-size: 20px; font-weight: 700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .np .a { font-size: 16px; font-weight: 500; opacity:.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        :host(.dim) .face, :host(.dim) .np { opacity:.42; }
        :host(.dim) .b { opacity:.45; }
        :host(.still) .b { animation-play-state: paused; }   /* Low Power: no continuous animation */
        /* Night (Dim at Night, dim_from–dim_until): StandBy-style deep-red monochrome. Colour fields off (black, nothing animating
           behind the face); the face keeps its slow drift + the page pixel shift, so it stays burn-in safe. */
        :host(.red) .flow { background:#000; }
        :host(.red) .b, :host(.red) .vign { display:none; }
        :host(.red) .face, :host(.red) .np { color: #ff3324; opacity: .58; }
        :host(.red) .np img { display:none; }
        :host(.red) .ab .bat { --bf: currentColor; }
        :host(.red) .ab .bat svg { fill: currentColor; stroke: #000; }
        .date { display:flex; align-items:center; gap: 22px; }
        .ab { display:none; align-items:center; gap: 9px; font-size: 24px; font-weight: 600; opacity:.85; }
        .ab.on { display:flex; }
        .ab .bat { font-size: 21px; }
        ${BATT_CSS}
        @media (prefers-reduced-motion: reduce) { .b, .face { animation:none; } }
        @media (max-width: 900px) { .time { font-size: 200px; letter-spacing: -10px; } }
      </style>
      <div class="flow"><div class="b b1"></div><div class="b b2"></div><div class="b b3"></div><div class="b b4"></div><div class="vign"></div></div>
      <div class="face"><div class="date"><span class="dt"></span><span class="ab"><span class="pc"></span>${battGlyph()}</span></div><div class="time"></div><div class="wx"><ha-icon></ha-icon><span></span></div></div>
      <div class="np"><img alt=""><div style="min-width:0"><div class="t"></div><div class="a"></div></div></div>`;
      this.el.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); this.hide(); }, true);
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
    if (this.shown || !this.el || ((Sheet.isOpen || Alert.isOpen) && !force)) { this.kick(); return; }
    this.shown = true; this.paint();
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
    const ab = $(".ab"); ab.classList.toggle("on", b.ok && !b.power);
    if (b.ok) { $(".ab .pc").textContent = `${b.level}%`; paintBatt($(".ab .bat"), b); }
    $(".time").textContent = `${this.cfg.hour24 ? String(H).padStart(2, "0") : H % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
    $(".date .dt").textContent = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const ws = this.hass?.states[this.cfg.weather];
    if (ws) { const [ic] = wxIcon(ws.state, this.hass.states["sun.sun"]?.state === "below_horizon"); $(".wx ha-icon").setAttribute("icon", ic); $(".wx span").textContent = `${r0(ws.attributes.temperature)}° ${COND[ws.state] || ""}`; }
    const mp = this.hass?.states[this.cfg.media], playing = mp?.state === "playing";
    $(".np").style.opacity = playing ? "" : "0";
    if (playing) { $(".np img").src = mp.attributes.entity_picture || ""; $(".np .t").textContent = mp.attributes.media_title || ""; $(".np .a").textContent = mp.attributes.media_artist || ""; }
  },
};

class PanelAmbientCard extends HTMLElement {
  setConfig(c) { this._config = c; }
  set hass(hs) { this._hass = hs; Panel.setHass(hs); if (this._on) { if (!this._attached) { this._attached = true; Ambient.attach(this._config, hs); } Ambient.hass = hs; Ambient.cfg = this._config; } }
  connectedCallback() { this.style.display = "none"; this._on = true; if (this._hass && !this._attached) { this._attached = true; Ambient.attach(this._config, this._hass); } }
  disconnectedCallback() { this._on = false; if (this._attached) { this._attached = false; Ambient.detach(); } }
  getCardSize() { return 0; }
}

for (const [n, c] of [["panel-hero-card", PanelHeroCard], ["panel-forecast-card", PanelForecastCard], ["panel-lights-card", PanelLightsCard],
  ["panel-media-card", PanelMediaCard], ["panel-ambient-card", PanelAmbientCard]]) customElements.get(n) || customElements.define(n, c);
window.__panel = { Sheet, Ambient, Prefs, Veil, Battery, Alert, Island, version: PANEL_VERSION };
window.customCards = window.customCards || [];
window.customCards.push(
  { type: "panel-hero-card", name: "Panel: clock & weather" }, { type: "panel-forecast-card", name: "Panel: forecast" },
  { type: "panel-lights-card", name: "Panel: lights & scenes" }, { type: "panel-media-card", name: "Panel: now playing" },
  { type: "panel-ambient-card", name: "Panel: ambient Flow face" });
console.info(`%c PANEL %c ${PANEL_VERSION} `, "background:#0a84ff;color:#fff;border-radius:4px 0 0 4px;padding:2px 6px", "background:#1d1d1f;color:#fff;border-radius:0 4px 4px 0;padding:2px 6px");
