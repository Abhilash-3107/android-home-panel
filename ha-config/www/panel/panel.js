/*
 * Home panel frontend module (loaded via frontend.extra_module_url).
 *  - registers the Inter variable font (served locally from /local/panel/)
 *  - custom:panel-hero-card      big clock + date + current weather
 *  - custom:panel-forecast-card  hourly strip + daily rows with iOS-style range bars
 *  - custom:panel-media-card     Spotify now playing: artwork, progress, controls, volume, device picker
 */
const PANEL_VERSION = "1.0.3";

(() => {
  if (document.getElementById("panel-inter-font")) return;
  const st = document.createElement("style");
  st.id = "panel-inter-font";
  st.textContent = `@font-face{font-family:"Inter";src:url("/local/panel/InterVariable.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap;}`;
  document.head.appendChild(st);
})();

/* ---------- shared helpers ---------- */
const WX = {
  "clear-night": ["mdi:weather-night", "#a5b4fc"],
  cloudy: ["mdi:weather-cloudy", "#a1a1aa"],
  exceptional: ["mdi:alert-circle-outline", "#f87171"],
  fog: ["mdi:weather-fog", "#a1a1aa"],
  hail: ["mdi:weather-hail", "#7dd3fc"],
  lightning: ["mdi:weather-lightning", "#facc15"],
  "lightning-rainy": ["mdi:weather-lightning-rainy", "#facc15"],
  partlycloudy: ["mdi:weather-partly-cloudy", "#fbbf24"],
  pouring: ["mdi:weather-pouring", "#38bdf8"],
  rainy: ["mdi:weather-rainy", "#38bdf8"],
  snowy: ["mdi:weather-snowy", "#e0f2fe"],
  "snowy-rainy": ["mdi:weather-snowy-rainy", "#bae6fd"],
  sunny: ["mdi:weather-sunny", "#fbbf24"],
  windy: ["mdi:weather-windy", "#a1a1aa"],
  "windy-variant": ["mdi:weather-windy-variant", "#a1a1aa"],
};
const COND_TEXT = {
  "clear-night": "Clear", cloudy: "Cloudy", exceptional: "Alert", fog: "Fog", hail: "Hail",
  lightning: "Thunderstorms", "lightning-rainy": "Thunderstorms", partlycloudy: "Partly Cloudy",
  pouring: "Heavy Rain", rainy: "Rain", snowy: "Snow", "snowy-rainy": "Sleet", sunny: "Sunny",
  windy: "Windy", "windy-variant": "Windy",
};
const wxIcon = (cond, night) => {
  if (night && cond === "partlycloudy") return ["mdi:weather-night-partly-cloudy", "#c7d2fe"];
  if (night && cond === "sunny") return WX["clear-night"];
  return WX[cond] || ["mdi:weather-cloudy", "#a1a1aa"];
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const r0 = (n) => (n == null || isNaN(n) ? "–" : Math.round(n));

/* forecast subscriptions shared between cards: key -> {unsub, data, listeners:Set} */
const FC = new Map();
function subscribeForecast(hass, entity, type, cb) {
  const key = `${entity}|${type}`;
  let e = FC.get(key);
  if (!e) {
    e = { data: null, listeners: new Set(), unsub: null };
    FC.set(key, e);
    e.unsub = hass.connection.subscribeMessage(
      (m) => { e.data = m.forecast || []; e.listeners.forEach((l) => l(e.data)); },
      { type: "weather/subscribe_forecast", forecast_type: type, entity_id: entity }
    ).catch((err) => console.warn("panel: forecast subscribe failed", type, err));
  }
  e.listeners.add(cb);
  if (e.data) cb(e.data);
  return () => e.listeners.delete(cb);
}

const BASE_CSS = `
  :host { display:block; height:100%; }
  ha-card { height:100%; box-sizing:border-box; overflow:hidden; font-family: var(--panel-font, Inter, system-ui, sans-serif);
            color: var(--primary-text-color); font-feature-settings: "tnum" 1, "cv11" 1; }
  .muted { color: var(--secondary-text-color); }
`;

class PanelBase extends HTMLElement {
  setConfig(config) { this._config = { ...config }; if (this._root) this._render(); }
  getCardSize() { return 4; }
  getGridOptions() { return { columns: 12, rows: 4 }; }
  connectedCallback() { if (!this._root) { this._root = this.attachShadow({ mode: "open" }); } this._render(); }
  set hass(h) { const first = !this._hass; this._hass = h; if (first) this._onFirstHass?.(); this._render(); }
}

/* ---------- hero: clock + weather now ---------- */
class PanelHeroCard extends PanelBase {
  static getStubConfig() { return { weather: "weather.home", location: "Mumbai" }; }
  connectedCallback() {
    super.connectedCallback();
    this._tick = setInterval(() => { const m = new Date().getMinutes(); if (m !== this._lastMin) this._render(); }, 1000);
  }
  disconnectedCallback() { clearInterval(this._tick); this._unsubDaily?.(); this._unsubDaily = null; }
  _onFirstHass() {
    const w = this._config?.weather;
    if (w) this._unsubDaily = subscribeForecast(this._hass, w, "daily", (d) => { this._daily = d; this._render(); });
  }
  _render() {
    if (!this._root || !this._config) return;
    const now = new Date(); this._lastMin = now.getMinutes();
    const h24 = this._config.hour24 === true;
    const hh = h24 ? String(now.getHours()).padStart(2, "0") : String(now.getHours() % 12 || 12);
    const time = `${hh}:${String(now.getMinutes()).padStart(2, "0")}`;
    const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const greet = now.getHours() < 5 ? "Good night" : now.getHours() < 12 ? "Good morning" : now.getHours() < 17 ? "Good afternoon" : "Good evening";
    const ws = this._hass?.states[this._config.weather];
    const night = this._hass?.states["sun.sun"]?.state === "below_horizon";
    let wx = "";
    if (ws) {
      const [icon, col] = wxIcon(ws.state, night);
      const t = ws.attributes.temperature, u = ws.attributes.temperature_unit || "°";
      const today = this._daily?.[0];
      const hl = today ? `H:${r0(today.temperature)}°&nbsp; L:${r0(today.templow)}°` : "";
      wx = `
        <div class="wx">
          <div class="wxtop"><ha-icon icon="${icon}" style="color:${col}"></ha-icon><span class="temp">${r0(t)}°</span></div>
          <div class="cond">${esc(COND_TEXT[ws.state] || ws.state)}</div>
          <div class="muted small">${hl}</div>
          <div class="muted small loc"><ha-icon icon="mdi:map-marker-outline"></ha-icon>${esc(this._config.location || ws.attributes.friendly_name)}</div>
        </div>`;
    }
    this._root.innerHTML = `
      <style>${BASE_CSS}
        ha-card { display:flex; align-items:center; justify-content:space-between; padding: 22px 40px 26px 44px; }
        .greet { font-size: 19px; font-weight: 500; letter-spacing: -0.2px; }
        .time { font-size: 148px; font-weight: 250; letter-spacing: -7px; line-height: 0.95; margin: 2px 0 6px -6px; }
        .date { font-size: 24px; font-weight: 500; letter-spacing: -0.3px; }
        .wx { text-align:right; display:flex; flex-direction:column; align-items:flex-end; gap: 6px; }
        .wxtop { display:flex; align-items:center; gap: 14px; }
        .wxtop ha-icon { --mdc-icon-size: 64px; }
        .temp { font-size: 76px; font-weight: 300; letter-spacing: -3px; line-height: 1; }
        .cond { font-size: 22px; font-weight: 600; letter-spacing: -0.2px; }
        .small { font-size: 17px; font-weight: 500; }
        .loc { display:flex; align-items:center; gap: 4px; margin-top: 4px; }
        .loc ha-icon { --mdc-icon-size: 18px; }
      </style>
      <ha-card>
        <div><div class="greet muted">${greet}</div><div class="time">${time}</div><div class="date">${date}</div></div>
        ${wx}
      </ha-card>`;
  }
}

/* ---------- forecast: hourly strip + daily range bars ---------- */
class PanelForecastCard extends PanelBase {
  static getStubConfig() { return { weather: "weather.home", hours: 7, days: 5 }; }
  disconnectedCallback() { this._u1?.(); this._u2?.(); this._u1 = this._u2 = null; this._subbed = false; }
  _onFirstHass() { this._sub(); }
  connectedCallback() { super.connectedCallback(); if (this._hass && !this._subbed) this._sub(); }
  _sub() {
    const w = this._config?.weather; if (!w || !this._hass) return; this._subbed = true;
    this._u1 = subscribeForecast(this._hass, w, "hourly", (d) => { this._hourly = d; this._render(); });
    this._u2 = subscribeForecast(this._hass, w, "daily", (d) => { this._daily = d; this._render(); });
  }
  _render() {
    if (!this._root || !this._config) return;
    const H = (this._hourly || []).filter((f) => new Date(f.datetime) > Date.now() - 3600e3).slice(0, this._config.hours || 7);
    const D = (this._daily || []).slice(0, this._config.days || 5);
    const sun = this._hass?.states["sun.sun"];
    const rise = sun ? new Date(sun.attributes.next_rising) : null, set = sun ? new Date(sun.attributes.next_setting) : null;
    const isNight = (dt) => {
      if (!rise || !set) return false;
      const h = dt.getHours() + dt.getMinutes() / 60;
      const rh = rise.getHours() + rise.getMinutes() / 60, sh = set.getHours() + set.getMinutes() / 60;
      return h < rh || h >= sh;
    };
    const hours = H.map((f, i) => {
      const dt = new Date(f.datetime);
      const [icon, col] = wxIcon(f.condition, isNight(dt));
      const lbl = i === 0 ? "Now" : dt.toLocaleTimeString("en-GB", { hour: "numeric", hour12: !this._config.hour24 }).replace(" ", "").toLowerCase();
      const pp = f.precipitation_probability;
      return `<div class="h"><div class="muted hl">${lbl}</div><ha-icon icon="${icon}" style="color:${col}"></ha-icon>
              <div class="pp">${pp >= 20 ? pp + "%" : "&nbsp;"}</div><div class="ht">${r0(f.temperature)}°</div></div>`;
    }).join("");
    const lo = Math.min(...D.map((d) => d.templow ?? d.temperature)), hi = Math.max(...D.map((d) => d.temperature));
    const span = Math.max(1, hi - lo);
    const days = D.map((d, i) => {
      const dt = new Date(d.datetime);
      const name = i === 0 ? "Today" : dt.toLocaleDateString("en-GB", { weekday: "short" });
      const [icon, col] = wxIcon(d.condition === "clear-night" ? "sunny" : d.condition, false);
      const l = d.templow ?? d.temperature, h = d.temperature;
      const left = ((l - lo) / span) * 100, width = Math.max(6, ((h - l) / span) * 100);
      return `<div class="d"><div class="dn">${name}</div><ha-icon icon="${icon}" style="color:${col}"></ha-icon>
              <div class="dl muted">${r0(l)}°</div>
              <div class="bar"><div class="fill" style="left:${left}%;width:${width}%"></div></div>
              <div class="dh">${r0(h)}°</div></div>`;
    }).join("");
    this._root.innerHTML = `
      <style>${BASE_CSS}
        ha-card { padding: 18px 22px 14px; display:flex; flex-direction:column; }
        .title { font-size: 13px; font-weight: 600; letter-spacing: .6px; text-transform: uppercase; margin-bottom: 10px; display:flex; align-items:center; gap:6px; }
        .title ha-icon { --mdc-icon-size: 16px; }
        .hours { display:flex; justify-content:space-between; padding-bottom: 12px; border-bottom: 1px solid var(--divider-color); }
        .h { display:flex; flex-direction:column; align-items:center; gap: 3px; min-width: 40px; }
        .hl { font-size: 14px; font-weight: 600; }
        .h ha-icon { --mdc-icon-size: 28px; margin-top: 4px; }
        .pp { font-size: 11px; font-weight: 700; color: #38bdf8; height: 13px; }
        .ht { font-size: 19px; font-weight: 600; }
        .days { flex:1; display:flex; flex-direction:column; justify-content:space-around; padding-top: 6px; }
        .d { display:grid; grid-template-columns: 62px 30px 38px 1fr 38px; align-items:center; gap: 8px; }
        .dn { font-size: 17px; font-weight: 600; }
        .d ha-icon { --mdc-icon-size: 24px; }
        .dl, .dh { font-size: 17px; font-weight: 600; text-align:right; }
        .dh { text-align:left; }
        .bar { position:relative; height: 6px; border-radius: 3px; background: var(--panel-track, rgba(127,127,127,.22)); }
        .fill { position:absolute; top:0; bottom:0; border-radius: 3px; background: linear-gradient(90deg, #5ac8fa, #ffd60a 55%, #ff9f0a); }
      </style>
      <ha-card>
        <div class="title muted"><ha-icon icon="mdi:clock-outline"></ha-icon>Forecast</div>
        <div class="hours">${hours || '<div class="muted">Loading…</div>'}</div>
        <div class="days">${days}</div>
      </ha-card>`;
  }
}

/* ---------- now playing ---------- */
class PanelMediaCard extends PanelBase {
  static getStubConfig() { return { entity: "media_player.spotify" }; }
  connectedCallback() { super.connectedCallback(); this._t = setInterval(() => this._progress(), 1000); }
  disconnectedCallback() { clearInterval(this._t); }
  _svc(service, data = {}) { this._hass.callService("media_player", service, { entity_id: this._config.entity, ...data }); }
  _pos(a) {
    if (a.media_position == null) return null;
    let p = a.media_position;
    if (this._st?.state === "playing" && a.media_position_updated_at) p += (Date.now() - new Date(a.media_position_updated_at)) / 1000;
    return Math.min(p, a.media_duration || p);
  }
  _fmt(s) { if (s == null) return "–:––"; s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
  _progress() {
    if (!this._root || !this._st) return;
    const a = this._st.attributes, p = this._pos(a), d = a.media_duration;
    const f = this._root.querySelector(".pfill"), c = this._root.querySelector(".pcur");
    if (f && d) f.style.width = `${(100 * p) / d}%`;
    if (c) c.textContent = this._fmt(p);
  }
  _render() {
    if (!this._root || !this._config || !this._hass) return;
    const st = (this._st = this._hass.states[this._config.entity]);
    // only rebuild DOM when something meaningful changed (keeps sliders/selects stable while dragging)
    const a = st?.attributes || {};
    const sig = JSON.stringify([st?.state, a.media_title, a.media_artist, a.entity_picture, a.volume_level, a.source, a.source_list, a.shuffle, a.repeat, a.is_volume_muted]);
    if (sig === this._sig) return; this._sig = sig;
    const playing = st?.state === "playing", active = st && !["off", "idle", "unavailable", "standby"].includes(st.state);
    const art = active && a.entity_picture ? a.entity_picture : null;
    const vol = Math.round((a.volume_level ?? 0) * 100);
    const srcs = a.source_list || [];
    const devIcon = (n) => /macbook|mac|laptop|pc|computer/i.test(n) ? "mdi:laptop" : /tab|ipad|panel|sm-x/i.test(n) ? "mdi:tablet" : /phone|iphone|pixel|galaxy s/i.test(n) ? "mdi:cellphone" : /tv|cast|chromecast/i.test(n) ? "mdi:television" : "mdi:speaker";
    const chips = srcs.map((s) => `<button class="chip ${s === a.source ? "on" : ""}" data-src="${esc(s)}"><ha-icon icon="${devIcon(s)}"></ha-icon><span>${esc(s)}</span></button>`).join("");
    this._root.innerHTML = `
      <style>${BASE_CSS}
        ha-card { position:relative; padding: 22px 22px 18px; display:flex; flex-direction:column; }
        .bg { position:absolute; inset:-40px; background-size:cover; background-position:center; filter: blur(60px) saturate(160%); opacity: .55; z-index:0; transform: scale(1.2); transition: background-image .6s; }
        .content { position:relative; z-index:1; display:flex; flex-direction:column; height:100%; }
        .head { font-size: 13px; font-weight: 600; letter-spacing:.6px; text-transform:uppercase; display:flex; align-items:center; gap:6px; margin-bottom: 14px; }
        .head ha-icon { --mdc-icon-size: 16px; color: #1db954; }
        .art { height: 262px; aspect-ratio: 1; flex-shrink: 0; border-radius: 16px; background: var(--panel-track, rgba(127,127,127,.18)) center/cover no-repeat; box-shadow: 0 18px 40px rgba(0,0,0,.28); align-self:center; display:flex; align-items:center; justify-content:center; }
        .art ha-icon { --mdc-icon-size: 72px; opacity:.35; }
        .meta { margin-top: 16px; min-height: 52px; }
        .t { font-size: 21px; font-weight: 700; letter-spacing:-.3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .ar { font-size: 16px; font-weight: 500; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top: 2px; }
        .prog { margin-top: 10px; }
        .ptrack { height: 5px; border-radius: 3px; background: var(--panel-track, rgba(127,127,127,.25)); overflow:hidden; }
        .pfill { height:100%; width:0; background: var(--primary-text-color); border-radius: 3px; transition: width 1s linear; }
        .ptimes { display:flex; justify-content:space-between; font-size: 12px; font-weight: 600; margin-top: 5px; }
        .ctl { display:flex; align-items:center; justify-content:space-between; margin: 8px 4px 6px; }
        button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        .ib { width: 52px; height: 52px; border-radius: 26px; display:flex; align-items:center; justify-content:center; transition: background .2s, transform .1s; }
        .ib:active { transform: scale(.92); background: var(--panel-track, rgba(127,127,127,.2)); }
        .ib ha-icon { --mdc-icon-size: 34px; }
        .ib.small ha-icon { --mdc-icon-size: 24px; }
        .ib.on { color: var(--primary-color); }
        .play { width: 68px; height: 68px; border-radius: 34px; background: var(--primary-text-color); color: var(--card-background-color, #fff); }
        .play ha-icon { --mdc-icon-size: 40px; }
        .vol { display:flex; align-items:center; gap: 10px; margin: 2px 2px 12px; }
        .vol ha-icon { --mdc-icon-size: 20px; }
        input[type=range] { -webkit-appearance:none; appearance:none; flex:1; height: 28px; background: transparent; margin:0; }
        input[type=range]::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--primary-text-color) var(--v), var(--panel-track, rgba(127,127,127,.25)) var(--v)); }
        input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width: 24px; height: 24px; border-radius: 12px; background: #fff; margin-top: -9px; box-shadow: 0 2px 8px rgba(0,0,0,.3); }
        .devs { display:flex; gap: 8px; overflow-x:auto; scrollbar-width:none; margin-top:auto; padding-top: 4px; }
        .devs::-webkit-scrollbar { display:none; }
        .chip { display:flex; align-items:center; gap: 6px; padding: 0 14px; height: 40px; border-radius: 20px; white-space:nowrap; font-size: 14px; font-weight: 600; background: var(--panel-track, rgba(127,127,127,.18)); }
        .chip ha-icon { --mdc-icon-size: 18px; }
        .chip.on { background: #1db954; color: #fff; }
        .idle { font-size: 15px; }
      </style>
      <ha-card>
        ${art ? `<div class="bg" style="background-image:url('${art}')"></div>` : ""}
        <div class="content">
          <div class="head muted"><ha-icon icon="mdi:spotify"></ha-icon>${playing ? "Now Playing" : active ? "Paused" : "Spotify"}</div>
          <div class="art" style="${art ? `background-image:url('${art}')` : ""}">${art ? "" : '<ha-icon icon="mdi:music-note"></ha-icon>'}</div>
          <div class="meta">
            ${active ? `<div class="t">${esc(a.media_title)}</div><div class="ar muted">${esc(a.media_artist)}</div>`
                     : `<div class="t">Not playing</div><div class="ar muted idle">Pick a device below, then press play</div>`}
          </div>
          <div class="prog"><div class="ptrack"><div class="pfill"></div></div>
            <div class="ptimes muted"><span class="pcur">${this._fmt(this._pos(a))}</span><span>${this._fmt(a.media_duration)}</span></div></div>
          <div class="ctl">
            <button class="ib small ${a.shuffle ? "on" : ""}" data-a="shuffle"><ha-icon icon="mdi:shuffle-variant"></ha-icon></button>
            <button class="ib" data-a="prev"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
            <button class="ib play" data-a="play"><ha-icon icon="${playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
            <button class="ib" data-a="next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
            <button class="ib small ${a.repeat && a.repeat !== "off" ? "on" : ""}" data-a="repeat"><ha-icon icon="${a.repeat === "one" ? "mdi:repeat-once" : "mdi:repeat"}"></ha-icon></button>
          </div>
          <div class="vol muted"><ha-icon icon="mdi:volume-low"></ha-icon>
            <input type="range" min="0" max="100" step="1" value="${vol}" style="--v:${vol}%">
            <ha-icon icon="mdi:volume-high"></ha-icon></div>
          <div class="devs">${chips || '<span class="muted idle">No Spotify devices online</span>'}</div>
        </div>
      </ha-card>`;
    const $ = (s) => this._root.querySelector(s);
    this._root.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => {
      const act = b.dataset.a;
      if (act === "play") this._svc("media_play_pause");
      if (act === "prev") this._svc("media_previous_track");
      if (act === "next") this._svc("media_next_track");
      if (act === "shuffle") this._svc("shuffle_set", { shuffle: !a.shuffle });
      if (act === "repeat") this._svc("repeat_set", { repeat: a.repeat === "off" ? "all" : a.repeat === "all" ? "one" : "off" });
    }));
    this._root.querySelectorAll("[data-src]").forEach((b) => b.addEventListener("click", () => this._svc("select_source", { source: b.dataset.src })));
    const r = $("input[type=range]");
    r.addEventListener("input", () => r.style.setProperty("--v", `${r.value}%`));
    r.addEventListener("change", () => this._svc("volume_set", { volume_level: r.value / 100 }));
    this._progress();
  }
}

customElements.get("panel-hero-card") || customElements.define("panel-hero-card", PanelHeroCard);
customElements.get("panel-forecast-card") || customElements.define("panel-forecast-card", PanelForecastCard);
customElements.get("panel-media-card") || customElements.define("panel-media-card", PanelMediaCard);
window.customCards = window.customCards || [];
window.customCards.push(
  { type: "panel-hero-card", name: "Panel: clock & weather", description: "Large clock, date and current weather" },
  { type: "panel-forecast-card", name: "Panel: forecast", description: "Hourly strip and daily range bars" },
  { type: "panel-media-card", name: "Panel: now playing", description: "Artwork, controls, volume, device picker" }
);
console.info(`%c PANEL-CARDS %c ${PANEL_VERSION} `, "background:#0a84ff;color:#fff;border-radius:4px 0 0 4px;padding:2px 6px", "background:#1d1d1f;color:#fff;border-radius:0 4px 4px 0;padding:2px 6px");
