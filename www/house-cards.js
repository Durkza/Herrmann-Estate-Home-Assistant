/*
 * House cards for the Herrmann dashboard. No dependencies; dark-glass styling
 * that follows the visionOS theme's card background.
 *
 *   custom:house-header-card   greeting, date, big clock, who's home, live chips
 *   custom:house-weather-card  now + hourly strip + daily range bars
 *   custom:house-rooms-card    every room with a one-line summary and a light toggle
 *   custom:house-nav-card      floating bottom tab bar (hides while a pop-up is open)
 *   custom:house-door-card     doorbell snapshot tile; a ring pops the live camera on wall tablets
 *   custom:house-list-card     groceries / to-do tabs, check off, quick add
 *   custom:house-climate-card  thermostats with big - / + setpoints and mode chips
 *   custom:house-actions-card  compact scene and toggle pills
 *   custom:house-group-card    a card of device rows (Home Detail, Network, Basement)
 *   custom:house-vacuum-card   robot vacuum: status, clean all / dock, one room
 *   custom:house-media-card    Spotify now playing + TVs and speakers
 *   custom:house-countdown-card days until Christmas, birthdays and special days
 */

const HC = {
  ok: "#34D399",
  attention: "#FBBF24",
  alert: "#FF5D7A",
  light: "#FBBF24",
};

// expand nested groups to their leaf entities
function hcLeaves(hass, id, seen = new Set()) {
  if (seen.has(id)) return [];
  seen.add(id);
  const kids = hass.states[id]?.attributes?.entity_id;
  if (!Array.isArray(kids) || !kids.length) return [id];
  return kids.flatMap((k) => hcLeaves(hass, k, seen));
}

const hcNum = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

function hcNavigate(path) {
  if (!path) return;
  if (/^https?:\/\//.test(path)) {
    window.open(path, "_blank");
    return;
  }
  history.pushState(null, "", path);
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
}

// tabs: show_if (an input_boolean that must be on) and bar: false (header tabs only, not the phone bar)
function hcNavShown(it, hass, where) {
  if (it.show_if && hass?.states[it.show_if]?.state !== "on") return false;
  if (where === "bar" && (it.bar === false || it.bar === "more")) return false;
  if (where === "more" && it.bar !== "more") return false;
  return true;
}

function hcMoreInfo(el, entityId) {
  const ev = new Event("hass-more-info", { bubbles: true, composed: true });
  ev.detail = { entityId };
  el.dispatchEvent(ev);
}

const HC_BASE_CSS = `
  :host { display:block; }
  ha-card { border-radius: var(--ha-card-border-radius, 24px); color: var(--primary-text-color);
    font-variant-numeric: tabular-nums; overflow:hidden; container-type: inline-size; }
  button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; text-align:left; padding:0; }
  .muted { color: var(--secondary-text-color); }
  .soft { background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
`;

/* ------------------------------------------------------------------ header */
class HouseHeaderCard extends HTMLElement {
  setConfig(config) {
    this._config = {
      status: "sensor.house_status",
      people: [],
      chips: [],
      ...config,
    };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }

  connectedCallback() {
    this._tick = setInterval(() => this._renderClock(), 10000);
    this._onLoc = () => this._render();
    window.addEventListener("location-changed", this._onLoc);
    if (this._hass && !this._fcSubs) this._subscribeFc();
  }
  disconnectedCallback() {
    clearInterval(this._tick);
    window.removeEventListener("location-changed", this._onLoc);
    (this._fcSubs || []).forEach((p) => p.then((u) => u && u()).catch(() => {}));
    this._fcSubs = null;
  }
  _subscribeFc() {
    const e = this._config.weather;
    if (!e || !this._hass?.connection) return;
    this._fc = this._fc || {};
    this._fcSubs = ["hourly", "daily"].map((type) =>
      this._hass.connection
        .subscribeMessage((msg) => { this._fc[type] = msg.forecast || []; this._render(); },
          { type: "weather/subscribe_forecast", forecast_type: type, entity_id: e })
        .catch(() => null));
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first || !this._fcSubs) this._subscribeFc();
    const ids = this._ids();
    const key = ids.map((e) => hass.states[e]?.last_updated).join("|");
    if (key !== this._key) {
      this._key = key;
      this._render();
    }
  }

  getCardSize() {
    return 3;
  }
  getGridOptions() {
    return { columns: 12, min_columns: 12 };
  }

  _ids() {
    const c = this._config;
    const ids = [c.status, ...c.people.map((p) => p.entity), ...(c.nav || []).map((n) => n.badge).filter(Boolean)];
    for (const ch of c.chips) {
      ids.push(ch.entity);
      for (const m of (ch.name + " " + (ch.sub || "")).matchAll(/\{s:([a-z_]+\.[a-z0-9_]+)(?::([a-z_]+))?\}/g)) ids.push(m[1]);
      const st = this._hass?.states[ch.entity];
      if (st?.attributes?.entity_id) ids.push(...hcLeaves(this._hass, ch.entity));
    }
    return ids;
  }

  _fill(tpl, ch) {
    const h = this._hass;
    const st = h.states[ch.entity];
    const members = st?.attributes?.entity_id ? hcLeaves(h, ch.entity) : [];
    const on = members.filter((e) => h.states[e]?.state === "on");
    const names = on.map((e) => h.states[e]?.attributes?.friendly_name || e);
    return String(tpl || "")
      .replace(/\{state\}/g, st?.state ?? "")
      .replace(/\{count_on\}/g, String(on.length))
      .replace(/\{names_on\}/g, names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(", "))
      .replace(/\{attr:([a-z_]+)\}/g, (_, a) => st?.attributes?.[a] ?? "")
      .replace(/\{s:([a-z_]+\.[a-z0-9_]+)(?::([a-z_]+))?\}/g, (_, e, a) => {
        const s = h.states[e];
        if (!s) return "";
        const v = a ? s.attributes?.[a] : s.state;
        const n = hcNum(v);
        return n !== null && String(v).includes(".") ? n.toFixed(1) : v ?? "";
      });
  }

  _active(ch) {
    const st = this._hass.states[ch.entity];
    if (!st) return false;
    const s = st.state;
    if (["unknown", "unavailable"].includes(s)) return false;
    if (ch.active) return ch.active.includes(s);
    if (ch.inactive) return !ch.inactive.includes(s);
    if (ch.above !== undefined) return (hcNum(s) ?? 0) > ch.above;
    return s === "on";
  }

  _greeting() {
    const h = new Date().getHours();
    const g = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    const user = this._hass?.user?.name?.split(" ")[0];
    const known = this._config.people.some((p) => p.name === user);
    if (known) return `${g}, ${user}.`;
    return this._config.family_name ? `${g}, ${this._config.family_name}.` : `${g}.`;
  }

  _renderClock() {
    const el = this.shadowRoot?.querySelector(".clock");
    if (!el) return;
    el.textContent = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M/, "");
    const d = this.shadowRoot.querySelector(".date");
    if (d) d.textContent = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  }

  _render() {
    if (!this._hass) return;
    const c = this._config;
    const h = this._hass;
    const status = h.states[c.status];
    const level = status?.state || "ok";
    const msg = status?.attributes?.message || "All good at home";
    const lvlCol = level === "alert" ? HC.alert : level === "attention" ? HC.attention : HC.ok;

    const people = c.people
      .map((p) => {
        const st = h.states[p.entity];
        const home = st?.state === "home";
        const pic = st?.attributes?.entity_picture;
        return `<button class="person ${home ? "" : "away"}" data-more="${p.entity}" title="${p.name}">
          <span class="ring" style="--c:${p.color}">${pic ? `<img src="${pic}">` : `<b>${p.name[0]}</b>`}</span>
          <span class="pname">${p.name}<em>${home ? "Home" : st ? (st.state === "not_home" ? "Away" : st.state) : "—"}</em></span></button>`;
      })
      .join("");

    const chips = [];
    if (level !== "ok") {
      chips.push({ html: this._chip({ icon: level === "alert" ? "mdi:alert" : "mdi:alert-circle-outline", color: lvlCol }, level === "alert" ? "Needs attention" : "Heads up", msg), tap: `more:${c.status}`, strong: lvlCol });
    }
    c.chips.forEach((ch, i) => {
      if (!this._active(ch)) return;
      chips.push({ html: this._chip(ch, this._fill(ch.name, ch), this._fill(ch.sub, ch)), tap: `chip:${i}` });
    });
    if (!chips.length) chips.push({ html: this._chip({ icon: "mdi:check-circle-outline", color: HC.ok }, "All good", "Nothing needs you"), tap: "" });

    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}${this._css()}</style>
      <div class="wrap">
        <div class="top">
          <div class="hello">
            <div class="date"></div>
            <h1>${this._greeting()}</h1>
            <div class="msg"><span class="dot" style="background:${lvlCol}"></span>${level === "ok" ? msg : level === "alert" ? "Something needs you now" : "A few things need a look"}</div>
            ${this._tabs()}
          </div>
          <div class="right">
            <div class="timewx">${this._wx()}<div class="clock"></div></div>
            <div class="people">${people}</div>
          </div>
        </div>
        <div class="chiprow"><div class="chips">${chips
          .map((x, i) => `<button class="chip" data-i="${i}" ${x.strong ? `style="--strong:${x.strong}"` : ""}>${x.html}</button>`)
          .join("")}</div><div class="people people2">${people}</div>${c.key ? `<div class="key">${c.key_hint ? `<span class="khint">${c.key_hint}</span>` : ""}${c.key
            .map((k) => `<span class="kchip" style="--kc:${k.color}"><i></i>${k.name}</span>`).join("")}</div>` : ""}</div>
      </div>`;
    this._chipTaps = chips.map((x) => x.tap);
    this._renderClock();
    this._fitTabs();

    this.shadowRoot.querySelectorAll("[data-more]").forEach((b) => b.addEventListener("click", () => hcMoreInfo(this, b.dataset.more)));
    this.shadowRoot.querySelectorAll("[data-tab]").forEach((b) =>
      b.addEventListener("click", () => hcNavigate(this._navItems[+b.dataset.tab].navigate))
    );
    this.shadowRoot.querySelectorAll(".chip").forEach((b) =>
      b.addEventListener("click", () => {
        const t = this._chipTaps[+b.dataset.i];
        if (!t) return;
        if (t.startsWith("more:")) return hcMoreInfo(this, t.slice(5));
        const ch = c.chips[+t.slice(5)];
        const tap = ch.tap || "more-info";
        if (tap === "more-info") hcMoreInfo(this, ch.entity);
        else if (tap === "toggle") h.callService("homeassistant", "toggle", { entity_id: ch.toggle_entity || ch.entity });
        else hcNavigate(tap);
      })
    );
  }

  // more tabs than room: first tighten them, then show the label on the active tab only
  _fitTabs() {
    const run = () => {
      const nav = this.shadowRoot.querySelector(".tabs");
      const right = this.shadowRoot.querySelector(".right");
      if (!nav || !right || getComputedStyle(nav).display === "none") return;
      const top = this.shadowRoot.querySelector(".top");
      const wrap = this.shadowRoot.querySelector(".wrap");
      nav.classList.remove("tight", "icons");
      top.classList.remove("longtabs");
      wrap.classList.remove("longtabs");
      const fits = () => nav.getBoundingClientRect().right <= (top.classList.contains("longtabs")
        ? top.getBoundingClientRect().right : right.getBoundingClientRect().left - 18);
      if (fits()) return;
      nav.classList.add("tight");
      if (fits()) return;
      top.classList.add("longtabs");   // the tabs run on under the clock; who's-home moves down beside the chips
      wrap.classList.add("longtabs");
      if (fits()) return;
      nav.classList.add("icons");
    };
    requestAnimationFrame(run);
    if (!this._ro) {
      this._ro = new ResizeObserver(() => requestAnimationFrame(run));
      this._ro.observe(this);
    }
  }

  // tabs in the header on wide screens (wall iPads); phones keep the bottom bar
  _tabs() {
    const items = this._config.nav || [];
    if (!items.length) return "";
    const h = this._hass;
    const path = location.pathname;
    const all = items.filter((it) => hcNavShown(it, h, "tabs"));
    if (h?.user?.is_admin) all.push({ name: "Settings", icon: "mdi:cog-outline", navigate: "/config/dashboard" });
    this._navItems = all;
    return `<nav class="tabs">${all
      .map((it, i) => {
        const active = it.navigate && !it.navigate.includes("#") && path === it.navigate;
        const b = it.badge ? hcNum(h?.states[it.badge]?.state) : null;
        return `<button class="tab ${active ? "on" : ""}" data-tab="${i}"><ha-icon icon="${it.icon}"></ha-icon><span>${it.name}</span>${b ? `<i style="background:${it.badge_color || HC.light}">${b}</i>` : ""}</button>`;
      })
      .join("")}</nav>`;
  }

  _wx() {
    const e = this._config.weather;
    const st = e && this._hass.states[e];
    if (!st) return "";
    const [ic, col] = wxIcon(st.state);
    const t = hcNum(st.attributes.temperature);
    const day = this._fc?.daily?.[0];
    const hi = hcNum(day?.temperature), lo = hcNum(day?.templow);
    const hl = hi !== null ? ` · H ${Math.round(hi)}°${lo !== null ? ` L ${Math.round(lo)}°` : ""}` : "";
    return `<button class="wx" data-more="${e}"><ha-icon icon="${ic}" style="color:${col}"></ha-icon>
      <span><b>${t === null ? "—" : Math.round(t) + "°"}</b><em>${wxLabel(st.state)}${hl}</em>${this._precip()}</span></button>`;
  }

  // "Rain at 4 PM" / "Snow now" / "Dry today" from the next 12 hours
  _precip() {
    const hours = this._fc?.hourly;
    if (!hours?.length) return "";
    const wet = /rain|pour|snow|hail|lightning/;
    const now = Date.now();
    const next = hours.slice(0, 12).find((f) => (hcNum(f.precipitation_probability) ?? 0) >= 40 || wet.test(f.condition || ""));
    if (!next) return `<i class="pc dry">Dry for the next 12 hrs</i>`;
    const snow = /snow|hail/.test(next.condition || "");
    const when = new Date(next.datetime);
    const soon = when.getTime() - now < 45 * 60000;
    const label = `${snow ? "Snow" : "Rain"} ${soon ? "now" : "at " + when.toLocaleTimeString([], { hour: "numeric" })}`;
    const pct = hcNum(next.precipitation_probability);
    return `<i class="pc" style="color:${snow ? "#BAE6FD" : "#7DD3FC"}"><ha-icon icon="${snow ? "mdi:weather-snowy" : "mdi:umbrella"}"></ha-icon>${label}${pct ? ` · ${Math.round(pct)}%` : ""}</i>`;
  }

  _chip(ch, name, sub) {
    const col = ch.color || HC.light;
    return `<span class="cicon" style="background:${col}"><ha-icon icon="${ch.icon || "mdi:circle"}"></ha-icon></span>
      <span class="ctext"><b>${name}</b>${sub ? `<em>${sub}</em>` : ""}</span>`;
  }

  _css() {
    return `
      :host { container-type: inline-size; }
      .wrap { padding: 6px 4px 2px; }
      .top { display:flex; justify-content:space-between; align-items:flex-end; gap: 16px; }
      .date { font-size: 14px; color: var(--secondary-text-color); font-weight: 500; }
      h1 { margin: 2px 0 6px; font-size: 34px; line-height:1.1; font-weight: 700; letter-spacing: -.02em; }
      .msg { display:flex; align-items:center; gap:8px; font-size: 14px; color: var(--secondary-text-color); }
      .dot { width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 10px currentColor; }
      .right { display:flex; flex-direction:column; align-items:flex-end; gap: 10px; }
      .tabs { display:none; gap: 4px; margin-top: 12px; padding: 5px; border-radius: 99px; width: max-content;
        background: var(--ha-card-background, rgba(40,40,40,.5)); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
        border: 1px solid color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
      .tab { position:relative; display:flex; align-items:center; gap: 7px; padding: 8px 14px; border-radius: 99px; font-size: 14px; font-weight: 600;
        color: var(--secondary-text-color); white-space: nowrap; }
      .tab ha-icon { --mdc-icon-size: 19px; }
      .tab.on { background: color-mix(in srgb, var(--primary-text-color) 90%, transparent); color: #111; }
      .tab i { font-style:normal; font-size: 11px; font-weight: 700; color:#1f1300; min-width: 18px; height: 18px; border-radius: 99px;
        display:grid; place-items:center; padding: 0 5px; }
      .top.longtabs .people { display:none; } .top.longtabs .right { align-self: flex-start; flex: none; }
      .top.longtabs .hello { flex: 1 1 0; min-width: 0; } .top.longtabs .tabs { position: relative; z-index: 1; }
      .tabs.tight { gap: 2px; } .tabs.tight .tab { padding: 8px 11px; gap: 6px; font-size: 13.5px; }
      .tabs.icons .tab:not(.on) span { display:none; } .tabs.icons .tab:not(.on) { padding: 8px 12px; }
      @container (min-width: 900px) { .tabs { display:flex; } .msg { display:none; } }
      .timewx { display:flex; align-items:center; gap: 22px; }
      .wx { display:flex; align-items:center; gap: 8px; }
      .wx ha-icon { --mdc-icon-size: 40px; }
      .wx span { display:flex; flex-direction:column; line-height:1.1; }
      .wx .pc { font-style: normal; font-size: 12.5px; font-weight: 600; display:flex; align-items:center; gap: 4px; margin-top: 3px; white-space: nowrap; }
      .wx .pc ha-icon { --mdc-icon-size: 15px; } .wx .pc.dry { color: var(--secondary-text-color); font-weight: 500; }
      .wx b { font-size: 26px; font-weight: 600; } .wx em { font-style:normal; font-size: 12.5px; color: var(--secondary-text-color); }
      .clock { font-size: 64px; font-weight: 300; letter-spacing: -.03em; line-height: .9; }
      .people { display:flex; gap: 12px; }
      .person { display:flex; align-items:center; gap: 8px; }
      .person.away { opacity: .45; }
      .ring { width: 34px; height: 34px; border-radius: 50%; display:grid; place-items:center; overflow:hidden;
        box-shadow: 0 0 0 2.5px var(--c); background: color-mix(in srgb, var(--c) 25%, transparent); }
      .ring img { width:100%; height:100%; object-fit:cover; }
      .ring b { font-size: 14px; }
      .pname { display:flex; flex-direction:column; font-size: 13px; font-weight:600; line-height:1.15; }
      .pname em { font-style:normal; font-weight:500; font-size: 11.5px; color: var(--secondary-text-color); }
      .chips { display:flex; gap: 10px; margin-top: 16px; overflow-x:auto; padding: 2px 2px 6px; scrollbar-width: none; }
      .chiprow { display:flex; align-items:flex-end; gap: 14px; }
      .chiprow .chips { flex: 0 1 auto; min-width: 0; }
      .people2 { display:none; } .wrap.longtabs .people2 { display:flex; gap: 8px; margin-left: auto; align-self: center; flex: none; padding-top: 10px; }
      .people2 .pname { display:none; }
      /* the heads-up pill gets two lines when the message is long */
      .chip[style*="--strong"] .ctext { white-space: normal; }
      .chip[style*="--strong"] .ctext em { display:-webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; max-width: 300px; white-space: normal; }
      .key { margin-left:auto; display:flex; flex-wrap: wrap; justify-content:flex-end; align-items:center; gap: 6px; padding-bottom: 8px; }
      .kchip { display:flex; align-items:center; gap: 6px; padding: 6px 11px; border-radius: 99px; font-size: 13px; font-weight: 600;
        background: color-mix(in srgb, var(--kc) 24%, rgba(40,40,40,.35)); border: 1px solid color-mix(in srgb, var(--kc) 45%, transparent);
        backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
      .kchip i { width: 9px; height: 9px; border-radius: 50%; background: var(--kc); }
      .khint { font-size: 12px; color: var(--secondary-text-color); margin-right: 4px; width: 100%; text-align: right; }
      @container (max-width: 899px) { .chiprow { flex-direction: column; align-items: stretch; } .key { margin-left: 0; justify-content: flex-start; } .khint { text-align: left; } }
      .chips::-webkit-scrollbar { display:none; }
      .chip { flex: none; display:flex; align-items:center; gap: 10px; padding: 7px 16px 7px 7px; border-radius: 99px;
        background: var(--ha-card-background, rgba(40,40,40,.5)); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
        border: 1px solid color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
      .chip[style*="--strong"] { background: color-mix(in srgb, var(--strong) 24%, var(--ha-card-background, rgba(40,40,40,.5))); }
      .cicon { width: 34px; height: 34px; border-radius: 50%; display:grid; place-items:center; flex:none; }
      .cicon ha-icon { --mdc-icon-size: 19px; color: #111; }
      .ctext { display:flex; flex-direction:column; line-height:1.2; white-space:nowrap; }
      .ctext b { font-size: 13.5px; }
      .ctext em { font-style:normal; font-size: 12px; color: var(--secondary-text-color); max-width: 220px; overflow:hidden; text-overflow:ellipsis; }
      @container (max-width: 560px) {
        h1 { font-size: 26px; } .clock { font-size: 40px; } .pname { display:none; } .people { gap: 8px; }
        .ring { width: 28px; height: 28px; } .msg { font-size: 13px; }
        .wx em { display:none; } .wx ha-icon { --mdc-icon-size: 28px; } .wx b { font-size: 20px; } .timewx { gap: 12px; }
      }
    `;
  }
}

/* --------------------------------------------------------------- weather */
const WX_ICON = {
  "clear-night": ["mdi:weather-night", "#C4B5FD"],
  cloudy: ["mdi:weather-cloudy", "#94A3B8"],
  exceptional: ["mdi:alert-circle-outline", "#FBBF24"],
  fog: ["mdi:weather-fog", "#94A3B8"],
  hail: ["mdi:weather-hail", "#7DD3FC"],
  lightning: ["mdi:weather-lightning", "#FBBF24"],
  "lightning-rainy": ["mdi:weather-lightning-rainy", "#FBBF24"],
  partlycloudy: ["mdi:weather-partly-cloudy", "#FCD34D"],
  pouring: ["mdi:weather-pouring", "#60A5FA"],
  rainy: ["mdi:weather-rainy", "#60A5FA"],
  snowy: ["mdi:weather-snowy", "#E0F2FE"],
  "snowy-rainy": ["mdi:weather-snowy-rainy", "#BAE6FD"],
  sunny: ["mdi:weather-sunny", "#FBBF24"],
  windy: ["mdi:weather-windy", "#94A3B8"],
  "windy-variant": ["mdi:weather-windy-variant", "#94A3B8"],
};
const wxIcon = (c) => WX_ICON[c] || ["mdi:weather-cloudy", "#94A3B8"];
const wxLabel = (c) =>
  ({ partlycloudy: "Partly cloudy", "clear-night": "Clear", "lightning-rainy": "Storms", "snowy-rainy": "Wintry mix", "windy-variant": "Windy" }[c] ||
  (c ? c[0].toUpperCase() + c.slice(1) : "—"));

class HouseWeatherCard extends HTMLElement {
  setConfig(config) {
    this._config = { entity: "weather.forecast_home", name: "", hours: 8, days: 6, ...config };
    this._fc = { hourly: null, daily: null };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first || !this._subs) this._subscribe();
    const st = hass.states[this._config.entity];
    if (st?.last_updated !== this._key) {
      this._key = st?.last_updated;
      this._render();
    }
  }
  disconnectedCallback() {
    (this._subs || []).forEach((p) => p.then((u) => u && u()).catch(() => {}));
    this._subs = null;
  }
  connectedCallback() {
    if (this._hass && !this._subs) this._subscribe();
  }
  getCardSize() {
    return 4;
  }
  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  _subscribe() {
    if (!this._hass?.connection) return;
    this._subs = ["hourly", "daily"].map((type) =>
      this._hass.connection
        .subscribeMessage(
          (msg) => {
            this._fc[type] = msg.forecast || [];
            this._render();
          },
          { type: "weather/subscribe_forecast", forecast_type: type, entity_id: this._config.entity }
        )
        .catch(() => null)
    );
  }

  _render() {
    if (!this._hass) return;
    const c = this._config;
    const st = this._hass.states[c.entity];
    if (!st) {
      this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}</style><ha-card style="padding:18px">Weather unavailable</ha-card>`;
      return;
    }
    const a = st.attributes;
    const u = a.temperature_unit || "°";
    const [ic, icc] = wxIcon(st.state);
    const daily = (this._fc.daily || []).slice(0, c.days);
    const hourly = (this._fc.hourly || []).slice(0, c.hours);
    const today = daily[0];
    const lo = Math.min(...daily.map((d) => d.templow ?? d.temperature));
    const hi = Math.max(...daily.map((d) => d.temperature));
    const span = hi - lo || 1;
    const t = (v) => (v === undefined || v === null ? "—" : `${Math.round(v)}°`);

    const hours = hourly
      .map((x, i) => {
        const [hi2, hc2] = wxIcon(x.condition);
        const lbl = i === 0 ? "Now" : new Date(x.datetime).toLocaleTimeString("en-US", { hour: "numeric" }).replace(" ", "").toLowerCase();
        const p = x.precipitation_probability;
        return `<div class="hr"><span class="muted">${lbl}</span><ha-icon icon="${hi2}" style="color:${hc2}"></ha-icon>
          <span class="pp">${p >= 20 ? `${p}%` : ""}</span><b>${t(x.temperature)}</b></div>`;
      })
      .join("");

    const days = daily
      .map((d, i) => {
        const [di, dc] = wxIcon(d.condition);
        const l = d.templow ?? d.temperature;
        const left = ((l - lo) / span) * 100;
        const w = Math.max(((d.temperature - l) / span) * 100, 4);
        const name = i === 0 ? "Today" : new Date(d.datetime).toLocaleDateString("en-US", { weekday: "short" });
        const p = d.precipitation_probability;
        return `<div class="day"><span class="dn">${name}</span><ha-icon icon="${di}" style="color:${dc}"></ha-icon>
          <span class="pp">${p >= 20 ? `${p}%` : ""}</span><span class="lo">${t(l)}</span>
          <span class="rng"><span style="left:${left}%;width:${w}%"></span></span><span class="hi">${t(d.temperature)}</span></div>`;
      })
      .join("");

    if (c.layout === "strip") {
      const sdays = daily
        .map((d, i) => {
          const [di, dc] = wxIcon(d.condition);
          const name = i === 0 ? "Today" : new Date(d.datetime).toLocaleDateString("en-US", { weekday: "short" });
          const p = d.precipitation_probability;
          return `<div class="sd ${i === 0 ? "today" : ""}"><span>${name}</span><ha-icon icon="${di}" style="color:${dc}"></ha-icon>
            <b>${t(d.temperature)}</b><em>${t(d.templow)}</em><i>${p >= 20 ? `${p}%` : ""}</i></div>`;
        })
        .join("");
      this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}${this._css()}
          ha-card { padding: 12px 18px; }
          .strip { display:flex; align-items:center; gap: 18px; }
          .strip .cur { flex:none; gap: 10px; }
          .strip .big { --mdc-icon-size: 46px; }
          .strip .temp { font-size: 34px; }
          .strip .cond { font-size: 14px; }
          .strip .hours { flex: 1.2; margin-top:0; min-width: 0; }
          .sdays { flex: 2; display:grid; grid-template-columns: repeat(${Math.max(daily.length, 1)}, 1fr); gap: 4px; }
          .sd { display:flex; flex-direction:column; align-items:center; gap: 2px; font-size: 12px; padding: 4px 0; border-radius: 12px; }
          .sd.today { background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
          .sd span { color: var(--secondary-text-color); font-weight:600; }
          .sd ha-icon { --mdc-icon-size: 22px; }
          .sd b { font-size: 14px; } .sd em { font-style:normal; color: var(--secondary-text-color); }
          .sd i { font-style:normal; font-size: 10.5px; color:#60A5FA; min-height: 12px; font-weight:600; }
          .vr { width:1px; align-self: stretch; background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); }
          @container (max-width: 760px) { .strip .hours, .vr.h { display:none; } }
          @container (max-width: 520px) { .strip { flex-wrap: wrap; } .sdays { flex-basis: 100%; } }
        </style>
        <ha-card><div class="strip">
          <div class="cur"><ha-icon class="big" icon="${ic}" style="color:${icc}"></ha-icon>
            <div><div class="temp">${t(a.temperature)}</div><div class="cond">${wxLabel(st.state)}</div>
            <div class="muted hl">${today ? `H ${t(today.temperature)} · L ${t(today.templow)}` : ""}</div></div></div>
          ${hours ? `<div class="vr h"></div><div class="hours">${hours}</div>` : ""}
          <div class="vr"></div>
          <div class="sdays">${sdays || `<span class="muted">Loading forecast…</span>`}</div>
        </div></ha-card>`;
      this.shadowRoot.querySelector("ha-card").addEventListener("click", () => hcMoreInfo(this, c.entity));
      return;
    }

    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}${this._css()}</style>
      <ha-card>
        <div class="grid">
          <div class="now">
            <div class="cur">
              <ha-icon class="big" icon="${ic}" style="color:${icc}"></ha-icon>
              <div><div class="temp">${t(a.temperature)}</div>
                <div class="cond">${wxLabel(st.state)}</div>
                <div class="muted hl">${today ? `H ${t(today.temperature)} · L ${t(today.templow)}` : ""}${c.name ? ` · ${c.name}` : ""}</div></div>
            </div>
            <div class="facts">
              ${a.wind_speed !== undefined ? `<span><ha-icon icon="mdi:weather-windy"></ha-icon>${Math.round(a.wind_speed)} ${a.wind_speed_unit || ""}</span>` : ""}
              ${a.humidity !== undefined ? `<span><ha-icon icon="mdi:water-percent"></ha-icon>${Math.round(a.humidity)}%</span>` : ""}
              ${a.uv_index !== undefined ? `<span><ha-icon icon="mdi:sun-wireless-outline"></ha-icon>UV ${Math.round(a.uv_index)}</span>` : ""}
            </div>
            ${hours ? `<div class="hours">${hours}</div>` : ""}
          </div>
          <div class="days">${days || `<div class="muted">Loading forecast…</div>`}</div>
        </div>
      </ha-card>`;
    this.shadowRoot.querySelector("ha-card").addEventListener("click", () => hcMoreInfo(this, c.entity));
    void u;
  }

  _css() {
    return `
      ha-card { padding: 18px 20px; cursor:pointer; }
      .grid { display:grid; grid-template-columns: 1fr; gap: 16px; }
      @container (min-width: 620px) { .grid { grid-template-columns: 1.05fr 1fr; gap: 26px; } }
      .cur { display:flex; align-items:center; gap: 14px; }
      .big { --mdc-icon-size: 64px; filter: drop-shadow(0 6px 14px rgba(0,0,0,.25)); }
      .temp { font-size: 46px; font-weight: 300; line-height: 1; letter-spacing:-.03em; }
      .cond { font-size: 16px; font-weight: 600; margin-top: 2px; }
      .hl { font-size: 13px; }
      .facts { display:flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
      .facts span { display:flex; align-items:center; gap:5px; font-size: 12.5px; padding: 4px 10px; border-radius: 99px;
        background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .facts ha-icon { --mdc-icon-size: 15px; color: var(--secondary-text-color); }
      .hours { display:grid; grid-template-columns: repeat(8, 1fr); gap: 2px; margin-top: 14px; text-align:center; }
      .hr { display:flex; flex-direction:column; align-items:center; gap: 3px; font-size: 12px; }
      .hr ha-icon { --mdc-icon-size: 20px; }
      .hr b { font-size: 14px; font-weight:600; }
      .pp { font-size: 10.5px; color: #60A5FA; min-height: 12px; font-weight:600; }
      .days { display:flex; flex-direction:column; justify-content:center; gap: 7px; }
      .day { display:grid; grid-template-columns: 52px 24px 34px 34px 1fr 34px; align-items:center; gap: 6px; font-size: 14px; }
      .dn { font-weight: 600; }
      .day ha-icon { --mdc-icon-size: 20px; }
      .lo { color: var(--secondary-text-color); text-align:right; }
      .hi { font-weight: 600; }
      .rng { position:relative; height: 6px; border-radius: 99px; background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); }
      .rng span { position:absolute; top:0; bottom:0; border-radius: 99px; background: linear-gradient(90deg, #38BDF8, #FBBF24); }
    `;
  }
}

/* ----------------------------------------------------------------- rooms */
class HouseRoomsCard extends HTMLElement {
  setConfig(config) {
    this._config = { title: "Rooms", floors: [], ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  set hass(hass) {
    this._hass = hass;
    const ids = [];
    for (const f of this._config.floors)
      for (const r of f.rooms) {
        if (r.light) ids.push(r.light, ...hcLeaves(hass, r.light));
        for (const x of r.extras || []) ids.push(x.entity);
      }
    const key = ids.map((e) => hass.states[e]?.last_updated).join("|");
    if (key !== this._key) {
      this._key = key;
      this._render();
    }
  }
  getCardSize() {
    return 6;
  }
  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  _summary(r) {
    const h = this._hass;
    const bits = [];
    let lit = 0;
    if (r.light) {
      const g = h.states[r.light];
      const members = g?.attributes?.entity_id ? hcLeaves(h, r.light) : null;
      if (members?.length) lit = members.filter((e) => h.states[e]?.state === "on").length;
      else lit = g?.state === "on" ? 1 : 0;
      if (lit) bits.push(`${lit} light${lit > 1 ? "s" : ""} on`);
    }
    let active = 0;
    for (const x of r.extras || []) {
      const st = h.states[x.entity];
      if (!st || ["unknown", "unavailable"].includes(st.state)) continue;
      if (x.show === "state") {
        bits.push(`${x.label ? x.label + " " : ""}${st.state}${st.attributes.unit_of_measurement || ""}`);
        continue;
      }
      const on = x.active ? x.active.includes(st.state) : x.inactive ? !x.inactive.includes(st.state) : st.state === "on";
      if (on) {
        active++;
        bits.push(x.label || st.attributes.friendly_name);
      } else if (x.alert) {
        bits.push(`<span style="color:${HC.alert}">${x.alert}</span>`);
      }
    }
    return { lit, active, text: bits.length ? bits.join(" · ") : "All off" };
  }

  _render() {
    if (!this._hass) return;
    const c = this._config;
    let total = 0;
    const floors = c.floors
      .map((f) => {
        const rows = f.rooms
          .map((r, i) => {
            const s = this._summary(r);
            if (s.lit || s.active) total++;
            const col = r.color || HC.light;
            const lightOn = s.lit > 0;
            return `<div class="room ${s.lit || s.active ? "on" : ""}" data-nav="${r.navigate || ""}">
              <span class="ricon" style="--c:${col}"><ha-icon icon="${r.icon}"></ha-icon></span>
              <span class="rtext"><b>${r.name}</b><em>${s.text}</em></span>
              ${s.lit ? `<span class="badge">${s.lit}</span>` : ""}
              ${r.light ? `<button class="lt ${lightOn ? "lit" : ""}" data-light="${r.light}" title="Lights"><ha-icon icon="${lightOn ? "mdi:lightbulb-on" : "mdi:lightbulb-outline"}"></ha-icon></button>` : ""}
            </div>`;
          })
          .join("");
        return `<div class="floor"><div class="fname">${f.name}</div><div class="rows">${rows}</div></div>`;
      })
      .join("");
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}${this._css()}${c.compact ? this._compactCss() : ""}</style>
      <ha-card class="${c.compact ? "compact" : ""}"><div class="head"><span>${c.title}</span><em>${total} active</em></div><div class="body">${floors}</div></ha-card>`;
    this.shadowRoot.querySelectorAll("[data-light]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        this._hass.callService("light", "toggle", { entity_id: b.dataset.light });
      })
    );
    this.shadowRoot.querySelectorAll(".room[data-nav]").forEach((r) => r.addEventListener("click", () => hcNavigate(r.dataset.nav)));
  }

  _compactCss() {
    return `
      :host { height: 100%; }
      ha-card.compact { height: 100%; display:flex; flex-direction:column; padding: 14px 12px 8px; }
      .compact .body { flex:1; overflow-y:auto; scrollbar-width: none; }
      .compact .body::-webkit-scrollbar { display:none; }
      .compact .rows { grid-template-columns: 1fr !important; gap: 0; }
      .compact .room { padding: 5px 4px; gap: 10px; }
      .compact .ricon { width: 32px; height: 32px; border-radius: 10px; }
      .compact .ricon ha-icon { --mdc-icon-size: 18px; }
      .compact .rtext b { font-size: 13.5px; } .compact .rtext em { font-size: 11.5px; }
      .compact .lt { width: 30px; height: 30px; } .compact .badge { min-width: 20px; height: 20px; font-size: 11px; }
      .compact .fname { margin: 4px 4px 2px; }
    `;
  }

  _css() {
    return `
      ha-card { padding: 16px 16px 10px; }
      .head { display:flex; justify-content:space-between; align-items:baseline; margin: 0 4px 6px; }
      .head span { font-size: 19px; font-weight: 700; }
      .head em { font-style:normal; font-size: 12.5px; color: var(--secondary-text-color); }
      .floor { margin-top: 8px; }
      .fname { font-size: 11.5px; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; color: var(--secondary-text-color); margin: 6px 4px 4px; }
      .rows { display:grid; grid-template-columns: 1fr; gap: 2px 18px; }
      @container (min-width: 620px) { .rows { grid-template-columns: 1fr 1fr; } }
      .room { display:flex; align-items:center; gap: 12px; padding: 8px 6px; border-radius: 16px; cursor:pointer; }
      .room:hover { background: color-mix(in srgb, var(--primary-text-color) 5%, transparent); }
      .ricon { width: 38px; height: 38px; border-radius: 12px; display:grid; place-items:center; flex:none;
        background: color-mix(in srgb, var(--c) 18%, transparent); }
      .ricon ha-icon { --mdc-icon-size: 21px; color: var(--c); }
      .room:not(.on) .ricon { background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .room:not(.on) .ricon ha-icon { color: var(--secondary-text-color); }
      .rtext { flex:1; min-width:0; display:flex; flex-direction:column; line-height:1.25; }
      .rtext b { font-size: 14.5px; }
      .rtext em { font-style:normal; font-size: 12.5px; color: var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .badge { min-width: 22px; height: 22px; border-radius: 99px; display:grid; place-items:center; font-size: 12px; font-weight:700;
        background: ${HC.light}; color: #1f1300; padding: 0 6px; }
      .lt { width: 34px; height: 34px; border-radius: 50%; display:grid; place-items:center; flex:none;
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .lt ha-icon { --mdc-icon-size: 18px; color: var(--secondary-text-color); }
      .lt.lit { background: ${HC.light}; box-shadow: 0 4px 14px rgba(251,191,36,.35); }
      .lt.lit ha-icon { color: #1f1300; }
    `;
  }
}


/* ------------------------------------------------------------- front doorbell */
/* Shared by the door tile and the nav bar (which is on every view), so a ring pops the
   live camera on a wall iPad whatever tab it's showing. Only one overlay at a time. */
const HC_DOOR = { last: {}, overlay: null, timer: null };

function hcDoorWatch(hass, cfg) {
  if (!cfg?.ring || !cfg?.camera) return;
  const st = hass.states[cfg.ring]?.state;
  const prev = HC_DOOR.last[cfg.ring];
  HC_DOOR.last[cfg.ring] = st;
  if (prev === undefined || st === prev || !st || st === "unknown" || st === "unavailable") return;
  if (Date.now() - new Date(st).getTime() > 60000) return; // stale, e.g. after a reconnect
  const min = cfg.popup_min_width ?? 1000;
  if (cfg.popup === false || !window.matchMedia(`(min-width: ${min}px)`).matches) return;
  hcDoorOpen(hass, cfg, true);
}

/* ------------------------------------------------------------- night screen */
/* Wall iPads only (1000px+). After `start` (e.g. 22:00) and until `end` (06:00), once nobody has touched
   the screen for `idle_minutes`, a dim clock covers the dashboard; with photos in the HA media folder
   `photos` they fade by slowly behind it. A touch wakes it; a doorbell ring still pops on top.
   input_boolean.pause_night_screen (on) turns it off. Configured on the nav card: night: {...} */
const HC_NIGHT = { cfg: null, hass: null, last: Date.now(), el: null, photos: null, timer: null, pi: 0 };
function hcNightInit(hass, cfg) {
  HC_NIGHT.hass = hass;
  if (HC_NIGHT.cfg) { HC_NIGHT.cfg = cfg; return; }
  HC_NIGHT.cfg = cfg;
  const poke = () => { HC_NIGHT.last = Date.now(); if (HC_NIGHT.el) hcNightHide(); };
  ["pointerdown", "touchstart", "keydown", "wheel"].forEach((t) => window.addEventListener(t, poke, { capture: true, passive: true }));
  setInterval(hcNightTick, 15000);
}
function hcNightMins(t) { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + (m || 0); }
function hcNightNow() {
  const c = HC_NIGHT.cfg, h = HC_NIGHT.hass;
  if (!c || !h || window.innerWidth < (c.min_width || 1000)) return false;
  if (c.pause && h.states[c.pause]?.state === "on") return false;
  const d = new Date(), now = d.getHours() * 60 + d.getMinutes();
  const a = hcNightMins(c.start || "22:00"), b = hcNightMins(c.end || "06:00");
  return a <= b ? now >= a && now < b : now >= a || now < b;
}
function hcNightTick() {
  const c = HC_NIGHT.cfg;
  if (!c) return;
  const idle = (Date.now() - HC_NIGHT.last) / 60000 >= (c.idle_minutes ?? 2);
  const force = location.hash === "#night";   // for trying it out
  if ((hcNightNow() && idle) || force) { if (!HC_NIGHT.el && !document.getElementById("house-door-overlay")) hcNightShow(); }
  else if (HC_NIGHT.el && !hcNightNow()) hcNightHide();
  if (HC_NIGHT.el) hcNightPaint();
}
async function hcNightPhotos() {
  const c = HC_NIGHT.cfg, h = HC_NIGHT.hass;
  if (HC_NIGHT.photos || !c.photos) return HC_NIGHT.photos || [];
  HC_NIGHT.photos = [];
  try {
    const res = await h.callWS({ type: "media_source/browse_media", media_content_id: c.photos });
    const kids = (res.children || []).filter((x) => x.media_class === "image" || /^image\//.test(x.media_content_type || "")).slice(0, 200);
    for (let i = kids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [kids[i], kids[j]] = [kids[j], kids[i]]; }
    HC_NIGHT.photos = kids.map((x) => x.media_content_id);
  } catch (e) {}
  return HC_NIGHT.photos;
}
async function hcNightNextPhoto() {
  const el = HC_NIGHT.el, h = HC_NIGHT.hass;
  const list = await hcNightPhotos();
  if (!el || !list.length) return;
  try {
    const r = await h.callWS({ type: "media_source/resolve_media", media_content_id: list[HC_NIGHT.pi++ % list.length] });
    const root = el.shadowRoot;
    const img = document.createElement("img");
    img.src = r.url;
    img.onload = () => {
      root.querySelectorAll(".ph img").forEach((o) => { o.classList.add("out"); setTimeout(() => o.remove(), 2600); });
      root.querySelector(".ph").appendChild(img);
      requestAnimationFrame(() => img.classList.add("in"));
    };
  } catch (e) {}
}
function hcNightShow() {
  const c = HC_NIGHT.cfg;
  const host = document.createElement("div");
  host.id = "house-night-overlay";
  host.attachShadow({ mode: "open" }).innerHTML = `<style>
    :host { position: fixed; inset: 0; z-index: 9000; background: #000; color: #b8bcc4; font-family: var(--ha-font-family-body, Roboto, sans-serif);
      animation: nfade 1.2s ease; cursor: none; }
    @keyframes nfade { from { opacity: 0 } to { opacity: 1 } }
    .ph { position:absolute; inset: 0; overflow:hidden; }
    .ph img { position:absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 2.5s ease; transform: scale(1.04);
      animation: kb 40s ease-in-out infinite alternate; }
    .ph img.in { opacity: ${c.photo_opacity ?? 0.38}; } .ph img.out { opacity: 0; }
    @keyframes kb { to { transform: scale(1.12) translate(-1.5%, -1%); } }
    .shade { position:absolute; inset: 0; background: radial-gradient(ellipse at 30% 70%, rgba(0,0,0,.15), rgba(0,0,0,.65)); }
    .clock { position:absolute; left: 6vw; bottom: 9vh; transition: transform 2s ease; }
    .t { font-size: clamp(90px, 15vw, 210px); font-weight: 200; letter-spacing: -.04em; line-height: .9; color: #c9ccd2; }
    .d { font-size: 26px; margin-top: 14px; color: #8b9099; }
    .w { font-size: 22px; margin-top: 6px; color: #7c818a; }
    .hint { position:absolute; right: 4vw; bottom: 5vh; font-size: 14px; color: #4b4f56; }
  </style><div class="ph"></div><div class="shade"></div>
  <div class="clock"><div class="t"></div><div class="d"></div><div class="w"></div></div><div class="hint">Tap to wake</div>`;
  document.body.appendChild(host);
  HC_NIGHT.el = host;
  host.addEventListener("pointerdown", () => { HC_NIGHT.last = Date.now(); hcNightHide(); });
  hcNightPaint();
  hcNightNextPhoto();
  HC_NIGHT.timer = setInterval(hcNightNextPhoto, (c.photo_seconds || 20) * 1000);
}
function hcNightPaint() {
  const el = HC_NIGHT.el, h = HC_NIGHT.hass, c = HC_NIGHT.cfg;
  if (!el) return;
  const r = el.shadowRoot, d = new Date();
  r.querySelector(".t").textContent = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "");
  r.querySelector(".d").textContent = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const w = c.weather && h.states[c.weather];
  const t = hcNum(w?.attributes?.temperature);
  r.querySelector(".w").textContent = w ? `${t === null ? "" : Math.round(t) + "° · "}${wxLabel(w.state)}` : "";
  // drift a little every few minutes so nothing sits in one spot all night
  const k = Math.floor(Date.now() / 300000);
  r.querySelector(".clock").style.transform = `translate(${(k * 37) % 60}px, ${-((k * 23) % 50)}px)`;
}
function hcNightHide() {
  if (HC_NIGHT.el) HC_NIGHT.el.remove();
  HC_NIGHT.el = null;
  clearInterval(HC_NIGHT.timer);
  if (location.hash === "#night") history.replaceState(null, "", location.pathname + location.search);
}

function hcDoorOpen(hass, cfg, rang) {
  hcNightHide();
  hcDoorClose();
  const host = document.createElement("div");
  host.id = "house-door-overlay";
  const root = host.attachShadow({ mode: "open" });
  const name = cfg.name || "Front door";
  const at = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  root.innerHTML = `<style>
    :host { position: fixed; inset: 0; z-index: 9999; display:grid; place-items:center; font-family: var(--ha-font-family-body, Roboto, sans-serif);
      background: rgba(0,0,0,.55); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); animation: fade .25s ease; }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    .panel { width: min(92vw, 1100px); border-radius: 30px; padding: 18px; box-sizing: border-box; color: #fff;
      background: rgba(40,40,44,.55); border: 1px solid rgba(255,255,255,.14); box-shadow: 0 30px 80px rgba(0,0,0,.5); }
    .top { display:flex; align-items:center; gap: 14px; margin: 2px 4px 14px; }
    .bell { width: 46px; height: 46px; border-radius: 50%; display:grid; place-items:center; background: #FBBF24; flex:none; }
    .bell ha-icon { --mdc-icon-size: 26px; color: #1f1300; }
    .rang .bell { animation: ring 1s ease 3; }
    @keyframes ring { 0%,100% { transform: rotate(0); } 20% { transform: rotate(-14deg); } 40% { transform: rotate(12deg); } 60% { transform: rotate(-8deg); } 80% { transform: rotate(5deg); } }
    .t { flex:1; display:flex; flex-direction:column; line-height:1.2; }
    .t b { font-size: 24px; } .t em { font-style: normal; font-size: 14px; color: rgba(255,255,255,.7); }
    .x { width: 52px; height: 52px; border-radius: 50%; border: 0; display:grid; place-items:center; cursor:pointer;
      background: rgba(255,255,255,.14); color: #fff; }
    .x ha-icon { --mdc-icon-size: 28px; }
    .cam { aspect-ratio: 16 / 9; border-radius: 20px; overflow: hidden; background: #000; position: relative; }
    .cam > * { width: 100%; height: 100%; display:block; object-fit: cover; }
  </style>
  <div class="panel ${rang ? "rang" : ""}">
    <div class="top"><span class="bell"><ha-icon icon="${cfg.icon || "mdi:doorbell-video"}"></ha-icon></span>
      <span class="t"><b>${rang ? `Someone's at the ${name.toLowerCase()}` : name}</b><em>${rang ? `Rang at ${at}` : "Live view"}</em></span>
      <button class="x" title="Close"><ha-icon icon="mdi:close"></ha-icon></button></div>
    <div class="cam"></div>
  </div>`;
  const cam = root.querySelector(".cam");
  const stObj = hass.states[cfg.camera];
  // snapshot underneath so there's a picture while the live stream connects
  const still = document.createElement("img");
  const pic0 = stObj?.attributes?.entity_picture;
  if (pic0) still.src = pic0 + (pic0.includes("?") ? "&" : "?") + "t=" + Date.now();
  still.style.cssText = "position:absolute;inset:0";
  still.onerror = () => still.remove();
  cam.appendChild(still);
  if (customElements.get("ha-camera-stream") && stObj && cfg.live !== false) {
    const v = document.createElement("ha-camera-stream");
    v.style.cssText = "position:relative";
    v.hass = hass; v.stateObj = stObj; v.muted = true; v.controls = false; v.allowExoPlayer = true;
    cam.appendChild(v);
  } else {
    const img = still;
    const refresh = () => {
      const pic = hass.states[cfg.camera]?.attributes?.entity_picture;
      if (pic) img.src = pic + (pic.includes("?") ? "&" : "?") + "t=" + Date.now();
    };
    refresh();
    HC_DOOR.refresh = setInterval(refresh, 2000);
  }
  root.querySelector(".x").addEventListener("click", hcDoorClose);
  host.addEventListener("click", (e) => { if (e.composedPath()[0] === host) hcDoorClose(); });
  document.body.appendChild(host);
  HC_DOOR.overlay = host;
  HC_DOOR.timer = setTimeout(hcDoorClose, (cfg.popup_seconds ?? 90) * 1000);
}

function hcDoorClose() {
  clearTimeout(HC_DOOR.timer);
  clearInterval(HC_DOOR.refresh);
  HC_DOOR.overlay?.remove();
  HC_DOOR.overlay = null;
}

/* custom:house-door-card  camera, ring (event entity), name — snapshot tile, tap for live */
class HouseDoorCard extends HTMLElement {
  setConfig(config) {
    if (!config.camera) throw new Error("camera is required");
    this._config = { name: "Front door", ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._build();
  }
  connectedCallback() {
    this._tick = setInterval(() => this._snap(), this._config?.refresh_seconds ? this._config.refresh_seconds * 1000 : 10000);
  }
  disconnectedCallback() { clearInterval(this._tick); }
  set hass(hass) {
    this._hass = hass;
    hcDoorWatch(hass, this._config);
    const ring = hass.states[this._config.ring]?.state;
    const pic = hass.states[this._config.camera]?.attributes?.entity_picture;
    if (ring !== this._ring || pic !== this._pic) {
      this._ring = ring;
      this._pic = pic;
      this._snap();
      this._label();
    }
  }
  getCardSize() { return 3; }
  _build() {
    if (this._config.snapshot === false) return this._buildGlass();
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      :host { height: 100%; }
      ha-card { height: 100%; position: relative; cursor: pointer; min-height: 120px; background: #111; }
      img { position:absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
      .none { position:absolute; inset:0; display:grid; place-items:center; color: var(--secondary-text-color); }
      .none ha-icon { --mdc-icon-size: 40px; }
      .shade { position:absolute; inset: auto 0 0 0; padding: 28px 14px 12px; display:flex; align-items:flex-end; gap: 10px;
        background: linear-gradient(transparent, rgba(0,0,0,.72)); color: #fff; }
      .shade span { flex:1; display:flex; flex-direction:column; line-height: 1.2; min-width: 0; }
      .shade b { font-size: 15px; } .shade em { font-style: normal; font-size: 12px; opacity: .8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .shade .live { display:flex; flex-direction: row; align-items:center; gap: 5px; padding: 4px 10px; border-radius: 99px; font-size: 12px; font-weight: 700;
        background: rgba(255,255,255,.2); backdrop-filter: blur(8px); }
      .live ha-icon { --mdc-icon-size: 15px; }
    </style><ha-card><div class="none"><ha-icon icon="mdi:doorbell-video"></ha-icon></div><img alt="" hidden />
      <div class="shade"><span><b>${this._config.name}</b><em></em></span><span class="live" style="flex:none"><ha-icon icon="mdi:play"></ha-icon>Live</span></div></ha-card>`;
    const img = this.shadowRoot.querySelector("img");
    img.addEventListener("load", () => { img.hidden = false; });
    img.addEventListener("error", () => { img.hidden = true; });
    this.shadowRoot.querySelector("ha-card").addEventListener("click", () => this._hass && hcDoorOpen(this._hass, this._config, false));
  }
  // glass tile, no camera picture: bell, name, last ring, Live button
  _buildGlass() {
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      :host { height: 100%; }
      ha-card { height: 100%; box-sizing: border-box; padding: 14px 16px; cursor: pointer; display:flex; flex-direction:column; justify-content:center; gap: 12px; }
      .row { display:flex; align-items:center; gap: 12px; min-width: 0; }
      .bell { width: 48px; height: 48px; border-radius: 50%; display:grid; place-items:center; flex:none;
        background: color-mix(in srgb, #FBBF24 22%, transparent); }
      .bell ha-icon { --mdc-icon-size: 26px; color: #FBBF24; }
      .t { display:flex; flex-direction:column; line-height: 1.2; min-width: 0; }
      .t b { font-size: 17px; } .t em { font-style: normal; font-size: 13px; color: var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .live { display:flex; align-items:center; justify-content:center; gap: 6px; padding: 10px 14px; border-radius: 16px; font-size: 14px; font-weight: 700;
        background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); }
      .live ha-icon { --mdc-icon-size: 18px; }
      .live .dot { width: 8px; height: 8px; border-radius: 50%; background: #FF5D7A; box-shadow: 0 0 8px #FF5D7A; }
    </style><ha-card><div class="row"><span class="bell"><ha-icon icon="mdi:doorbell-video"></ha-icon></span>
      <span class="t"><b>${this._config.name}</b><em class="shade-em"></em></span></div>
      <div class="live"><span class="dot"></span>View live camera</div></ha-card>`;
    this.shadowRoot.querySelector("ha-card").addEventListener("click", () => this._hass && hcDoorOpen(this._hass, this._config, false));  this._label();
  }
  _snap() {
    if (this._config.snapshot === false) return;
    const pic = this._hass?.states[this._config.camera]?.attributes?.entity_picture;
    if (!pic) return;
    this.shadowRoot.querySelector("img").src = pic + (pic.includes("?") ? "&" : "?") + "t=" + Date.now();
  }
  _label() {
    const r = this._ring;
    let txt = "No rings yet today";
    if (r && !["unknown", "unavailable"].includes(r)) {
      const d = new Date(r);
      const today = d.toDateString() === new Date().toDateString();
      const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      txt = today ? `Last ring ${t}` : `Last ring ${d.toLocaleDateString([], { weekday: "short" })} ${t}`;
    }
    const el = this.shadowRoot.querySelector(".shade em, .shade-em");
    if (el) el.textContent = txt;
  }
}

/* custom:house-watch-card  rows: [{ name, icon, color, camera, ring?, status?, status_label?, toggle?, toggle_name?, details? }]
   Slim rows for the cameras that matter (front door, Sophie's monitor): status line + Live button. */
class HouseWatchCard extends HTMLElement {
  setConfig(config) {
    if (!config.rows?.length) throw new Error("rows is required");
    this._config = { ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  set hass(hass) {
    this._hass = hass;
    for (const r of this._config.rows) if (r.ring) hcDoorWatch(hass, r);
    const ids = this._config.rows.flatMap((r) => [r.ring, r.status, r.toggle, ...(r.details || [])]).filter(Boolean);
    const key = ids.map((e) => hass.states[e]?.state).join("|");
    if (key !== this._key) { this._key = key; this._render(); }
  }
  getCardSize() { return 3; }

  _sub(r) {
    const h = this._hass;
    const bits = [];
    if (r.ring) {
      const st = h.states[r.ring]?.state;
      if (st && !["unknown", "unavailable"].includes(st)) {
        const d = new Date(st);
        const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        bits.push(d.toDateString() === new Date().toDateString() ? `Last ring ${t}` : `Last ring ${d.toLocaleDateString([], { weekday: "short" })} ${t}`);
      } else bits.push("No rings yet today");
    }
    if (r.status) {
      const st = h.states[r.status];
      if (st && !["unknown", "unavailable"].includes(st.state))
        bits.push(`${r.status_label ? r.status_label + " " : ""}${st.state.charAt(0).toUpperCase() + st.state.slice(1)}`);
    }
    for (const d of r.details || []) {
      const st = h.states[d];
      if (st && !["unknown", "unavailable"].includes(st.state)) {
        const n = hcNum(st.state);
        bits.push(`${n !== null ? Math.round(n) : st.state}${st.attributes.unit_of_measurement || ""}`);
      }
    }
    return bits.join(" · ");
  }

  _render() {
    const h = this._hass;
    const rows = this._config.rows.map((r, i) => {
      const tg = r.toggle && h.states[r.toggle];
      const on = tg?.state === "on";
      return `<div class="row" style="--c:${r.color || "#FBBF24"}">
        <span class="ic"><ha-icon icon="${r.icon || "mdi:cctv"}"></ha-icon></span>
        <span class="t"><b>${r.name}</b><em>${this._sub(r)}</em></span>
        ${tg ? `<button class="pill tg ${on ? "on" : ""}" data-tg="${i}" title="${r.toggle_name || ""}"><ha-icon icon="${r.toggle_icon || "mdi:music-note"}"></ha-icon><span>${r.toggle_name || "On"}</span></button>` : ""}
        ${r.camera ? `<button class="pill live" data-cam="${i}"><span class="dot"></span>Live</button>` : ""}
      </div>`;
    }).join(`<div class="sep"></div>`);
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      :host { height: 100%; }
      ha-card { height: 100%; box-sizing: border-box; padding: 8px 14px; display:flex; flex-direction:column; }
      .row { flex: 1; display:flex; align-items:center; gap: 12px; min-height: 0; min-width: 0; }
      .sep { height: 1px; background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); }
      .ic { width: 42px; height: 42px; border-radius: 50%; display:grid; place-items:center; flex:none;
        background: color-mix(in srgb, var(--c) 22%, transparent); }
      .ic ha-icon { --mdc-icon-size: 23px; color: var(--c); }
      .t { flex:1; display:flex; flex-direction:column; line-height: 1.2; min-width: 0; }
      .t b { font-size: 15.5px; } .t em { font-style: normal; font-size: 12.5px; color: var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .pill { display:flex; align-items:center; gap: 6px; padding: 9px 13px; border-radius: 99px; font-size: 13px; font-weight: 700; flex:none;
        background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); }
      .pill ha-icon { --mdc-icon-size: 17px; }
      .pill .dot { width: 8px; height: 8px; border-radius: 50%; background: #FF5D7A; box-shadow: 0 0 8px #FF5D7A; }
      .tg.on { background: color-mix(in srgb, var(--c) 30%, transparent); }
      .tg.on ha-icon { color: var(--c); }
      @container (max-width: 380px) { .tg span { display:none; } .tg { padding: 9px 10px; } }
    </style><ha-card>${rows}</ha-card>`;
    this.shadowRoot.querySelectorAll("[data-cam]").forEach((b) => b.addEventListener("click", () => hcDoorOpen(h, this._config.rows[+b.dataset.cam], false)));
    this.shadowRoot.querySelectorAll("[data-tg]").forEach((b) => b.addEventListener("click", () =>
      h.callService("homeassistant", "toggle", { entity_id: this._config.rows[+b.dataset.tg].toggle })));
  }
}

/* ------------------------------------------------------------- week's dinners */
/* custom:house-dinners-card  entity (meals calendar), url (Herrmann Kitchen), first_day (0 = Sunday)
   One cell per day of this week with that night's dinner; tap opens the meal planner. */
class HouseDinnersCard extends HTMLElement {
  setConfig(config) {
    this._config = { entity: "calendar.meals", first_day: 0, strip: "^(dinner)\\s*:\\s*", ...config };
    this._events = [];
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  connectedCallback() { this._tick = setInterval(() => this._load(), 15 * 60000); }
  disconnectedCallback() { clearInterval(this._tick); }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    const st = hass.states[this._config.entity]?.last_updated;
    if (first || st !== this._st) { this._st = st; this._load(); }
  }
  getCardSize() { return 2; }
  _week() {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() - this._config.first_day + 7) % 7));
    return d;
  }
  async _load() {
    if (!this._hass) return;
    const start = this._week(), end = new Date(start); end.setDate(end.getDate() + 7);
    try {
      this._events = await this._hass.callApi("GET",
        `calendars/${this._config.entity}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`);
    } catch (e) { this._events = []; }
    this._render();
  }
  _render() {
    const start = this._week();
    const today = new Date().toDateString();
    const re = new RegExp(this._config.strip, "i");
    const cells = [...Array(7)].map((_, i) => {
      const d = new Date(start); d.setDate(d.getDate() + i);
      const ev = this._events.find((e) => {
        const s = e.start?.dateTime || e.start?.date || e.start;
        const sd = e.start?.date && !e.start?.dateTime ? new Date(s + "T00:00") : new Date(s);
        return sd.toDateString() === d.toDateString();
      });
      const name = ev ? String(ev.summary || "").replace(re, "") : "";
      return `<button class="day ${d.toDateString() === today ? "today" : ""} ${name ? "" : "none"}">
        <i>${d.toLocaleDateString([], { weekday: "short" })}</i><b>${name || "Not planned"}</b></button>`;
    }).join("");
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      ha-card { padding: 10px 12px; display:flex; align-items:stretch; gap: 10px; }
      .lead { display:flex; align-items:center; gap: 10px; padding: 0 8px 0 4px; flex:none; cursor:pointer; }
      .lead .ic { width: 40px; height: 40px; border-radius: 50%; display:grid; place-items:center; background: color-mix(in srgb, ${this._config.color || "#EF4444"} 24%, transparent); }
      .lead .ic ha-icon { --mdc-icon-size: 22px; color: ${this._config.color || "#EF4444"}; }
      .lead span { display:flex; flex-direction:column; line-height: 1.2; }
      .lead b { font-size: 14.5px; } .lead em { font-style: normal; font-size: 12px; color: var(--secondary-text-color); }
      .days { flex:1; display:grid; grid-template-columns: repeat(7, minmax(0,1fr)); gap: 6px; }
      .day { display:flex; flex-direction:column; gap: 2px; padding: 7px 10px; border-radius: 14px; min-width: 0;
        background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
      .day i { font-style: normal; font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: var(--secondary-text-color); }
      .day b { font-size: 13.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .day.none b { font-weight: 500; color: var(--secondary-text-color); }
      .day.today { background: color-mix(in srgb, ${this._config.color || "#EF4444"} 22%, transparent); }
      @container (max-width: 700px) { .lead span { display:none; } .days { grid-template-columns: repeat(7, minmax(84px,1fr)); overflow-x:auto; } }
    </style><ha-card><div class="lead"><span class="ic"><ha-icon icon="mdi:chef-hat"></ha-icon></span><span><b>Dinners</b><em>Herrmann Kitchen</em></span></div>
      <div class="days">${cells}</div></ha-card>`;
    const open = () => this._config.url && window.open(this._config.url, "_blank");
    this.shadowRoot.querySelectorAll(".day, .lead").forEach((b) => b.addEventListener("click", open));
  }
}

/* ------------------------------------------------------------- nav bar */
const NAV_ID = "house-nav-bar";
class HouseNavCard extends HTMLElement {
  setConfig(config) {
    this._config = { items: [], settings: true, ...config };
  }
  set hass(hass) {
    this._hass = hass;
    if (this._config.doorbell) hcDoorWatch(hass, this._config.doorbell);
    if (this._config.night) hcNightInit(hass, this._config.night);
    this._render();
  }
  getCardSize() {
    return 0;
  }
  getGridOptions() {
    return { columns: 12, rows: "auto" };
  }
  connectedCallback() {
    this.style.display = "block";
    this.style.height = this._config?.hide_min_width && window.innerWidth >= this._config.hide_min_width ? "0" : "84px";
    this._onLoc = () => this._render();
    window.addEventListener("location-changed", this._onLoc);
    window.addEventListener("popstate", this._onLoc);
    window.addEventListener("hashchange", this._onLoc);
    this._poll = setInterval(this._onLoc, 700);
    this._render();
  }
  disconnectedCallback() {
    window.removeEventListener("location-changed", this._onLoc);
    window.removeEventListener("popstate", this._onLoc);
    window.removeEventListener("hashchange", this._onLoc);
    clearInterval(this._poll);
    // another view's nav card takes over; remove only if nobody re-attached
    setTimeout(() => {
      if (!document.querySelector("home-assistant") || !this.isConnected) {
        const bar = document.getElementById(NAV_ID);
        if (bar && bar._owner === this) bar.remove();
      }
    }, 300);
  }

  _bar() {
    let bar = document.getElementById(NAV_ID);
    if (!bar) {
      bar = document.createElement("div");
      bar.id = NAV_ID;
      bar.attachShadow({ mode: "open" });
      document.body.appendChild(bar);
    }
    bar._owner = this;
    return bar;
  }

  // kiosk-mode hides the sidebar but some HA versions keep its width reserved; reclaim it
  _fixDrawer() {
    try {
      const main = document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main");
      const drawer = main?.shadowRoot?.querySelector("ha-drawer");
      const sb = main?.shadowRoot?.querySelector("ha-sidebar");
      if (!drawer || !sb) return;
      const hidden = getComputedStyle(sb).display === "none";
      if (hidden) drawer.style.setProperty("--mdc-drawer-width", "0px");
      else drawer.style.removeProperty("--mdc-drawer-width");
    } catch (e) {}
  }

  _render() {
    if (!this._config || !this.isConnected) return;
    this._fixDrawer();
    const c = this._config;
    const h = this._hass;
    const path = location.pathname;
    const popupOpen = !!location.hash && location.hash.length > 1;
    const onDash = path.startsWith(c.base || "/");
    const items = c.items.filter((it) => hcNavShown(it, h, "bar"));
    // phones: the rest live behind "More" (Home Detail, Network, Basement, Settings)
    const more = c.items.filter((it) => hcNavShown(it, h, "more"));
    if (c.settings && h?.user?.is_admin) more.push({ name: "Settings", icon: "mdi:cog-outline", navigate: "/config/dashboard" });
    const moreActive = more.some((it) => it.navigate === path);
    if (more.length) items.push({ name: "More", icon: "mdi:dots-horizontal-circle-outline", more: true });
    const html = items
      .map((it, i) => {
        const active = it.more ? moreActive : it.navigate && !it.navigate.startsWith("#") && path === it.navigate;
        const badgeVal = it.badge ? hcNum(h?.states[it.badge]?.state) : null;
        return `<button class="it ${active ? "on" : ""}" data-i="${i}"><ha-icon icon="${it.icon}"></ha-icon>
          <span>${it.name}</span>${badgeVal ? `<i style="background:${it.badge_color || HC.light}">${badgeVal}</i>` : ""}</button>`;
      })
      .join("");
    const sheet = more.length ? `<div class="sheet ${this._moreOpen ? "open" : ""}">${more
      .map((it, i) => `<button class="mi ${it.navigate === path ? "on" : ""}" data-m="${i}"><ha-icon icon="${it.icon}"></ha-icon><span>${it.name}</span></button>`)
      .join("")}</div>` : "";
    const key = html + sheet + popupOpen + onDash;
    const bar = this._bar();
    if (bar._key === key) return;
    bar._key = key;
    bar.shadowRoot.innerHTML = `<style>
        :host { position: fixed; left: 50%; bottom: max(14px, env(safe-area-inset-bottom)); transform: translateX(-50%);
          z-index: 6; transition: opacity .2s, transform .2s; ${popupOpen || !onDash ? "opacity:0; pointer-events:none; transform: translate(-50%, 20px);" : ""} }
        nav { display:flex; gap: 4px; padding: 6px; border-radius: 99px; font-family: var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif);
          background: rgba(30,30,34,.62); backdrop-filter: blur(24px) saturate(1.4); -webkit-backdrop-filter: blur(24px) saturate(1.4);
          border: 1px solid rgba(255,255,255,.12); box-shadow: 0 10px 30px rgba(0,0,0,.35); }
        button { position:relative; display:flex; align-items:center; gap: 8px; border:0; cursor:pointer; color: rgba(255,255,255,.78);
          background: none; font: 600 14px/1 inherit; padding: 11px 16px; border-radius: 99px; white-space:nowrap; }
        button ha-icon { --mdc-icon-size: 20px; }
        button.on { background: rgba(255,255,255,.92); color: #111; }
        i { font-style:normal; font-size: 11px; font-weight: 700; color:#1f1300; min-width: 18px; height: 18px; border-radius: 99px;
          display:grid; place-items:center; padding: 0 5px; }
        .sheet { position:absolute; right: 0; bottom: calc(100% + 10px); min-width: 210px; padding: 8px; border-radius: 22px; display:none; flex-direction:column; gap: 2px;
          font-family: var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif);
          background: rgba(30,30,34,.82); backdrop-filter: blur(24px) saturate(1.4); -webkit-backdrop-filter: blur(24px) saturate(1.4);
          border: 1px solid rgba(255,255,255,.12); box-shadow: 0 14px 34px rgba(0,0,0,.45); }
        .sheet.open { display:flex; }
        .sheet .mi { padding: 13px 14px; border-radius: 14px; font-size: 15px; gap: 12px; }
        .sheet .mi ha-icon { --mdc-icon-size: 22px; }
        @media (max-width: 560px) { nav button span { display:none; } nav button { padding: 12px 14px; } }
        ${c.hide_min_width ? `@media (min-width: ${c.hide_min_width}px) { :host { display:none !important; } }` : ""}
      </style>${sheet}<nav>${html}</nav>`;
    bar.shadowRoot.querySelectorAll("[data-m]").forEach((b) =>
      b.addEventListener("click", () => { this._moreOpen = false; hcNavigate(more[+b.dataset.m].navigate); })
    );
    bar.shadowRoot.querySelectorAll("nav button").forEach((b) =>
      b.addEventListener("click", () => {
        const it = items[+b.dataset.i];
        if (it.more) { this._moreOpen = !this._moreOpen; bar._key = null; return this._render(); }
        this._moreOpen = false;
        hcNavigate(it.navigate);
      })
    );
  }
}


/* ------------------------------------------------------------------ hero */
/* A living illustration of the house: sky follows the sun and weather,
   windows glow when that room's lights are on, the roofline twinkles when
   the holiday lights are on, and the car glows while it charges. */
class HouseHeroCard extends HTMLElement {
  setConfig(config) {
    this._config = {
      sun: "sun.sun",
      weather: "weather.forecast_home",
      windows: {},      // slot -> entity  (up1..up4, down1..down3, porch)
      holiday: null,
      car: null,        // charging status sensor
      car_charging: ["Charging"],
      outside: null,
      height: 260,
      ...config,
    };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  set hass(hass) {
    this._hass = hass;
    const c = this._config;
    const ids = [c.sun, c.weather, c.holiday, c.car, c.outside, c.lamps_entity, ...Object.values(c.windows),
      ...(c.photo_windows || []).map((w) => w.entity)].filter(Boolean);
    const key = ids.map((e) => hass.states[e]?.state).join("|");
    if (key !== this._key) {
      this._key = key;
      this._render();
    }
  }
  getCardSize() {
    return 5;
  }

  // ---------------------------------------------------------------- photo mode
  // Your own photo of the house; coordinates are in the photo's pixels.
  _renderPhoto() {
    const c = this._config;
    const h = this._hass;
    const [IW, IH] = c.image_size || [2576, 1450];
    const phase = this._phase();
    const wx = h.states[c.weather]?.state || "";
    const snowy = /snow|hail/.test(wx);
    const rainy = /rain|pour|lightning/.test(wx);
    const pct = (v, of) => `${((v / of) * 100).toFixed(3)}%`;
    const box = (x, y, w, hh) => `left:${pct(x, IW)};top:${pct(y, IH)};width:${pct(w, IW)};height:${pct(hh, IH)}`;
    const holiday = this._on(c.holiday);
    const outside = this._on(c.outside);
    const charging = c.car && (c.car_charging || []).includes(h.states[c.car]?.state);
    const dark = phase !== "day";

    const base = { day: "none", dusk: "brightness(.62) saturate(1.05) sepia(.18)", night: "brightness(.30) saturate(.55) contrast(1.08)" }[phase];
    const tint = {
      day: "transparent",
      dusk: "linear-gradient(180deg, rgba(88,54,140,.55) 0%, rgba(240,128,80,.28) 38%, rgba(20,16,40,.15) 70%)",
      night: "linear-gradient(180deg, rgba(6,12,38,.78) 0%, rgba(10,18,48,.45) 40%, rgba(0,0,0,.15) 75%)",
    }[phase];

    const wins = (c.photo_windows || [])
      .map((w) => {
        const on = this._on(w.entity);
        if (!on) return dark ? `<div class="unlit" style="${box(w.x, w.y, w.w, w.h)}"></div>` : "";
        const glass = `background-image:url('${c.image}');background-size:${(IW / w.w) * 100}% ${(IH / w.h) * 100}%;background-position:${(w.x / (IW - w.w)) * 100}% ${(w.y / (IH - w.h)) * 100}%;`;
        return `<div class="win" style="${box(w.x, w.y, w.w, w.h)};${glass}opacity:${dark ? 1 : 0.55}"></div>
          ${dark ? `<div class="halo" style="${box(w.x - w.w * 0.6, w.y - w.h * 0.5, w.w * 2.2, w.h * 2)}"></div>` : ""}`;
      })
      .join("");

    const lampsOn = c.lamps_entity ? this._on(c.lamps_entity) : outside;
    const lamp = ([x, y]) => `<div class="lamp" style="${box(x - 90, y - 90, 180, 180)}"></div><div class="bulbc" style="${box(x - 9, y - 9, 18, 18)}"></div>`;
    // photo_dusk_lamps: on their own dusk sensor, so lit whenever it's dark out
    const lamps = (lampsOn && dark ? (c.photo_lamps || []).map(lamp).join("") : "")
      + (dark ? (c.photo_dusk_lamps || []).map(lamp).join("") : "");

    const garland = holiday
      ? (c.photo_garlands || [])
          .flatMap((pts) => {
            const out = [];
            for (let i = 0; i < pts.length - 1; i++) {
              const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
              const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 34));
              for (let k = 0; k < n; k++) out.push([x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n]);
            }
            out.push(pts[pts.length - 1]);
            return out;
          })
          .map(([x, y], i) => {
            const col = ["#ff4d4d", "#ffd84d", "#3ee07a", "#5aa8ff", "#ff6fc4"][i % 5];
            return `<i class="b" style="left:${pct(x, IW)};top:${pct(y, IH)};background:${col};color:${col};animation-delay:-${(i % 7) * 0.3}s"></i>`;
          })
          .join("")
      : "";

    const facade = outside && dark && c.photo_facade
      ? `<img class="facade" src="${c.image}" alt="" style="clip-path:polygon(${c.photo_facade.map(([x, y]) => `${pct(x, IW)} ${pct(y, IH)}`).join(",")})">`
      : "";
    const up = outside && dark && !c.photo_facade
      ? (c.photo_uplights || []).map(([x, yb, hh]) => `<div class="upl" style="${box(x - hh * 0.32, yb - hh, hh * 0.64, hh)}"></div>
          <div class="upsrc" style="${box(x - 10, yb - 6, 20, 10)}"></div>`).join("")
      : "";
    const twinkle = holiday
      ? (c.photo_twinkle || []).flatMap(([x1, y1, x2, y2, n]) =>
          Array.from({ length: n }, (_, i) => {
            const rx = x1 + (((i * 7919) % 1000) / 1000) * (x2 - x1);
            const ry = y1 + (((i * 104729) % 1000) / 1000) * (y2 - y1);
            const col = ["#fff1c9", "#ffd27a", "#ffe9a8"][i % 3];
            return `<i class="t" style="left:${pct(rx, IW)};top:${pct(ry, IH)};background:${col};color:${col};animation-delay:-${(i % 9) * 0.27}s"></i>`;
          })).join("")
        + (c.photo_wreath ? `<div class="wreath" style="${box(c.photo_wreath[0] - c.photo_wreath[2], c.photo_wreath[1] - c.photo_wreath[2], c.photo_wreath[2] * 2, c.photo_wreath[2] * 2)}"></div>` : "")
      : "";
    const ev = charging && c.photo_ev
      ? `<div class="ev" style="${box(...c.photo_ev)}"></div>`
      : "";

    const precip = rainy || snowy
      ? `<div class="precip ${snowy ? "snow" : "rain"}"></div>`
      : "";

    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
        :host { height: ${c.height === "fill" ? "100%" : "auto"}; }
        ha-card { padding:0; position:relative; height:${c.height === "fill" ? "100%" : c.height + "px"}; min-height: 200px; }
        .stage { position:absolute; }
        .stage img { position:absolute; inset:0; width:100%; height:100%; filter:${base}; transition: filter 1s; }
        .tint { position:absolute; inset:0; background:${tint}; pointer-events:none; }
        .win { position:absolute; border-radius:2px;
          filter: brightness(1.55) sepia(1) saturate(2.6) hue-rotate(-14deg) contrast(1.05);
          box-shadow: 0 0 6px rgba(255,190,90,.6); }
        .unlit { position:absolute; background: rgba(8,10,18,.78); border-radius:2px; }
        .halo { position:absolute; border-radius:50%; pointer-events:none; mix-blend-mode: screen;
          background: radial-gradient(closest-side, rgba(255,186,90,.40), rgba(255,170,70,.12) 55%, transparent 72%); }
        .lamp { position:absolute; border-radius:50%; mix-blend-mode: screen; pointer-events:none;
          background: radial-gradient(closest-side, rgba(255,205,120,.85), rgba(255,170,80,.25) 45%, transparent 75%); }
        .stage img.facade { position:absolute; inset:0; width:100%; height:100%; pointer-events:none;
          filter: brightness(.9) sepia(.7) saturate(2.1) hue-rotate(-14deg) contrast(1.15);
          -webkit-mask-image: linear-gradient(0deg, #000 0%, rgba(0,0,0,.92) 55%, rgba(0,0,0,.8) 100%);
          mask-image: linear-gradient(0deg, #000 0%, rgba(0,0,0,.92) 55%, rgba(0,0,0,.8) 100%); }
        .upl { position:absolute; pointer-events:none; mix-blend-mode: screen; filter: blur(4px);
          background: radial-gradient(42% 100% at 50% 100%, rgba(255,220,160,.95), rgba(255,200,125,.5) 38%, rgba(255,190,110,.16) 68%, transparent 88%); }
        .upsrc { position:absolute; border-radius:50%; background: rgba(255,235,190,.8); box-shadow: 0 0 8px 3px rgba(255,210,140,.6); }
        .t { position:absolute; width:5px; height:5px; margin:-2.5px 0 0 -2.5px; border-radius:50%;
          box-shadow: 0 0 6px 2px currentColor; animation: tw 1.9s ease-in-out infinite; }
        .wreath { position:absolute; border-radius:50%; mix-blend-mode: screen; pointer-events:none;
          background: radial-gradient(closest-side, rgba(255,214,140,.30), rgba(255,190,110,.12) 60%, transparent 100%);
          animation: tw 2.6s ease-in-out infinite; }
        .bulbc { position:absolute; border-radius:50%; background:#fff3cf; box-shadow: 0 0 8px 3px rgba(255,210,130,.9); }
        .b { position:absolute; width:7px; height:7px; margin:-3.5px 0 0 -3.5px; border-radius:50%;
          box-shadow: 0 0 7px 2px currentColor; animation: tw 2.2s ease-in-out infinite; color: inherit; }
        ${holiday ? ".b { filter: saturate(1.2); }" : ""}
        @keyframes tw { 50% { opacity:.3 } }
        .ev { position:absolute; border-radius: 40%; mix-blend-mode: screen; pointer-events:none;
          background: radial-gradient(closest-side, rgba(45,212,191,.75), rgba(45,212,191,.18) 55%, transparent 75%);
          animation: pulse 1.8s ease-in-out infinite; }
        @keyframes pulse { 50% { opacity:.4 } }
        .precip { position:absolute; inset:0; pointer-events:none; }
        .precip.snow { background-image: radial-gradient(2px 2px at 20px 30px, #fff, transparent), radial-gradient(2px 2px at 80px 120px, #fff, transparent),
          radial-gradient(1.5px 1.5px at 150px 60px, #fff, transparent), radial-gradient(2px 2px at 210px 170px, #fff, transparent);
          background-size: 240px 220px; animation: snow 9s linear infinite; opacity:.9; }
        @keyframes snow { to { background-position: -40px 220px, -30px 220px, -50px 220px, -20px 220px; } }
        .precip.rain { background-image: linear-gradient(105deg, transparent 47%, rgba(190,215,245,.45) 50%, transparent 53%);
          background-size: 26px 60px; animation: rain .5s linear infinite; opacity:.5; }
        @keyframes rain { to { background-position: -10px 60px; } }
        .cap { position:absolute; left:18px; bottom:14px; font-size: 13px; font-weight:600; color: rgba(255,255,255,.92);
          text-shadow: 0 1px 8px rgba(0,0,0,.7); }
        .shade { position:absolute; inset:auto 0 0 0; height: 40%; background: linear-gradient(0deg, rgba(0,0,0,.35), transparent); pointer-events:none; }
        .fade { position:absolute; inset:0; overflow:hidden; border-radius: inherit; }
        ${c.blend !== false ? ".shade { display:none; }" : ""}
      </style>
      <ha-card>
        <div class="fade">
        <div class="stage">
          <img src="${c.image}" alt="">
          <div class="tint"></div>
          ${facade}${up}${wins}${lamps}${ev}${garland}${twinkle}
        </div>
        ${precip}
        </div>
        <div class="shade"></div>
        ${c.caption ? `<div class="cap">${c.caption}</div>` : ""}
      </ha-card>`;
    const card = this.shadowRoot.querySelector("ha-card");
    card.addEventListener("click", () => c.navigate && hcNavigate(c.navigate));
    this._fit();
    if (!this._ro) {
      this._ro = new ResizeObserver(() => this._fit());
    }
    this._ro.disconnect();
    this._ro.observe(card);
  }

  // cover the card with the photo, keeping the focus point in view
  _fit() {
    const card = this.shadowRoot?.querySelector("ha-card");
    const stage = this.shadowRoot?.querySelector(".stage");
    if (!card || !stage) return;
    const [IW, IH] = this._config.image_size || [2576, 1450];
    const view0 = this._config.view;
    const [fx, fy] = view0 ? [(view0[0] + view0[2]) / 2 / IW, (view0[1] + view0[3]) / 2 / IH] : this._config.focus || [0.5, 0.5];
    const W = card.clientWidth, H = card.clientHeight;
    if (!W || !H) return;
    const view = this._config.view; // [x1, y1, x2, y2] region to keep in frame
    const blend = this._config.blend !== false;
    let k = Math.max(W / IW, H / IH);
    if (view) {
      const fitView = Math.min(W / (view[2] - view[0]), H / (view[3] - view[1]));
      // blended: fit the house region and let the soft edges do the rest
      k = blend ? fitView : Math.max(k, fitView);
    }
    k *= this._config.zoom || 1;
    const sw = IW * k, sh = IH * k;
    const clamp = !(blend && view);
    const left = clamp ? Math.min(0, Math.max(W - sw, W / 2 - fx * sw)) : W / 2 - fx * sw;
    const top = clamp ? Math.min(0, Math.max(H - sh, H / 2 - fy * sh)) : H / 2 - fy * sh;
    Object.assign(stage.style, { width: `${sw}px`, height: `${sh}px`, left: `${left}px`, top: `${top}px` });
    if (blend && view) {
      // the house dissolves into the card's glass: soft fades at the region's edges
      const x0 = view[0] * k, x1 = view[2] * k, y0 = view[1] * k, y1 = view[3] * k;
      const vw = x1 - x0, vh = y1 - y0;
      const px = (v) => `${v.toFixed(0)}px`;
      const vert = `linear-gradient(to bottom, transparent ${px(y0)}, #000 ${px(y0 + vh * 0.18)}, #000 ${px(y1 - vh * 0.14)}, transparent ${px(y1)})`;
      const hori = `linear-gradient(to right, transparent ${px(x0)}, #000 ${px(x0 + vw * 0.07)}, #000 ${px(x1 - vw * 0.07)}, transparent ${px(x1)})`;
      stage.style.webkitMaskImage = `${vert}, ${hori}`;
      stage.style.webkitMaskComposite = "source-in";
      stage.style.maskImage = `${vert}, ${hori}`;
      stage.style.maskComposite = "intersect";
    }
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }
  _on(e) {
    const s = e && this._hass.states[e]?.state;
    return s === "on" || s === "playing" || s === "home";
  }
  _phase() {
    const c = this._config;
    const h = this._hass;
    const elev = hcNum(h.states[c.sun]?.attributes?.elevation);
    const sunUp = h.states[c.sun]?.state === "above_horizon";
    return c.phase || (elev === null ? (sunUp ? "day" : "night") : elev > 8 ? "day" : elev > -6 ? "dusk" : "night");
  }

  _render() {
    if (!this._hass) return;
    if (this._config.image) return this._renderPhoto();
    const c = this._config;
    const h = this._hass;
    const elev = hcNum(h.states[c.sun]?.attributes?.elevation);
    const sunUp = h.states[c.sun]?.state === "above_horizon";
    const phase = c.phase || (elev === null ? (sunUp ? "day" : "night") : elev > 8 ? "day" : elev > -6 ? "dusk" : "night");
    const wx = h.states[c.weather]?.state || "";
    const snowy = /snow|hail/.test(wx);
    const rainy = /rain|pour|lightning/.test(wx);
    const cloudy = /cloud|fog|rain|snow|pour/.test(wx);
    const sky = {
      day: ["#5aa3e8", "#a9d4f5"],
      dusk: ["#3b2a5e", "#f08a5d"],
      night: ["#070b1d", "#1b2447"],
    }[phase];
    if (cloudy && phase === "day") { sky[0] = "#7d93ab"; sky[1] = "#c3cfdb"; }
    const win = (slot) => this._on(c.windows[slot]);
    const glow = "#FFC861";
    const winFill = (slot) => (win(slot) ? "url(#lit)" : phase === "day" ? "#5b7187" : "#1d2436");
    const holiday = this._on(c.holiday);
    const charging = c.car && (c.car_charging || []).includes(h.states[c.car]?.state);
    const porch = this._on(c.outside) || win("porch");

    const stars = phase === "night" && !cloudy
      ? Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 197) % 800}" cy="${(i * 71) % 150}" r="${i % 3 ? 0.9 : 1.5}" fill="#fff" opacity="${0.3 + (i % 5) / 8}"/>`).join("")
      : "";
    const orb = phase === "night"
      ? `<circle cx="660" cy="60" r="18" fill="#f4f1de"/><circle cx="668" cy="54" r="16" fill="${sky[0]}"/>`
      : phase === "dusk"
      ? `<circle cx="120" cy="190" r="34" fill="#ffb26b" opacity=".9"/>`
      : cloudy ? "" : `<circle cx="660" cy="62" r="26" fill="#fff4c2"/><circle cx="660" cy="62" r="40" fill="#fff4c2" opacity=".25"/>`;
    const clouds = cloudy
      ? [[120, 60, 1], [430, 40, 1.3], [640, 80, 0.9]].map(([x, y, k]) =>
          `<g transform="translate(${x} ${y}) scale(${k})" fill="${phase === "night" ? "#2b3352" : "#e8eef4"}" opacity=".9">
            <ellipse cx="0" cy="0" rx="46" ry="18"/><ellipse cx="30" cy="-10" rx="30" ry="18"/><ellipse cx="-28" cy="-6" rx="24" ry="14"/></g>`).join("")
      : "";
    const precip = rainy || snowy
      ? Array.from({ length: 60 }, (_, i) => {
          const x = (i * 137) % 800, y = (i * 53) % 300;
          return snowy
            ? `<circle class="flake" style="animation-delay:-${(i % 10) * 0.6}s" cx="${x}" cy="${y}" r="1.8" fill="#fff" opacity=".85"/>`
            : `<line class="drop" style="animation-delay:-${(i % 10) * 0.12}s" x1="${x}" y1="${y}" x2="${x - 4}" y2="${y + 12}" stroke="#bcd6f2" stroke-width="1.2" opacity=".6"/>`;
        }).join("")
      : "";
    const bulbs = (pts) => holiday
      ? pts.map(([x, y], i) => `<circle class="bulb" style="animation-delay:-${(i % 6) * 0.35}s" cx="${x}" cy="${y}" r="3.2" fill="${["#ff5d5d", "#ffd84d", "#4ade80", "#60a5fa", "#f472b6"][i % 5]}"/>`).join("")
      : "";
    const line = (x1, y1, x2, y2, n) => Array.from({ length: n + 1 }, (_, i) => [x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n]);
    const wall = phase === "day" ? "#e9e2d6" : phase === "dusk" ? "#b9a99a" : "#4a4f63";
    const wall2 = phase === "day" ? "#d9d0c2" : phase === "dusk" ? "#a39383" : "#3d4255";
    const roof = phase === "night" ? "#232838" : "#4a4f5c";
    const trees = Array.from({ length: 16 }, (_, i) => {
      const x = i * 52 - 10, hgt = 70 + ((i * 37) % 50);
      return `<path d="M${x},300 L${x + 26},${300 - hgt} L${x + 52},300 Z" fill="${phase === "night" ? "#0d1a1c" : phase === "dusk" ? "#2c3b33" : "#3f6b4e"}" opacity=".95"/>`;
    }).join("");

    const W = (slot, x, y, w, hh) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="3" fill="${winFill(slot)}" stroke="${wall2}" stroke-width="3"/>
      <line x1="${x + w / 2}" y1="${y}" x2="${x + w / 2}" y2="${y + hh}" stroke="${wall2}" stroke-width="2"/>
      ${win(slot) ? `<rect x="${x - 10}" y="${y - 10}" width="${w + 20}" height="${hh + 20}" rx="12" fill="${glow}" opacity=".18" filter="url(#blur)"/>` : ""}`;

    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
        ha-card { padding:0; }
        svg { display:block; width:100%; height:${c.height}px; }
        .bulb { animation: tw 2.1s ease-in-out infinite; }
        @keyframes tw { 50% { opacity:.25 } }
        .flake { animation: fall 6s linear infinite; }
        @keyframes fall { to { transform: translate(-20px, 300px) } }
        .drop { animation: rain .9s linear infinite; }
        @keyframes rain { to { transform: translate(-20px, 300px) } }
        .chg { animation: pulse 1.6s ease-in-out infinite; }
        @keyframes pulse { 50% { opacity:.35 } }
        .cap { position:absolute; left:18px; bottom:14px; font-size: 13px; font-weight:600; color: rgba(255,255,255,.9);
          text-shadow: 0 1px 8px rgba(0,0,0,.6); }
        .box { position:relative; }
      </style>
      <ha-card><div class="box">
      <svg viewBox="0 0 800 340" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
          <linearGradient id="lit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3a3"/><stop offset="1" stop-color="#ffb347"/></linearGradient>
          <filter id="blur"><feGaussianBlur stdDeviation="8"/></filter>
        </defs>
        <rect width="800" height="340" fill="url(#sky)"/>
        ${stars}${orb}${clouds}
        ${trees}
        <rect y="296" width="800" height="44" fill="${snowy ? "#e6edf3" : phase === "night" ? "#1a2a22" : "#5d8a4f"}"/>
        <!-- driveway -->
        <path d="M560,300 L700,300 L760,340 L520,340 Z" fill="${phase === "night" ? "#2a2d36" : "#8e8f93"}"/>
        <!-- garage -->
        <rect x="560" y="200" width="150" height="100" fill="${wall2}"/>
        <path d="M548,204 L635,150 L722,204 Z" fill="${roof}"/>
        ${snowy ? `<path d="M548,204 L635,150 L722,204 L712,204 L635,158 L558,204 Z" fill="#fff" opacity=".9"/>` : ""}
        <rect x="578" y="224" width="114" height="76" rx="4" fill="${phase === "night" ? "#2e3346" : "#c8c0b3"}"/>
        ${[0, 1, 2, 3].map((i) => `<line x1="578" y1="${240 + i * 16}" x2="692" y2="${240 + i * 16}" stroke="${wall2}" stroke-width="1.5"/>`).join("")}
        <!-- main house -->
        <rect x="230" y="120" width="330" height="180" fill="${wall}"/>
        <path d="M214,126 L395,46 L576,126 Z" fill="${roof}"/>
        ${snowy ? `<path d="M214,126 L395,46 L576,126 L562,126 L395,56 L228,126 Z" fill="#fff" opacity=".9"/>` : ""}
        <rect x="236" y="196" width="318" height="6" fill="${wall2}"/>
        ${W("up1", 252, 140, 54, 44)}${W("up2", 326, 140, 54, 44)}${W("up3", 410, 140, 54, 44)}${W("up4", 484, 140, 54, 44)}
        ${W("down1", 252, 222, 64, 52)}${W("down2", 334, 222, 50, 52)}${W("down3", 474, 222, 64, 52)}
        <!-- door + porch -->
        <rect x="402" y="226" width="50" height="74" rx="4" fill="${phase === "night" ? "#3a2a22" : "#6b4a36"}"/>
        <circle cx="444" cy="264" r="2.5" fill="#e6c27a"/>
        <path d="M388,222 L427,204 L466,222 Z" fill="${roof}"/>
        ${porch ? `<circle cx="394" cy="238" r="5" fill="${glow}"/><circle cx="394" cy="238" r="26" fill="${glow}" opacity=".22" filter="url(#blur)"/>
          <circle cx="460" cy="238" r="5" fill="${glow}"/><circle cx="460" cy="238" r="26" fill="${glow}" opacity=".22" filter="url(#blur)"/>` : ""}
        ${bulbs([...line(214, 126, 395, 46, 14), ...line(395, 46, 576, 126, 14), ...line(548, 204, 635, 150, 7), ...line(635, 150, 722, 204, 7)])}
        <!-- car -->
        <g transform="translate(610 268) scale(.42)">
          <path d="M0,58 C0,46 4,38 12,34 L26,28 C48,12 80,4 120,4 C154,4 182,14 206,28 L234,34 C246,37 250,44 250,52 L250,62 L0,62 Z" fill="${phase === "night" ? "#9aa3b5" : "#e8ebef"}"/>
          <path d="M40,28 C60,16 86,10 118,10 L124,10 L124,28 Z M130,10 C156,11 178,18 196,28 L130,28 Z" fill="#1f2937"/>
          <circle cx="56" cy="62" r="17" fill="#111"/><circle cx="196" cy="62" r="17" fill="#111"/>
        </g>
        ${charging ? `<circle class="chg" cx="612" cy="286" r="10" fill="#2DD4BF" opacity=".8" filter="url(#blur)"/><circle cx="612" cy="286" r="3" fill="#2DD4BF"/>` : ""}
        ${precip}
      </svg>
      ${c.caption ? `<div class="cap">${c.caption}</div>` : ""}
      </div></ha-card>`;
    this.shadowRoot.querySelector("ha-card").addEventListener("click", () => c.navigate && hcNavigate(c.navigate));
  }
}


/* ----------------------------------------------------------------- panel */

/* ------------------------------------------------------------ lists (to-do) */
/* custom:house-list-card  lists: [{ entity, name, icon }]  — tabs, tap to check off, add at the bottom */
class HouseListCard extends HTMLElement {
  setConfig(config) {
    if (!config.lists?.length) throw new Error("lists is required");
    this._config = { title: "Lists", ...config };
    this._tab = this._tab ?? 0;
    this._items = {};
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._built = false;
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this._built) this._build();
    if (first || !this._subs) this._subscribe();
    this._renderTabs();
  }
  disconnectedCallback() {
    (this._subs || []).forEach((p) => p.then((u) => u && u()).catch(() => {}));
    this._subs = null;
  }
  connectedCallback() {
    if (this._hass && !this._subs) this._subscribe();
  }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 12, min_columns: 6 }; }

  _subscribe() {
    if (!this._hass?.connection) return;
    this._subs = this._config.lists.map((l) =>
      this._hass.connection
        .subscribeMessage((msg) => {
          this._items[l.entity] = msg.items || [];
          this._renderTabs();
          this._renderItems();
        }, { type: "todo/item/subscribe", entity_id: l.entity })
        .catch(() => null)
    );
  }
  _build() {
    this._built = true;
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      :host { height: 100%; }
      ha-card { height: 100%; display:flex; flex-direction:column; padding: 14px 14px 12px; box-sizing:border-box; }
      .tabs { display:flex; gap: 6px; margin-bottom: 8px; }
      .tab { display:flex; align-items:center; gap: 6px; padding: 7px 12px; border-radius: 99px; font-size: 14px; font-weight: 600;
        color: var(--secondary-text-color); }
      .tab ha-icon { --mdc-icon-size: 18px; }
      .tab.on { background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); color: var(--primary-text-color); }
      .tab .n { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 99px; font-size: 11.5px; display:grid; place-items:center;
        background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); }
      .tab.on .n { background: var(--lc, #34D399); color: #062b1d; }
      .items { flex:1; min-height: 0; overflow-y:auto; scrollbar-width:none; }
      .items::-webkit-scrollbar { display:none; }
      .it { display:flex; align-items:center; gap: 12px; padding: 7px 4px; border-radius: 12px; cursor:pointer; }
      .it:hover { background: color-mix(in srgb, var(--primary-text-color) 5%, transparent); }
      .box { width: 24px; height: 24px; border-radius: 50%; flex:none; border: 2px solid color-mix(in srgb, var(--primary-text-color) 40%, transparent);
        display:grid; place-items:center; }
      .box ha-icon { --mdc-icon-size: 16px; display:none; color: #062b1d; }
      .it.done .box { background: var(--lc, #34D399); border-color: transparent; } .it.done .box ha-icon { display:block; }
      .it.done span { color: var(--secondary-text-color); text-decoration: line-through; }
      .it span { font-size: 15px; line-height: 1.25; flex:1; min-width:0; }
      .it em { font-style: normal; font-size: 12px; color: var(--secondary-text-color); }
      .empty { color: var(--secondary-text-color); font-size: 14px; padding: 10px 4px; }
      .done-row { font-size: 12.5px; color: var(--secondary-text-color); padding: 6px 4px 2px; }
      .add { display:flex; gap: 8px; margin-top: 8px; }
      .add input { flex:1; min-width:0; font: inherit; font-size: 15px; color: var(--primary-text-color); border: 0; outline: none;
        padding: 10px 14px; border-radius: 14px; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .add input::placeholder { color: var(--secondary-text-color); }
      .add button { width: 42px; height: 42px; border-radius: 50%; display:grid; place-items:center; background: var(--lc, #34D399); flex:none; }
      .add button ha-icon { --mdc-icon-size: 22px; color: #062b1d; }
    </style>
    <ha-card><div class="tabs"></div><div class="items"></div>
      <form class="add"><input enterkeyhint="done" autocomplete="off" /><button type="submit" title="Add"><ha-icon icon="mdi:plus"></ha-icon></button></form>
    </ha-card>`;
    const form = this.shadowRoot.querySelector("form");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = form.querySelector("input");
      const text = inp.value.trim();
      if (!text) return;
      this._hass.callService("todo", "add_item", { item: text }, { entity_id: this._list().entity });
      inp.value = "";
    });
    this.shadowRoot.querySelector(".tabs").addEventListener("click", (e) => {
      const t = e.target.closest("[data-tab]");
      if (!t) return;
      this._tab = +t.dataset.tab;
      this._renderTabs();
      this._renderItems();
    });
    this.shadowRoot.querySelector(".items").addEventListener("click", (e) => {
      const r = e.target.closest("[data-uid]");
      if (!r) return;
      const done = r.classList.contains("done");
      r.classList.toggle("done");
      this._hass.callService("todo", "update_item",
        { item: r.dataset.uid, status: done ? "needs_action" : "completed" }, { entity_id: this._list().entity });
    });
  }
  _list() { return this._config.lists[this._tab] || this._config.lists[0]; }
  _renderTabs() {
    if (!this._built) return;
    const l = this._list();
    this.shadowRoot.querySelector("ha-card").style.setProperty("--lc", l.color || "#34D399");
    this.shadowRoot.querySelector("input").placeholder = `Add to ${l.name || "list"}…`;
    const tabs = this._config.lists.map((x, i) => {
      const open = (this._items[x.entity] || []).filter((it) => it.status !== "completed").length;
      const n = this._items[x.entity] ? open : this._hass?.states[x.entity]?.state ?? "";
      return `<button class="tab ${i === this._tab ? "on" : ""}" data-tab="${i}"><ha-icon icon="${x.icon || "mdi:format-list-checks"}"></ha-icon>${x.name}${n !== "" && n !== "0" && n !== 0 ? `<span class="n">${n}</span>` : ""}</button>`;
    }).join("");
    const el = this.shadowRoot.querySelector(".tabs");
    if (el.innerHTML !== tabs) el.innerHTML = tabs;
  }
  _renderItems() {
    if (!this._built) return;
    const items = this._items[this._list().entity] || [];
    const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const open = items.filter((i) => i.status !== "completed");
    const done = items.filter((i) => i.status === "completed");
    const row = (i) => `<div class="it ${i.status === "completed" ? "done" : ""}" data-uid="${esc(i.uid)}">
        <div class="box"><ha-icon icon="mdi:check-bold"></ha-icon></div><span>${esc(i.summary)}</span>
        ${i.due ? `<em>${esc(String(i.due).slice(5, 10).replace("-", "/"))}</em>` : ""}</div>`;
    this.shadowRoot.querySelector(".items").innerHTML =
      (open.length ? open.map(row).join("") : `<div class="empty">All done. Add something below.</div>`) +
      (done.length && this._config.show_completed !== false
        ? `<div class="done-row">Done</div>${done.slice(0, this._config.completed_limit ?? 3).map(row).join("")}` : "");
  }
}

/* --------------------------------------------------------------- thermostats */
/* custom:house-climate-card  zones: [{ entity, name }]  — big, clear setpoints for each thermostat */
const HC_HEAT = "#FF8C1A", HC_COOL = "#4FB3FF";
class HouseClimateCard extends HTMLElement {
  setConfig(config) {
    if (!config.zones?.length) throw new Error("zones is required");
    this._config = { ...config };
    this._pending = {};
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  set hass(hass) {
    this._hass = hass;
    const key = this._config.zones.map((z) => hass.states[z.entity]?.last_updated).join("|");
    if (key !== this._key) {
      this._key = key;
      this._render();
    }
  }
  getCardSize() { return 3; }
  getGridOptions() { return { columns: 12, min_columns: 6 }; }

  _targets(z) {
    const st = this._hass.states[z.entity];
    const p = this._pending[z.entity];
    const a = st.attributes;
    return {
      t: p?.t ?? a.temperature,
      low: p?.low ?? a.target_temp_low,
      high: p?.high ?? a.target_temp_high,
    };
  }
  _bump(entity, key, dir) {
    const st = this._hass.states[entity];
    const a = st.attributes;
    const step = a.target_temp_step || (a.temperature_unit === "°C" ? 0.5 : 1);
    const cur = this._targets({ entity });
    const p = (this._pending[entity] = { ...this._pending[entity], t: cur.t, low: cur.low, high: cur.high });
    let v = Math.round(((p[key] ?? 70) + dir * step) * 10) / 10;
    if (a.min_temp != null) v = Math.max(a.min_temp, v);
    if (a.max_temp != null) v = Math.min(a.max_temp, v);
    p[key] = v;
    this._render();
    clearTimeout(p.timer);
    p.timer = setTimeout(() => {
      const data = key === "t" ? { temperature: p.t } : { target_temp_low: p.low, target_temp_high: p.high };
      this._hass.callService("climate", "set_temperature", data, { entity_id: entity });
      setTimeout(() => { delete this._pending[entity]; this._key = null; this.hass = this._hass; }, 4000);
    }, 900);
  }

  _zone(z) {
    const st = this._hass.states[z.entity];
    const name = z.name || st?.attributes.friendly_name || z.entity;
    if (!st || st.state === "unavailable")
      return `<div class="zone"><div class="zh"><b>${name}</b><em>Unavailable</em></div></div>`;
    const a = st.attributes;
    const mode = st.state;
    const act = a.hvac_action;
    const { t, low, high } = this._targets(z);
    const cur = hcNum(a.current_temperature);
    const fmt = (v) => (v == null ? "–" : `${Math.round(v * 10) / 10}°`);
    const col = act === "heating" ? HC_HEAT : act === "cooling" ? HC_COOL : mode === "heat" ? HC_HEAT : mode === "cool" ? HC_COOL : mode === "heat_cool" ? "#A78BFA" : "var(--secondary-text-color)";
    const status =
      act === "heating" ? `Heating to ${fmt(mode === "heat_cool" ? low : t)}`
      : act === "cooling" ? `Cooling to ${fmt(mode === "heat_cool" ? high : t)}`
      : mode === "off" ? "Off"
      : mode === "heat_cool" ? `Holding ${fmt(low)}–${fmt(high)}`
      : `Idle · set to ${fmt(t)}`;
    const step = (key, v, label) => `<div class="step">
        ${label ? `<i>${label}</i>` : ""}
        <button data-e="${z.entity}" data-k="${key}" data-d="-1" title="Cooler"><ha-icon icon="mdi:minus"></ha-icon></button>
        <span class="set">${fmt(v)}</span>
        <button data-e="${z.entity}" data-k="${key}" data-d="1" title="Warmer"><ha-icon icon="mdi:plus"></ha-icon></button></div>`;
    const controls = mode === "off"
      ? `<div class="offnote">Tap Heat${(a.hvac_modes || []).includes("cool") ? " or Cool" : ""} to turn on</div>`
      : mode === "heat_cool" ? `<div class="pair">${step("low", low, "Heat")}${step("high", high, "Cool")}</div>`
      : step("t", t);
    const labels = { heat: "Heat", cool: "Cool", heat_cool: "Auto", auto: "Auto", off: "Off", fan_only: "Fan", dry: "Dry" };
    const modes = (a.hvac_modes || []).filter((m) => labels[m]).map((m) =>
      `<button class="mode ${m === mode ? "on" : ""}" data-e="${z.entity}" data-m="${m}">${labels[m]}</button>`).join("");
    return `<div class="zone" style="--zc:${col}">
      <div class="left">
        <div class="zh"><b>${name}</b><em class="${act === "heating" || act === "cooling" ? "live" : ""}">${act === "heating" ? '<ha-icon icon="mdi:fire"></ha-icon>' : act === "cooling" ? '<ha-icon icon="mdi:snowflake"></ha-icon>' : ""}${status}</em></div>
        <div class="now"><span>${cur == null ? "–" : Math.round(cur)}°</span><i>inside</i></div>
        <div class="modes">${modes}</div>
      </div>
      <div class="right">${controls}</div>
    </div>`;
  }

  _render() {
    if (!this._hass) return;
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      ha-card { padding: 14px; box-sizing:border-box; height: 100%; }
      .zones { display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; height: 100%; }
      .zone { display:flex; align-items:center; gap: 12px; padding: 12px 14px; border-radius: 20px; min-width: 0;
        background: color-mix(in srgb, var(--zc) 7%, color-mix(in srgb, var(--primary-text-color) 5%, transparent));
        border: 1px solid color-mix(in srgb, var(--zc) 22%, transparent); }
      .left { flex:1; min-width:0; display:flex; flex-direction:column; gap: 4px; }
      .zh { display:flex; flex-direction:column; line-height: 1.2; }
      .zh b { font-size: 16px; }
      .zh em { font-style: normal; font-size: 12.5px; color: var(--secondary-text-color); display:flex; align-items:center; gap: 4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .zh em.live { color: color-mix(in srgb, var(--zc) 75%, white); font-weight: 700; }
      .zh em ha-icon { --mdc-icon-size: 15px; }
      .now { display:flex; align-items:baseline; gap: 6px; }
      .now span { font-size: 34px; font-weight: 300; letter-spacing: -.02em; line-height: 1; }
      .now i { font-style: normal; font-size: 12px; color: var(--secondary-text-color); }
      .modes { display:flex; gap: 4px; margin-top: 2px; }
      .mode { padding: 4px 10px; border-radius: 99px; font-size: 12px; font-weight: 600; color: var(--secondary-text-color);
        background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .mode.on { background: var(--zc); color: #111; }
      .right { flex:none; }
      .step { display:flex; align-items:center; gap: 6px; }
      .step i { font-style: normal; font-size: 11px; font-weight: 700; color: var(--secondary-text-color); width: 30px; text-transform: uppercase; }
      .step button { width: 46px; height: 46px; border-radius: 50%; display:grid; place-items:center; flex:none;
        background: color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
      .step button:active { transform: scale(.94); }
      .step button ha-icon { --mdc-icon-size: 24px; }
      .set { min-width: 64px; text-align:center; font-size: 30px; font-weight: 700; color: var(--zc); }
      .pair { display:flex; flex-direction:column; gap: 6px; }
      .pair .step button { width: 38px; height: 38px; } .pair .set { font-size: 22px; min-width: 52px; }
      .offnote { font-size: 13px; color: var(--secondary-text-color); max-width: 120px; text-align: right; }
      /* compact: one slim row per thermostat, stacked (wall panel) */
      ha-card.cmp { padding: 10px; }
      .cmp .zones { grid-template-columns: 1fr; grid-auto-rows: 1fr; gap: 10px; align-content: stretch; }
      .cmp .zone { display:grid; grid-template-columns: auto minmax(0,1fr) auto auto; grid-template-areas: "name modes now right" "status status now right";
        column-gap: 12px; row-gap: 3px; padding: 8px 10px 8px 16px; border-radius: 20px; align-content: center; }
      .cmp .left, .cmp .zh { display: contents; }
      .cmp .zh b { grid-area: name; align-self: end; } .cmp .zh em { grid-area: status; align-self: start; }
      .cmp .modes { grid-area: modes; margin: 0; align-self: end; } .cmp .now { grid-area: now; align-self:center; }
      .cmp .right { grid-area: right; align-self:center; }
      .cmp .zh b { font-size: 16.5px; } .cmp .zh em { font-size: 12.5px; }
      .cmp .now { flex-direction: column; align-items: center; gap: 0; }
      .cmp .now span { font-size: 30px; } .cmp .now i { font-size: 11px; }
      .cmp .mode { padding: 3px 9px; font-size: 11px; }
      .cmp .step { gap: 6px; } .cmp .step button { width: 44px; height: 44px; } .cmp .step button ha-icon { --mdc-icon-size: 22px; }
      .cmp .set { font-size: 28px; min-width: 58px; }
      .cmp .pair .step button { width: 32px; height: 32px; } .cmp .pair .set { font-size: 18px; min-width: 44px; } .cmp .pair { gap: 2px; }
    </style><ha-card class="${this._config.compact ? "cmp" : ""}"><div class="zones">${this._config.zones.map((z) => this._zone(z)).join("")}</div></ha-card>`;
    this.shadowRoot.querySelectorAll("button[data-k]").forEach((b) =>
      b.addEventListener("click", () => this._bump(b.dataset.e, b.dataset.k, +b.dataset.d)));
    this.shadowRoot.querySelectorAll("button[data-m]").forEach((b) =>
      b.addEventListener("click", () => this._hass.callService("climate", "set_hvac_mode", { hvac_mode: b.dataset.m }, { entity_id: b.dataset.e })));
    this.shadowRoot.querySelectorAll(".zh b").forEach((b, i) =>
      b.addEventListener("click", () => hcMoreInfo(this, this._config.zones[i].entity)));
  }
}

/* ------------------------------------------------------------- quick actions */
/* custom:house-actions-card  actions: [{ name, icon, entity?, service?, navigate?, color }]  — compact 2-column pills */
class HouseActionsCard extends HTMLElement {
  setConfig(config) {
    this._config = { columns: 2, ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  set hass(hass) {
    this._hass = hass;
    const key = this._config.actions.map((x) => x.entity && hass.states[x.entity]?.state).join("|");
    if (key !== this._key) { this._key = key; this._render(); }
  }
  getCardSize() { return 2; }
  _render() {
    const h = this._hass;
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      ha-card { padding: 10px; height: 100%; box-sizing: border-box; }
      .g { display:grid; grid-template-columns: repeat(${this._config.columns}, minmax(0,1fr)); gap: 8px; height: 100%; align-content: center; }
      .a { display:flex; align-items:center; gap: 10px; padding: 8px 10px; border-radius: 16px; min-width:0;
        background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
      .a .i { width: 34px; height: 34px; border-radius: 50%; display:grid; place-items:center; flex:none;
        background: color-mix(in srgb, var(--c) 20%, transparent); }
      .a .i ha-icon { --mdc-icon-size: 19px; color: var(--c); }
      .a b { font-size: 13.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .a.on { background: color-mix(in srgb, var(--c) 26%, transparent); }
      .a.on .i { background: var(--c); } .a.on .i ha-icon { color: #1f1300; }
      .g.tiles { align-content: stretch; grid-auto-rows: 1fr; }
      .tiles .a { flex-direction: column; justify-content: center; gap: 6px; padding: 8px 4px; text-align: center; }
      .tiles .a b { font-size: 12.5px; max-width: 100%; }
      .tiles .a.tall { grid-row: span 2; background: color-mix(in srgb, var(--c) 22%, transparent); }
      .tiles .a.tall .i { width: 48px; height: 48px; background: var(--c); } .tiles .a.tall .i ha-icon { --mdc-icon-size: 26px; color: #fff; }
      .tiles .a.tall b { font-size: 14px; }
    </style><ha-card><div class="g ${this._config.tiles ? "tiles" : ""}">${this._config.actions.map((x, i) => {
      const on = x.entity && h.states[x.entity]?.state === "on";
      return `<button class="a ${on ? "on" : ""} ${x.tall ? "tall" : ""}" data-i="${i}" style="--c:${x.color || HC.light}"><span class="i"><ha-icon icon="${x.icon}"></ha-icon></span><b>${x.name}</b></button>`;
    }).join("")}</div></ha-card>`;
    this.shadowRoot.querySelectorAll("[data-i]").forEach((b) => b.addEventListener("click", () => {
      const x = this._config.actions[+b.dataset.i];
      if (x.navigate) return hcNavigate(x.navigate);
      if (x.service) {
        const [d, s] = x.service.split(".");
        return h.callService(d, s, x.data || {});
      }
      if (x.entity) h.callService("homeassistant", "toggle", { entity_id: x.entity });
    }));
  }
}

// add a style block to a card's shadow root once it exists (small tweaks without card-mod)
function hcInjectCss(el, css, tries = 0) {
  const root = el.shadowRoot;
  if (root) {
    if (!root.querySelector("style[data-house]")) {
      const st = document.createElement("style");
      st.dataset.house = "1";
      st.textContent = css;
      root.appendChild(st);
    }
    return;
  }
  if (tries < 50) setTimeout(() => hcInjectCss(el, css, tries + 1), 200);
}

/* Fixed, no-scroll wall layout: CSS grid areas sized to the screen.
   breakpoints: [{ min_width, columns, rows, areas }], widest first. */
class HousePanelCard extends HTMLElement {
  setConfig(config) {
    this._config = { offset: 110, gap: 14, cards: [], breakpoints: [], ...config };
    this._cards = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._build();
  }
  async _build() {
    const helpers = await window.loadCardHelpers();
    const root = this.shadowRoot;
    root.innerHTML = `<style>
        :host { display:block; }
        .grid { display:grid; gap: ${this._config.gap}px; height: calc(100dvh - ${this._config.offset}px); min-height: 560px; }
        .cell { min-width:0; min-height:0; display:flex; flex-direction:column; }
        .cell > * { flex: 1; min-height: 0; }
        .cell.scroll { overflow-y:auto; scrollbar-width:none; } .cell.scroll::-webkit-scrollbar { display:none; }
        .cell.auto > * { flex: none; }
        ${this._config.breakpoints
          .map((b) => `@media (min-width: ${b.min_width}px) { .grid { grid-template-columns: ${b.columns}; grid-template-rows: ${b.rows};
            grid-template-areas: ${b.areas.map((r) => `"${r}"`).join(" ")}; } }`)
          .join("\n")}
        ${this._config.cards
          .map((x, i) => (x.show_from ? `@media (max-width: ${x.show_from - 1}px) { .cell[data-i="${i}"] { display:none; } }` : "")
            + (x.show_below ? `@media (min-width: ${x.show_below}px) { .cell[data-i="${i}"] { display:none; } }` : ""))
          .join("\n")}
      </style><div class="grid"></div>`;
    const grid = root.querySelector(".grid");
    this._cards = this._config.cards.map((x, i) => {
      const cell = document.createElement("div");
      cell.dataset.i = i;
      cell.className = `cell ${x.scroll ? "scroll" : ""} ${x.fit === "auto" ? "auto" : ""}`;
      cell.style.gridArea = x.area;
      grid.appendChild(cell);
      // stack: several cards in one cell, top to bottom; grow shares the height, fit "auto" sizes to content
      const parts = x.stack || [{ card: x.card, card_css: x.card_css }];
      if (x.stack) cell.style.gap = `${this._config.gap}px`;
      return parts.map((p) => {
        const el = helpers.createCardElement(p.card);
        if (this._hass) el.hass = this._hass;
        if (p.card_css) hcInjectCss(el, p.card_css);
        if (x.stack) {
          el.style.flex = p.fit === "auto" ? "none" : `${p.grow ?? 1} 1 0`;
          el.style.minHeight = "0";
          if (p.fit === "auto") el.style.height = "auto";
        }
        cell.appendChild(el);
        return el;
      });
    }).flat();
  }
  set hass(hass) {
    this._hass = hass;
    (this._cards || []).forEach((c) => (c.hass = hass));
  }
  getCardSize() {
    return 12;
  }
  getGridOptions() {
    return { columns: "full", rows: "auto" };
  }
}

/* ------------------------------------------------------------- device lists */
/* custom:house-group-card  One glass card of device rows; the Home Detail, Network and Basement pages
   are built from these.
     title, icon, color
     hero:  { entity, ok: ["on"], ok_text, bad_text, ok_icon, bad_icon, sub }   big status line
     tiles: [{ entity, name, digits, unit, warn_above }]                         small stat tiles
     bars:  [{ entity, name, warn_above }]                                        percent bars (disk use etc.)
     image: { entity, name, sub }                                                 e.g. the Wi-Fi QR code
     charts: [{ title, hours, period, series: [{ entity, name, color, unit }] }]  small line charts from long-term statistics
     rows:  [{ entity | entities, name, icon, color, control, detail, alert, planned, sub, area }]
       control: toggle (default for switches, fans, humidifiers, lights), cover, lock, more, none
       entities: a group row ("2 of 3 on") that opens to show each one
       planned: true shows "Not added yet" until the device exists
       state_text: { on: "Online", off: "Paused" }  words for on/off (e.g. UniFi "block" switches)
       sub_mode: "max" (sensor groups): "Hottest 41°" instead of listing each one
*/
const HG_ON = ["on", "open", "unlocked", "playing", "cleaning", "heat", "cool", "heat_cool", "auto"];
function hgCap(s) { return s ? String(s).charAt(0).toUpperCase() + String(s).slice(1).replace(/_/g, " ") : ""; }
function hgText(st) {
  if (!st) return "";
  const d = st.entity_id.split(".")[0], s = st.state, a = st.attributes;
  if (s === "unavailable") return "Offline";
  if (s === "unknown") return "—";
  if (d === "fan") return s === "on" ? `On${a.percentage ? " · " + Math.round(a.percentage) + "%" : ""}` : "Off";
  if (d === "humidifier") return s === "on" ? `On${a.humidity ? " · " + Math.round(a.humidity) + "%" : ""}` : "Off";
  if (d === "light") return s === "on" ? `On${a.brightness ? " · " + Math.round((a.brightness / 255) * 100) + "%" : ""}` : "Off";
  if (d === "cover") return s === "open" ? (a.current_position != null && a.current_position < 100 ? `Open ${a.current_position}%` : "Open") : hgCap(s);
  if (d === "lock") return hgCap(s);
  if (d === "binary_sensor") {
    const dc = a.device_class;
    if (["co", "gas", "smoke", "safety", "problem"].includes(dc)) return s === "on" ? "Detected!" : "Clear";
    if (dc === "moisture") return s === "on" ? "Wet!" : "Dry";
    if (["door", "window", "opening", "garage_door"].includes(dc)) return s === "on" ? "Open" : "Closed";
    if (dc === "connectivity") return s === "on" ? "Online" : "Offline";
    return s === "on" ? "On" : "Off";
  }
  if (d === "media_player") return s === "playing" ? (a.media_title ? `Playing · ${a.media_title}` : "Playing") : hgCap(s);
  if (d === "update") return s === "on" ? "Update available" : "Up to date";
  if (a.device_class === "timestamp") return hgAgo(st);
  if (d === "sensor" || d === "number" || d === "input_number") {
    const n = s.trim() !== "" && !isNaN(Number(s)) ? Number(s) : null;
    if (n === null) return hgCap(s);
    const u = a.unit_of_measurement || "";
    if (a.device_class === "duration" || u === "min") return n >= 60 ? `${Math.floor(n / 60)} hr ${Math.round(n % 60)} min` : `${Math.round(n)} min`;
    return `${Number.isInteger(n) ? n.toLocaleString() : n.toFixed(Math.abs(n) < 10 ? 1 : 0)}${u ? (u === "%" || u.startsWith("°") ? u : " " + u) : ""}`;
  }
  return hgCap(s);
}
function hgAgo(st) {
  const t = new Date(st?.state);
  if (!st || isNaN(t)) return "";
  const m = (Date.now() - t) / 60000;
  if (m < 0) return t.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)} hr ago`;
  return t.toDateString() === new Date(Date.now() - 864e5).toDateString() ? "Yesterday" : t.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}
const hgOn = (st) => !!st && HG_ON.includes(st.state);
const hgCtl = (id) => {
  const d = id.split(".")[0];
  if (["switch", "fan", "humidifier", "light", "input_boolean", "siren"].includes(d)) return "toggle";
  if (d === "cover") return "cover";
  if (d === "lock") return "lock";
  if (d === "script" || d === "scene" || d === "button") return "run";
  return "more";
};

function hgWords(r, st) {
  if (r.state_text && st && r.state_text[st.state]) return r.state_text[st.state];
  return hgText(st);
}
class HouseGroupCard extends HTMLElement {
  setConfig(config) {
    this._config = { rows: [], ...config };
    this._open = this._open || new Set();
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  getCardSize() { return 2 + (this._config.rows?.length || 0); }
  _ids() {
    const c = this._config;
    return [c.hero?.entity, c.hero?.sub_entity, c.image?.entity, ...(c.tiles || []).map((t) => t.entity), ...(c.bars || []).map((b) => b.entity),
      ...c.rows.flatMap((r) => [r.entity, ...(r.entities || []), ...[].concat(r.detail || [])])].filter(Boolean);
  }
  set hass(hass) {
    this._hass = hass;
    const key = this._ids().map((e) => { const s = hass.states[e]; return s ? s.state + JSON.stringify(s.attributes).length : "x"; }).join("|");
    if (key !== this._key) { this._key = key; this._render(); }
    if (this._config.charts?.length && Date.now() - (this._fetched || 0) > 5 * 60 * 1000) this._fetchCharts();
  }
  _fetchCharts() {
    this._fetched = Date.now();
    this._chartData = this._chartData || [];
    this._config.charts.forEach((ch, k) => {
      const ids = ch.series.map((x) => x.entity);
      const start = new Date(Date.now() - (ch.hours || 24) * 3600e3);
      this._hass.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), statistic_ids: ids,
        period: ch.period || "hour", types: ["mean"] })
        .then((res) => { this._chartData[k] = ids.map((id) => (res?.[id] || []).map((r) => hcNum(r.mean)).filter((v) => v !== null)); this._render(); })
        .catch(() => {});
    });
  }
  _charts() {
    return (this._config.charts || []).map((ch, k) => {
      const data = this._chartData?.[k] || [];
      const all = data.flat();
      const max = Math.max(...all, 1);
      const min = ch.zero === false && all.length ? Math.min(...all) * 0.9 : 0;
      const W = 300, H = 70;
      const path = (pts) => pts.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(pts.length - 1, 1)) * W).toFixed(1)},${(H - ((v - min) / Math.max(max - min, 1e-9)) * (H - 8) - 4).toFixed(1)}`).join(" ");
      const lines = data.map((pts, i) => {
        if (pts.length < 2) return "";
        const col = ch.series[i].color || "#38BDF8";
        const d = path(pts);
        return `${i === 0 ? `<path d="${d} L${W},${H} L0,${H} Z" fill="${col}" opacity=".18"/>` : ""}<path d="${d}" fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
      }).join("");
      const legend = ch.series.map((x) => {
        const st = this._st(x.entity);
        const n = hcNum(st?.state);
        return `<span data-more="${x.entity}"><i style="background:${x.color || "#38BDF8"}"></i>${x.name} <b>${n === null ? "—" : (n >= 100 ? Math.round(n) : n.toFixed(1))}${x.unit ?? ""}</b></span>`;
      }).join("");
      return `<div class="chart"><div class="ch"><span>${ch.title}</span><div class="lg">${legend}</div></div>
        ${all.length ? `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${lines}</svg>` : `<div class="empty">Builds up after a day of history</div>`}</div>`;
    }).join("");
  }
  _st(id) { return id ? this._hass.states[id] : null; }

  _ctl(kind, ids, i, j) {
    const sts = ids.map((e) => this._st(e)).filter(Boolean);
    if (!sts.length || kind === "none") return "";
    const tag = `data-i="${i}" ${j != null ? `data-j="${j}"` : ""}`;
    if (kind === "toggle") return `<button class="sw ${sts.some(hgOn) ? "on" : ""}" data-act="toggle" ${tag}><i></i></button>`;
    if (kind === "cover") return `<span class="cv"><button data-act="open" ${tag}><ha-icon icon="mdi:chevron-up"></ha-icon></button><button data-act="close" ${tag}><ha-icon icon="mdi:chevron-down"></ha-icon></button></span>`;
    if (kind === "lock") return `<button class="pill ${sts[0].state === "unlocked" ? "warn" : ""}" data-act="lock" ${tag}>${sts[0].state === "unlocked" ? "Lock" : "Unlock"}</button>`;
    if (kind === "run") return `<button class="pill" data-act="run" ${tag}>Run</button>`;
    return `<ha-icon class="chev" icon="mdi:chevron-right"></ha-icon>`;
  }

  _row(r, i) {
    const h = this._hass;
    const color = r.color || this._config.color || "#FBBF24";
    if (r.entities) {
      const sts = r.entities.map((e) => this._st(e));
      const got = sts.filter(Boolean);
      if (!got.length) return r.planned ? this._plannedRow(r) : "";
      const alertSts = got.filter((st) => (r.alert || []).includes(st.state));
      const onN = got.filter(hgOn).length;
      const bin = got[0].entity_id.startsWith("binary_sensor.");
      const offN = got.length - onN;
      const nums = got.map((st) => hcNum(st.state)).filter((n) => n !== null);
      const sub = r.sub || (alertSts.length ? `${alertSts.length} need${alertSts.length === 1 ? "s" : ""} a look`
        : r.sub_mode === "max" && nums.length ? `${r.sub_label || "Highest"} ${Math.round(Math.max(...nums))}${got[0].attributes.unit_of_measurement || ""}`
        : r.state_text?.on ? (offN ? `${offN} ${r.state_text.off.toLowerCase()}` : `All ${r.state_text.on.toLowerCase()}`)
        : r.state_text ? r.entities.map((e, j) => this._st(e) ? `${((r.names || [])[j] || "").split(" ")[0].replace(/'s$/, "")} ${hgWords(r, this._st(e))}` : "").filter(Boolean).join(" · ")
        : bin ? (got.every((st) => st.state === "off") ? "All clear" : `${onN} on`)
        : got[0].entity_id.startsWith("update.") ? (onN ? `${onN} update${onN === 1 ? "" : "s"} ready` : "All up to date")
        : got[0].entity_id.startsWith("sensor.") ? r.entities.map((e, j) => this._st(e) ? `${((r.names || [])[j] || "").split(" ")[0]} ${hgText(this._st(e)).toLowerCase()}`.trim() : "").filter(Boolean).join(" · ")
        : onN ? `${onN} of ${got.length} on` : `All ${got.length} off`);
      const open = this._open.has(i);
      const kind = r.control || hgCtl(got[0].entity_id);
      const inner = open ? `<div class="sub">${r.entities.map((e, j) => {
        const st = this._st(e);
        if (!st) return "";
        const nm = (r.names && r.names[j]) || st.attributes.friendly_name || e;
        return `<div class="row mini ${(r.alert || []).includes(st.state) ? "alert" : ""}" data-more="${e}">
          <span class="t"><b>${nm}</b><em>${hgWords(r, st)}</em></span>${kind === "more" ? "" : this._ctl(kind, [e], i, j)}</div>`;
      }).join("")}</div>` : "";
      return `<div class="row ${alertSts.length ? "alert" : ""}" style="--c:${color}">
          <span class="ic ${onN && !bin ? "lit" : ""}"><ha-icon icon="${r.icon || "mdi:dots-grid"}"></ha-icon></span>
          <span class="t" data-open="${i}"><b>${r.name}<ha-icon class="caret ${open ? "up" : ""}" icon="mdi:chevron-down"></ha-icon></b><em>${sub}</em></span>
          ${kind === "more" ? "" : this._ctl(kind, r.entities, i)}
        </div>${inner}`;
    }
    const st = this._st(r.entity);
    if (!st) return r.planned ? this._plannedRow(r) : "";
    const alert = (r.alert || []).includes(st.state);
    const details = [].concat(r.detail || []).map((d) => {
      const ds = this._st(d);
      if (!ds || ["unknown", "unavailable"].includes(ds.state)) return "";
      return ds.attributes.device_class === "timestamp" ? hgAgo(ds) : hgText(ds);
    }).filter(Boolean);
    const main = r.attr ? String(st.attributes[r.attr] ?? "") : hgWords(r, st);
    const sub = r.sub || [r.note, main + (r.unit ? " " + r.unit : ""), ...details].filter(Boolean).join(" · ");
    const kind = r.control || hgCtl(r.entity);
    return `<div class="row ${alert ? "alert" : ""}" style="--c:${color}">
        <span class="ic ${hgOn(st) ? "lit" : ""}"><ha-icon icon="${r.icon || st.attributes.icon || "mdi:circle-outline"}"></ha-icon></span>
        <span class="t" data-more="${r.more || r.entity}"><b>${r.name || st.attributes.friendly_name}</b><em>${sub}</em></span>
        ${this._ctl(kind, [r.entity], this._config.rows.indexOf(r))}
      </div>`;
  }
  _plannedRow(r) {
    return `<div class="row dim"><span class="ic"><ha-icon icon="${r.icon || "mdi:circle-outline"}"></ha-icon></span>
      <span class="t"><b>${r.name}</b><em>${r.planned_text || "Not added yet"}</em></span></div>`;
  }

  _hero() {
    const x = this._config.hero;
    if (!x) return "";
    const st = this._st(x.entity);
    const ok = st && (x.ok || ["on"]).includes(st.state);
    const col = !st ? "#94A3B8" : ok ? HC.ok : HC.alert;
    const sub = x.sub_entity ? (x.sub_prefix || "") + hgText(this._st(x.sub_entity)) : x.sub || "";
    return `<div class="hero" data-more="${x.entity}"><span class="hdot" style="background:${col};box-shadow:0 0 12px ${col}"></span>
      <span><b>${!st ? (x.missing_text || "Not set up yet") : ok ? x.ok_text || "OK" : x.bad_text || hgText(st)}</b>${sub ? `<em>${sub}</em>` : ""}</span></div>`;
  }
  _tiles() {
    const t = (this._config.tiles || []).map((x) => {
      const st = this._st(x.entity);
      if (!st) return "";
      const n = hcNum(st.state);
      const u = x.unit ?? st.attributes.unit_of_measurement ?? "";
      const val = n === null ? hgCap(st.state) : x.format === "duration" ? hgText(st) : `${n.toFixed(x.digits ?? 0)}<small>${u}</small>`;
      const warn = x.warn_above != null && n !== null && n > x.warn_above;
      return `<div class="tile ${warn ? "warn" : ""}" data-more="${x.entity}"><span>${x.name}</span><b>${val}</b></div>`;
    }).join("");
    return t ? `<div class="tiles">${t}</div>` : "";
  }
  _bars() {
    const b = (this._config.bars || []).map((x) => {
      const st = this._st(x.entity);
      if (!st) return "";
      const n = hcNum(st.state);
      if (n === null) return "";
      const warn = n > (x.warn_above ?? 85);
      return `<div class="bar" data-more="${x.entity}"><div class="bh"><span>${x.name}</span><b>${Math.round(n)}%${x.of ? ` <i>of ${x.of}</i>` : ""}</b></div>
        <div class="bt"><div style="width:${Math.min(n, 100)}%;background:${warn ? HC.alert : this._config.color || "#38BDF8"}"></div></div></div>`;
    }).join("");
    return b ? `<div class="bars">${b}</div>` : "";
  }
  _image() {
    const x = this._config.image;
    const st = x && this._st(x.entity);
    if (!st) return "";
    const src = st.attributes.entity_picture;
    return `<div class="qr" data-more="${x.entity}">${src ? `<img src="${src}" alt="">` : ""}<span><b>${x.name || "Guest Wi-Fi"}</b><em>${x.sub || "Scan with your phone camera to join"}</em></span></div>`;
  }

  _render() {
    const c = this._config;
    const rows = c.rows.map((r, i) => this._row(r, i)).filter(Boolean).join("");
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      :host { height: 100%; }
      ha-card { height: 100%; box-sizing: border-box; padding: 14px 16px 10px; display:flex; flex-direction:column; min-height: 0; }
      .head { display:flex; align-items:center; gap: 8px; font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
        color: var(--secondary-text-color); margin: 0 2px 8px; }
      .head ha-icon { --mdc-icon-size: 17px; }
      .head .sum { margin-left: auto; text-transform: none; letter-spacing: 0; font-weight: 600; }
      .rows { display:flex; flex-direction:column; min-height: 0; }
      .row { display:flex; align-items:center; gap: 11px; min-height: 46px; padding: 3px 0; min-width: 0;
        border-top: 1px solid color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .rows > .row:first-child { border-top: 0; }
      .row.mini { min-height: 38px; padding-left: 49px; border-top: 0; }
      .row.mini .t b { font-size: 14px; font-weight: 600; }
      .sub { display:flex; flex-direction:column; margin-bottom: 4px; }
      .ic { width: 38px; height: 38px; border-radius: 50%; display:grid; place-items:center; flex:none;
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .ic ha-icon { --mdc-icon-size: 21px; color: var(--secondary-text-color); }
      .ic.lit { background: color-mix(in srgb, var(--c) 24%, transparent); } .ic.lit ha-icon { color: var(--c); }
      .row.alert .ic { background: color-mix(in srgb, ${HC.alert} 28%, transparent); } .row.alert .ic ha-icon, .row.alert em { color: ${HC.alert}; }
      .row.dim { opacity: .5; }
      .t { flex:1; display:flex; flex-direction:column; line-height: 1.2; min-width: 0; cursor: pointer; }
      .t b { font-size: 15px; display:flex; align-items:center; gap: 2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .t em { font-style: normal; font-size: 12.5px; color: var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .caret { --mdc-icon-size: 16px; color: var(--secondary-text-color); transition: transform .2s; } .caret.up { transform: rotate(180deg); }
      .chev { --mdc-icon-size: 20px; color: var(--secondary-text-color); flex: none; }
      .sw { width: 46px; height: 28px; border-radius: 99px; flex:none; position:relative; background: color-mix(in srgb, var(--primary-text-color) 16%, transparent); transition: background .2s; }
      .sw i { position:absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%; background: #f1f5f9; transition: transform .2s; box-shadow: 0 1px 4px rgba(0,0,0,.4); }
      .sw.on { background: #34C759; } .sw.on i { transform: translateX(18px); }
      .cv { display:flex; gap: 4px; flex: none; }
      .cv button { width: 34px; height: 30px; border-radius: 10px; display:grid; place-items:center; background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); }
      .cv ha-icon { --mdc-icon-size: 20px; }
      .pill { padding: 7px 13px; border-radius: 99px; font-size: 13px; font-weight: 700; flex: none; background: color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
      .pill.warn { background: ${HC.attention}; color: #1f1300; }
      .hero { display:flex; align-items:center; gap: 12px; margin: 2px 2px 10px; cursor:pointer; }
      .hdot { width: 12px; height: 12px; border-radius: 50%; flex: none; }
      .hero span:last-child { display:flex; flex-direction:column; line-height: 1.2; }
      .hero b { font-size: 22px; letter-spacing: -.01em; } .hero em { font-style: normal; font-size: 13px; color: var(--secondary-text-color); }
      .tiles { display:grid; grid-template-columns: repeat(auto-fit, minmax(72px, 1fr)); gap: 8px; margin-bottom: 10px; }
      .tile { padding: 8px 10px; border-radius: 14px; background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); display:flex; flex-direction:column; min-width: 0; cursor:pointer; }
      .tile span { font-size: 11.5px; font-weight: 600; color: var(--secondary-text-color); white-space: nowrap; }
      .tile b { font-size: 19px; white-space: nowrap; overflow:hidden; text-overflow: ellipsis; } .tile small { font-size: 12px; color: var(--secondary-text-color); margin-left: 2px; }
      .tile.warn b { color: ${HC.alert}; }
      .bars { display:flex; flex-direction:column; gap: 9px; margin-bottom: 10px; }
      .bar { cursor:pointer; } .bh { display:flex; justify-content:space-between; font-size: 13.5px; margin-bottom: 5px; } .bh b { font-weight: 700; } .bh i { font-style:normal; font-weight: 500; color: var(--secondary-text-color); }
      .bt { height: 8px; border-radius: 4px; background: color-mix(in srgb, var(--primary-text-color) 10%, transparent); overflow:hidden; } .bt div { height: 100%; border-radius: 4px; }
      @media (max-height: 900px) {
        ha-card { padding: 12px 14px 8px; } .head { margin-bottom: 4px; }
        .row { min-height: 42px; padding: 2px 0; gap: 10px; } .ic { width: 34px; height: 34px; } .ic ha-icon { --mdc-icon-size: 19px; }
        .row.mini { min-height: 34px; padding-left: 44px; }
        .qr img { width: 80px; height: 80px; }
      }
      .chart { margin-bottom: 10px; }
      .ch { display:flex; justify-content:space-between; align-items:baseline; gap: 8px; font-size: 12.5px; font-weight: 600; color: var(--secondary-text-color); margin-bottom: 4px; }
      .lg { display:flex; gap: 10px; } .lg span { display:flex; align-items:center; gap: 5px; white-space: nowrap; cursor:pointer; }
      .lg b { color: var(--primary-text-color); } .lg i { width: 8px; height: 8px; border-radius: 50%; }
      .chart svg { width: 100%; height: 64px; display:block; border-radius: 8px; background: color-mix(in srgb, var(--primary-text-color) 4%, transparent); }
      .chart .empty { height: 64px; display:grid; place-items:center; font-size: 12px; color: var(--secondary-text-color); border-radius: 8px;
        border: 1px dashed color-mix(in srgb, var(--primary-text-color) 15%, transparent); }
      .qr { display:flex; align-items:center; gap: 14px; margin-top: auto; padding-top: 10px; cursor:pointer;
        border-top: 1px solid color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .qr img { width: 92px; height: 92px; border-radius: 12px; background: #fff; padding: 6px; box-sizing: border-box; flex: none; }
      .qr span { display:flex; flex-direction:column; line-height: 1.25; } .qr b { font-size: 16px; } .qr em { font-style:normal; font-size: 13px; color: var(--secondary-text-color); }
    </style><ha-card>
      ${c.title ? `<div class="head">${c.icon ? `<ha-icon icon="${c.icon}"></ha-icon>` : ""}${c.title}${c.summary_entity && this._st(c.summary_entity) ? `<span class="sum">${c.summary_prefix || ""}${hgText(this._st(c.summary_entity))}</span>` : ""}</div>` : ""}
      ${this._hero()}${this._tiles()}${this._charts()}${this._bars()}
      <div class="rows">${rows}</div>
      ${this._image()}
    </ha-card>`;
    const h = this._hass, root = this.shadowRoot;
    root.querySelectorAll("[data-more]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); hcMoreInfo(this, b.dataset.more); }));
    root.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => {
      const i = +b.dataset.open; this._open.has(i) ? this._open.delete(i) : this._open.add(i); this._render();
    }));
    root.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      const r = c.rows[+b.dataset.i];
      const ids = b.dataset.j != null ? [r.entities[+b.dataset.j]] : r.entities || [r.entity];
      const live = ids.filter((x) => h.states[x]);
      const act = b.dataset.act;
      if (act === "toggle") {
        const anyOn = live.some((x) => hgOn(h.states[x]));
        return h.callService("homeassistant", anyOn ? "turn_off" : "turn_on", { entity_id: live });
      }
      if (act === "open" || act === "close") return h.callService("cover", act === "open" ? "open_cover" : "close_cover", { entity_id: live });
      if (act === "lock") return h.callService("lock", h.states[live[0]].state === "unlocked" ? "lock" : "unlock", { entity_id: live[0] });
      if (act === "run") { const d = live[0].split(".")[0]; return h.callService(d, d === "button" ? "press" : "turn_on", { entity_id: live[0] }); }
    }));
  }
}

/* ------------------------------------------------------------- robot vacuum */
/* custom:house-vacuum-card  entity, battery (optional sensor), last_clean, area, rooms: [{ name, area }],
   consumables: [{ entity, name }]  (shown only when one is getting low)
   map: the Roborock "Map" image (live floor plan: robot position, cleaned area, path), map_select: "Selected map"
   Rooms use vacuum.clean_area: map the vacuum's rooms to HA areas once (vacuum > gear > Map vacuum segments to areas). */
class HouseVacuumCard extends HTMLElement {
  setConfig(config) {
    if (!config.entity) throw new Error("entity is required");
    this._config = { rooms: [], consumables: [], low_hours: 15, ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  getCardSize() { return 4; }
  set hass(hass) {
    this._hass = hass;
    const c = this._config;
    const key = [c.entity, c.battery, c.last_clean, c.area, c.map, c.map_select, ...c.consumables.map((x) => x.entity)].map((e) => e && hass.states[e]?.state).join("|")
      + JSON.stringify(hass.states[c.entity]?.attributes || {}).length;
    if (key !== this._key) { this._key = key; this._render(); }
  }
  _render() {
    const h = this._hass, c = this._config;
    const st = h.states[c.entity];
    if (!st) { this.shadowRoot.innerHTML = `<ha-card style="padding:16px">${c.name || "Vacuum"}: not set up yet</ha-card>`; return; }
    const s = st.state;
    const label = { docked: "Docked", cleaning: "Cleaning", returning: "Heading home", paused: "Paused", idle: "Idle", error: "Needs help" }[s] || hgCap(s);
    const col = s === "error" ? HC.alert : s === "cleaning" ? "#38BDF8" : s === "returning" || s === "paused" ? HC.attention : HC.ok;
    const batt = hcNum(c.battery ? h.states[c.battery]?.state : st.attributes.battery_level);
    const last = c.last_clean ? hgAgo(h.states[c.last_clean]) : "";
    const area = c.area ? hgText(h.states[c.area]) : "";
    const low = c.consumables.map((x) => ({ ...x, st: h.states[x.entity] })).filter((x) => x.st && (hcNum(x.st.state) ?? 999) <= c.low_hours);
    const running = s === "cleaning";
    const img = c.map && h.states[c.map];
    const pic = img?.attributes?.entity_picture;
    const src = pic ? `${pic}${pic.includes("?") ? "&" : "?"}v=${encodeURIComponent(img.state)}` : "";
    const sel = c.map_select && h.states[c.map_select];
    const floors = sel?.attributes?.options || [];
    const mapHtml = c.map ? `<div class="map" data-map-more="1">${src ? `<img src="${src}" alt="Floor plan">` : `<span class="none">The live floor plan shows here once Roborock is added</span>`}
        ${running ? `<span class="live"><i></i>Live</span>` : ""}</div>
      ${floors.length > 1 ? `<div class="floors">${floors.map((o) => `<button class="${o === sel.state ? "on" : ""}" data-floor="${o}">${o}</button>`).join("")}</div>` : ""}` : "";
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      :host { height: 100%; }
      ha-card { height: 100%; box-sizing: border-box; padding: 14px 16px; display:flex; flex-direction:column; gap: 10px; }
      .head { display:flex; align-items:center; gap: 8px; font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--secondary-text-color); }
      .head ha-icon { --mdc-icon-size: 17px; }
      .top { display:flex; align-items:center; gap: 14px; cursor:pointer; }
      .bot { width: 62px; height: 62px; border-radius: 50%; flex:none; display:grid; place-items:center; position:relative;
        background: radial-gradient(circle at 50% 40%, #3b3f46, #1b1d21); box-shadow: inset 0 0 0 3px color-mix(in srgb, ${col} 70%, transparent), 0 6px 18px rgba(0,0,0,.35); }
      .bot::after { content:""; width: 16px; height: 16px; border-radius: 50%; background: #2a2d33; box-shadow: inset 0 0 0 2px #555; }
      .bot.run { animation: hv-spin 3s linear infinite; }
      @keyframes hv-spin { to { transform: rotate(360deg); } }
      .st { display:flex; flex-direction:column; line-height: 1.2; min-width: 0; }
      .st b { font-size: 21px; } .st em { font-style: normal; font-size: 13px; color: var(--secondary-text-color); }
      .btns { display:grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .btns button { display:flex; align-items:center; justify-content:center; gap: 7px; padding: 11px 8px; border-radius: 14px; font-size: 14.5px; font-weight: 700;
        background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); }
      .btns button.go { background: #38BDF8; color: #062033; }
      .btns ha-icon { --mdc-icon-size: 20px; }
      .rl { font-size: 12.5px; font-weight: 600; color: var(--secondary-text-color); }
      .rooms { display:flex; flex-wrap: wrap; gap: 6px; }
      .rooms button { padding: 8px 12px; border-radius: 99px; font-size: 13.5px; font-weight: 600; background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .warn { display:flex; align-items:center; gap: 8px; font-size: 13px; color: ${HC.attention}; } .warn ha-icon { --mdc-icon-size: 18px; }
      .map { flex: 1; min-height: 140px; border-radius: 16px; position: relative; overflow: hidden; cursor: pointer;
        background: color-mix(in srgb, var(--primary-text-color) 5%, transparent); display:grid; place-items:center; }
      .map img { position:absolute; inset: 6px; width: calc(100% - 12px); height: calc(100% - 12px); object-fit: contain; }
      .map .none { font-size: 13px; color: var(--secondary-text-color); text-align:center; padding: 0 16px; }
      .live { position:absolute; top: 8px; left: 8px; display:flex; align-items:center; gap: 6px; padding: 4px 10px; border-radius: 99px;
        font-size: 12px; font-weight: 700; background: rgba(0,0,0,.45); }
      .live i { width: 7px; height: 7px; border-radius: 50%; background: #38BDF8; box-shadow: 0 0 8px #38BDF8; animation: hv-blink 1.6s ease-in-out infinite; }
      @keyframes hv-blink { 50% { opacity: .3 } }
      .floors { display:flex; gap: 6px; }
      .floors button { padding: 6px 12px; border-radius: 99px; font-size: 12.5px; font-weight: 600; background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .floors button.on { background: #f1f5f9; color: #111; }
      @media (max-height: 900px) { ha-card { gap: 8px; padding: 12px 14px; } .bot { width: 52px; height: 52px; } .btns button { padding: 9px 8px; } }
      @media (max-width: 999px) { .map { min-height: 230px; } }
    </style><ha-card>
      <div class="head"><ha-icon icon="mdi:robot-vacuum"></ha-icon>${c.name || "Vacuum"}</div>
      <div class="top" data-more="${c.entity}"><span class="bot ${running ? "run" : ""}"></span>
        <span class="st"><b>${label}</b><em>${[batt !== null ? `Battery ${Math.round(batt)}%` : "", running && area ? area + " so far" : last ? `Last clean ${last}` : ""].filter(Boolean).join(" · ")}</em></span></div>
      <div class="btns">
        <button class="${running ? "" : "go"}" data-act="${running ? "pause" : "start"}"><ha-icon icon="${running ? "mdi:pause" : "mdi:play"}"></ha-icon>${running ? "Pause" : "Clean all"}</button>
        <button data-act="return_to_base"><ha-icon icon="mdi:home-import-outline"></ha-icon>Dock</button>
      </div>
      ${mapHtml}
      ${c.rooms.length ? `<div class="rl">Clean one room</div><div class="rooms">${c.rooms.map((r, i) => `<button data-room="${i}">${r.name}</button>`).join("")}</div>` : ""}
      ${low.length ? `<div class="warn"><ha-icon icon="mdi:wrench-clock"></ha-icon>${low.map((x) => x.name).join(", ")} due soon</div>` : ""}
    </ha-card>`;
    const root = this.shadowRoot;
    root.querySelector("[data-more]")?.addEventListener("click", () => hcMoreInfo(this, c.entity));
    root.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => h.callService("vacuum", b.dataset.act, { entity_id: c.entity })));
    root.querySelector("[data-map-more]")?.addEventListener("click", () => hcMoreInfo(this, c.map));
    root.querySelectorAll("[data-floor]").forEach((b) => b.addEventListener("click", () =>
      h.callService("select", "select_option", { entity_id: c.map_select, option: b.dataset.floor })));
    root.querySelectorAll("[data-room]").forEach((b) => b.addEventListener("click", () =>
      h.callService("vacuum", "clean_area", { entity_id: c.entity, cleaning_area_id: c.rooms[+b.dataset.room].area })));
  }
}

/* ------------------------------------------------------------- music */
/* custom:house-media-card  entity (Spotify media player), players: [{ entity, name, icon }] for TVs and speakers
   Now playing with artwork, play/pause/skip, volume, and which speaker it plays on. */
class HouseMediaCard extends HTMLElement {
  setConfig(config) {
    if (!config.entity) throw new Error("entity is required");
    this._config = { players: [], ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  getCardSize() { return 4; }
  set hass(hass) {
    this._hass = hass;
    const ids = [this._config.entity, ...this._config.players.map((p) => p.entity)];
    const key = ids.map((e) => { const s = hass.states[e]; return s ? s.state + s.attributes.media_title + s.attributes.volume_level + s.attributes.source : "x"; }).join("|");
    if (key !== this._key) { this._key = key; this._render(); }
  }
  _render() {
    const h = this._hass, c = this._config;
    const st = h.states[c.entity];
    const a = st?.attributes || {};
    const playing = st?.state === "playing";
    const active = st && ["playing", "paused"].includes(st.state);
    const art = a.entity_picture;
    const vol = hcNum(a.volume_level);
    const sources = (a.source_list || []).slice(0, 4);
    const players = c.players.map((p) => {
      const ps = h.states[p.entity];
      if (!ps) return "";
      const on = !["off", "standby", "unavailable", "unknown"].includes(ps.state);
      return `<div class="pl" data-more="${p.entity}"><span class="pic ${on ? "on" : ""}"><ha-icon icon="${p.icon || "mdi:television"}"></ha-icon></span>
        <span class="t"><b>${p.name}</b><em>${on ? hgText(ps) : "Off"}</em></span>
        <button class="pw ${on ? "on" : ""}" data-pw="${p.entity}"><ha-icon icon="mdi:power"></ha-icon></button></div>`;
    }).join("");
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      :host { height: 100%; }
      ha-card { height: 100%; box-sizing: border-box; padding: 14px 16px 10px; display:flex; flex-direction:column; gap: 10px; }
      .head { display:flex; align-items:center; gap: 8px; font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--secondary-text-color); }
      .head ha-icon { --mdc-icon-size: 17px; color: #1DB954; }
      .np { display:flex; gap: 12px; align-items:center; cursor:pointer; min-width: 0; }
      .art { width: 64px; height: 64px; border-radius: 12px; flex:none; background: color-mix(in srgb, var(--primary-text-color) 9%, transparent) center/cover;
        display:grid; place-items:center; box-shadow: 0 6px 16px rgba(0,0,0,.35); }
      .art ha-icon { --mdc-icon-size: 30px; color: var(--secondary-text-color); }
      .np .t { display:flex; flex-direction:column; line-height: 1.25; min-width: 0; }
      .np b { font-size: 16px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; } .np em { font-style:normal; font-size: 13px; color: var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .ctl { display:flex; align-items:center; gap: 10px; }
      .ctl button { width: 40px; height: 40px; border-radius: 50%; display:grid; place-items:center; flex: none; }
      .ctl button.pp { width: 46px; height: 46px; background: #f1f5f9; color: #111; }
      .ctl ha-icon { --mdc-icon-size: 24px; }
      .ctl input { flex: 1; min-width: 0; accent-color: #1DB954; }
      .src { display:flex; gap: 6px; overflow: hidden; }
      .src button { padding: 6px 11px; border-radius: 99px; font-size: 12.5px; font-weight: 600; background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); white-space: nowrap; }
      .src button.on { background: #1DB954; color: #04210f; }
      .pl { display:flex; align-items:center; gap: 11px; min-height: 44px; border-top: 1px solid color-mix(in srgb, var(--primary-text-color) 7%, transparent); cursor:pointer; }
      .pic { width: 36px; height: 36px; border-radius: 50%; display:grid; place-items:center; flex:none; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .pic ha-icon { --mdc-icon-size: 20px; color: var(--secondary-text-color); } .pic.on ha-icon { color: #A78BFA; }
      .pl .t { flex:1; display:flex; flex-direction:column; line-height: 1.2; min-width: 0; }
      .pl b { font-size: 14.5px; } .pl em { font-style: normal; font-size: 12.5px; color: var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .pw { width: 34px; height: 34px; border-radius: 50%; display:grid; place-items:center; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .pw ha-icon { --mdc-icon-size: 18px; } .pw.on { background: #A78BFA; color: #1a1033; }
    </style><ha-card>
      <div class="head"><ha-icon icon="mdi:spotify"></ha-icon>${c.name || "Music"}</div>
      ${st ? `
      <div class="np" data-more="${c.entity}"><span class="art" ${art ? `style="background-image:url('${art}')"` : ""}>${art ? "" : `<ha-icon icon="mdi:music"></ha-icon>`}</span>
        <span class="t"><b>${active ? a.media_title || "Spotify" : "Nothing playing"}</b><em>${active ? [a.media_artist, a.source].filter(Boolean).join(" · ") : "Pick a speaker and press play"}</em></span></div>
      <div class="ctl">
        <button data-m="media_previous_track"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
        <button class="pp" data-m="media_play_pause"><ha-icon icon="${playing ? "mdi:pause" : "mdi:play"}"></ha-icon></button>
        <button data-m="media_next_track"><ha-icon icon="mdi:skip-next"></ha-icon></button>
        <input type="range" min="0" max="100" value="${vol === null ? 0 : Math.round(vol * 100)}" aria-label="Volume">
      </div>
      ${sources.length ? `<div class="src">${sources.map((x) => `<button class="${x === a.source ? "on" : ""}" data-src="${x}">${x}</button>`).join("")}</div>` : ""}` : `<div class="np"><span class="t"><b>Spotify not connected yet</b><em>Add the Spotify integration in Settings</em></span></div>`}
      ${players}
    </ha-card>`;
    const root = this.shadowRoot;
    root.querySelectorAll("[data-more]").forEach((b) => b.addEventListener("click", () => hcMoreInfo(this, b.dataset.more)));
    root.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => h.callService("media_player", b.dataset.m, { entity_id: c.entity })));
    root.querySelector("input")?.addEventListener("change", (e) => h.callService("media_player", "volume_set", { entity_id: c.entity, volume_level: +e.target.value / 100 }));
    root.querySelectorAll("[data-src]").forEach((b) => b.addEventListener("click", () => h.callService("media_player", "select_source", { entity_id: c.entity, source: b.dataset.src })));
    root.querySelectorAll("[data-pw]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); h.callService("media_player", "toggle", { entity_id: b.dataset.pw }); }));
  }
}

/* ------------------------------------------------------------- countdowns */
/* custom:house-countdown-card  Days until the next special things, as a row of chips.
     items: [{ name, date: "MM-DD", icon: "🎂", born: 2023 }]  yearly (born adds "turns 4")
     holidays: true      Christmas, New Year's, Valentine's, Easter, 4th of July, Halloween, Thanksgiving
     calendar: calendar.special_days   optional: all-day events there count down too (trips, parties)
     max: 6 */
function hcEaster(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
}
function hcHolidays(y) {
  const thx = new Date(y, 10, 1); thx.setDate(1 + ((11 - thx.getDay()) % 7) + 21);
  return [
    { name: "New Year's", icon: "🎆", d: new Date(y, 0, 1) }, { name: "Valentine's", icon: "💝", d: new Date(y, 1, 14) },
    { name: "Easter", icon: "🐣", d: hcEaster(y) }, { name: "4th of July", icon: "🎇", d: new Date(y, 6, 4) },
    { name: "Halloween", icon: "🎃", d: new Date(y, 9, 31) }, { name: "Thanksgiving", icon: "🦃", d: thx },
    { name: "Christmas", icon: "🎄", d: new Date(y, 11, 25) },
  ];
}
class HouseCountdownCard extends HTMLElement {
  setConfig(config) {
    this._config = { items: [], holidays: true, max: 6, ...config };
    this._cal = [];
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  getCardSize() { return 1; }
  set hass(hass) {
    this._hass = hass;
    const day = new Date().toDateString();
    if (this._config.calendar && Date.now() - (this._fetched || 0) > 3600e3) this._fetch();
    if (day !== this._day) { this._day = day; this._render(); }
  }
  _fetch() {
    this._fetched = Date.now();
    const s = new Date(); s.setHours(0, 0, 0, 0);
    const e = new Date(s.getTime() + 370 * 864e5);
    this._hass.callApi("GET", `calendars/${this._config.calendar}?start=${s.toISOString()}&end=${e.toISOString()}`)
      .then((evs) => {
        this._cal = (evs || []).map((x) => {
          const d = x.start?.date ? new Date(x.start.date + "T00:00:00") : new Date(x.start?.dateTime);
          const m = /^(\p{Extended_Pictographic}️?)\s*(.*)$/u.exec(x.summary || "");
          return { name: m ? m[2] : x.summary, icon: m ? m[1] : "⭐", d };
        });
        this._render();
      }).catch(() => {});
  }
  _list() {
    const c = this._config;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const y = today.getFullYear();
    const out = [];
    const next = (mmdd) => { const [m, d] = mmdd.split("-").map(Number); let t = new Date(y, m - 1, d); if (t < today) t = new Date(y + 1, m - 1, d); return t; };
    for (const it of c.items) {
      if (!it.date) continue;
      const d = next(it.date);
      const age = it.born ? d.getFullYear() - it.born : null;
      out.push({ name: age ? `${it.name} turns ${age}` : it.name, icon: it.icon || "🎂", d });
    }
    if (c.holidays) for (const yr of [y, y + 1]) hcHolidays(yr).forEach((x) => { if (x.d >= today) out.push(x); });
    for (const x of this._cal) if (x.d >= today) out.push(x);
    const seen = new Set();
    return out.sort((a, b) => a.d - b.d).filter((x) => { const k = x.name + x.d.toDateString(); if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, c.max).map((x) => ({ ...x, n: Math.round((x.d - today) / 864e5) }));
  }
  _render() {
    if (!this._hass) return;
    const list = this._list();
    const when = (n) => (n === 0 ? "Today! 🎉" : n === 1 ? "Tomorrow" : `${n} days`);
    this.shadowRoot.innerHTML = `<style>${HC_BASE_CSS}
      ha-card { padding: 10px 12px; display:flex; align-items:center; gap: 10px; }
      .lbl { display:flex; flex-direction:column; align-items:center; gap: 2px; padding: 0 8px 0 4px; flex: none; }
      .lbl ha-icon { --mdc-icon-size: 22px; color: #F472B6; } .lbl span { font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--secondary-text-color); }
      .row { display:flex; gap: 8px; flex: 1; min-width: 0; overflow: hidden; }
      .cd { flex: 1 1 0; min-width: 0; display:flex; align-items:center; gap: 10px; padding: 8px 12px; border-radius: 16px;
        background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
      .cd.first { background: color-mix(in srgb, #F472B6 22%, transparent); }
      .cd .e { font-size: 26px; line-height: 1; flex: none; }
      .cd span { display:flex; flex-direction:column; min-width: 0; line-height: 1.2; }
      .cd b { font-size: 15px; white-space: nowrap; } .cd em { font-style: normal; font-size: 12.5px; color: var(--secondary-text-color); white-space: nowrap; overflow:hidden; text-overflow: ellipsis; }
      @container (max-width: 700px) { .lbl { display:none; } .row { flex-wrap: wrap; } .cd { flex: 1 1 45%; } }
      @media (max-width: 1250px) { .cd:nth-child(n+6) { display:none; } }
    </style><ha-card>
      <div class="lbl"><ha-icon icon="mdi:party-popper"></ha-icon><span>Coming up</span></div>
      <div class="row">${list.map((x, i) => `<div class="cd ${i === 0 ? "first" : ""}"><span class="e">${x.icon}</span>
        <span><b>${when(x.n)}</b><em>${x.name}</em></span></div>`).join("")}</div>
    </ha-card>`;
  }
}

customElements.define("house-group-card", HouseGroupCard);
customElements.define("house-countdown-card", HouseCountdownCard);
customElements.define("house-vacuum-card", HouseVacuumCard);
customElements.define("house-media-card", HouseMediaCard);
customElements.define("house-panel-card", HousePanelCard);
customElements.define("house-hero-card", HouseHeroCard);
customElements.define("house-header-card", HouseHeaderCard);
customElements.define("house-weather-card", HouseWeatherCard);
customElements.define("house-rooms-card", HouseRoomsCard);
customElements.define("house-nav-card", HouseNavCard);
customElements.define("house-list-card", HouseListCard);
customElements.define("house-door-card", HouseDoorCard);
customElements.define("house-watch-card", HouseWatchCard);
customElements.define("house-dinners-card", HouseDinnersCard);
customElements.define("house-climate-card", HouseClimateCard);
customElements.define("house-actions-card", HouseActionsCard);
window.customCards = window.customCards || [];
window.customCards.push(
  { type: "house-hero-card", name: "House hero", description: "Living illustration of the house" },
  { type: "house-header-card", name: "House header", description: "Greeting, clock, who's home and live chips" },
  { type: "house-weather-card", name: "House weather", description: "Now, hourly and daily forecast" },
  { type: "house-rooms-card", name: "House rooms", description: "Rooms with live summaries" },
  { type: "house-nav-card", name: "House nav bar", description: "Floating bottom tab bar" },
  { type: "house-dinners-card", name: "House dinners", description: "This week's dinners, one per day" },
  { type: "house-watch-card", name: "House cameras", description: "Front door and baby monitor rows with Live buttons" },
  { type: "house-door-card", name: "House doorbell", description: "Doorbell snapshot; rings pop the live camera on wall tablets" },
  { type: "house-list-card", name: "House lists", description: "Groceries and to-do lists with quick add" },
  { type: "house-climate-card", name: "House thermostats", description: "Big, clear setpoints for each thermostat" },
  { type: "house-actions-card", name: "House quick actions", description: "Compact scene and toggle buttons" }
);
