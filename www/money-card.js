/*
 * Money Card for Home Assistant
 * A clean, read-only household finance panel built on the Monarch Money
 * integration (via the sensors in packages/money.yaml). No dependencies.
 *
 *   type: custom:money-card
 *   mode: full            # full (pop-up) or compact (home tile)
 *   privacy: true         # amounts hidden until tapped, hidden again after 2 min
 *   navigate: "#money"    # compact mode: where a tap goes
 *   categories:           # Monarch budget categories (sensor.<key>_budget_*)
 *     - { key: groceries, name: Groceries, icon: mdi:cart }
 *   rentals:              # rent income categories
 *     - { key: 234_maple_ridge_income, name: 234 Maple Ridge }
 *
 *   parts: [hero, assets]  # full mode: which sections to draw (default: all, in order)
 *                          # hero, assets, flow, budget, rentals, bills, fire, investments, balances, accounts, foot
 *   bills: calendar.bills  # upcoming bills (amount in the event description, e.g. "$2,450")
 *   reveal_users: [Paul, Lyss]  # only these logins get the eye button; everyone else
 *                          # (the wall-tablet login) always sees percentages
 *
 * Entities can be overridden: net_worth, cash, invested, cards, fire,
 * fire_target, spending, over_budget, updated, flow.
 *
 * The eye is shared: revealing amounts on one money card reveals them on every
 * money card on the screen, and they hide again together after 2 minutes.
 */

const MC_DEFAULTS = {
  mode: "full",
  privacy: true,
  navigate: "#money",
  net_worth: "sensor.net_worth",
  cash: "sensor.cash_on_hand",
  invested: "sensor.invested",
  cards: "sensor.credit_cards_owed",
  fire: "sensor.fire_progress",
  fire_target: "input_number.fire_target",
  spending: "sensor.everyday_spending",
  over_budget: "sensor.over_budget",
  updated: "sensor.monarch_last_update",
  flow: "sensor.month_cash_flow",
  bills: null,
  reveal_users: null,
  parts: ["hero", "assets", "flow", "budget", "rentals", "bills", "fire", "investments", "accounts", "foot"],
  categories: [],
  rentals: [],
};

// one reveal state for every money card on the page
// on: null = follow each card's reveal_default; true/false = someone tapped the eye
const MC_REVEAL = { on: null, timer: null };
function mcSetReveal(on) {
  MC_REVEAL.on = on;
  clearTimeout(MC_REVEAL.timer);
  // a tap is temporary: after 2 minutes everything goes back to the default
  MC_REVEAL.timer = setTimeout(() => mcSetReveal(null), 120000);
  window.dispatchEvent(new CustomEvent("money-reveal"));
}

const MC = {
  pos: "#34D399",
  neg: "#FF5D7A",
  warn: "#FBBF24",
  cash: "#38BDF8",
  invested: "#34D399",
  other: "#A78BFA",
  debt: "#FF5D7A",
  accent: "#8D7BFF",
};

const RANGES = [
  { id: "1M", days: 31, period: "day" },
  { id: "3M", days: 92, period: "day" },
  { id: "1Y", days: 366, period: "week" },
  { id: "All", days: 3650, period: "month" },
];

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

class MoneyCard extends HTMLElement {
  setConfig(config) {
    this._config = { ...MC_DEFAULTS, ...config };
    this._range = this._config.mode === "compact" ? "1M" : "3M";
    this._series = {};
    this._bills = null;
    this._showAccts = !!this._config.accounts_open;
    if (this._config.fill) this.style.height = "100%";
    this._fetched = {};
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._built = false;
  }

  connectedCallback() {
    this._onReveal = () => this._render();
    window.addEventListener("money-reveal", this._onReveal);
  }
  disconnectedCallback() {
    window.removeEventListener("money-reveal", this._onReveal);
  }

  // may this login see amounts at all?
  get _canReveal() {
    const users = this._config.reveal_users;
    if (!this._config.privacy) return true;
    if (!users) return true;
    const me = this._hass?.user?.name || "";
    return users.some((u) => u.toLowerCase() === me.toLowerCase());
  }
  get _revealed() {
    if (!this._config.privacy) return true;
    return this._canReveal && (MC_REVEAL.on ?? !!this._config.reveal_default);
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config.bills && this._config.parts.includes("bills")) this._loadBills();
    const keys = this._watched().map((e) => hass.states[e]?.last_updated).join("|");
    if (keys !== this._lastKeys || !this._built) {
      this._lastKeys = keys;
      this._render();
    }
    this._maybeFetch();
  }

  getCardSize() {
    return this._config?.mode === "compact" ? 3 : 9;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  _watched() {
    const c = this._config;
    const ids = [c.net_worth, c.cash, c.invested, c.cards, c.fire, c.fire_target, c.spending, c.over_budget, c.updated, c.flow, c.bills];
    for (const k of c.categories) ids.push(`sensor.${k.key}_budget_actual`, `sensor.${k.key}_budget_planned`);
    for (const r of c.rentals) ids.push(`sensor.${r.key}_budget_actual`, `sensor.${r.key}_budget_planned`);
    return ids;
  }

  _s(id) {
    return this._hass?.states[id];
  }
  _v(id) {
    return num(this._s(id)?.state);
  }
  _a(id, attr) {
    return num(this._s(id)?.attributes?.[attr]);
  }

  // ------------------------------------------------------------ formatting
  _money(v, opts = {}) {
    if (v === null || v === undefined) return "—";
    if (!this._revealed) return "$•••••";
    const abs = Math.abs(v);
    let s;
    if (opts.compact && abs >= 1e6) s = `$${(abs / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`;
    else if (opts.compact && abs >= 1e4) s = `$${(abs / 1e3).toFixed(abs >= 1e5 ? 0 : 1).replace(/\.0$/, "")}K`;
    else s = "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
    if (opts.sign) return (v < 0 ? "−" : "+") + s;
    return v < 0 ? "−" + s : s;
  }

  _ago(iso) {
    if (!iso || ["unknown", "unavailable"].includes(iso)) return "not synced yet";
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return "not synced yet";
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 2) return "synced just now";
    if (m < 60) return `synced ${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 48) return `synced ${h} hr ago`;
    return `synced ${Math.round(h / 24)} days ago`;
  }

  _share(v, total) {
    if (!total) return "—";
    return `${Math.round((Math.abs(v) / Math.abs(total)) * 100)}%`;
  }

  // amount when shown, share of total when hidden
  _amt(v, total, opts = {}) {
    if (!this._revealed) return this._share(v ?? 0, total);
    return opts.both ? `${this._money(v, opts)} <i>${this._share(v ?? 0, total)}</i>` : this._money(v, opts);
  }

  _accounts() {
    const h = this._hass;
    const reg = h.entities || {};
    let ids = Object.keys(h.states).filter((e) => e.startsWith("sensor.") && e.endsWith("_balance"));
    const fromMonarch = ids.filter((e) => reg[e]?.platform === "monarch_money");
    if (fromMonarch.length) ids = fromMonarch;
    const groups = { cash: [], invested: [], other: [], cards: [], loans: [] };
    for (const e of ids) {
      if (e === this._config.net_worth) continue;
      const v = num(h.states[e].state);
      if (v === null) continue;
      const key = e.replace("sensor.", "");
      let g;
      if (/mortgage|heloc|loan|equity/.test(key)) g = "loans";
      else if (v < 0) g = "cards";
      else if (/checking|savings|cash_plus|cash_management/.test(key) && !/hsa/.test(key)) g = "cash";
      else if (/ira|brokerage|401|403|hsa|webull|treasury|fidelity|principal/.test(key)) g = "invested";
      else g = "other";
      let name = h.states[e].attributes.friendly_name || key;
      if (/^[a-z0-9_]+$/.test(name)) name = name.replace(/_/g, " ");
      name = name.replace(/\s*balance$/i, "").replace(/\b([a-z])/g, (m) => m.toUpperCase())
        .replace(/\b(Ira|Hsa|Heloc|Pnc|Bmo|Cd)\b/g, (m) => m.toUpperCase());
      const age = h.states[e.replace(/_balance$/, "_age")]?.state;
      const t = age ? new Date(age).getTime() : NaN;
      const fresh = Number.isFinite(t) ? Date.now() - t < 36 * 3600e3 : null;
      groups[g].push({ name, v, fresh });
    }
    for (const g of Object.values(groups)) g.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    return groups;
  }

  // ------------------------------------------------------------ history
  _maybeFetch() {
    const r = RANGES.find((x) => x.id === this._range);
    const last = this._fetched[r.id] || 0;
    if (Date.now() - last < 10 * 60 * 1000) return;
    this._fetched[r.id] = Date.now();
    const start = new Date(Date.now() - r.days * 864e5).toISOString();
    const id = this._config.net_worth;
    const inv = this._config.invested;
    const pts = (rows) => (rows || [])
      .map((p) => ({ t: typeof p.start === "number" ? p.start : new Date(p.start).getTime(), v: num(p.mean ?? p.state) }))
      .filter((p) => p.v !== null);
    this._invSeries = this._invSeries || {};
    this._hass
      .callWS({
        type: "recorder/statistics_during_period",
        start_time: start,
        statistic_ids: [id, inv],
        period: r.period,
        types: ["mean", "state"],
      })
      .then((res) => {
        this._series[r.id] = pts(res?.[id]);
        this._invSeries[r.id] = pts(res?.[inv]);
        this._render();
      })
      .catch(() => {
        this._series[r.id] = [];
        this._invSeries[r.id] = [];
        this._render();
      });
  }

  _loadBills() {
    if (this._billsAt && Date.now() - this._billsAt < 30 * 60000) return;
    this._billsAt = Date.now();
    const start = new Date(), end = new Date(Date.now() + 35 * 864e5);
    this._hass.callApi("GET", `calendars/${this._config.bills}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`)
      .then((ev) => { this._bills = ev || []; this._render(); })
      .catch(() => { this._bills = []; this._render(); });
  }

  // ------------------------------------------------------------ pieces
  _spark(points, w, h, color, opts = {}) {
    if (!points || points.length < 2) {
      return `<div class="empty" style="height:${h}px">Trend builds as history comes in</div>`;
    }
    const vs = points.map((p) => p.v);
    let lo = Math.min(...vs);
    let hi = Math.max(...vs);
    if (hi - lo < 1) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.12;
    lo -= pad; hi += pad;
    const t0 = points[0].t;
    const t1 = points[points.length - 1].t;
    const x = (t) => ((t - t0) / (t1 - t0 || 1)) * w;
    const y = (v) => h - ((v - lo) / (hi - lo)) * h;
    const pts = points.map((p) => [x(p.t), y(p.v)]);
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const cx = (x0 + x1) / 2;
      d += ` C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
    }
    const gid = "g" + Math.random().toString(36).slice(2, 8);
    const end = pts[pts.length - 1];
    const fmt = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `
      <div class="plot" style="min-height:${h}px"><svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${color}" stop-opacity=".35"/>
          <stop offset="1" stop-color="${color}" stop-opacity="0"/>
        </linearGradient></defs>
        <path d="${d} L${w},${h} L0,${h} Z" fill="url(#${gid})"/>
        <path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linecap="round"/>
      </svg>
      <div class="enddot" style="left:${((end[0] / w) * 100).toFixed(2)}%;top:${((end[1] / h) * 100).toFixed(2)}%;background:${color}"></div></div>
      ${opts.axis ? `<div class="axis"><span>${fmt(t0)}</span><span>${fmt(t1)}</span></div>` : ""}`;
  }

  _change(points) {
    if (!points || points.length < 2) return null;
    const a = points[0].v;
    const live = this._a(this._config.net_worth, "assets") ? this._v(this._config.net_worth) : null;
    const b = live ?? points[points.length - 1].v;
    return { abs: b - a, pct: a ? ((b - a) / Math.abs(a)) * 100 : 0 };
  }

  _chip(chg, label) {
    if (!chg) return "";
    if (!this._revealed) return `<span class="chip muted"><ha-icon icon="mdi:lock-outline"></ha-icon>past ${label} · amounts hidden</span>`;
    const up = chg.abs >= 0;
    const col = up ? MC.pos : MC.neg;
    const pct = this._revealed ? ` (${up ? "+" : "−"}${Math.abs(chg.pct).toFixed(1)}%)` : "";
    return `<span class="chip" style="color:color-mix(in srgb, ${col} 70%, white);background:color-mix(in srgb, ${col} 24%, rgba(0,0,0,.25))">
      ${up ? "▲" : "▼"} ${this._money(chg.abs, { sign: true, compact: true })}${pct}<em>${label}</em></span>`;
  }

  _bigNum(nw, chg) {
    if (this._revealed) return this._money(nw ?? null);
    if (!chg) return "$•••••";
    const up = chg.pct >= 0;
    return `<span style="color:${up ? MC.pos : MC.neg}">${up ? "+" : "−"}${Math.abs(chg.pct).toFixed(1)}%</span>`;
  }

  _monthPct() {
    const n = new Date();
    const days = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    return (n.getDate() / days) * 100;
  }

  _budgetBar(spent, planned, pace, height = 8) {
    const pct = planned > 0 ? (spent / planned) * 100 : 0;
    const over = pct > 100;
    const ahead = pct > pace + 10;
    const col = over ? MC.neg : ahead ? MC.warn : MC.pos;
    return `<div class="bar" style="height:${height}px">
        <div class="fill" style="width:${Math.min(pct, 100).toFixed(1)}%;background:${col}"></div>
        ${pace !== null ? `<div class="pace" style="left:${pace.toFixed(1)}%"></div>` : ""}
      </div>`;
  }

  // ------------------------------------------------------------ render
  _render() {
    if (!this._hass || !this._config) return;
    this._built = true;
    const c = this._config;
    const nw = this._v(c.net_worth);
    const assets = this._a(c.net_worth, "assets");
    const liab = Math.abs(this._a(c.net_worth, "liabilities") ?? 0);
    const cash = this._v(c.cash) ?? 0;
    const inv = this._v(c.invested) ?? 0;
    const other = Math.max((assets ?? 0) - cash - inv, 0);
    const series = this._series[this._range];
    const chg = this._change(series);
    const pace = this._monthPct();
    const spent = this._v(c.spending) ?? 0;
    const planned = this._a(c.spending, "planned") ?? 0;
    const firePct = this._v(c.fire) ?? 0;
    const fireTarget = this._v(c.fire_target);
    const toGo = this._a(c.fire, "to_go");
    const monthName = new Date().toLocaleDateString("en-US", { month: "long" });
    const synced = this._ago(this._s(c.updated)?.state);
    const eye = this._revealed ? "mdi:eye-off-outline" : "mdi:eye-outline";

    let body;
    if (c.mode === "compact" && c.mini) {
      // one-glance strip for the wall panel: net worth change + this month's spending
      const up = chg ? chg.abs >= 0 : true;
      const nwTxt = this._revealed ? this._money(nw, { compact: true }) : chg ? `${up ? "+" : "−"}${Math.abs(chg.pct).toFixed(1)}%` : "—";
      const spTxt = this._revealed ? this._money(spent, { compact: true }) : `${planned ? Math.round((spent / planned) * 100) : 0}%`;
      body = `
        <div class="tap mini2" data-nav="1">
          <div class="m2">
            <span class="label">Net worth</span>
            <b style="color:${this._revealed ? "var(--primary-text-color)" : up ? MC.pos : MC.neg}">${nwTxt}</b>
            <em>${this._revealed && chg ? this._chip(chg, "30d") : "30 days"}</em>
          </div>
          <div class="m2 grow">
            <div class="mrow"><span class="label">${monthName}</span><b>${spTxt}</b></div>
            ${this._budgetBar(spent, planned, pace, 6)}
            <div class="mrow small"><span>${this._revealed ? `of ${this._money(planned, { compact: true })}` : `${Math.round(pace)}% of the month gone`}</span></div>
          </div>
          ${this._eyeBtn(eye)}
        </div>`;
    } else if (c.mode === "compact") {
      const left = planned - spent;
      body = `
        <div class="tap" data-nav="1">
          <div class="row top">
            <div class="label">Net worth</div>
            ${this._eyeBtn(eye)}
          </div>
          <div class="big">${this._bigNum(nw, chg)}</div>
          <div class="sub">${this._chip(chg, "30 days") || `<span class="muted">${synced}</span>`}</div>
          ${c.mini ? "" : `<div class="sparkwrap compact">${this._spark(series, 300, 54, MC.pos)}</div>`}
          <div class="mini">
            <div class="mrow"><span>${monthName} spending</span><b>${this._revealed ? `${this._money(spent)} <i>/ ${this._money(planned)}</i>` : `${planned ? Math.round((spent / planned) * 100) : 0}% <i>of budget</i>`}</b></div>
            ${this._budgetBar(spent, planned, pace, 6)}
            <div class="mrow small"><span>${!this._revealed ? `${Math.round(pace)}% of month gone` : left >= 0 ? `${this._money(left)} left` : `${this._money(-left)} over`}</span>
              <span>FIRE ${firePct.toFixed(1)}%</span></div>
          </div>
        </div>`;
    } else {
      const tot = cash + inv + other || 1;
      const seg = (v, col) => `<div style="flex:${Math.max(v, 0)};background:${col}"></div>`;
      const legend = (name, v, col, total = assets) =>
        `<div class="leg"><span class="dot" style="background:${col}"></span><span>${name}</span><b>${this._amt(v, total, { compact: true, both: true })}</b></div>`;
      const debtW = assets ? Math.min((liab / assets) * 100, 100) : 0;

      const cats = c.categories
        .map((k) => {
          const a = this._v(`sensor.${k.key}_budget_actual`);
          const p = this._v(`sensor.${k.key}_budget_planned`);
          if (a === null && p === null) return "";
          const rem = (p ?? 0) - (a ?? 0);
          const over = rem < 0;
          return `<div class="cat">
              <div class="cicon"><ha-icon icon="${k.icon || "mdi:tag-outline"}"></ha-icon></div>
              <div class="cmain">
                <div class="crow"><span>${k.name}</span>
                  <span class="${over ? "neg" : "muted"}">${!this._revealed ? `${p ? Math.round(((a ?? 0) / p) * 100) : 0}% used` : `${over ? `${this._money(-rem)} over` : `${this._money(rem)} left`} <i>${c.fill ? `of ${this._money(p ?? 0)} ` : ""}· ${p ? Math.round(((a ?? 0) / p) * 100) : 0}%</i>`}</span></div>
                ${this._budgetBar(a ?? 0, p ?? 0, pace, 5)}
                ${this._revealed && !c.fill ? `<div class="crow tiny"><span>${this._money(a ?? 0)} of ${this._money(p ?? 0)}</span></div>` : ""}
              </div></div>`;
        })
        .join("");

      const rentals = c.rentals
        .map((r) => {
          const a = this._v(`sensor.${r.key}_budget_actual`) ?? 0;
          const p = this._v(`sensor.${r.key}_budget_planned`) ?? 0;
          const got = p > 0 && a >= p;
          const late = !got && new Date().getDate() > 5;
          const [txt, col] = got ? ["Received", MC.pos] : late ? ["Not in yet", MC.warn] : ["Due", "var(--secondary-text-color)"];
          return `<div class="rent"><ha-icon icon="mdi:home-city-outline"></ha-icon><span class="rname">${r.name}</span>
            ${this._revealed ? `<span class="muted">${this._money(got ? a : p)}</span>` : ""}
            <span class="pill" style="color:${col};background:color-mix(in srgb, ${col} 16%, transparent)">${txt}</span></div>`;
        })
        .join("");

      const cardsOwed = Math.abs(this._v(c.cards) ?? 0);
      const loans = Math.max(liab - cardsOwed, 0);
      const equity = Math.max(other - loans, 0);
      const daysLeft = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1; })();
      const left = planned - spent;
      const P = {};

      P.hero = `<div class="hero">
          <div class="row top">
            <div class="label">Net worth</div>
            <div class="right">
              <div class="tabs">${RANGES.map((r) => `<button class="tab ${r.id === this._range ? "on" : ""}" data-range="${r.id}">${r.id}</button>`).join("")}</div>
              ${this._eyeBtn(eye)}
            </div>
          </div>
          <div class="big xl">${this._bigNum(nw, chg)}</div>
          <div class="sub">${this._chip(chg, this._range === "All" ? "all time" : this._range.replace("M", " mo").replace("1Y", "1 yr"))}</div>
          <div class="sparkwrap">${this._spark(series, 600, c.chart_height || 120, MC.pos, { axis: true })}</div>
        </div>`;

      // what you own, and the house: equity vs mortgage in calm colors; red only for card balances
      P.assets = `<div class="section">
          <div class="shead"><span>What we own</span><b>${this._revealed ? this._money(assets, { compact: true }) : ""}</b></div>
          <div class="stack">${seg(cash, MC.cash)}${seg(inv, MC.invested)}${seg(other, MC.other)}</div>
          <div class="legend">${legend("Cash", cash, MC.cash)}${legend("Invested", inv, MC.invested)}${legend("Home & property", other, MC.other)}</div>
          ${other > 0 ? `<div class="shead mt"><span>Home equity</span><b>${this._revealed ? `${this._money(equity, { compact: true })} <i>· ${this._share(equity, other)} owned</i>` : `${this._share(equity, other)} <i>owned</i>`}</b></div>
          <div class="stack">${seg(equity, MC.other)}${seg(loans, "color-mix(in srgb, var(--primary-text-color) 22%, transparent)")}</div>
          <div class="legend">${legend("Equity", equity, MC.other, other)}
            <div class="leg"><span class="dot" style="background:color-mix(in srgb, var(--primary-text-color) 40%, transparent)"></span><span>Mortgage & loans</span><b>${this._amt(loans, other, { compact: true, both: true })}</b></div></div>` : ""}
          ${cardsOwed > 50 && !c.fill ? `<div class="crow cardrow"><span><span class="dot" style="background:${MC.debt}"></span>Credit cards</span>
            <b class="neg">${this._revealed ? this._money(-cardsOwed) : "balance due"}</b></div>` : ""}
        </div>`;

      // money in vs money out this month (from Monarch income and expense categories)
      const fin = this._a(c.flow, "income"), fout = this._a(c.flow, "expenses");
      if (fin !== null || fout !== null) {
        const i = fin ?? 0, o = fout ?? 0, max = Math.max(i, o, 1);
        const net = i - o;
        P.flow = `<div class="section">
            <div class="shead"><span>${monthName} so far</span><b class="${this._revealed ? (net < 0 ? "neg" : "pos") : ""}">${this._revealed ? `${this._money(net, { sign: true })}${i ? ` <i>· ${Math.round((o / i) * 100)}% of income spent</i>` : ""}` : i ? `${Math.round((o / i) * 100)}% <i>of income spent</i>` : ""}</b></div>
            <div class="flow"><span>In</span><div class="bar" style="height:10px"><div class="fill" style="width:${(i / max) * 100}%;background:${MC.pos}"></div></div><b>${this._revealed ? this._money(i, { compact: true }) : ""}</b></div>
            <div class="flow"><span>Out</span><div class="bar" style="height:10px"><div class="fill" style="width:${(o / max) * 100}%;background:${MC.warn}"></div></div><b>${this._revealed ? this._money(o, { compact: true }) : ""}</b></div>
          </div>`;
      }

      P.budget = `<div class="section">
          <div class="shead"><span>${monthName} budget</span><b>${this._revealed ? `${this._money(spent)} <i>of ${this._money(planned)} · ${planned ? Math.round((spent / planned) * 100) : 0}%</i>` : `${planned ? Math.round((spent / planned) * 100) : 0}% <i>spent</i>`}</b></div>
          ${this._budgetBar(spent, planned, pace, 10)}
          <div class="crow tiny"><span>${left >= 0
            ? this._revealed ? `${this._money(left)} left · about ${this._money(left / daysLeft)} a day` : `${planned ? Math.round((left / planned) * 100) : 0}% left · ${daysLeft} days to go`
            : this._revealed ? `${this._money(-left)} over` : "Over budget"}</span>
            <span>${Math.round(pace)}% of the month gone</span></div>
          <div class="cats">${cats}</div>
        </div>`;

      if (c.rentals.length) {
        const tiles = c.rentals.map((r) => {
          const a = this._v(`sensor.${r.key}_budget_actual`) ?? 0;
          const p = this._v(`sensor.${r.key}_budget_planned`) ?? 0;
          const got = p > 0 && a >= p;
          const late = !got && new Date().getDate() > 5;
          const [txt, col, ic] = got ? ["Rent in", MC.pos, "mdi:check-circle"] : late ? ["Not in yet", MC.neg, "mdi:alert-circle"] : ["Due by the 5th", "var(--secondary-text-color)", "mdi:clock-outline"];
          return `<div class="rtile" style="--rc:${col}"><div class="rtop"><ha-icon icon="mdi:home-city-outline"></ha-icon><span>${r.name}</span></div>
              <div class="rstat"><ha-icon icon="${ic}"></ha-icon>${txt}</div>
              ${this._revealed ? `<div class="rmoney">${this._money(got ? a : p)}</div>` : ""}</div>`;
        }).join("");
        P.rentals = `<div class="section"><div class="shead"><span>Rentals · ${monthName}</span></div><div class="rtiles">${tiles}</div></div>`;
      }

      if (c.bills) {
        const list = (this._bills || []).slice(0, c.bills_count || 5).map((e) => {
          const st = e.start?.dateTime || e.start?.date;
          const d = e.start?.date && !e.start?.dateTime ? new Date(st + "T00:00") : new Date(st);
          const days = Math.round((new Date(d.toDateString()) - new Date(new Date().toDateString())) / 864e5);
          const when = days === 0 ? "Today" : days === 1 ? "Tomorrow" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
          const amt = String(e.description || "").match(/\$\s?[\d,]+(\.\d+)?/)?.[0];
          return `<div class="bill ${days <= 2 ? "soon" : ""}"><span class="bdate">${when}</span><span class="bname">${e.summary}</span>
            <b>${this._revealed && amt ? amt.replace(/\s/g, "") : ""}</b></div>`;
        }).join("");
        P.bills = `<div class="section"><div class="shead"><span>Upcoming bills</span></div>
          ${this._bills === null ? `<div class="muted small">Loading…</div>` : list || `<div class="muted small">Nothing due in the next month</div>`}</div>`;
      }

      P.fire = `<div class="section">
          <div class="shead"><span>Financial independence</span><b>${firePct.toFixed(1)}%</b></div>
          <div class="bar" style="height:8px"><div class="fill" style="width:${Math.min(firePct, 100)}%;background:linear-gradient(90deg, ${MC.accent}, ${MC.pos})"></div></div>
          <div class="crow tiny"><span>${this._revealed ? `${this._money(inv, { compact: true })} of ${this._money(fireTarget, { compact: true })} invested` : "Invested toward the goal"}</span>
            <span>${this._revealed ? `${this._money(toGo, { compact: true })} to go` : ""}</span></div>
        </div>`;

      // investments: total, trend chart for the same range as net worth, and each account's share
      {
        const g = this._accounts().invested;
        if (g.length) {
          const tot = g.reduce((n, a) => n + a.v, 0) || 1;
          const iser = (this._invSeries || {})[this._range];
          const ichg = this._change(iser);
          const rlabel = this._range === "All" ? "all time" : this._range.replace("M", " mo").replace("1Y", "1 yr");
          const rows = g.map((a) => `<div class="inv"><span class="iname">${a.name}</span>
              <div class="bar" style="height:6px"><div class="fill" style="width:${((a.v / tot) * 100).toFixed(1)}%;background:${MC.invested}"></div></div>
              <b>${this._amt(a.v, tot, { compact: true, both: true })}</b></div>`).join("");
          P.investments = `<div class="section investsec">
            <div class="row top"><div class="label">Investments</div></div>
            <div class="big">${this._revealed ? this._money(tot) : ichg ? `${ichg.abs >= 0 ? "+" : "−"}${Math.abs(ichg.pct).toFixed(1)}%` : ""}</div>
            <div class="sub">${this._chip(ichg, rlabel)}</div>
            ${c.invest_chart === false ? "" : `<div class="sparkwrap">${this._spark(iser, 600, c.invest_chart_height || 80, MC.invested, { axis: false })}</div>`}
            <div class="invs">${rows}</div></div>`;
        }
      }

      // balances: one line per group (tap a line to list its accounts) plus home equity
      {
        const g = this._accounts();
        const groups = [["cash", "Cash", MC.cash, assets], ["other", "Home & property", MC.other, assets],
          ["cards", "Credit cards", MC.debt, liab], ["loans", "Mortgages & loans", "color-mix(in srgb, var(--primary-text-color) 45%, transparent)", liab]]
          .filter(([k]) => g[k].length && !(c.accounts_skip || []).includes(k));
        const lines = groups.map(([k, label, col, tot]) => {
          const sum = g[k].reduce((n, a) => n + a.v, 0);
          const open = this._openGroup === k;
          const items = open ? g[k].map((a) => `<div class="bsub"><span>${a.name}</span><b class="${a.v < 0 ? "neg" : ""}">${this._amt(a.v, tot)}</b></div>`).join("") : "";
          return `<button class="bline" data-group="${k}"><span class="dot" style="background:${col}"></span><span class="bl">${label} <i>· ${g[k].length}</i></span>
              <b class="${sum < 0 && k === "cards" ? "neg" : ""}">${this._amt(sum, tot, { compact: true, both: true })}</b></button>${items}`;
        }).join("");
        const eq = other > 0 ? `<div class="bline static"><span class="dot" style="background:${MC.other}"></span><span class="bl">Home equity</span>
            <b>${this._revealed ? `${this._money(equity, { compact: true })} <i>${this._share(equity, other)} owned</i>` : `${this._share(equity, other)} <i>owned</i>`}</b></div>` : "";
        P.balances = `<div class="section"><div class="shead"><span>Balances</span><b>${this._revealed ? this._money(nw, { compact: true }) : ""}</b></div>${lines}${eq}</div>`;
      }

      P.accounts = this._accountsHtml(assets, liab);
      P.foot = `<div class="foot"><ha-icon icon="mdi:cloud-sync-outline"></ha-icon><span>Monarch · ${synced}</span>
        ${this._canReveal || !c.privacy ? "" : `<span class="lock"><ha-icon icon="mdi:lock-outline"></ha-icon>Amounts hidden on this screen</span>`}</div>`;

      body = c.parts.map((k) => P[k] || "").join("");
    }

    this.shadowRoot.innerHTML = `<style>${this._css()}</style><ha-card class="${c.mode} ${c.fill ? "fill" : ""}">${body}</ha-card>`;
    this._wire();
  }

  _eyeBtn(icon) {
    if (!this._config.privacy || !this._canReveal) return "";
    return `<button class="icon eye" title="${this._revealed ? "Hide amounts" : "Show amounts"}"><ha-icon icon="${icon}"></ha-icon></button>`;
  }

  _accountsHtml(assets, liab) {
    const g = this._accounts();
    const order = [
      ["cash", "Cash", MC.cash, assets],
      ["invested", "Investments", MC.invested, assets],
      ["other", "Property & other", MC.other, assets],
      ["cards", "Credit cards", MC.debt, liab],
      ["loans", "Mortgages & loans", MC.debt, liab],
    ];
    const skip = this._config.accounts_skip || [];
    const total = order.reduce((n, [k]) => n + g[k].length, 0);
    if (!total) return "";
    const rows = order
      .filter(([k]) => g[k].length && !skip.includes(k))
      .map(([k, label, col, tot]) => {
        const sum = g[k].reduce((n, a) => n + a.v, 0);
        const items = g[k]
          .map((a) => `<div class="acct"><span class="sync" style="background:${a.fresh === null ? "var(--secondary-text-color)" : a.fresh ? MC.pos : MC.warn}"></span>
              <span class="aname">${a.name}</span><b class="${a.v < 0 ? "neg" : ""}">${this._amt(a.v, tot)}</b></div>`)
          .join("");
        return `<div class="agroup"><div class="ahead"><span class="dot" style="background:${col}"></span><span>${label}</span>
          <b>${this._amt(sum, tot, { both: true })}</b></div>${items}</div>`;
      })
      .join("");
    return `<div class="section">
        <button class="shead toggle" data-accts="1"><span>Accounts <i>· ${total}</i></span>
          <ha-icon icon="${this._showAccts ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon></button>
        ${this._showAccts ? `<div class="accts">${rows}</div>` : ""}
      </div>`;
  }

  _wire() {
    const root = this.shadowRoot;
    root.querySelectorAll(".eye").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        mcSetReveal(!this._revealed);
      })
    );
    root.querySelectorAll(".tab").forEach((b) =>
      b.addEventListener("click", () => {
        this._range = b.dataset.range;
        this._render();
        this._maybeFetch();
      })
    );
    root.querySelectorAll("[data-group]").forEach((b) => b.addEventListener("click", () => {
      this._openGroup = this._openGroup === b.dataset.group ? null : b.dataset.group;
      this._render();
    }));
    root.querySelector("[data-accts]")?.addEventListener("click", () => {
      this._showAccts = !this._showAccts;
      this._render();
    });
    const nav = root.querySelector("[data-nav]");
    if (nav && this._config.navigate) {
      nav.addEventListener("click", () => {
        history.pushState(null, "", this._config.navigate);
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      });
    }
  }

  _css() {
    return `
      :host { display:block; }
      ha-card { padding: 18px 18px 14px; border-radius: var(--ha-card-border-radius, 24px); overflow:hidden;
        color: var(--primary-text-color); font-variant-numeric: tabular-nums; }
      ha-card.compact { padding: 14px 16px 14px; cursor:pointer; }
      .row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
      .right { display:flex; align-items:center; gap:6px; }
      .label { font-size: 13px; font-weight:600; letter-spacing:.06em; text-transform:uppercase; color: var(--secondary-text-color); }
      .big { font-size: 30px; font-weight: 700; letter-spacing: -.02em; margin-top: 2px; line-height:1.15; }
      .big.xl { font-size: 40px; }
      .sub { margin-top: 6px; min-height: 22px; }
      .chip { display:inline-flex; align-items:center; gap:4px; font-size: 13px; font-weight:700; padding: 3px 9px; border-radius: 99px; }
      .chip em { font-style:normal; font-weight:500; opacity:.75; margin-left:4px; color: var(--secondary-text-color); }
      .muted { color: var(--secondary-text-color); }
      .neg { color: ${MC.neg}; }
      i { font-style:normal; color: var(--secondary-text-color); font-weight:500; }
      button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; }
      .icon { width: 34px; height: 34px; border-radius: 50%; display:grid; place-items:center;
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .icon ha-icon { --mdc-icon-size: 18px; color: var(--secondary-text-color); }
      .tabs { display:flex; padding: 3px; border-radius: 99px; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .tab { font-size: 12px; font-weight:600; padding: 5px 10px; border-radius: 99px; color: var(--secondary-text-color); }
      .tab.on { background: color-mix(in srgb, var(--primary-text-color) 16%, transparent); color: var(--primary-text-color); }
      .sparkwrap { position:relative; margin: 10px -2px 0; }
      .sparkwrap.compact { margin-top: 6px; }
      .plot { position:relative; height: 0; }
      .spark { width:100%; height:100%; position:absolute; inset:0; display:block; overflow:visible; }
      /* page columns: the chart grows to fill the left column */
      ha-card.fill { display:flex; flex-direction:column; }
      ha-card.fill > .hero { flex: 1; display:flex; flex-direction:column; min-height: 0; }
      ha-card.fill > .hero .sparkwrap { flex: 1; display:flex; flex-direction:column; }
      ha-card.fill > .hero .plot { flex: 1; }
      ha-card.fill > .investsec { flex: 1.15; display:flex; flex-direction:column; min-height: 0; }
      ha-card.fill > .investsec .sparkwrap { flex: 1; display:flex; flex-direction:column; margin-bottom: 12px; }
      ha-card.fill > .investsec .plot { flex: 1; min-height: 50px !important; }
      ha-card.fill > .hero .plot { min-height: 60px !important; }
      .investsec .sub { margin-top: 4px; }
      .investsec .invs { gap: 7px; }
      ha-card.fill .accts { gap: 10px; margin-top: 8px; }
      ha-card.fill .cats { gap: 10px; }
      ha-card.fill .cicon { width: 30px; height: 30px; border-radius: 10px; }
      ha-card.fill .acct { padding: 4px 0 4px 2px; font-size: 13px; }
      ha-card.fill .ahead { margin-bottom: 2px; }
      .investsec .big { font-size: 26px; }
      .enddot { position:absolute; width:9px; height:9px; border-radius:50%; transform: translate(-50%,-50%);
        box-shadow: 0 0 0 4px color-mix(in srgb, ${MC.pos} 25%, transparent); }
      .axis { display:flex; justify-content:space-between; font-size:11px; color: var(--secondary-text-color); margin-top:6px; }
      .empty { display:grid; place-items:center; font-size: 12px; color: var(--secondary-text-color);
        border: 1px dashed color-mix(in srgb, var(--primary-text-color) 18%, transparent); border-radius: 12px; }
      .section { margin-top: 16px; padding-top: 14px; border-top: 1px solid color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
      .shead { display:flex; justify-content:space-between; align-items:baseline; font-size: 14px; font-weight:600; margin-bottom: 9px; }
      .shead b { font-size: 16px; }
      .shead.mt { margin-top: 14px; }
      .stack { display:flex; gap: 3px; height: 12px; border-radius: 99px; overflow:hidden; }
      .stack > div { border-radius: 3px; min-width: 3px; }
      .stack.thin { height: 8px; background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); border-radius:99px; }
      .legend { display:flex; flex-wrap:wrap; gap: 6px 18px; margin-top: 9px; }
      .leg { display:flex; align-items:center; gap:6px; font-size: 12.5px; color: var(--secondary-text-color); }
      .leg b { color: var(--primary-text-color); font-weight:600; }
      .dot { width:8px; height:8px; border-radius: 50%; }
      .bar { position:relative; border-radius: 99px; background: color-mix(in srgb, var(--primary-text-color) 9%, transparent); overflow:visible; }
      .bar .fill { height:100%; border-radius: 99px; }
      .bar .pace { position:absolute; top:-3px; bottom:-3px; width:2px; border-radius:2px; background: var(--primary-text-color); opacity:.55; }
      .crow { display:flex; justify-content:space-between; gap:8px; font-size: 13.5px; }
      .crow.tiny { font-size: 12px; color: var(--secondary-text-color); margin-top: 6px; }
      .cats { margin-top: 12px; display:grid; gap: 12px; }
      .cat { display:flex; gap: 12px; align-items:center; }
      .cicon { width:34px; height:34px; flex:none; border-radius: 11px; display:grid; place-items:center;
        background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .cicon ha-icon { --mdc-icon-size: 18px; }
      .cmain { flex:1; min-width:0; }
      .cmain .crow:first-child { margin-bottom: 6px; font-weight:600; }
      .cmain .crow.tiny { margin-top: 4px; }
      .rent { display:flex; align-items:center; gap:10px; font-size: 13.5px; padding: 6px 0; }
      .rent ha-icon { --mdc-icon-size: 18px; color: var(--secondary-text-color); }
      .rname { flex:1; font-weight:600; }
      .pill { font-size: 12px; font-weight:700; padding: 3px 9px; border-radius: 99px; }
      .foot { display:flex; align-items:center; gap:6px; margin-top: 16px; font-size: 11.5px; color: var(--secondary-text-color); }
      .foot ha-icon { --mdc-icon-size: 14px; }
      .chip.muted { background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); font-weight:500; font-size:12px; }
      .chip ha-icon { --mdc-icon-size: 14px; }
      .toggle { width:100%; display:flex; margin-bottom:0; }
      .toggle ha-icon { --mdc-icon-size: 20px; color: var(--secondary-text-color); }
      .accts { display:grid; gap: 14px; margin-top: 12px; }
      .ahead { display:flex; align-items:center; gap:8px; font-size: 13px; font-weight:600; color: var(--secondary-text-color);
        text-transform: uppercase; letter-spacing:.05em; margin-bottom: 4px; }
      .ahead b { margin-left:auto; color: var(--primary-text-color); letter-spacing:0; }
      .acct { display:flex; align-items:center; gap: 10px; font-size: 13.5px; padding: 6px 0 6px 2px;
        border-bottom: 1px solid color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
      .acct:last-child { border-bottom: 0; }
      .aname { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .acct b { font-weight:600; }
      .sync { width:6px; height:6px; border-radius:50%; flex:none; }
      .mini2 { display:flex; align-items:center; gap: 18px; }
      .m2 { display:flex; flex-direction:column; gap: 4px; }
      .m2 b { font-size: 26px; font-weight: 700; line-height: 1.1; }
      .m2 em { font-style: normal; font-size: 12px; color: var(--secondary-text-color); }
      .m2.grow { flex: 1; min-width: 0; }
      .m2.grow b { font-size: 15px; }
      .mini { margin-top: 12px; display:grid; gap: 7px; }
      .mrow { display:flex; justify-content:space-between; font-size: 13px; }
      .mrow.small { font-size: 12px; color: var(--secondary-text-color); gap: 8px; }
      .mrow .label { white-space: nowrap; }
      .mrow { gap: 8px; } .mrow b { white-space: nowrap; } .mshort { display:none; }
      @container (max-width: 560px) { .mlong, .mfire { display:none; } .mshort { display:inline; } }
      @container (max-width: 720px) { .long { display:none; } .mini2 { gap: 14px; } }
      .mrow.small span { min-width: 0; }
      :host([fill]), :host(.fill) { height: 100%; }
      ha-card.fill { height: 100%; box-sizing: border-box; overflow-y: auto; scrollbar-width: none; }
      ha-card.fill::-webkit-scrollbar { display: none; }
      ha-card > .section:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
      .pos { color: ${MC.pos}; }
      .cardrow { margin-top: 12px; align-items: center; }
      .cardrow span { display:flex; align-items:center; gap: 8px; }
      .flow { display:grid; grid-template-columns: 34px 1fr auto; align-items:center; gap: 10px; font-size: 13px; margin-top: 8px; }
      .flow span { color: var(--secondary-text-color); font-weight: 600; }
      .flow b { min-width: 52px; text-align: right; }
      .rtiles { display:grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; }
      .rtile { padding: 12px; border-radius: 16px; background: color-mix(in srgb, var(--rc) 12%, color-mix(in srgb, var(--primary-text-color) 5%, transparent));
        border: 1px solid color-mix(in srgb, var(--rc) 30%, transparent); }
      .rtop { display:flex; align-items:center; gap: 6px; font-size: 13px; font-weight: 600; }
      .rtop ha-icon { --mdc-icon-size: 16px; color: var(--secondary-text-color); }
      .rstat { display:flex; align-items:center; gap: 5px; margin-top: 8px; font-size: 14px; font-weight: 700; color: color-mix(in srgb, var(--rc) 70%, white); }
      .rstat ha-icon { --mdc-icon-size: 17px; }
      .rmoney { margin-top: 2px; font-size: 12.5px; color: var(--secondary-text-color); }
      .bill { display:grid; grid-template-columns: 92px 1fr auto; gap: 8px; align-items:center; font-size: 13.5px; padding: 7px 0;
        border-bottom: 1px solid color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
      .bill:last-child { border-bottom: 0; }
      .bdate { font-size: 12px; color: var(--secondary-text-color); font-weight: 600; }
      .bill.soon .bdate { color: ${MC.warn}; }
      .bname { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight: 600; }
      .small { font-size: 12.5px; }
      .bline { width:100%; display:flex; align-items:center; gap: 9px; padding: 5px 0; font-size: 13.5px; text-align:left;
        border-bottom: 1px solid color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
      .bline .bl { flex:1; min-width:0; font-weight: 600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .bline b { white-space: nowrap; }
      .bline.static { border-bottom: 0; }
      .bsub { display:flex; justify-content:space-between; gap: 8px; padding: 4px 0 4px 17px; font-size: 12.5px; color: var(--secondary-text-color); }
      .bsub b { color: var(--primary-text-color); font-weight: 600; }
      ha-card.fill .rtile { padding: 9px 11px; }
      ha-card.fill .rstat { margin-top: 5px; font-size: 13px; }
      ha-card.fill .rtop { white-space: nowrap; overflow: hidden; }
      ha-card.fill .rtop span { overflow:hidden; text-overflow: ellipsis; }
      ha-card.fill .bill { padding: 5px 0; }
      .invs { display:grid; gap: 9px; }
      .inv { display:grid; grid-template-columns: minmax(0, 1.2fr) minmax(40px, 1fr) auto; align-items:center; gap: 10px; font-size: 13.5px; }
      .iname { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight: 600; }
      .inv b { text-align: right; white-space: nowrap; }
      .foot .lock { margin-left: auto; display:flex; align-items:center; gap: 4px; }
    `;
  }
}

customElements.define("money-card", MoneyCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "money-card", name: "Money Card", description: "Household finances from Monarch Money" });
