/*
 * Star Jar Card v2 for Home Assistant
 * A kid-friendly sticker chart: every star fills a slot, every 10 stars is a prize.
 * Celebrates on every tablet and phone the moment a star is given (confetti,
 * a big star, the child's name and a chime), with a bigger party for prizes.
 *
 * Built for the Herrmann house. No dependencies.
 *
 * Config:
 *   type: custom:star-jar-card
 *   child: parker                       # key used by the star_jar scripts
 *   name: Parker
 *   color: "#22C55E"
 *   avatar: "🦖"                        # emoji, or leave out and set person:
 *   person: person.parker               # optional, uses the person's photo
 *   stars_entity: counter.parker_stars   # stars in the jar right now (0-9)
 *   prizes_entity: counter.parker_prizes_waiting
 *   total_entity: counter.parker_total_stars   # optional, all-time count
 *   goal: 10
 *   sound: true
 *   fullscreen: true                    # celebrate across the whole screen
 *   show_controls: true                 # parent buttons on the card
 */

const STAR_PATH =
  "M12 2.6l2.83 5.74 6.33.92-4.58 4.47 1.08 6.31L12 17.06l-5.66 2.98 1.08-6.31L2.84 9.26l6.33-.92z";

const SJC_PARTY_CSS = `
        /* celebration layer */
        .sjc-party { position:fixed; inset:0; z-index:2147483000; pointer-events:none; display:none; }
                .sjc-party.on { display:block; }
        .sjc-party .dim { position:absolute; inset:0; background: radial-gradient(circle at 50% 45%, color-mix(in srgb, var(--kid) 35%, transparent), rgba(0,0,0,.35)); animation: sjc-fade 2.6s ease forwards; }
        .sjc-party canvas { position:absolute; inset:0; width:100%; height:100%; }
        .sjc-party .hero { position:absolute; left:50%; top:42%; transform: translate(-50%,-50%); text-align:center; width:100%; }
        .sjc-party .hero svg { width:min(46vw, 300px); height:min(46vw, 300px); animation: sjc-pop 2.6s cubic-bezier(.2,1.5,.4,1) forwards; filter: drop-shadow(0 10px 30px rgba(245,165,36,.7)); }
                .sjc-party .words { font-family: ui-rounded, "SF Pro Rounded", system-ui, sans-serif; font-weight:900; color:#fff;
               font-size: clamp(30px, 7vw, 64px); text-shadow: 0 4px 0 var(--kid), 0 8px 24px rgba(0,0,0,.35);
               animation: sjc-rise 2.6s ease forwards; letter-spacing:-.5px; }

        .sjc-party .gift { display:block; font-size:min(40vw, 260px); animation: sjc-pop 3.4s cubic-bezier(.2,1.5,.4,1) forwards; }
        @keyframes sjc-pop { 0% { transform: scale(0) rotate(-40deg); opacity:0 } 25% { transform: scale(1.15) rotate(8deg); opacity:1 }
                         40% { transform: scale(1) rotate(0) } 80% { transform: scale(1); opacity:1 } 100% { transform: scale(.6) translateY(40px); opacity:0 } }
        @keyframes sjc-rise { 0%,15% { opacity:0; transform: translateY(20px) } 30% { opacity:1; transform:none } 80% { opacity:1 } 100% { opacity:0 } }
        @keyframes sjc-fade { 0% { opacity:0 } 15% { opacity:1 } 80% { opacity:1 } 100% { opacity:0 } }
`;

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

class StarJarCard extends HTMLElement {
  setConfig(config) {
    if (!config.child) throw new Error("star-jar-card: 'child' is required");
    this._config = {
      goal: 10,
      sound: true,
      fullscreen: true,
      show_controls: true,
      color: "#3B82F6",
      ...config,
    };
    const c = this._config.child;
    this._config.stars_entity ||= `counter.${c}_stars`;
    this._config.prizes_entity ||= `counter.${c}_prizes_waiting`;
    this._config.total_entity ||= `counter.${c}_total_stars`;
    this._config.name ||= c.charAt(0).toUpperCase() + c.slice(1);
    this._last = null;
    this._armed = {};
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._build();
  }

  getCardSize() {
    return 6;
  }

  getGridOptions() {
    return { columns: 6, min_columns: 6, rows: "auto" };
  }

  // Emoji sit at different heights in each font (Apple vs Android). Draw the emoji on a
  // canvas, crop to its actual ink, and show that picture centered in the circle.
  _centerEmoji(el) {
    if (!el) return;
    try {
      const txt = el.textContent;
      const S = 160;
      const cv = document.createElement("canvas");
      cv.width = cv.height = S;
      const c = cv.getContext("2d", { willReadFrequently: true });
      c.font = `${S * 0.6}px ${getComputedStyle(el).fontFamily}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(txt, S / 2, S / 2);
      const d = c.getImageData(0, 0, S, S).data;
      let x0 = S, y0 = S, x1 = -1, y1 = -1;
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++)
          if (d[(y * S + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) return;
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      const out = document.createElement("canvas");
      out.width = w; out.height = h;
      out.getContext("2d").drawImage(cv, x0, y0, w, h, 0, 0, w, h);
      const img = document.createElement("img");
      img.className = "emoimg";
      img.alt = txt;
      img.src = out.toDataURL();
      img.style.cssText = `width:${this._config.avatar_scale || 62}%;height:${this._config.avatar_scale || 62}%;object-fit:contain;`;
      el.replaceWith(img);
    } catch (err) { /* keep the plain emoji */ }
  }

  set hass(hass) {
    this._hass = hass;
    const cfg = this._config;
    const num = (id) => {
      const s = hass.states[id];
      const v = s ? parseInt(s.state, 10) : 0;
      return Number.isFinite(v) ? v : 0;
    };
    const now = {
      stars: num(cfg.stars_entity),
      prizes: num(cfg.prizes_entity),
      total: hass.states[cfg.total_entity] ? num(cfg.total_entity) : null,
    };
    const prev = this._last;
    this._last = now;
    this._render(now);
    if (prev) {
      if (now.prizes > prev.prizes) this._celebrate("prize");
      else if (now.stars > prev.stars) this._celebrate("star", now.stars);
    }
  }

  // ---------- layout ----------

  _build() {
    const cfg = this._config;
    const slots = Array.from({ length: cfg.goal }, (_, i) => {
      const gift = i === cfg.goal - 1 ? `<span class="gift">🎁</span>` : "";
      return `<div class="slot" data-i="${i}">${gift}
        <svg viewBox="0 0 24 24" class="star"><defs>
          <linearGradient id="g${i}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#FFE57A"/><stop offset="1" stop-color="#F5A524"/>
          </linearGradient></defs>
          <path d="${STAR_PATH}" fill="url(#g${i})" stroke="#E08A00" stroke-width="0.8" stroke-linejoin="round"/>
          <path d="M9.2 7.6l1.3-2.6" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".8"/>
        </svg>
        <svg viewBox="0 0 24 24" class="empty"><path d="${STAR_PATH}" fill="none" stroke-width="1.3"
          stroke-dasharray="2.2 1.6" stroke-linejoin="round"/></svg>
      </div>`;
    }).join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host { --kid: ${cfg.color}; display:block; }
        ha-card {
          position: relative; overflow: hidden; border-radius: 28px; padding: 18px 18px 16px;
          background:
            radial-gradient(120% 80% at 0% 0%, color-mix(in srgb, var(--kid) 22%, transparent), transparent 60%),
            radial-gradient(90% 70% at 100% 100%, color-mix(in srgb, #F5A524 14%, transparent), transparent 60%),
            var(--ha-card-background, var(--card-background-color, #fff));
          -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none);
          backdrop-filter: var(--ha-card-backdrop-filter, none);
          border: 1px solid rgba(255,255,255,.14);
          font-family: ui-rounded, "SF Pro Rounded", "Nunito", "Quicksand", system-ui, sans-serif;
          color: var(--primary-text-color);
          container-type: inline-size;
        }
        .head { display:flex; align-items:center; gap:14px; }
        .name { white-space: nowrap; }
        .avatar {
          width:64px; height:64px; border-radius:50%; flex:none; display:grid; place-items:center;
          font-size:38px; background: color-mix(in srgb, var(--kid) 25%, rgba(255,255,255,.1));
          box-shadow: 0 0 0 4px var(--kid); overflow:hidden;
        }
        .avatar img { width:100%; height:100%; object-fit:cover; }
        .avatar img.emoimg { object-fit: contain; }
        .avatar .emo { display:block; line-height:1; text-align:center; width:100%; }
        .who { flex:1; min-width:0; }
        .name { font-size:32px; font-weight:800; letter-spacing:-.5px; color: var(--kid); line-height:1.05; }
        .count { font-size:17px; opacity:.85; font-weight:800; margin-top:2px; display:flex; align-items:center; gap:6px; }
        .count svg { width:22px; height:22px; }
        .prizes {
          position:relative; width:74px; height:74px; border-radius:22px; flex:none; display:none;
          place-items:center; font-size:44px; cursor:pointer; border:none;
          background: linear-gradient(145deg, #FFF3C4, #FFD166); box-shadow: 0 8px 22px rgba(245,165,36,.45);
          animation: wiggle 1.6s ease-in-out infinite;
        }
        .prizes.on { display:grid; }
        .prizes .n {
          position:absolute; top:-8px; right:-8px; min-width:30px; height:30px; padding:0 6px; border-radius:15px;
          background: var(--kid); color:#fff; font-size:18px; font-weight:900; display:grid; place-items:center;
          box-shadow: 0 0 0 3px var(--card-background-color, #fff);
        }
        /* narrower cards (three jars on the 11" iPad): shrink the header so the name fits */
        @container (max-width: 560px) {
          .head { gap: 10px; }
          .avatar { width:54px; height:54px; font-size:32px; }
          .name { font-size: 27px; }
          .count { font-size: 15px; }
          .prizes { width:58px; height:58px; border-radius:18px; font-size:34px; }
          .prizes .n { min-width:26px; height:26px; font-size:15px; }
        }
        @container (max-width: 470px) { .name { font-size: 24px; } }
        .prizes .tip { position:absolute; bottom:-22px; font-size:11px; font-weight:800; white-space:nowrap; color: var(--secondary-text-color); }
        .grid { display:grid; grid-template-columns: repeat(5, 1fr); gap:10px; margin: 18px 0 12px; }
        .slot {
          position:relative; aspect-ratio:1; border-radius:20px; display:grid; place-items:center;
          background: color-mix(in srgb, var(--kid) 14%, rgba(255,255,255,.06));
          box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--kid) 35%, transparent);
        }
        .slot svg { position:absolute; width:78%; height:78%; }
        .slot .empty path { stroke: color-mix(in srgb, var(--kid) 55%, transparent); }
        .slot .star { opacity:0; transform: scale(.2); transition: opacity .25s, transform .35s cubic-bezier(.3,1.6,.5,1); filter: drop-shadow(0 3px 4px rgba(224,138,0,.35)); }
        .slot.on .star { opacity:1; transform: scale(1); }
        .slot.on .empty { opacity:0; }
        .slot.on { background: color-mix(in srgb, #FFD166 30%, rgba(255,255,255,.08)); box-shadow: inset 0 0 0 2px #F5C04A, 0 0 18px rgba(255,209,102,.35); }
        .slot.stamp .star { animation: stamp .9s cubic-bezier(.2,1.6,.4,1); }
        .slot.stamp::after {
          content:""; position:absolute; inset:-6px; border-radius:24px; border:4px solid #FFD166;
          animation: ring .9s ease-out forwards;
        }
        .gift { position:absolute; font-size:30px; opacity:.35; filter: grayscale(.3); }
        .slot.on .gift { opacity:0; }
        .msg { text-align:center; font-size:26px; font-weight:900; letter-spacing:-.3px; display:flex; justify-content:center; align-items:center; gap:8px; }
        .msg .big { color: var(--kid); font-size:34px; }
        .ctrl { display:flex; gap:10px; margin-top:14px; }
        .ctrl button {
          border:none; cursor:pointer; font: inherit; font-weight:900; border-radius:20px; height:64px;
          display:flex; align-items:center; justify-content:center; gap:8px; -webkit-tap-highlight-color: transparent;
          transition: transform .12s;
        }
        .ctrl button:active { transform: scale(.96); }
        .add { flex:1; font-size:24px; color:#fff; background: linear-gradient(145deg, color-mix(in srgb, var(--kid) 70%, #fff), var(--kid));
               box-shadow: 0 10px 22px color-mix(in srgb, var(--kid) 40%, transparent); }
        .add svg { width:30px; height:30px; }
        .sub { width:64px; font-size:30px; color: var(--primary-text-color); background: rgba(127,127,127,.18); }
        .sub.armed, .prizes.armed { outline: 3px solid #EF4444; }
        .hint { text-align:center; font-size:13px; font-weight:700; color:#EF4444; height:16px; margin-top:6px; }

        @keyframes stamp { 0% { transform: scale(2.4) rotate(-25deg); opacity:0 } 60% { transform: scale(.85) rotate(6deg); opacity:1 } 100% { transform: scale(1) rotate(0) } }
        @keyframes ring { 0% { opacity:1; transform: scale(.7) } 100% { opacity:0; transform: scale(1.35) } }
        @keyframes pop { 0% { transform: scale(0) rotate(-40deg); opacity:0 } 25% { transform: scale(1.15) rotate(8deg); opacity:1 }
                         40% { transform: scale(1) rotate(0) } 80% { transform: scale(1); opacity:1 } 100% { transform: scale(.6) translateY(40px); opacity:0 } }
        @keyframes rise { 0%,15% { opacity:0; transform: translateY(20px) } 30% { opacity:1; transform:none } 80% { opacity:1 } 100% { opacity:0 } }
        @keyframes fade { 0% { opacity:0 } 15% { opacity:1 } 80% { opacity:1 } 100% { opacity:0 } }
        @keyframes wiggle { 0%,100% { transform: rotate(0) } 10% { transform: rotate(-8deg) } 20% { transform: rotate(8deg) } 30% { transform: rotate(0) } }
        @media (prefers-reduced-motion: reduce) {
          .prizes, .slot.stamp .star, .slot.stamp::after { animation:none }
        }
      </style>
      <ha-card>
        <div class="head">
          <div class="avatar"></div>
          <div class="who">
            <div class="name">${cfg.name}</div>
            <div class="count"><svg viewBox="0 0 24 24"><path d="${STAR_PATH}" fill="#F5A524"/></svg><span class="c"></span></div>
          </div>
          <button class="prizes" title="Prize given"><span>🎁</span><span class="n"></span><span class="tip">tap when given</span></button>
        </div>
        <div class="grid">${slots}</div>
        <div class="msg"></div>
        ${cfg.show_controls ? `<div class="ctrl">
            <button class="add"><svg viewBox="0 0 24 24"><path d="${STAR_PATH}" fill="#fff"/></svg> Star!</button>
            <button class="sub" title="Take a star away">−</button>
          </div><div class="hint"></div>` : ""}
      </ha-card>`;

    const $ = (s) => this.shadowRoot.querySelector(s);
    this._el = {
      avatar: $(".avatar"), count: $(".count .c"), prizes: $(".prizes"), prizesN: $(".prizes .n"),
      slots: [...this.shadowRoot.querySelectorAll(".slot")], msg: $(".msg"), hint: $(".hint"),
      sub: $(".sub"),
    };
    // The celebration lives on <body> so it can cover the whole screen
    // (cards with blur/transform would otherwise trap a fixed overlay).
    if (!document.getElementById("sjc-style")) {
      const st = document.createElement("style");
      st.id = "sjc-style";
      st.textContent = SJC_PARTY_CSS;
      document.head.appendChild(st);
    }
    const party = document.createElement("div");
    party.className = "sjc-party";
    party.style.setProperty("--kid", cfg.color);
    party.innerHTML = `<div class="dim"></div><canvas></canvas><div class="hero"></div>`;
    this._el.party = party;
    this._el.canvas = party.querySelector("canvas");
    this._el.hero = party.querySelector(".hero");

    const unlockAudio = () => this._audio();
    this.shadowRoot.addEventListener("pointerdown", unlockAudio, { passive: true });

    $(".add")?.addEventListener("click", () => this._call("star_jar_add"));
    this._el.sub?.addEventListener("click", () =>
      this._twoTap("sub", this._el.sub, "Tap − again to take a star away", () => this._call("star_jar_remove")));
    this._el.prizes.addEventListener("click", () =>
      this._twoTap("prize", this._el.prizes, "Tap 🎁 again when the prize is given", () => this._call("star_jar_prize_given")));
  }

  _render({ stars, prizes, total }) {
    const cfg = this._config;
    const e = this._el;
    // avatar: person photo if available, else emoji, else initial
    const p = cfg.person && this._hass.states[cfg.person];
    const pic = p && p.attributes.entity_picture;
    const want = pic ? `img:${pic}` : `txt:${cfg.avatar || cfg.name[0]}`;
    if (e.avatar.dataset.v !== want) {
      e.avatar.dataset.v = want;
      if (!pic) requestAnimationFrame(() => this._centerEmoji(e.avatar.querySelector(".emo")));
      e.avatar.innerHTML = pic ? `<img src="${pic}" alt="">` : `<span class="emo" style="${cfg.avatar_size ? `font-size:${cfg.avatar_size}px;` : ""}">${cfg.avatar || cfg.name[0]}</span>`;
    }
    e.count.textContent = total !== null ? `${total} total` : `${stars} stars`;
    e.slots.forEach((s, i) => s.classList.toggle("on", i < Math.min(stars, cfg.goal)));
    e.prizes.classList.toggle("on", prizes > 0);
    e.prizesN.textContent = prizes;
    const left = Math.max(cfg.goal - stars, 0);
    e.msg.innerHTML = left === 0
      ? `<span class="big">🎉</span> Prize time!`
      : `<span class="big">${left}</span> more <svg viewBox="0 0 24 24" width="30" height="30"><path d="${STAR_PATH}" fill="#F5A524"/></svg> = 🎁`;
  }

  // ---------- actions ----------

  _call(script) {
    this._hass.callService("script", script, { child: this._config.child });
  }

  _twoTap(key, el, hint, fn) {
    if (this._armed[key]) {
      clearTimeout(this._armed[key]);
      this._armed[key] = null;
      el.classList.remove("armed");
      if (this._el.hint) this._el.hint.textContent = "";
      fn();
      return;
    }
    el.classList.add("armed");
    if (this._el.hint) this._el.hint.textContent = hint;
    this._armed[key] = setTimeout(() => {
      this._armed[key] = null;
      el.classList.remove("armed");
      if (this._el.hint) this._el.hint.textContent = "";
    }, 3500);
  }

  // ---------- celebration ----------

  _celebrate(kind, stars) {
    if (!this.isConnected || !this.offsetParent) return;
    const cfg = this._config;
    const e = this._el;
    if (kind === "star" && stars) {
      const slot = e.slots[Math.min(stars, cfg.goal) - 1];
      if (slot) {
        slot.classList.remove("stamp");
        void slot.offsetWidth;
        slot.classList.add("stamp");
        setTimeout(() => slot.classList.remove("stamp"), 1000);
      }
    }
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isPrize = kind === "prize";
    const cheers = ["Great job", "Way to go", "Awesome", "You did it", "Super star"];
    const words = isPrize
      ? `PRIZE TIME, ${cfg.name}!`
      : `${cheers[Math.floor(Math.random() * cheers.length)]}, ${cfg.name}!`;
    e.hero.innerHTML = isPrize
      ? `<span class="gift">🎁</span><div class="words">${words}</div>`
      : `<svg viewBox="0 0 24 24"><path d="${STAR_PATH}" fill="#FFD166" stroke="#E08A00" stroke-width=".6" stroke-linejoin="round"/></svg><div class="words">${words}</div>`;
    if (!e.party.isConnected) document.body.appendChild(e.party);
    e.party.classList.remove("on");
    void e.party.offsetWidth;
    e.party.classList.add("on");
    if (!reduced) this._confetti(isPrize ? 260 : 120, isPrize ? 3400 : 2400);
    if (cfg.sound) this._chime(isPrize);
    clearTimeout(this._partyT);
    this._partyT = setTimeout(() => { e.party.classList.remove("on"); e.party.remove(); }, isPrize ? 3600 : 2700);
  }

  _confetti(count, ms) {
    const cv = this._el.canvas;
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = r.width * dpr;
    cv.height = r.height * dpr;
    const ctx = cv.getContext("2d");
    ctx.scale(dpr, dpr);
    const colors = [this._config.color, "#FFD166", "#F5A524", "#EC4899", "#3B82F6", "#22C55E", "#A855F7", "#ffffff"];
    const cx = r.width / 2, cy = r.height * 0.42;
    const parts = Array.from({ length: count }, () => {
      const a = Math.random() * Math.PI * 2;
      const v = 4 + Math.random() * 9;
      return {
        x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5,
        s: 6 + Math.random() * 9, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        c: colors[(Math.random() * colors.length) | 0], star: Math.random() < 0.35,
      };
    });
    const t0 = performance.now();
    const star = new Path2D(STAR_PATH);
    const step = (t) => {
      const k = (t - t0) / ms;
      ctx.clearRect(0, 0, r.width, r.height);
      if (k >= 1) return;
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      for (const p of parts) {
        p.vy += 0.28; p.vx *= 0.985; p.vy *= 0.985;
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
        if (p.star) { const sc = p.s / 12; ctx.scale(sc, sc); ctx.translate(-12, -12); ctx.fill(star); }
        else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  _audio() {
    if (!this._ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this._ctx = new AC();
    }
    if (this._ctx.state === "suspended") this._ctx.resume();
    return this._ctx;
  }

  _chime(big) {
    const ctx = this._audio();
    if (!ctx || ctx.state !== "running") return; // browsers need one tap on the page first
    const seq = big ? [72, 76, 79, 84, 79, 84, 88] : [79, 84, 88];
    const step = big ? 0.13 : 0.09;
    seq.forEach((n, i) => {
      const t = ctx.currentTime + i * step;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = NOTE(n);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 0.5 : 0.35));
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.6);
    });
  }
}

customElements.define("star-jar-card", StarJarCard);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "star-jar-card",
  name: "Star Jar",
  description: "Kid-friendly sticker chart: every 10 stars is a prize, with celebrations.",
});
