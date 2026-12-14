/*
 * EV Card for Home Assistant
 * Charging at a glance from the Tesla Wall Connector (local). No dependencies.
 * Battery level and range appear automatically if you add those sensors later
 * (Tesla Fleet or the Bluetooth add-on).
 *
 *   type: custom:ev-card
 *   mode: full                 # full (pop-up) or compact (home tile)
 *   name: Model Y
 *   navigate: "#car"           # compact mode: where a tap goes
 *   efficiency: 3.6            # miles per kWh, for "miles added"
 *   max_power: 11.5            # kW, the Wall Connector's limit on your circuit
 *   battery: sensor.x          # optional
 *   range: sensor.y            # optional
 *   car_color: "#eef1f4"       # body color for the drawn car (white Model Y)
 *   image: /local/model-y.png  # optional cut-out photo of your car (replaces the drawing)
 *   climate: climate.x         # later, with Tesla Fleet: adds the cabin climate row
 *   gas_mpg: 28, gas_price: 3.10   # for the "vs. gas" savings tile
 */

const EV_DEFAULTS = {
  mode: "full",
  name: "Model Y",
  navigate: "#car",
  efficiency: 3.6,
  max_power: 11.5,
  color: "#2DD4BF",
  status: "sensor.car_charging_status",
  power: "sensor.car_charging_power",
  session: "sensor.wall_connector_session_energy",
  energy_total: "sensor.wall_connector_energy",
  month_energy: "sensor.car_charging_this_month",
  month_cost: "sensor.car_charging_cost_month",
  rate: "input_number.electricity_rate",
  reminder: "input_boolean.car_plug_in_reminder",
  battery: null,
  range: null,
  climate: null,
  style: "tile",      // "app" = laid out like the Tesla app
  current: "sensor.wall_connector_current",
  voltage: "sensor.wall_connector_voltage",
  max_current: 48,
  charge_limit: null, time_to_full: null, lock: null, frunk: null, trunk: null, charge_port: null, charge_switch: null,      // later, with Tesla Fleet: climate.model_y_climate
  car_color: "#eef1f4",   // body color for the drawn car (white Model Y)
  image: null,
  image_unplugged: null, // optional second picture for when the car isn't plugged in        // optional photo of your car (transparent PNG/WebP), e.g. /local/model-y.webp
  controls: [],       // later, with Tesla Fleet: [{ entity: lock.model_y_lock, name: Lock, icon: mdi:lock }]
  gas_mpg: 28,        // for the "vs. gas" tile
  gas_price: 3.1,
};

const evNum = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

// generic crossover silhouette (not any maker's artwork), facing right
const EV_CAR = `
  <path class="body" d="M60,82 C58,70 60,59 66,53 L76,46 C104,29 142,20 190,20 C228,20 260,30 290,46 L326,54
    C340,57 346,64 346,74 L346,81 C346,85 343,88 339,88 L304,88 A26,26 0 0 0 252,88 L146,88 A26,26 0 0 0 94,88
    L66,88 C62,88 60,86 60,82 Z"/>
  <path class="glass" d="M94,47 C118,32 150,26 188,26 L194,26 L194,47 Z"/>
  <path class="glass" d="M200,26 C230,27 256,34 280,47 L200,47 Z"/>
  <path class="line" d="M68,60 C150,57 250,57 338,61"/>
  <circle class="tire" cx="120" cy="88" r="20"/><circle class="rim" cx="120" cy="88" r="11"/>
  <circle class="tire" cx="278" cy="88" r="20"/><circle class="rim" cx="278" cy="88" r="11"/>
  <path class="lamp" d="M330,58 L343,62" style="stroke:#e2e8f0;stroke-width:3;stroke-linecap:round"/>
  <path d="M62,56 L74,55" style="stroke:#f87171;stroke-width:3;stroke-linecap:round"/>`;

class EvCard extends HTMLElement {
  setConfig(config) {
    this._config = { ...EV_DEFAULTS, ...config };
    this._days = [];
    this._fetchedAt = 0;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }

  set hass(hass) {
    this._hass = hass;
    const c = this._config;
    const ids = [c.status, c.power, c.session, c.month_energy, c.month_cost, c.rate, c.reminder, c.battery, c.range, c.climate,
      c.current, c.voltage, c.charge_limit, c.time_to_full, c.lock, c.frunk, c.trunk, c.charge_port, c.charge_switch];
    const key = ids.map((e) => (e ? hass.states[e]?.last_updated : "")).join("|");
    if (key !== this._key) {
      this._key = key;
      this._render();
    }
    if (this._config.mode === "full" && Date.now() - this._fetchedAt > 15 * 60 * 1000) this._fetch();
  }

  getCardSize() {
    return this._config?.mode === "compact" ? 3 : 8;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  _v(id) {
    return id ? evNum(this._hass?.states[id]?.state) : null;
  }
  // Minutes until full: Tesla Fleet gives a timestamp; a plain number is read as minutes.
  _minsTo(id) {
    const st = this._st(id);
    if (st === undefined || st === null || st === "unknown" || st === "unavailable") return null;
    if (/^\d{4}-\d\d-\d\dT/.test(st)) {
      const m = (new Date(st).getTime() - Date.now()) / 60000;
      return m > 0 ? m : null;
    }
    return evNum(st);
  }
  _st(id) {
    return id ? this._hass?.states[id]?.state : undefined;
  }

  _fetch() {
    this._fetchedAt = Date.now();
    const id = this._config.energy_total;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 13);
    this._hass
      .callWS({
        type: "recorder/statistics_during_period",
        start_time: start.toISOString(),
        statistic_ids: [id],
        period: "day",
        types: ["change"],
      })
      .then((res) => {
        const rows = res?.[id] || [];
        const byDay = {};
        for (const r of rows) {
          const t = typeof r.start === "number" ? r.start : new Date(r.start).getTime();
          byDay[new Date(t).toDateString()] = Math.max(evNum(r.change) ?? 0, 0);
        }
        this._days = [];
        for (let i = 0; i < 14; i++) {
          const d = new Date(start.getTime() + i * 864e5);
          this._days.push({ d, kwh: byDay[d.toDateString()] ?? 0 });
        }
        this._render();
      })
      .catch(() => {});
  }

  // the car picture: your image if it loads, otherwise the drawn car
  _carPic(carSvg, plugged = true) {
    const c = this._config;
    const src = !plugged && c.image_unplugged && !this._unplugFailed ? c.image_unplugged : c.image;
    if (!src || (src === c.image && this._imgFailed)) return carSvg("100%");
    return `<img src="${src}" alt="" data-carimg="${src === c.image ? "main" : "unplugged"}">`;
  }

  _gauge(kw, max, col, active, label, unit) {
    const r = 46;
    const c = 2 * Math.PI * r;
    const arc = c * 0.75;
    const frac = Math.min(Math.max((kw ?? 0) / max, 0), 1);
    return `
      <svg viewBox="0 0 120 120" class="gauge">
        <circle cx="60" cy="60" r="${r}" class="track" stroke-dasharray="${arc} ${c}" transform="rotate(135 60 60)"/>
        <circle cx="60" cy="60" r="${r}" class="val ${active ? "pulse" : ""}" stroke="${col}"
          stroke-dasharray="${arc * frac} ${c}" transform="rotate(135 60 60)"/>
      </svg>
      <div class="gtext"><b>${label}</b><span>${unit}</span></div>`;
  }

  _bars() {
    const days = this._days;
    if (!days.length) return `<div class="empty">Daily charging shows here after a day of history</div>`;
    const max = Math.max(...days.map((x) => x.kwh), 1);
    const total = days.reduce((s, x) => s + x.kwh, 0);
    const today = new Date().toDateString();
    return `
      <div class="shead"><span>Last 14 days</span><b>${total.toFixed(0)} kWh <i>· ≈${Math.round(total * this._config.efficiency).toLocaleString()} mi</i></b></div>
      <div class="bars">${days
        .map((x) => {
          const h = (x.kwh / max) * 100;
          const isToday = x.d.toDateString() === today;
          return `<div class="b"><div class="col"><div class="fill ${isToday ? "today" : ""}" style="height:${Math.max(h, x.kwh > 0 ? 4 : 0)}%"
              title="${x.kwh.toFixed(1)} kWh"></div></div>
            <span>${x.d.toLocaleDateString("en-US", { weekday: "narrow" })}</span></div>`;
        })
        .join("")}</div>`;
  }


  // ------------------------------------------------------------ app style
  // Laid out like the Tesla app: name, battery + range, car on a dark stage,
  // a row of controls, then the charging panel. Anything not available yet
  // (battery, limit, locks: these need Tesla Fleet or the Bluetooth add-on)
  // is simply left out.
  _renderApp(ctx) {
    const c = this._config;
    const { status, charging, plugged, kw, sess, batt, range, rem, rate, mKwh, mCost, carSvg } = ctx;
    const green = "#4ADE80";
    const amps = this._v(c.current);
    const volts = this._v(c.voltage);
    const limit = this._v(c.charge_limit);
    const mins = this._minsTo(c.time_to_full);
    const mph = charging && kw !== null ? Math.round(kw * c.efficiency) : null;
    const added = sess === null ? null : Math.round(sess * c.efficiency);
    const fmtDur = (h) => (h === null ? "" : h < 1 ? `${Math.round(h * 60)} min` : `${Math.floor(h)} hr ${Math.round((h % 1) * 60)} min`);

    // line 1 under the name
    const battLine = batt !== null
      ? `<span class="bt"><span class="bt-fill" style="width:${Math.min(batt, 100)}%"></span></span>
         <b>${range !== null ? `${Math.round(range)} mi` : `${Math.round(batt)}%`}</b>
         ${charging ? `<span class="chg"><ha-icon icon="mdi:lightning-bolt"></ha-icon>Charging</span>` : ""}`
      : charging
      ? `<span class="chg"><ha-icon icon="mdi:lightning-bolt"></ha-icon>Charging${kw !== null ? ` · ${kw.toFixed(1)} kW` : ""}</span>`
      : `<b>${plugged ? "Plugged in" : status === "Unknown" ? "Wall Connector offline" : "Not plugged in"}</b>`;
    // line 2
    const sub = charging && mins !== null
      ? `${fmtDur(mins / 60)} ${c.mode === "compact" ? "to charge limit" : "remaining to charge limit"}`
      : charging
      ? `${added !== null ? `+${added} mi added` : ""}${mph !== null ? ` · ${mph} mi/hr` : ""}`
      : plugged ? "Ready to charge" : added !== null ? `Last charge +${added} mi` : "";

    // control row: only what's connected
    const ctl = [];
    const add = (entity, icon, offIcon, name, onStates) => {
      if (!entity || !this._hass.states[entity]) return;
      const st = this._hass.states[entity].state;
      const on = onStates.includes(st);
      ctl.push(`<button class="ic ${on ? "on" : ""}" data-more="${entity}" title="${name}"><ha-icon icon="${on ? icon : offIcon}"></ha-icon></button>`);
    };
    add(c.lock, "mdi:lock-open-variant", "mdi:lock", "Lock", ["unlocked", "open"]);
    add(c.frunk, "mdi:car-select", "mdi:car-select", "Frunk", ["open"]);
    add(c.trunk, "mdi:car-back", "mdi:car-back", "Trunk", ["open"]);
    add(c.climate, "mdi:fan", "mdi:fan-off", "Climate", ["heat_cool", "heat", "cool", "on", "auto"]);
    add(c.charge_port, "mdi:ev-plug-tesla", "mdi:ev-plug-tesla", "Charge port", ["open"]);

    const stage = `
      <div class="stage">
        <div class="pic">${this._carPic(carSvg, plugged)}</div>
      </div>`;

    // charging panel (full view)
    const facts = [
      mph !== null ? `${mph} mi/hr` : null,
      added !== null ? `+${added} mi` : null,
      amps !== null ? `${Math.round(amps)}/${c.max_current}A` : null,
      volts !== null ? `${Math.round(volts)}V` : null,
      amps === null && kw !== null && charging ? `${kw.toFixed(1)} kW` : null,
    ].filter(Boolean).join(" · ");
    const barPct = batt !== null ? batt : charging && kw !== null ? (kw / c.max_power) * 100 : 0;
    const panel = `
      <div class="cpanel">
        <div class="ctop"><b>${limit !== null ? `Charge limit: ${Math.round(limit)}%` : "Wall Connector"}</b>
          <span class="muted">· ${charging ? "Charging" : plugged ? "Plugged in" : "Not plugged in"}</span></div>
        ${facts ? `<div class="cfacts">${facts}</div>` : ""}
        <div class="slider" ${limit !== null ? `data-more="${c.charge_limit}" style="cursor:pointer"` : ""}><div class="sfill" style="width:${Math.min(Math.max(barPct, 0), 100)}%"></div>
          ${limit !== null ? `<div class="knob" style="left:${limit}%"></div>` : ""}</div>
        <div class="cmonth"><span>This month</span><b>${mKwh === null ? "—" : mKwh.toFixed(0)} kWh · ${mCost === null ? "—" : "$" + mCost.toFixed(2)}</b></div>
        <div class="cbtns">
          ${c.charge_switch && this._hass.states[c.charge_switch] ? `<button data-toggle-e="${c.charge_switch}">${this._hass.states[c.charge_switch].state === "on" ? "Stop Charging" : "Start Charging"}</button>` : ""}
          <button data-rem="1">${rem ? "Plug-in reminder: On" : "Plug-in reminder: Off"}</button>
          <button data-more="${c.rate}">Rate $${rate === null ? "—" : rate}/kWh</button>
        </div>
      </div>`;

    return `
      <div class="app ${c.mode}" ${c.mode === "compact" ? 'data-nav="1"' : ""}>
        <div class="atop">
          <div class="aspend"><b>${mCost === null ? "—" : "$" + mCost.toFixed(2)}</b><span>${new Date().toLocaleDateString("en-US", { month: "long" })} charging</span></div>
          <div class="aname">${c.name}${c.mode === "compact" ? `<ha-icon icon="mdi:chevron-down"></ha-icon>` : ""}</div>
          <div class="aline">${battLine}</div>
          <div class="asub">${sub}</div>
        </div>
        ${stage}
        ${ctl.length ? `<div class="actl">${ctl.join("")}</div>` : ""}
        ${c.mode === "full" ? panel + `<div class="section">${this._bars()}</div>` : ""}
      </div>`;
  }

  _render() {
    if (!this._hass) return;
    const c = this._config;
    const status = this._st(c.status) ?? "Unknown";
    const charging = status === "Charging";
    const plugged = charging || status === "Plugged in";
    const col = charging ? c.color : plugged ? "#38BDF8" : "#94A3B8";
    const kw = this._v(c.power);
    const sess = this._v(c.session);
    const mKwh = this._v(c.month_energy);
    const mCost = this._v(c.month_cost);
    const rate = this._v(c.rate);
    const batt = this._v(c.battery);
    const range = this._v(c.range);
    const rem = this._st(c.reminder) === "on";
    const miles = (k) => (k === null ? "—" : `≈${Math.round(k * c.efficiency)} mi`);
    const money = (v) => (v === null ? "—" : `$${v.toFixed(2)}`);
    const statusPill = `<span class="pill" style="color:${col};background:color-mix(in srgb, ${col} 16%, transparent)">
      <span class="pdot ${charging ? "blink" : ""}" style="background:${col}"></span>${status}</span>`;
    const carSvg = (w) => `
      <svg viewBox="0 0 360 112" class="car" style="width:${w}">
        <g class="charger"><rect x="4" y="30" width="20" height="50" rx="7"/><circle cx="14" cy="44" r="3" style="fill:${plugged ? col : "#64748B"}"/></g>
        ${plugged ? `<path class="cable" d="M24,66 C40,94 56,92 66,62"/><path class="flow ${charging ? "on" : ""}" style="stroke:${col}" d="M24,66 C40,94 56,92 66,62"/>` : ""}
        ${EV_CAR}
        <line x1="40" y1="108" x2="352" y2="108" class="ground"/>
      </svg>`;

    let body;
    if (c.style === "app") {
      body = this._renderApp({ status, charging, plugged, kw, sess, batt, range, rem, rate, mKwh, mCost, carSvg });
    } else if (c.mode === "compact") {
      // showcase layout: name + where, big car, big number, bar, one control row
      const where = plugged ? "Home" : status === "Unknown" ? "Wall Connector offline" : "Not plugged in";
      const sub = charging ? `${where} · Charging ${kw === null ? "" : kw.toFixed(1) + " kW"}` : plugged ? `${where} · Plugged in` : where;
      const big = batt !== null ? `${Math.round(batt)}<small>%</small>` : `${sess === null ? "—" : sess.toFixed(1)}<small> kWh</small>`;
      const side = batt !== null ? (range !== null ? `${Math.round(range)} mi` : "") : `≈${sess === null ? 0 : Math.round(sess * c.efficiency)} mi added`;
      const pct = batt !== null ? batt : charging && kw !== null ? (kw / c.max_power) * 100 : 0;
      const clim = c.climate ? this._hass.states[c.climate] : null;
      const ctemp = clim ? evNum(clim.attributes.temperature) : null;
      const cin = clim ? evNum(clim.attributes.current_temperature) : null;
      const bottom = clim
        ? `<div class="clim"><span class="cico ${clim.state !== "off" ? "on" : ""}"><ha-icon icon="mdi:fan"></ha-icon></span>
            <span class="ctext"><b>Climate</b><em>${clim.state === "off" ? "Off" : clim.state}${cin !== null ? ` · ${Math.round(cin)}°` : ""}</em></span>
            <span class="stepper"><button data-t="-1">−</button><b>${ctemp === null ? "—" : ctemp}</b><button data-t="1">+</button></span></div>`
        : `<div class="clim"><span class="cico"><ha-icon icon="mdi:ev-station"></ha-icon></span>
            <span class="ctext"><b>This month</b><em>${mKwh === null ? "—" : mKwh.toFixed(0)} kWh · ${money(mCost)}</em></span>
            <span class="pillx" style="color:${col};background:color-mix(in srgb, ${col} 16%, transparent)">${status}</span></div>`;
      body = `
        <div class="show" data-nav="1">
          <div class="sh2"><span class="logo"><ha-icon icon="mdi:car-electric"></ha-icon></span>
            <span><b>${c.name}</b><em>${sub}</em></span></div>
          <div class="hero2">${this._carPic(carSvg)}</div>
          <div class="bigrow"><span class="big">${big}</span><span class="side">${side}</span></div>
          <div class="bar"><div style="width:${Math.min(Math.max(pct, 0), 100).toFixed(1)}%"></div></div>
          ${bottom}
        </div>`;
    } else {
      const sub = charging
        ? `Charging · ${kw === null ? "—" : kw.toFixed(1)} kW`
        : plugged ? "Plugged in · not charging" : status === "Unknown" ? "Wall Connector offline" : "Not plugged in";
      const ring = batt !== null
        ? this._gauge(batt, 100, col, charging, `${Math.round(batt)}`, "%")
        : this._gauge(charging ? kw : 0, c.max_power, col, charging, charging && kw !== null ? kw.toFixed(1) : "0.0", "kW");
      const ctrl = [
        { id: "rem", icon: rem ? "mdi:bell-ring" : "mdi:bell-off-outline", name: "Reminder", on: rem },
        { id: "rate", icon: "mdi:currency-usd", name: rate === null ? "Rate" : `$${rate}/kWh`, on: false },
        ...c.controls.map((x) => ({ id: "e:" + x.entity, icon: x.icon || "mdi:car", name: x.name || x.entity,
          on: ["on", "locked", "open"].includes(this._st(x.entity)) })),
      ];
      body = `
        <div class="row"><div><div class="title big">${c.name}</div><div class="subt">${sub}</div></div>
          <span class="where">Wall Connector</span></div>
        <div class="photo">
          ${this._carPic(carSvg)}
          <div class="ochip">${statusPill}</div>
        </div>
        <div class="vitals">
          <div class="gwrap">${ring}</div>
          <div class="vtext">
            <span class="vlabel">${batt !== null ? "Battery" : "Added this charge"}</span>
            <b class="vbig">${batt !== null ? (range !== null ? `${Math.round(range)} mi` : `${Math.round(batt)}%`) : `${sess === null ? "—" : sess.toFixed(1)} <small>kWh</small>`}</b>
            <span class="vsub">${batt !== null ? `${sess === null ? "" : `${sess.toFixed(1)} kWh added · `}${sub}` : `${miles(sess)} of range${charging ? " · charging now" : ""}`}</span>
          </div>
        </div>
        <div class="grid three">
          <div class="tile"><span>This month</span><b>${mKwh === null ? "—" : mKwh.toFixed(0)} <small>kWh</small></b><em>${miles(mKwh)}</em></div>
          <div class="tile"><span>Cost</span><b>${money(mCost)}</b><em>this month</em></div>
          <div class="tile"><span>vs. gas</span><b>${mKwh === null ? "—" : `$${Math.max((mKwh * c.efficiency) / c.gas_mpg * c.gas_price - (mCost ?? 0), 0).toFixed(0)}`}</b><em>saved</em></div>
        </div>
        <div class="section">${this._bars()}</div>
        <div class="ctrls">${ctrl
          .map((x) => `<button class="ctl ${x.on ? "on" : ""}" data-ctl="${x.id}"><span class="cbtn"><ha-icon icon="${x.icon}"></ha-icon></span><span>${x.name}</span></button>`)
          .join("")}</div>`;
    }

    if (c.fill) this.setAttribute("fill", "");
    this.shadowRoot.innerHTML = `<style>${this._css(col)}</style><ha-card class="${c.mode}">${body}</ha-card>`;
    const root = this.shadowRoot;
    root.querySelectorAll("[data-more]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const ev = new Event("hass-more-info", { bubbles: true, composed: true });
        ev.detail = { entityId: b.dataset.more };
        this.dispatchEvent(ev);
      })
    );
    root.querySelector("[data-rem]")?.addEventListener("click", () =>
      this._hass.callService("input_boolean", "toggle", { entity_id: c.reminder })
    );
    root.querySelector("[data-toggle-e]")?.addEventListener("click", (e) =>
      this._hass.callService("homeassistant", "toggle", { entity_id: e.currentTarget.dataset.toggleE })
    );
    root.querySelectorAll("img[data-carimg]").forEach((img) =>
      img.addEventListener("error", () => {
        if (img.dataset.carimg === "unplugged") this._unplugFailed = true;
        else this._imgFailed = true;
        this._render();
      })
    );
    root.querySelectorAll("[data-t]").forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const st = this._hass.states[c.climate];
        const t = evNum(st?.attributes?.temperature);
        if (t === null) return;
        const step = st.attributes.target_temp_step || 1;
        this._hass.callService("climate", "set_temperature", { entity_id: c.climate, temperature: t + step * +btn.dataset.t });
      })
    );
    root.querySelector("[data-nav]")?.addEventListener("click", () => {
      history.pushState(null, "", c.navigate);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
    });
    root.querySelectorAll("[data-ctl]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const id = btn.dataset.ctl;
        if (id === "rem") return this._hass.callService("input_boolean", "toggle", { entity_id: c.reminder });
        const ent = id === "rate" ? c.rate : id.slice(2);
        const ev = new Event("hass-more-info", { bubbles: true, composed: true });
        ev.detail = { entityId: ent };
        this.dispatchEvent(ev);
      })
    );
  }

  _css(col) {
    return `
      :host { display:block; }
      ha-card { padding: 18px; border-radius: var(--ha-card-border-radius, 24px); overflow:hidden;
        color: var(--primary-text-color); font-variant-numeric: tabular-nums; }
      ha-card.compact { padding: 14px 16px; cursor:pointer; }
      ha-card { container-type: inline-size; }
      .tile b, .tile em, .tile span { white-space: nowrap; overflow:hidden; text-overflow: ellipsis; }
      @container (max-width: 440px) {
        .tile { padding: 10px 11px; } .tile b { font-size: 18px; } .tile small { font-size: 11px; }
        .vbig { font-size: 28px; } .grid.three { gap: 8px; }
      }
      button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; text-align:left; }
      .row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
      .title { font-size: 15px; font-weight: 700; }
      .title.big { font-size: 22px; letter-spacing:-.01em; }
      .pill { display:inline-flex; align-items:center; gap:6px; font-size: 12.5px; font-weight:700; padding: 4px 10px; border-radius:99px; }
      .pdot { width:7px; height:7px; border-radius:50%; }
      .blink { animation: ev-blink 1.6s ease-in-out infinite; }
      @keyframes ev-blink { 50% { opacity:.25 } }
      .car .body { fill: ${this._config.car_color}; stroke: rgba(0,0,0,.25); stroke-width: 1.2; }
      .car .glass { fill: #1b2230; }
      .car .line { fill:none; stroke: color-mix(in srgb, var(--primary-text-color) 20%, transparent); stroke-width: 1; }
      .car .tire { fill: #0f172a; stroke: color-mix(in srgb, var(--primary-text-color) 30%, transparent); stroke-width: 1.2; }
      .car .rim { fill: color-mix(in srgb, var(--primary-text-color) 35%, #1e293b); }
      .car .lamp { fill: #e2e8f0; opacity: .8; }
      .car .charger rect { fill: color-mix(in srgb, var(--primary-text-color) 22%, transparent); stroke: color-mix(in srgb, var(--primary-text-color) 40%, transparent); }
      .car .cable { fill:none; stroke: #0f172a; stroke-width: 4.5; stroke-linecap: round; }
      .car .flow { fill:none; stroke-width: 2.2; stroke-linecap: round; stroke-dasharray: 4 7; opacity:.9; }
      .car .flow.on { animation: ev-flow .9s linear infinite; }
      @keyframes ev-flow { to { stroke-dashoffset: -11 } }
      .car .ground { stroke: color-mix(in srgb, var(--primary-text-color) 14%, transparent); stroke-width: 1; }
      /* app style keeps the theme's Liquid Glass card; the car sits on a soft light pool */
      .app { display:flex; flex-direction:column; }
      .app.compact { cursor:pointer; height: 100%; min-height: 0; }
      .app.compact .stage { min-height: 80px; margin-bottom: -18px; }
      :host([fill]) ha-card { container-type: size; }
      @container (min-aspect-ratio: 19/10) {
        .app.compact { display:grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); grid-template-rows: 1fr; }
        .app.compact .atop { grid-column: 1; align-self: center; }
        .app.compact .stage { grid-column: 2; grid-row: 1; margin: -8px -10px -14px 0; min-height: 0; }
        .app.compact .aspend { position: static; text-align: left; margin-bottom: 8px; order: 3; }
        .app.compact .atop { display:flex; flex-direction:column; }
        .app.compact .aname { order: 1; font-size: 26px; } .app.compact .aline { order: 2; } .app.compact .asub { order: 3; font-size: 13.5px; }
        .app.compact .aspend { order: 4; margin: 10px 0 0; flex-direction: row; align-items: baseline; gap: 8px; }
        .app.compact .aspend b { font-size: 20px; }
        .app.compact .aline { gap: 8px; font-size: 17px; } .app.compact .bt { width: 34px; height: 16px; }
        .app.compact .asub { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .app.compact .aspend span { white-space: nowrap; }
        .app.compact .actl { display: none; }
        .app.compact .chg { font-size: 14px; padding: 4px 12px 4px 9px; }
      }
      .atop { padding: 2px 4px 0; position: relative; }
      .aspend { position:absolute; top: 4px; right: 4px; text-align: right; display:flex; flex-direction:column; line-height: 1.15; }
      .aspend b { font-size: 24px; font-weight: 700; letter-spacing: -.01em; }
      .aspend span { font-size: 12.5px; color: var(--secondary-text-color); }
      .aname { display:flex; align-items:center; gap: 6px; font-size: 30px; font-weight: 700; letter-spacing: -.01em; }
      .aname ha-icon { --mdc-icon-size: 26px; color: var(--secondary-text-color); }
      .aline { display:flex; align-items:center; gap: 10px; margin-top: 4px; font-size: 19px; white-space: nowrap; }
      .aline ha-icon { --mdc-icon-size: 22px; }
      .chg { display:inline-flex; align-items:center; white-space: nowrap; gap: 6px; padding: 5px 14px 5px 10px; border-radius: 99px; font-size: 16px; font-weight: 700;
        color: #052e16; background: #4ADE80; box-shadow: 0 4px 14px rgba(74,222,128,.35); }
      .chg ha-icon { --mdc-icon-size: 18px; color: #052e16; }
      .bt { width: 46px; height: 20px; border-radius: 5px; background: color-mix(in srgb, var(--primary-text-color) 14%, transparent); position:relative; overflow:hidden; }
      .bt-fill { position:absolute; inset: 2px auto 2px 2px; border-radius: 3px; background: #4ADE80; }
      .asub { margin-top: 6px; font-size: 15px; color: var(--secondary-text-color); }
      .stage { position:relative; flex: 1; min-height: 150px; margin: 10px -18px 0; border-radius: 0;
        background: radial-gradient(55% 40% at 50% 82%, rgba(0,0,0,.22), transparent 70%); }
      .stage .pic { position:absolute; inset: 4% 6% 8% 6%; display:flex; align-items:center; justify-content:center; }
      .stage .pic img, .stage .pic .car { width: 100% !important; height: 100%; object-fit: contain; max-height: none; }
      .stage .pic img { filter: drop-shadow(0 18px 14px rgba(0,0,0,.55)); }
      .stage .pic .car { -webkit-box-reflect: below -6px linear-gradient(transparent 70%, rgba(255,255,255,.18)); }
      .post { position:absolute; right: 7%; top: 14%; bottom: 14%; width: 22px; }
      .post .pole { position:absolute; left: 9px; top: 18%; bottom: 0; width: 4px; border-radius: 2px; background: #2a2d33; }
      .post .head { position:absolute; left: 3px; top: 0; width: 16px; height: 30%; border-radius: 8px;
        background: linear-gradient(180deg, #f3f4f6, #c9ccd2); box-shadow: 0 0 10px rgba(255,255,255,.15); }
      .actl { display:flex; justify-content:space-around; padding: 10px 0 2px; }
      .ic { width: 56px; height: 56px; border-radius: 50%; display:grid; place-items:center; }
      .ic ha-icon { --mdc-icon-size: 30px; color: var(--secondary-text-color); }
      .ic.on ha-icon { color: var(--primary-text-color); }
      .cpanel { margin-top: 14px; padding: 16px 18px; border-radius: 18px; background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
        border: 1px solid color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .ctop { font-size: 18px; } .ctop b { font-weight: 700; } .ctop .muted { font-weight: 500; }
      .cfacts { margin-top: 8px; font-size: 16px; color: var(--secondary-text-color); }
      .slider { position:relative; height: 8px; border-radius: 4px; background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); margin: 18px 0 14px; }
      .sfill { height:100%; border-radius: 4px; background: #4ADE80; }
      .knob { position:absolute; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; background:#f1f5f9;
        box-shadow: 0 2px 6px rgba(0,0,0,.4); }
      .cmonth { display:flex; justify-content:space-between; font-size: 14px; color: var(--secondary-text-color); }
      .cmonth b { color: var(--primary-text-color); font-weight: 600; }
      .cbtns { display:grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 1px; margin: 14px -18px -16px;
        border-top: 1px solid color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
      .cbtns button { padding: 16px 10px; text-align:center; font-size: 15px; font-weight: 600; color: var(--secondary-text-color); }
      .show { cursor:pointer; display:flex; flex-direction:column; gap: 6px; }
      .sh2 { display:flex; align-items:center; gap: 14px; }
      .sh2 .logo { width: 44px; height: 44px; border-radius: 50%; display:grid; place-items:center;
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .sh2 .logo ha-icon { --mdc-icon-size: 24px; }
      .sh2 span:last-child { display:flex; flex-direction:column; line-height:1.2; }
      .sh2 b { font-size: 18px; } .sh2 em { font-style:normal; font-size: 13.5px; color: var(--secondary-text-color); }
      .hero2 { display:flex; justify-content:center; align-items:center; padding: 2px 6px 0; min-height: 0; }
      .hero2 img { width: 100%; max-height: 170px; object-fit: contain; filter: drop-shadow(0 16px 18px rgba(0,0,0,.35)); }
      .hero2 .car { max-height: 150px; }
      /* fill mode: the card takes its cell's height and the car picture gives way */
      :host([fill]) { height: 100%; }
      :host([fill]) ha-card { height: 100%; display:flex; flex-direction:column; }
      :host([fill]) .show { flex: 1; min-height: 0; }
      :host([fill]) .hero2 { flex: 1; position: relative; }
      :host([fill]) .hero2 img, :host([fill]) .hero2 .car { position:absolute; inset: 4px 0 0 0; width: 100% !important;
        height: 100%; max-height: none; object-fit: contain; }
      .bigrow { display:flex; align-items:baseline; justify-content:space-between; margin-top: 2px; }
      .big { font-size: 44px; font-weight: 700; letter-spacing:-.02em; line-height: 1; }
      .big small { font-size: 22px; font-weight: 600; color: var(--secondary-text-color); }
      .side { font-size: 16px; color: var(--secondary-text-color); }
      .bar { height: 10px; border-radius: 6px; background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); overflow:hidden; }
      .bar > div { height:100%; border-radius: 6px; background: #1D9E75; }
      .clim { display:flex; align-items:center; gap: 12px; margin-top: 8px; }
      .cico { width: 44px; height: 44px; border-radius: 50%; display:grid; place-items:center; flex:none;
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .cico ha-icon { --mdc-icon-size: 22px; color: var(--secondary-text-color); }
      .cico.on { background: #38BDF8; } .cico.on ha-icon { color: #062033; }
      .ctext { flex:1; display:flex; flex-direction:column; line-height:1.2; }
      .ctext b { font-size: 15px; } .ctext em { font-style:normal; font-size: 13px; color: var(--secondary-text-color); }
      .stepper { display:flex; align-items:center; gap: 14px; padding: 8px 14px; border-radius: 16px;
        background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .stepper button { font-size: 22px; width: 28px; text-align:center; }
      .stepper b { font-size: 18px; min-width: 40px; text-align:center; }
      .pillx { font-size: 12.5px; font-weight:700; padding: 5px 12px; border-radius: 99px; }
      .subt { font-size: 13px; color: var(--secondary-text-color); margin-top: 2px; }
      .where { font-size: 12px; font-weight:600; padding: 4px 10px; border-radius: 99px; color: var(--secondary-text-color);
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .photo { position:relative; margin: 10px 0 4px; padding: 18px 6px 0; }
      .photo img { width:100%; max-height: 190px; object-fit: contain; display:block; filter: drop-shadow(0 18px 18px rgba(0,0,0,.35)); }
      .ochip { position:absolute; top: 0; left: 0; }
      .vitals { display:flex; align-items:center; gap: 16px; margin-top: 6px; }
      .vtext { display:flex; flex-direction:column; gap: 2px; min-width:0; }
      .vlabel { font-size: 12.5px; color: var(--secondary-text-color); font-weight:600; }
      .vbig { font-size: 32px; font-weight: 700; letter-spacing:-.02em; line-height:1.1; }
      .vbig small { font-size: 16px; color: var(--secondary-text-color); }
      .vsub { font-size: 12.5px; color: var(--secondary-text-color); }
      .grid.three { grid-template-columns: repeat(3, 1fr); }
      .ctrls { display:flex; justify-content:space-around; gap: 8px; margin-top: 16px; }
      .ctl { display:flex; flex-direction:column; align-items:center; gap: 6px; font-size: 12px; color: var(--secondary-text-color); min-width: 72px; }
      .cbtn { width: 50px; height: 50px; border-radius: 50%; display:grid; place-items:center;
        background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); }
      .cbtn ha-icon { --mdc-icon-size: 22px; color: var(--primary-text-color); }
      .ctl.on .cbtn { background: #FBBF24; box-shadow: 0 6px 16px rgba(251,191,36,.35); }
      .ctl.on .cbtn ha-icon { color: #1f1300; }
      .hero { display:flex; align-items:center; gap: 14px; margin-top: 8px; }
      .carwrap { flex: 1; min-width:0; }
      .gwrap { position:relative; width: 112px; flex:none; text-align:center; }
      .gauge { width:112px; height:112px; display:block; }
      .gauge circle { fill:none; stroke-width: 9; stroke-linecap: round; }
      .gauge .track { stroke: color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
      .gauge .val.pulse { filter: drop-shadow(0 0 6px ${col}); }
      .gtext { position:absolute; top: 32px; left:0; right:0; display:flex; flex-direction:column; align-items:center; }
      .gtext b { font-size: 28px; font-weight: 700; line-height:1.1; }
      .gtext span { font-size: 12px; color: var(--secondary-text-color); }
      .glabel { font-size: 11px; color: var(--secondary-text-color); margin-top: -14px; }
      .batt { margin-top: 10px; }
      .bhead { display:flex; justify-content:space-between; font-size: 13px; margin-bottom:6px; }
      .bbar { height: 10px; border-radius:99px; background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); overflow:hidden; }
      .bbar > div { height:100%; border-radius:99px; }
      .grid { display:grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
      .tile { padding: 12px 14px; border-radius: 16px; background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
        display:flex; flex-direction:column; gap: 2px; }
      .tile span { font-size: 12px; color: var(--secondary-text-color); font-weight:600; }
      .tile b { font-size: 22px; font-weight: 700; letter-spacing:-.01em; }
      .tile small { font-size: 13px; font-weight:600; color: var(--secondary-text-color); }
      .tile em { font-style: normal; font-size: 12px; color: var(--secondary-text-color); }
      .section { margin-top: 16px; padding-top: 14px; border-top: 1px solid color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
      .shead { display:flex; justify-content:space-between; align-items:baseline; font-size: 14px; font-weight:600; margin-bottom: 10px; }
      i { font-style:normal; color: var(--secondary-text-color); font-weight:500; }
      .bars { display:grid; grid-template-columns: repeat(14, 1fr); gap: 5px; height: 96px; }
      .b { display:flex; flex-direction:column; align-items:center; gap: 5px; }
      .b .col { flex:1; width:100%; display:flex; align-items:flex-end; border-radius: 6px;
        background: color-mix(in srgb, var(--primary-text-color) 5%, transparent); }
      .b .fill { width:100%; border-radius: 6px; background: color-mix(in srgb, ${col} 70%, transparent); }
      .b .fill.today { background: ${col}; }
      .b span { font-size: 10.5px; color: var(--secondary-text-color); }
      .empty { font-size: 12px; color: var(--secondary-text-color); text-align:center; padding: 22px 0;
        border: 1px dashed color-mix(in srgb, var(--primary-text-color) 18%, transparent); border-radius: 12px; }
      .actions { display:grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
      .act { display:flex; align-items:center; gap: 10px; padding: 10px 12px; border-radius: 16px;
        background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
      .act.on { background: color-mix(in srgb, #FBBF24 22%, transparent); }
      .act ha-icon { --mdc-icon-size: 20px; color: var(--secondary-text-color); }
      .act.on ha-icon { color: #FBBF24; }
      .act span { display:flex; flex-direction:column; }
      .act b { font-size: 13px; }
      .act em { font-style:normal; font-size: 12px; color: var(--secondary-text-color); }
      .crow { display:flex; align-items:center; gap: 10px; margin-top: 6px; }
      .crow .car { flex: none; }
      .cstats { flex:1; display:grid; gap: 6px; }
      .cstats div { display:flex; flex-direction:column; }
      .cstats b { font-size: 18px; font-weight:700; line-height:1.1; }
      .cstats small { font-size: 12px; color: var(--secondary-text-color); }
      .cstats span { font-size: 11.5px; color: var(--secondary-text-color); }
      .mini { display:flex; justify-content:space-between; margin-top: 8px; padding-top: 8px; font-size: 12.5px;
        border-top: 1px solid color-mix(in srgb, var(--primary-text-color) 10%, transparent); color: var(--secondary-text-color); }
      .mini b { color: var(--primary-text-color); font-weight: 600; }
    `;
  }
}

customElements.define("ev-card", EvCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "ev-card", name: "EV Card", description: "EV charging from the Tesla Wall Connector" });
