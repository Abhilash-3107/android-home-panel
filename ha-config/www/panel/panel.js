/*
 * Home panel frontend module v2 — "HomeView" style (loaded via frontend.extra_module_url).
 *
 *  custom:panel-hero-card      big clock, date, weather now (no card chrome, sits on the wallpaper)
 *  custom:panel-forecast-card  glass card: hourly strip + daily rows with range bars
 *  custom:panel-tiles-card     Apple-Home accessory tiles (tap = toggle/run, long-press = control sheet)
 *  custom:panel-media-card     Spotify now playing: artwork, progress, controls, volume, device picker
 *  custom:panel-ambient-card   invisible; after N s idle shows a full-screen "Flow" face (tap to wake)
 *
 * Motion: spring easing via CSS linear(), in-place DOM updates (no re-render flicker), staggered entrance,
 * press-to-shrink, sheet zooms out of the tile, crossfading artwork. Honours prefers-reduced-motion.
 */
const PANEL_VERSION = "2.0.2";

/* ---------- global: font + motion tokens ---------- */
(() => {
  if (document.getElementById("panel-global-style")) return;
  const st = document.createElement("style");
  st.id = "panel-global-style";
  st.textContent = `
    @font-face{font-family:"Inter";src:url("/local/panel/InterVariable.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}
    :root{
      --spring: linear(0, 0.006, 0.025 2.8%, 0.101 6.1%, 0.539 18.9%, 0.721 25.3%, 0.849 31.5%, 0.937 38.1%, 0.968 41.8%, 0.991 45.7%, 1.006 50.1%, 1.015 55%, 1.017 63.9%, 1.001);
      --spring-bouncy: linear(0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017, 1.077, 1.121, 1.149 24.3%, 1.159, 1.163, 1.161, 1.154 29.9%, 1.129 32.8%, 1.051 39.6%, 1.017 43.1%, 0.991, 0.977 51%, 0.974 53.8%, 0.975 57.1%, 0.997 69.8%, 1.003 76.9%, 1.004 83.8%, 1);
      --ease-out-quint: cubic-bezier(.22,1,.36,1);
    }`;
  document.head.appendChild(st);
})();

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const haptic = () => { try { navigator.vibrate?.(8); } catch (_) {} };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const r0 = (n) => (n == null || isNaN(n) ? "–" : Math.round(n));

const WX = {
  "clear-night": ["mdi:weather-night", "#c7d2fe"], cloudy: ["mdi:weather-cloudy", "#e5e7eb"],
  exceptional: ["mdi:alert-circle-outline", "#fca5a5"], fog: ["mdi:weather-fog", "#e5e7eb"],
  hail: ["mdi:weather-hail", "#bae6fd"], lightning: ["mdi:weather-lightning", "#fde047"],
  "lightning-rainy": ["mdi:weather-lightning-rainy", "#fde047"], partlycloudy: ["mdi:weather-partly-cloudy", "#fde68a"],
  pouring: ["mdi:weather-pouring", "#7dd3fc"], rainy: ["mdi:weather-rainy", "#7dd3fc"], snowy: ["mdi:weather-snowy", "#f0f9ff"],
  "snowy-rainy": ["mdi:weather-snowy-rainy", "#e0f2fe"], sunny: ["mdi:weather-sunny", "#fde047"],
  windy: ["mdi:weather-windy", "#e5e7eb"], "windy-variant": ["mdi:weather-windy-variant", "#e5e7eb"],
};
const COND = { "clear-night": "Clear", cloudy: "Cloudy", exceptional: "Alert", fog: "Fog", hail: "Hail", lightning: "Thunderstorms",
  "lightning-rainy": "Thunderstorms", partlycloudy: "Partly Cloudy", pouring: "Heavy Rain", rainy: "Rain", snowy: "Snow",
  "snowy-rainy": "Sleet", sunny: "Sunny", windy: "Windy", "windy-variant": "Windy" };
const wxIcon = (c, night) => (night && c === "partlycloudy" ? ["mdi:weather-night-partly-cloudy", "#c7d2fe"] : night && c === "sunny" ? WX["clear-night"] : WX[c] || WX.cloudy);

const FC = new Map();
function subscribeForecast(hass, entity, type, cb) {
  const key = `${entity}|${type}`;
  let e = FC.get(key);
  if (!e) {
    e = { data: null, listeners: new Set() };
    FC.set(key, e);
    hass.connection.subscribeMessage((m) => { e.data = m.forecast || []; e.listeners.forEach((l) => l(e.data)); },
      { type: "weather/subscribe_forecast", forecast_type: type, entity_id: entity })
      .catch((err) => { console.warn("panel: forecast", type, err); FC.delete(key); });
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
const lightColor = (st) => {
  const a = st?.attributes || {};
  if (a.rgb_color && ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(a.color_mode)) return `rgb(${a.rgb_color.join(",")})`;
  if (a.color_temp_kelvin) return kelvinRgb(a.color_temp_kelvin);
  return "#ffb340";
};

/* shared CSS: glass material + host motion */
const GLASS = `
  .glass { position:relative; border-radius: var(--panel-radius, 26px); overflow:hidden; isolation:isolate;
    background: var(--glass-bg, rgba(255,255,255,.14));
    backdrop-filter: blur(30px) saturate(170%); -webkit-backdrop-filter: blur(30px) saturate(170%);
    border: 1px solid var(--glass-border, rgba(255,255,255,.22));
    box-shadow: inset 0 1px 0 var(--glass-hi, rgba(255,255,255,.35)), inset 0 0 0 0.5px rgba(255,255,255,.05), 0 12px 36px var(--glass-shadow, rgba(0,0,0,.18)); }
  .glass::before { content:""; position:absolute; inset:0; border-radius:inherit; pointer-events:none; z-index:-1;
    background: linear-gradient(140deg, rgba(255,255,255,.20) 0%, rgba(255,255,255,0) 36%, rgba(255,255,255,0) 72%, rgba(255,255,255,.07) 100%); }
`;
const HOST = `
  :host { display:block; height:100%; font-family: var(--panel-font, Inter, system-ui, sans-serif); color: var(--panel-fg, #fff);
    font-feature-settings: "tnum" 1, "cv11" 1, "ss01" 1; -webkit-font-smoothing: antialiased;
    animation: panel-in .9s var(--spring) var(--panel-delay, 0ms) both, panel-drift 1200s ease-in-out 2s infinite alternate; }
  @keyframes panel-in { from { opacity:0; scale:.94; } to { opacity:1; scale:1; } }
  @keyframes panel-drift { 0%{translate:0 0} 25%{translate:3px -2px} 50%{translate:-2px 3px} 75%{translate:-3px -1px} 100%{translate:2px 2px} }
  @media (prefers-reduced-motion: reduce) { :host { animation: none; } }
  .muted { color: var(--panel-fg-2, rgba(255,255,255,.72)); }
  button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  .press { transition: scale .5s var(--spring), background-color .35s var(--ease-out-quint), color .35s var(--ease-out-quint); }
  .press:active, .press.down { scale: .94; transition-duration: .12s; }
`;

class PanelBase extends HTMLElement {
  setConfig(c) { this._config = { ...c }; this.style.setProperty("--panel-delay", `${c.delay ?? 0}ms`); if (this._built) { this._built = false; this._root.innerHTML = ""; } this._try(); }
  getCardSize() { return 4; }
  connectedCallback() { if (!this._root) this._root = this.attachShadow({ mode: "open" }); this._try(); this._onConnect?.(); }
  disconnectedCallback() { this._onDisconnect?.(); }
  set hass(hs) { this._hass = hs; this._try(); }
  _try() { if (!this._root || !this._config || !this._hass) return; if (!this._built) { this._build(); this._built = true; } this._update(); }
}

/* ---------- hero ---------- */
class PanelHeroCard extends PanelBase {
  _onConnect() { clearInterval(this._tick); this._tick = setInterval(() => this._built && this._clock(), 1000); }
  _onDisconnect() { clearInterval(this._tick); this._ud?.(); this._ud = null; }
  _build() {
    this._root.innerHTML = `<style>${HOST}
      .wrap { height:100%; display:flex; flex-direction:column; justify-content:space-between; padding: 6px 8px 4px; box-sizing:border-box; }
      .greet { font-size: 20px; font-weight: 600; letter-spacing: -.2px; }
      .time { font-size: 212px; font-weight: 200; font-variation-settings: "opsz" 32; letter-spacing: -11px; line-height: .86; margin: 10px 0 8px -10px;
              text-shadow: 0 6px 30px rgba(0,0,0,.12); }
      .time span { display:inline-block; transition: opacity .5s var(--ease-out-quint), translate .6s var(--spring); }
      .time span.out { opacity: 0; translate: 0 -18px; }
      .date { font-size: 26px; font-weight: 600; letter-spacing: -.4px; }
      .wx { display:flex; align-items:center; gap: 14px; margin-top: 18px; }
      .wx ha-icon { --mdc-icon-size: 46px; filter: drop-shadow(0 4px 14px rgba(0,0,0,.15)); }
      .wt { font-size: 46px; font-weight: 300; letter-spacing: -2px; }
      .wd { display:flex; flex-direction:column; font-size: 17px; font-weight: 600; line-height: 1.3; }
      .wd .muted { font-weight: 500; }
    </style>
    <div class="wrap">
      <div><div class="greet muted"></div><div class="time"><span class="hh"></span>:<span class="mm"></span></div><div class="date"></div></div>
      <div class="wx"><ha-icon></ha-icon><div class="wt"></div><div class="wd"><div class="cond"></div><div class="muted hl"></div></div></div>
    </div>`;
    const w = this._config.weather;
    if (w) this._ud = subscribeForecast(this._hass, w, "daily", (d) => { this._daily = d; this._update(); });
    this._clock(true);
  }
  _clock(force) {
    const now = new Date(), $ = (s) => this._root.querySelector(s);
    const hh = this._config.hour24 ? String(now.getHours()).padStart(2, "0") : String(now.getHours() % 12 || 12);
    const mm = String(now.getMinutes()).padStart(2, "0");
    const set = (el, v) => {
      if (el.textContent === v) return;
      if (force || REDUCED || !el.textContent) { el.textContent = v; return; }
      el.classList.add("out");
      setTimeout(() => { el.textContent = v; el.classList.remove("out"); }, 260);
    };
    set($(".hh"), hh); set($(".mm"), mm);
    const H = now.getHours();
    $(".greet").textContent = H < 5 ? "Good night" : H < 12 ? "Good morning" : H < 17 ? "Good afternoon" : H < 22 ? "Good evening" : "Good night";
    $(".date").textContent = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  }
  _update() {
    if (!this._built) return;
    const $ = (s) => this._root.querySelector(s), ws = this._hass.states[this._config.weather];
    if (!ws) return;
    const night = this._hass.states["sun.sun"]?.state === "below_horizon";
    const [icon, col] = wxIcon(ws.state, night);
    $(".wx ha-icon").setAttribute("icon", icon); $(".wx ha-icon").style.color = col;
    $(".wt").textContent = `${r0(ws.attributes.temperature)}°`;
    $(".cond").textContent = `${COND[ws.state] || ws.state} · ${this._config.location || ""}`;
    const t = this._daily?.[0];
    $(".hl").textContent = t ? `High ${r0(t.temperature)}°  Low ${r0(t.templow)}°` : "";
  }
}

/* ---------- forecast ---------- */
class PanelForecastCard extends PanelBase {
  _onDisconnect() { this._u1?.(); this._u2?.(); this._u1 = this._u2 = null; }
  _build() {
    this._root.innerHTML = `<style>${HOST}${GLASS}
      .glass { height:100%; box-sizing:border-box; padding: 18px 24px 14px; display:flex; flex-direction:column; }
      .title { font-size: 13px; font-weight: 700; letter-spacing: .7px; text-transform: uppercase; display:flex; align-items:center; gap:6px; }
      .title ha-icon { --mdc-icon-size: 15px; }
      .hours { display:flex; justify-content:space-between; padding: 12px 0; border-bottom: 1px solid var(--glass-line, rgba(255,255,255,.16)); }
      .hcol { display:flex; flex-direction:column; align-items:center; gap: 4px; min-width: 46px; }
      .hl { font-size: 14px; font-weight: 600; }
      .hcol ha-icon { --mdc-icon-size: 28px; margin: 2px 0; }
      .pp { font-size: 11px; font-weight: 700; color: #7dd3fc; height: 12px; }
      .ht { font-size: 20px; font-weight: 600; }
      .days { flex:1; display:flex; flex-direction:column; justify-content:space-evenly; }
      .d { display:grid; grid-template-columns: 70px 30px 40px 1fr 40px; align-items:center; gap: 10px; }
      .dn { font-size: 17px; font-weight: 600; }
      .d ha-icon { --mdc-icon-size: 24px; }
      .dl, .dh { font-size: 17px; font-weight: 600; text-align:right; }
      .dh { text-align:left; }
      .bar { position:relative; height: 6px; border-radius: 3px; background: rgba(255,255,255,.18); overflow:hidden; }
      .fill { position:absolute; top:0; bottom:0; border-radius: 3px; background: linear-gradient(90deg, #7dd3fc, #fde047 55%, #fb923c);
              transform-origin: left; animation: grow 1.1s var(--spring) both; animation-delay: calc(var(--panel-delay,0ms) + 250ms + var(--i) * 60ms); }
      @keyframes grow { from { scale: 0 1; } to { scale: 1 1; } }
    </style>
    <div class="glass"><div class="title muted"><ha-icon icon="mdi:clock-outline"></ha-icon>Forecast</div>
      <div class="hours"></div><div class="days"></div></div>`;
    const w = this._config.weather;
    this._u1 = subscribeForecast(this._hass, w, "hourly", (d) => { this._hourly = d; this._paint(); });
    this._u2 = subscribeForecast(this._hass, w, "daily", (d) => { this._daily = d; this._paint(); });
  }
  _update() {}
  _paint() {
    if (!this._built && !this._root?.querySelector(".hours")) return;
    const sun = this._hass.states["sun.sun"];
    const rise = sun && new Date(sun.attributes.next_rising), set = sun && new Date(sun.attributes.next_setting);
    const hf = (d) => d.getHours() + d.getMinutes() / 60;
    const night = (d) => rise && set && (hf(d) < hf(rise) || hf(d) >= hf(set));
    const H = (this._hourly || []).filter((f) => new Date(f.datetime) > Date.now() - 3600e3).slice(0, this._config.hours || 7);
    const sigH = JSON.stringify(H.map((f) => [f.datetime, f.condition, f.temperature, f.precipitation_probability]));
    if (sigH !== this._sigH) {
      this._sigH = sigH;
      this._root.querySelector(".hours").innerHTML = H.map((f, i) => {
        const dt = new Date(f.datetime), [ic, col] = wxIcon(f.condition, night(dt));
        const l = i === 0 ? "Now" : dt.toLocaleTimeString("en-GB", { hour: "numeric", hour12: !this._config.hour24 }).replace(" ", "").toLowerCase();
        const pp = f.precipitation_probability;
        return `<div class="hcol"><div class="hl muted">${l}</div><ha-icon icon="${ic}" style="color:${col}"></ha-icon><div class="pp">${pp >= 20 ? pp + "%" : ""}</div><div class="ht">${r0(f.temperature)}°</div></div>`;
      }).join("");
    }
    const D = (this._daily || []).slice(0, this._config.days || 4);
    const sigD = JSON.stringify(D.map((d) => [d.datetime, d.condition, d.temperature, d.templow]));
    if (sigD !== this._sigD && D.length) {
      this._sigD = sigD;
      const lo = Math.min(...D.map((d) => d.templow ?? d.temperature)), hi = Math.max(...D.map((d) => d.temperature)), span = Math.max(1, hi - lo);
      this._root.querySelector(".days").innerHTML = D.map((d, i) => {
        const dt = new Date(d.datetime), [ic, col] = wxIcon(d.condition === "clear-night" ? "sunny" : d.condition, false);
        const l = d.templow ?? d.temperature, t = d.temperature;
        return `<div class="d"><div class="dn">${i === 0 ? "Today" : dt.toLocaleDateString("en-GB", { weekday: "short" })}</div>
          <ha-icon icon="${ic}" style="color:${col}"></ha-icon><div class="dl muted">${r0(l)}°</div>
          <div class="bar"><div class="fill" style="--i:${i};left:${((l - lo) / span) * 100}%;width:${Math.max(6, ((t - l) / span) * 100)}%"></div></div>
          <div class="dh">${r0(t)}°</div></div>`;
      }).join("");
    }
  }
}

/* ---------- control sheet (singleton in document.body, outside any transformed ancestor) ---------- */
const Sheet = {
  el: null, root: null, entity: null, hass: null, dragging: false,
  ensure() {
    if (this.el) return;
    this.el = document.createElement("panel-sheet-host");
    document.body.appendChild(this.el);
    this.root = this.el.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>${GLASS}
      :host { position:fixed; inset:0; z-index: 9; pointer-events:none; font-family: var(--panel-font, Inter, system-ui, sans-serif); color: #fff;
              font-feature-settings: "tnum" 1; -webkit-font-smoothing: antialiased; }
      .scrim { position:absolute; inset:0; background: rgba(0,0,0,.28); backdrop-filter: blur(22px) saturate(140%); -webkit-backdrop-filter: blur(22px) saturate(140%);
               opacity:0; transition: opacity .35s var(--ease-out-quint); }
      .panel { position:absolute; left:50%; top:50%; width: 560px; height: 520px; margin: -260px 0 0 -280px; box-sizing:border-box; padding: 26px 28px;
               display:grid; grid-template-columns: 150px 1fr; grid-template-rows: auto 1fr; gap: 18px 34px;
               --glass-bg: rgba(40,40,48,.42); opacity:0; scale:.5; transition: opacity .25s ease, scale .55s var(--spring), translate .55s var(--spring); }
      :host(.open) { pointer-events:auto; }
      :host(.open) .scrim { opacity:1; }
      :host(.open) .panel { opacity:1; scale:1; }
      .hdr { grid-column: 1 / -1; display:flex; align-items:center; gap: 14px; }
      .hic { width: 52px; height: 52px; border-radius: 26px; display:flex; align-items:center; justify-content:center; background: rgba(255,255,255,.16); transition: background .3s; }
      .hic ha-icon { --mdc-icon-size: 28px; }
      .nm { font-size: 22px; font-weight: 700; letter-spacing: -.3px; }
      .st { font-size: 15px; font-weight: 600; color: rgba(255,255,255,.7); }
      .x { margin-left:auto; width: 44px; height: 44px; border-radius: 22px; background: rgba(255,255,255,.14); display:flex; align-items:center; justify-content:center; }
      .x ha-icon { --mdc-icon-size: 22px; }
      .slider { position:relative; width: 150px; height: 100%; min-height: 360px; border-radius: 40px; overflow:hidden; background: rgba(255,255,255,.14); touch-action:none;
                box-shadow: inset 0 1px 0 rgba(255,255,255,.25); }
      .fill { position:absolute; left:0; right:0; bottom:0; background: #fff; transition: height .45s var(--spring); }
      .slider.drag .fill { transition: none; }
      .pct { position:absolute; left:0; right:0; top: 20px; text-align:center; font-size: 30px; font-weight: 700; color: #fff; pointer-events:none; mix-blend-mode: difference; }
      .bic { position:absolute; left:0; right:0; bottom: 22px; margin: 0 auto; width: 34px; height: 34px; --mdc-icon-size: 34px; color: #fff; pointer-events:none; mix-blend-mode: difference; }
      .side { display:flex; flex-direction:column; gap: 22px; }
      .lbl { font-size: 13px; font-weight: 700; letter-spacing: .7px; text-transform: uppercase; color: rgba(255,255,255,.62); margin-bottom: 10px; }
      .row { display:flex; flex-wrap:wrap; gap: 12px; }
      .sw { width: 52px; height: 52px; border-radius: 26px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25), 0 4px 14px rgba(0,0,0,.2);
            transition: scale .45s var(--spring), box-shadow .2s; }
      .sw:active { scale: .88; transition-duration: .1s; }
      .sw.sel { box-shadow: inset 0 0 0 3px rgba(255,255,255,.95), 0 4px 14px rgba(0,0,0,.25); }
      .pw { margin-top:auto; height: 56px; border-radius: 28px; display:flex; align-items:center; justify-content:center; gap: 10px; font-size: 17px; font-weight: 700;
            background: rgba(255,255,255,.16); transition: background .3s, color .3s, scale .45s var(--spring); }
      .pw:active { scale: .95; transition-duration: .1s; }
      .pw.on { background: #fff; color: #1d1d1f; }
      button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      @media (prefers-reduced-motion: reduce) { .panel, .scrim, .fill { transition: none !important; } }
    </style>
    <div class="scrim"></div>
    <div class="panel glass">
      <div class="hdr"><div class="hic"><ha-icon></ha-icon></div><div><div class="nm"></div><div class="st"></div></div>
        <button class="x" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="slider"><div class="fill"></div><div class="pct"></div><ha-icon class="bic"></ha-icon></div>
      <div class="side">
        <div class="tempwrap"><div class="lbl">White</div><div class="row temps"></div></div>
        <div class="colwrap"><div class="lbl">Colour</div><div class="row cols"></div></div>
        <button class="pw"><ha-icon icon="mdi:power"></ha-icon><span></span></button>
      </div>
    </div>`;
    const $ = (s) => this.root.querySelector(s);
    $(".scrim").addEventListener("click", () => this.close());
    $(".x").addEventListener("click", () => this.close());
    addEventListener("keydown", (e) => e.key === "Escape" && this.close());
    $(".pw").addEventListener("click", () => { haptic(); this.call("toggle"); });
    const sl = $(".slider");
    let last = 0;
    const at = (e) => { const r = sl.getBoundingClientRect(); return Math.max(0, Math.min(100, Math.round(((r.bottom - e.clientY) / r.height) * 100))); };
    sl.addEventListener("pointerdown", (e) => { this.dragging = true; sl.setPointerCapture(e.pointerId); sl.classList.add("drag"); this.showPct(at(e)); });
    sl.addEventListener("pointermove", (e) => {
      if (!this.dragging) return; const p = at(e); this.showPct(p);
      if (Date.now() - last > 280) { last = Date.now(); this.setBri(p); }
    });
    const end = (e) => { if (!this.dragging) return; this.dragging = false; sl.classList.remove("drag"); const p = at(e); this.showPct(p); this.setBri(p); };
    sl.addEventListener("pointerup", end); sl.addEventListener("pointercancel", end);
  },
  call(svc, data = {}) { this.hass.callService("light", svc === "toggle" ? "toggle" : "turn_on", { entity_id: this.entity, ...data }); },
  setBri(p) { if (p <= 0) this.hass.callService("light", "turn_off", { entity_id: this.entity }); else this.call("on", { brightness_pct: Math.max(1, p) }); },
  showPct(p) { const $ = (s) => this.root.querySelector(s); $(".fill").style.height = `${p}%`; $(".pct").textContent = p ? `${p}%` : "Off"; },
  open(entity, hass, name, icon, fromRect) {
    this.ensure(); this.entity = entity; this.hass = hass; this.name = name; this.icon = icon;
    const st = hass.states[entity], a = st.attributes, $ = (s) => this.root.querySelector(s);
    const kmin = a.min_color_temp_kelvin, kmax = a.max_color_temp_kelvin;
    $(".tempwrap").style.display = kmin ? "" : "none";
    if (kmin) {
      const ks = [0, .25, .5, .75, 1].map((f) => Math.round((kmin + (kmax - kmin) * f) / 100) * 100);
      $(".temps").innerHTML = ks.map((k) => `<button class="sw" data-k="${k}" style="background:${kelvinRgb(k)}" aria-label="${k}K"></button>`).join("");
      $(".temps").querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => { haptic(); this.call("on", { color_temp_kelvin: +b.dataset.k }); }));
    }
    const colour = (a.supported_color_modes || []).some((m) => ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(m));
    $(".colwrap").style.display = colour ? "" : "none";
    if (colour) {
      const C = [[255, 69, 58], [255, 159, 10], [255, 214, 10], [48, 209, 88], [100, 210, 255], [10, 132, 255], [94, 92, 230], [255, 55, 95]];
      $(".cols").innerHTML = C.map((c) => `<button class="sw" data-c="${c}" style="background:rgb(${c})"></button>`).join("");
      $(".cols").querySelectorAll("[data-c]").forEach((b) => b.addEventListener("click", () => { haptic(); this.call("on", { rgb_color: b.dataset.c.split(",").map(Number) }); }));
    }
    // zoom out of the tile: start at the tile's centre, spring to screen centre
    const p = $(".panel");
    p.style.transition = "none";
    p.style.translate = fromRect && !REDUCED ? `${fromRect.left + fromRect.width / 2 - innerWidth / 2}px ${fromRect.top + fromRect.height / 2 - innerHeight / 2}px` : "0 0";
    p.getBoundingClientRect();
    p.style.transition = "";
    this.sync();
    requestAnimationFrame(() => { this.el.classList.add("open"); p.style.translate = "0 0"; });
  },
  sync() {
    if (!this.entity || !this.hass || !this.root) return;
    const st = this.hass.states[this.entity]; if (!st) return;
    const a = st.attributes, on = st.state === "on", $ = (s) => this.root.querySelector(s);
    const bri = on ? Math.round(((a.brightness ?? 255) / 255) * 100) : 0;
    $(".nm").textContent = this.name || a.friendly_name;
    $(".st").textContent = on ? `On · ${bri}%` : "Off";
    $(".hic ha-icon").setAttribute("icon", this.icon || "mdi:lightbulb"); $(".bic").setAttribute("icon", this.icon || "mdi:lightbulb");
    $(".hic").style.background = on ? lightColor(st) : "rgba(255,255,255,.16)";
    $(".hic").style.color = on ? "#1d1d1f" : "#fff";
    $(".pw").classList.toggle("on", on); $(".pw span").textContent = on ? "On" : "Off";
    if (!this.dragging) this.showPct(bri);
    const k = a.color_temp_kelvin, rgb = a.rgb_color?.join(",");
    this.root.querySelectorAll("[data-k]").forEach((b) => b.classList.toggle("sel", on && a.color_mode === "color_temp" && Math.abs(+b.dataset.k - k) < 260));
    this.root.querySelectorAll("[data-c]").forEach((b) => b.classList.toggle("sel", on && a.color_mode !== "color_temp" && b.dataset.c === rgb));
  },
  close() { this.el?.classList.remove("open"); this.entity = null; },
};

/* ---------- accessory tiles ---------- */
class PanelTilesCard extends PanelBase {
  _build() {
    const T = this._config.tiles || [], cols = this._config.columns || 4;
    this._root.innerHTML = `<style>${HOST}${GLASS}
      .grid { height:100%; display:grid; grid-template-columns: repeat(${cols}, 1fr); grid-auto-rows: 1fr; gap: 14px; }
      .tile { box-sizing:border-box; padding: 14px 15px; display:flex; flex-direction:column; justify-content:space-between; text-align:left; user-select:none;
              --glass-border: rgba(255,255,255,.2); transition: scale .5s var(--spring), background-color .4s var(--ease-out-quint), color .4s var(--ease-out-quint);
              animation: tin .8s var(--spring) both; animation-delay: calc(var(--panel-delay,0ms) + var(--i) * 45ms); }
      @keyframes tin { from { opacity:0; scale:.86; translate: 0 14px; } to { opacity:1; scale:1; translate: 0 0; } }
      .tile.down { scale: .94; transition-duration: .14s; }
      .tile.on { background: rgba(255,255,255,.9); color: #1d1d1f; --glass-hi: rgba(255,255,255,1); }
      .tile.on .st { color: rgba(29,29,31,.62); }
      .ic { width: 46px; height: 46px; border-radius: 23px; display:flex; align-items:center; justify-content:center; background: rgba(255,255,255,.16);
            transition: background .4s, color .4s, box-shadow .4s; }
      .ic ha-icon { --mdc-icon-size: 26px; }
      .tile.on .ic { color: #1d1d1f; box-shadow: 0 0 22px var(--glow, transparent); }
      .nm { font-size: 16px; font-weight: 700; letter-spacing: -.2px; line-height: 1.2; }
      .st { font-size: 14px; font-weight: 600; color: rgba(255,255,255,.7); margin-top: 2px; transition: color .4s; }
      .st b { display:inline-block; font-weight: 600; }
      .st b.bump { animation: bump .45s var(--spring); }
      @keyframes bump { from { opacity:.2; translate: 0 6px; } to { opacity:1; translate: 0 0; } }
      .chev { position:absolute; top: 14px; right: 14px; opacity:.5; --mdc-icon-size: 18px; }
      @media (prefers-reduced-motion: reduce) { .tile { animation:none; } }
    </style><div class="grid">${T.map((t, i) => `
      <div class="tile glass" data-i="${i}" style="--i:${i}" role="button" tabindex="0">
        <div class="ic"><ha-icon icon="${esc(t.icon || "mdi:help")}"></ha-icon></div>
        ${t.entity?.startsWith("light.") ? '<ha-icon class="chev" icon="mdi:chevron-right"></ha-icon>' : ""}
        <div><div class="nm">${esc(t.name || "")}</div><div class="st"><b></b></div></div>
      </div>`).join("")}</div>`;
    this._root.querySelectorAll(".tile").forEach((el) => this._bind(el, T[+el.dataset.i]));
  }
  _bind(el, t) {
    let timer = null, long = false, sx = 0, sy = 0;
    const isLight = t.entity?.startsWith("light.");
    el.addEventListener("pointerdown", (e) => {
      long = false; sx = e.clientX; sy = e.clientY; el.classList.add("down");
      if (isLight) timer = setTimeout(() => { long = true; el.classList.remove("down"); haptic(); Sheet.open(t.entity, this._hass, t.name, t.icon, el.getBoundingClientRect()); }, 420);
    });
    const cancel = () => { clearTimeout(timer); el.classList.remove("down"); };
    el.addEventListener("pointermove", (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 12) cancel(); });
    el.addEventListener("pointercancel", cancel); el.addEventListener("pointerleave", cancel);
    el.addEventListener("pointerup", () => { const wasDown = el.classList.contains("down"); cancel(); if (!long && wasDown) this._tap(el, t); });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  _tap(el, t) {
    haptic();
    if (t.navigation_path) { history.pushState(null, "", t.navigation_path); dispatchEvent(new CustomEvent("location-changed")); return; }
    if (!t.entity) return;
    const d = t.entity.split(".")[0];
    if (d === "light" || d === "switch" || d === "fan") {
      el.classList.toggle("on"); // optimistic; reconciled on next state update
      this._hass.callService("homeassistant", "toggle", { entity_id: t.entity });
    } else if (d === "script" || d === "scene") {
      el.classList.add("on"); setTimeout(() => el.classList.remove("on"), 900);
      this._hass.callService(d, "turn_on", { entity_id: t.entity });
    }
  }
  _update() {
    if (!this._built) return;
    const T = this._config.tiles || [];
    this._root.querySelectorAll(".tile").forEach((el) => {
      const t = T[+el.dataset.i], st = t.entity && this._hass.states[t.entity];
      const b = el.querySelector(".st b");
      let txt = t.subtitle || "";
      if (st && t.entity.startsWith("light.")) {
        const on = st.state === "on";
        el.classList.toggle("on", on);
        el.style.setProperty("--glow", on ? lightColor(st) : "transparent");
        el.querySelector(".ic").style.background = on ? lightColor(st) : "";
        txt = on ? `${Math.round(((st.attributes.brightness ?? 255) / 255) * 100)}%` : st.state === "unavailable" ? "No response" : "Off";
      } else if (t.entity === "sun.sun" && st) {
        const up = st.state === "above_horizon", at = new Date(st.attributes[up ? "next_setting" : "next_rising"]);
        el.querySelector(".nm").textContent = up ? "Sunset" : "Sunrise";
        el.querySelector(".ic ha-icon").setAttribute("icon", up ? "mdi:weather-sunset-down" : "mdi:weather-sunset-up");
        txt = at.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
      }
      if (b.textContent !== txt) { b.textContent = txt; if (this._seen) { b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); } }
    });
    this._seen = true;
    if (Sheet.entity) { Sheet.hass = this._hass; Sheet.sync(); }
  }
}

/* ---------- now playing ---------- */
class PanelMediaCard extends PanelBase {
  _onConnect() { clearInterval(this._t); this._t = setInterval(() => this._progress(), 1000); }
  _onDisconnect() { clearInterval(this._t); }
  _svc(s, d = {}) { haptic(); this._hass.callService("media_player", s, { entity_id: this._config.entity, ...d }); }
  _build() {
    this._root.innerHTML = `<style>${HOST}${GLASS}
      .glass { height:100%; box-sizing:border-box; padding: 20px 22px 16px; display:flex; flex-direction:column; }
      .bg { position:absolute; inset:-60px; z-index:-2; background-size:cover; background-position:center; filter: blur(50px) saturate(170%);
            opacity:0; transition: opacity 1.2s var(--ease-out-quint); }
      .bg.show { opacity:.55; }
      .top { display:flex; gap: 20px; }
      .art { width: 188px; height: 188px; flex-shrink:0; border-radius: 18px; position:relative; overflow:hidden; background: rgba(255,255,255,.14);
             box-shadow: 0 18px 40px rgba(0,0,0,.3); transition: scale .7s var(--spring); }
      .art.paused { scale: .9; }
      .art div { position:absolute; inset:0; background-size:cover; background-position:center; opacity:0; transition: opacity .8s var(--ease-out-quint); }
      .art div.on { opacity:1; }
      .art ha-icon { position:absolute; inset:0; margin:auto; width:64px; height:64px; --mdc-icon-size: 64px; opacity:.45; }
      .meta { flex:1; min-width:0; display:flex; flex-direction:column; }
      .head { font-size: 13px; font-weight: 700; letter-spacing:.7px; text-transform:uppercase; display:flex; align-items:center; gap:6px; }
      .head ha-icon { --mdc-icon-size: 16px; color: #1ed760; }
      .t { font-size: 24px; font-weight: 700; letter-spacing:-.4px; line-height:1.15; margin-top: 14px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
      .ar { font-size: 17px; font-weight: 600; margin-top: 4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .swap { animation: swap .7s var(--spring); }
      @keyframes swap { from { opacity:0; translate: 0 10px; } to { opacity:1; translate:0 0; } }
      .prog { margin-top:auto; }
      .track { height: 6px; border-radius: 3px; background: rgba(255,255,255,.2); overflow:hidden; }
      .pf { height:100%; width:0; background:#fff; border-radius:3px; transition: width 1s linear; }
      .times { display:flex; justify-content:space-between; font-size: 12px; font-weight: 700; margin-top: 6px; }
      .ctl { display:flex; align-items:center; justify-content:space-between; margin: 14px 6px 8px; }
      .ib { width: 54px; height: 54px; border-radius: 27px; display:flex; align-items:center; justify-content:center; }
      .ib:active { background: rgba(255,255,255,.14); }
      .ib ha-icon { --mdc-icon-size: 36px; }
      .ib.sm ha-icon { --mdc-icon-size: 24px; opacity:.7; }
      .ib.sm.on ha-icon { opacity:1; color:#1ed760; }
      .play { width: 70px; height: 70px; border-radius: 35px; background:#fff; color:#1d1d1f; box-shadow: 0 8px 24px rgba(0,0,0,.25); }
      .play ha-icon { --mdc-icon-size: 40px; }
      .vol { display:flex; align-items:center; gap: 12px; }
      .vol ha-icon { --mdc-icon-size: 20px; opacity:.75; }
      input[type=range] { -webkit-appearance:none; appearance:none; flex:1; height: 32px; background:transparent; margin:0; }
      input[type=range]::-webkit-slider-runnable-track { height: 8px; border-radius: 4px; background: linear-gradient(90deg, #fff var(--v), rgba(255,255,255,.2) var(--v)); }
      input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width: 26px; height: 26px; border-radius: 13px; background:#fff; margin-top:-9px; box-shadow: 0 2px 10px rgba(0,0,0,.35); }
      .devs { display:flex; gap: 8px; overflow-x:auto; scrollbar-width:none; margin-top: 12px; }
      .devs::-webkit-scrollbar { display:none; }
      .chip { display:flex; align-items:center; gap: 7px; padding: 0 16px; height: 42px; border-radius: 21px; white-space:nowrap; font-size: 14px; font-weight: 700;
              background: rgba(255,255,255,.14); transition: background .35s, color .35s, scale .45s var(--spring); }
      .chip:active { scale:.94; transition-duration:.1s; }
      .chip ha-icon { --mdc-icon-size: 18px; }
      .chip.on { background:#fff; color:#1d1d1f; }
    </style>
    <div class="glass"><div class="bg"></div>
      <div class="top">
        <div class="art paused"><ha-icon icon="mdi:music-note"></ha-icon><div class="a1"></div><div class="a2"></div></div>
        <div class="meta"><div class="head muted"><ha-icon icon="mdi:spotify"></ha-icon><span class="hl"></span></div>
          <div class="t"></div><div class="ar muted"></div>
          <div class="prog"><div class="track"><div class="pf"></div></div><div class="times muted"><span class="cur"></span><span class="dur"></span></div></div></div>
      </div>
      <div class="ctl">
        <button class="ib sm press" data-a="shuffle"><ha-icon icon="mdi:shuffle-variant"></ha-icon></button>
        <button class="ib press" data-a="prev"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
        <button class="ib play press" data-a="play"><ha-icon icon="mdi:play"></ha-icon></button>
        <button class="ib press" data-a="next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
        <button class="ib sm press" data-a="repeat"><ha-icon icon="mdi:repeat"></ha-icon></button>
      </div>
      <div class="vol"><ha-icon icon="mdi:volume-low"></ha-icon><input type="range" min="0" max="100" step="1"><ha-icon icon="mdi:volume-high"></ha-icon></div>
      <div class="devs"></div>
    </div>`;
    const $ = (s) => this._root.querySelector(s);
    this._root.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => {
      const a = this._st?.attributes || {};
      ({ play: () => this._svc("media_play_pause"), prev: () => this._svc("media_previous_track"), next: () => this._svc("media_next_track"),
         shuffle: () => this._svc("shuffle_set", { shuffle: !a.shuffle }),
         repeat: () => this._svc("repeat_set", { repeat: a.repeat === "off" ? "all" : a.repeat === "all" ? "one" : "off" }) })[b.dataset.a]();
    }));
    const r = $("input[type=range]");
    r.addEventListener("pointerdown", () => (this._vdrag = true));
    r.addEventListener("input", () => r.style.setProperty("--v", `${r.value}%`));
    r.addEventListener("change", () => { this._vdrag = false; this._svc("volume_set", { volume_level: r.value / 100 }); });
    $(".devs").addEventListener("click", (e) => { const c = e.target.closest("[data-src]"); if (c) this._svc("select_source", { source: c.dataset.src }); });
  }
  _pos(a) {
    if (a.media_position == null) return null;
    let p = a.media_position;
    if (this._st?.state === "playing" && a.media_position_updated_at) p += (Date.now() - new Date(a.media_position_updated_at)) / 1000;
    return Math.min(p, a.media_duration || p);
  }
  _fmt(s) { if (s == null) return "–:––"; s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
  _progress() {
    if (!this._built || !this._st) return;
    const a = this._st.attributes, p = this._pos(a), d = a.media_duration, $ = (s) => this._root.querySelector(s);
    $(".pf").style.width = d && p != null ? `${(100 * p) / d}%` : "0";
    $(".cur").textContent = this._fmt(p); $(".dur").textContent = this._fmt(d);
  }
  _update() {
    if (!this._built) return;
    const st = (this._st = this._hass.states[this._config.entity]), a = st?.attributes || {}, $ = (s) => this._root.querySelector(s);
    const playing = st?.state === "playing", active = st && !["off", "idle", "unavailable", "standby"].includes(st.state);
    $(".hl").textContent = playing ? "Now Playing" : active ? "Paused" : "Spotify";
    $(".play ha-icon").setAttribute("icon", playing ? "mdi:pause" : "mdi:play");
    $(".art").classList.toggle("paused", !playing);
    const art = active ? a.entity_picture : null;
    if (art !== this._art) {
      this._art = art;
      const nxt = this._flip ? $(".a1") : $(".a2"), prv = this._flip ? $(".a2") : $(".a1");
      this._flip = !this._flip;
      if (art) { const img = new Image(); img.onload = () => { nxt.style.backgroundImage = `url('${art}')`; nxt.classList.add("on"); prv.classList.remove("on"); $(".bg").style.backgroundImage = `url('${art}')`; $(".bg").classList.add("show"); }; img.src = art; }
      else { nxt.classList.remove("on"); prv.classList.remove("on"); $(".bg").classList.remove("show"); }
    }
    const title = active ? a.media_title : "Not playing", artist = active ? a.media_artist : "Choose a device below, then press play";
    if ($(".t").textContent !== (title || "")) { $(".t").textContent = title || ""; $(".ar").textContent = artist || ""; if (this._seen) for (const el of [$(".t"), $(".ar")]) { el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap"); } }
    $("[data-a=shuffle]").classList.toggle("on", !!a.shuffle);
    $("[data-a=repeat]").classList.toggle("on", !!a.repeat && a.repeat !== "off");
    $("[data-a=repeat] ha-icon").setAttribute("icon", a.repeat === "one" ? "mdi:repeat-once" : "mdi:repeat");
    if (!this._vdrag) { const v = Math.round((a.volume_level ?? 0) * 100), r = $("input[type=range]"); r.value = v; r.style.setProperty("--v", `${v}%`); }
    const srcs = a.source_list || [], sig = JSON.stringify([srcs, a.source]);
    if (sig !== this._srcSig) {
      this._srcSig = sig;
      const ic = (n) => /macbook|mac|laptop|pc|computer/i.test(n) ? "mdi:laptop" : /tab|ipad|panel|sm-x/i.test(n) ? "mdi:tablet" : /phone|iphone|pixel/i.test(n) ? "mdi:cellphone" : /tv|cast/i.test(n) ? "mdi:television" : "mdi:speaker";
      $(".devs").innerHTML = srcs.length ? srcs.map((s) => `<button class="chip ${s === a.source ? "on" : ""}" data-src="${esc(s)}"><ha-icon icon="${ic(s)}"></ha-icon>${esc(s)}</button>`).join("")
        : '<span class="muted" style="font-size:14px;font-weight:600">No Spotify devices online</span>';
    }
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
    if (!this.el) {
      this.el = document.createElement("panel-ambient-host");
      document.body.appendChild(this.el);
      this.root = this.el.attachShadow({ mode: "open" });
      this.root.innerHTML = `<style>
        :host { position:fixed; inset:0; z-index: 10; pointer-events:none; opacity:0; transition: opacity 1.4s var(--ease-out-quint);
                font-family: var(--panel-font, Inter, system-ui, sans-serif); color:#fff; -webkit-font-smoothing: antialiased; font-feature-settings: "tnum" 1; }
        :host(.on) { opacity:1; pointer-events:auto; }
        :host(.leaving) { opacity:0; transition: opacity .45s var(--ease-out-quint); }
        .flow { position:absolute; inset:0; background:#05060a; overflow:hidden; }
        .b { position:absolute; width: 90vmax; height: 90vmax; border-radius: 50%; opacity:.85; mix-blend-mode: screen; will-change: transform;
             background: radial-gradient(circle at 50% 50%, var(--c) 0%, transparent 62%); }
        .b1 { left:-25vmax; top:-30vmax; animation: m1 46s ease-in-out infinite alternate; }
        .b2 { right:-30vmax; top:-20vmax; animation: m2 58s ease-in-out infinite alternate; }
        .b3 { left:-10vmax; bottom:-45vmax; animation: m3 52s ease-in-out infinite alternate; }
        .b4 { right:-20vmax; bottom:-35vmax; animation: m4 64s ease-in-out infinite alternate; }
        @keyframes m1 { to { transform: translate(28vmax, 18vmax) scale(1.25); } }
        @keyframes m2 { to { transform: translate(-30vmax, 22vmax) scale(.85); } }
        @keyframes m3 { to { transform: translate(24vmax, -26vmax) scale(1.15); } }
        @keyframes m4 { to { transform: translate(-26vmax, -18vmax) scale(1.3); } }
        .vign { position:absolute; inset:0; background: radial-gradient(transparent 55%, rgba(0,0,0,.35)); }
        .face { position:absolute; left: 7vw; bottom: 9vh; transition: transform 1.6s var(--spring), opacity 1.2s; animation: fdrift 300s ease-in-out infinite alternate; }
        :host(:not(.on)) .face { transform: scale(1.06); }
        :host(.leaving) .face { transform: scale(1.12); }
        @keyframes fdrift { 0%{translate:0 0} 50%{translate:2vw -3vh} 100%{translate:-1vw -1vh} }
        .time { font-size: 300px; font-weight: 150; font-variation-settings: "opsz" 32; letter-spacing: -16px; line-height: .82; margin-left: -12px; }
        .date { font-size: 30px; font-weight: 600; letter-spacing: -.4px; margin-top: 14px; opacity:.92; }
        .wx { display:flex; align-items:center; gap: 12px; font-size: 26px; font-weight: 500; margin-top: 10px; opacity:.85; }
        .wx ha-icon { --mdc-icon-size: 34px; }
        .np { position:absolute; right: 6vw; bottom: 10vh; display:flex; align-items:center; gap: 16px; max-width: 34vw; opacity:.92; transition: opacity .8s; }
        .np img { width: 76px; height: 76px; border-radius: 12px; box-shadow: 0 12px 30px rgba(0,0,0,.35); object-fit:cover; }
        .np .t { font-size: 20px; font-weight: 700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .np .a { font-size: 16px; font-weight: 500; opacity:.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        :host(.dim) .face, :host(.dim) .np { opacity:.42; }
        :host(.dim) .b { opacity:.45; }
        @media (prefers-reduced-motion: reduce) { .b, .face { animation:none; } }
      </style>
      <div class="flow"><div class="b b1"></div><div class="b b2"></div><div class="b b3"></div><div class="b b4"></div><div class="vign"></div></div>
      <div class="face"><div class="time"></div><div class="date"></div><div class="wx"><ha-icon></ha-icon><span></span></div></div>
      <div class="np"><img alt=""><div style="min-width:0"><div class="t"></div><div class="a"></div></div></div>`;
      this.el.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); this.hide(); }, true);
      const reset = () => this.kick();
      for (const ev of ["pointerdown", "keydown", "wheel"]) addEventListener(ev, reset, { capture: true, passive: true });
      setInterval(() => this.shown && this.paint(), 5000);
    }
    this.kick();
  },
  detach() { this.users = Math.max(0, this.users - 1); if (!this.users) { clearTimeout(this.timer); this.hide(true); } },
  kick() { clearTimeout(this.timer); if (!this.users || !this.cfg) return; this.timer = setTimeout(() => this.show(), (this.cfg.idle_seconds ?? 120) * 1000); },
  period() { const H = new Date().getHours(); return H >= 22 || H < 5 ? "night" : H < 10 ? "morning" : H < 17 ? "day" : "evening"; },
  show() {
    if (this.shown || Sheet.entity) { this.kick(); return; }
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
    this.el.classList.toggle("dim", H >= (this.cfg.dim_from ?? 23) || H < (this.cfg.dim_until ?? 6));
    $(".time").textContent = `${this.cfg.hour24 ? String(H).padStart(2, "0") : H % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
    $(".date").textContent = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const ws = this.hass?.states[this.cfg.weather];
    if (ws) { const [ic] = wxIcon(ws.state, this.hass.states["sun.sun"]?.state === "below_horizon"); $(".wx ha-icon").setAttribute("icon", ic); $(".wx span").textContent = `${r0(ws.attributes.temperature)}° ${COND[ws.state] || ""}`; }
    const mp = this.hass?.states[this.cfg.media], playing = mp?.state === "playing";
    $(".np").style.opacity = playing ? "" : "0";
    if (playing) { $(".np img").src = mp.attributes.entity_picture || ""; $(".np .t").textContent = mp.attributes.media_title || ""; $(".np .a").textContent = mp.attributes.media_artist || ""; }
  },
};

class PanelAmbientCard extends HTMLElement {
  setConfig(c) { this._config = c; }
  set hass(hs) { this._hass = hs; if (this._on) { if (!this._attached) { this._attached = true; Ambient.attach(this._config, hs); } Ambient.hass = hs; Ambient.cfg = this._config; } }
  connectedCallback() { this.style.display = "none"; this._on = true; if (this._hass && !this._attached) { this._attached = true; Ambient.attach(this._config, this._hass); } }
  disconnectedCallback() { this._on = false; if (this._attached) { this._attached = false; Ambient.detach(); } }
  getCardSize() { return 0; }
}

for (const [n, c] of [["panel-hero-card", PanelHeroCard], ["panel-forecast-card", PanelForecastCard], ["panel-tiles-card", PanelTilesCard],
  ["panel-media-card", PanelMediaCard], ["panel-ambient-card", PanelAmbientCard]]) customElements.get(n) || customElements.define(n, c);
window.__panel = { Sheet, Ambient, version: PANEL_VERSION };
window.customCards = window.customCards || [];
window.customCards.push(
  { type: "panel-hero-card", name: "Panel: clock & weather" }, { type: "panel-forecast-card", name: "Panel: forecast" },
  { type: "panel-tiles-card", name: "Panel: accessory tiles" }, { type: "panel-media-card", name: "Panel: now playing" },
  { type: "panel-ambient-card", name: "Panel: ambient Flow face" });
console.info(`%c PANEL %c ${PANEL_VERSION} `, "background:#0a84ff;color:#fff;border-radius:4px 0 0 4px;padding:2px 6px", "background:#1d1d1f;color:#fff;border-radius:0 4px 4px 0;padding:2px 6px");
