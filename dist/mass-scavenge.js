// mass-scavenge 3.0.0
// Mass scavenging for all villages, one click per group.
// License: MIT. Source: https://github.com/J93vv/jsrz
"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // src/shared/game.ts
  function parseGameData(raw) {
    if (!raw || typeof raw !== "object") return null;
    const gd = raw;
    const playerId = Number(gd.player?.id);
    const villageId = Number(gd.village?.id);
    if (!gd.world || !Number.isFinite(playerId) || !Number.isFinite(villageId)) return null;
    return {
      world: gd.world,
      playerId,
      villageId,
      screen: gd.screen ?? "",
      mode: gd.mode ?? "",
      units: Array.isArray(gd.units) ? gd.units.map(String) : []
    };
  }
  function readGameContext() {
    return parseGameData(window.game_data);
  }
  function sitterParams(search = location.search) {
    const t = new URLSearchParams(search).get("t");
    return t ? { t } : {};
  }
  function gameUrl(villageId, screen, params = {}) {
    const q = new URLSearchParams({ village: String(villageId), screen });
    for (const [k, v] of Object.entries(params)) q.set(k, String(v));
    return `/game.php?${q.toString()}`;
  }

  // src/shared/http.ts
  var MIN_INTERVAL_MS = 300;
  var RETRY_STATUSES = /* @__PURE__ */ new Set([429, 502, 503, 504]);
  var MAX_RETRIES = 3;
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  var BOT_CHECK_SELECTORS = ["#bot_check", "#popup_box_bot_protection", "#botprotection_quest", ".bot-protection-row"];
  var BotCheckError = class extends Error {
    constructor() {
      super("Bot protection is active: solve it in the game first.");
      this.name = "BotCheckError";
    }
  };
  function showsBotCheck(html) {
    return /id=["'](?:bot_check|popup_box_bot_protection|botprotection_quest)["']/.test(html);
  }
  function assertGamePath(path) {
    if (!path.startsWith("/") || path.startsWith("//")) throw new Error(`Only paths on the game server are allowed, not: ${path}`);
  }
  var RateLimiter = class {
    constructor(minIntervalMs, now = Date.now, wait = sleep) {
      __publicField(this, "minIntervalMs", minIntervalMs);
      __publicField(this, "now", now);
      __publicField(this, "wait", wait);
      __publicField(this, "next", 0);
    }
    async take() {
      const t = this.now();
      const at = Math.max(t, this.next);
      this.next = at + this.minIntervalMs;
      if (at > t) await this.wait(at - t);
    }
  };
  var GameHttp = class {
    constructor(limiter = new RateLimiter(MIN_INTERVAL_MS)) {
      __publicField(this, "limiter", limiter);
      __publicField(this, "stopped", false);
    }
    /** HTML of a game page. Throws BotCheckError once a page showed the bot check, also for every later call. */
    async page(path) {
      assertGamePath(path);
      for (let attempt = 0; ; attempt++) {
        if (this.stopped) throw new BotCheckError();
        await this.limiter.take();
        const res = await fetch(path, { credentials: "same-origin" });
        if (RETRY_STATUSES.has(res.status) && attempt < MAX_RETRIES) {
          await sleep(2e3 * 2 ** attempt);
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
        const html = await res.text();
        if (showsBotCheck(html)) {
          this.stopped = true;
          throw new BotCheckError();
        }
        return new DOMParser().parseFromString(html, "text/html");
      }
    }
  };

  // src/shared/panel.ts
  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "role" || k.startsWith("aria-")) e.setAttribute(k, String(v));
      else e[k] = v;
    }
    e.append(...kids);
    return e;
  }
  var plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function isShown(e) {
    if (!(e instanceof HTMLElement)) return false;
    return !e.hidden && e.style.display !== "none" && !e.closest('[style*="display: none"], [style*="display:none"]');
  }
  var botCheckVisible = () => BOT_CHECK_SELECTORS.some((s) => isShown(document.querySelector(s)));
  function errorText(r) {
    const o = r;
    const raw = typeof r === "string" ? r : o?.error ?? o?.message;
    return String(raw ?? "Error").replace(/<[^>]*>/g, "").trim() || "Error";
  }
  function openPanel(id, title, version, ...kids) {
    document.getElementById(id)?.remove();
    const panel = el("section", { id, className: "vis", "aria-label": title }, el("h4", { textContent: `${title} ${version}` }), ...kids);
    panel.style.marginBottom = "10px";
    (document.getElementById("content_value") ?? document.body).prepend(panel);
    return panel;
  }
  function line(...kids) {
    const d = el("div", {}, ...kids);
    d.style.padding = "4px";
    return d;
  }
  var statusText = () => el("span", { role: "status" });
  function lastSettings(name, ctx, storage = () => localStorage) {
    const key = `${name}::${ctx.playerId}@${ctx.world}`;
    return {
      load() {
        try {
          return JSON.parse(storage().getItem(key) ?? "null");
        } catch {
          return null;
        }
      },
      save(value) {
        try {
          storage().setItem(key, JSON.stringify(value));
        } catch {
        }
      }
    };
  }

  // src/mass-scavenge/parse.ts
  var isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  var num = (v, fallback = 0) => Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : fallback;
  function constructorArgs(script, name) {
    const start2 = script.indexOf(`${name}(`);
    if (start2 < 0) return [];
    const out = [];
    let depth = 0;
    let from = -1;
    let quote = "";
    for (let i = start2 + name.length + 1; i < script.length; i++) {
      const c = script[i];
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = "";
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === "{" || c === "[") {
        if (depth++ === 0) from = i;
      } else if (c === "}" || c === "]") {
        if (--depth === 0) {
          try {
            out.push(JSON.parse(script.slice(from, i + 1)));
          } catch {
          }
        }
      } else if (c === ")" && depth === 0) {
        break;
      }
    }
    return out;
  }
  function units(raw) {
    const out = {};
    if (isObj(raw)) {
      for (const [u, n] of Object.entries(raw)) if (num(n) > 0) out[u] = num(n);
    }
    return out;
  }
  function readWorld(raw) {
    return Object.entries(raw).filter((e) => isObj(e[1]) && "loot_factor" in e[1]).map(([key, o]) => ({
      id: num(o.id, num(key)),
      lootFactor: num(o.loot_factor),
      durationFactor: num(o.duration_factor, 1),
      durationExponent: num(o.duration_exponent, 0.45),
      durationInitial: num(o.duration_initial_seconds, 1800)
    })).filter((o) => o.id >= 1 && o.id <= 4 && o.lootFactor > 0).sort((a, b) => a.id - b.id);
  }
  function readVillage(v) {
    const options = Object.entries(isObj(v.options) ? v.options : {}).filter((e) => isObj(e[1])).map(([key, o]) => {
      const squad = o.scavenging_squad;
      return {
        id: num(o.base_id, num(key)),
        locked: o.is_locked !== false,
        // a running squad without readable units still blocks the option
        out: squad ? units(isObj(squad) ? squad.unit_counts : null) : null
      };
    }).sort((a, b) => a.id - b.id);
    return {
      id: num(v.village_id),
      name: String(v.village_name ?? v.village_id),
      hasRallyPoint: v.has_rally_point !== false,
      home: units(v.unit_counts_home),
      carryFactor: num(v.unit_carry_factor, 1),
      options
    };
  }
  function readMassPage(doc) {
    const script = Array.from(doc.querySelectorAll("script"), (s) => s.textContent ?? "").find((t) => t.includes("ScavengeMassScreen("));
    if (!script) return null;
    const args = constructorArgs(script, "ScavengeMassScreen");
    const world = args.filter(isObj).map(readWorld).find((w) => w.length) ?? [];
    const list = args.find((a) => Array.isArray(a) && a.some((v) => isObj(v) && "village_id" in v));
    if (!world.length || !list) return null;
    return { world, villages: list.filter(isObj).map(readVillage).filter((v) => v.id > 0) };
  }
  function lastPage(doc) {
    let max = 0;
    doc.querySelectorAll("a.paged-nav-item").forEach((a) => {
      const m = (a.getAttribute("href") ?? "").match(/[?&]page=(\d+)/);
      if (m) max = Math.max(max, Number(m[1]));
    });
    return max;
  }

  // src/mass-scavenge/plan.ts
  var CARRY = { spear: 25, sword: 15, axe: 10, archer: 10, light: 80, marcher: 50, heavy: 50, knight: 100 };
  var LOOT_FACTORS = [0.1, 0.25, 0.5, 0.75];
  function splitByWeight(available, weights) {
    const opts = [...weights].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const sum = opts.reduce((a, [, w]) => a + w, 0);
    const result = new Map(opts.map(([key]) => [key, {}]));
    for (const [unit, total] of Object.entries(available)) {
      if (total <= 0 || !opts.length) continue;
      const shares = opts.map(([, w]) => Math.floor(total * w / sum));
      let rest = total - shares.reduce((a, b) => a + b, 0);
      for (let k = 0; rest > 0; k = (k + 1) % shares.length, rest--) shares[k]++;
      opts.forEach(([key], k) => {
        if (shares[k] > 0) result.get(key)[unit] = shares[k];
      });
    }
    for (const [key, units2] of result) if (!Object.keys(units2).length) result.delete(key);
    return result;
  }
  var OPTION_IDS = [1, 2, 3, 4];
  function scavengeOptions(raw, scavengers) {
    const obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
    const isNum = (v) => typeof v === "number" && Number.isFinite(v);
    const positive = (v) => isNum(v) ? Math.max(0, v) : 0;
    const amount = (v) => Math.floor(positive(v));
    const r = obj(raw);
    const keep = obj(r.keep);
    const max = obj(r.max);
    const units2 = Array.isArray(r.units) ? r.units : null;
    const options = Array.isArray(r.options) ? r.options : null;
    return {
      units: units2 ? scavengers.filter((u) => units2.includes(u)) : scavengers.filter((u) => u !== "knight"),
      keep: Object.fromEntries(scavengers.map((u) => [u, amount(keep[u])])),
      max: Object.fromEntries(scavengers.filter((u) => isNum(max[u])).map((u) => [u, amount(max[u])])),
      options: options ? OPTION_IDS.filter((id) => options.includes(id)) : [...OPTION_IDS],
      maxHours: positive(r.maxHours),
      split: r.split === "rate" ? "rate" : "even"
    };
  }
  var MAX_SQUADS = 200;
  function lootFor(w, seconds) {
    const x = seconds / w.durationFactor - w.durationInitial;
    return x > 0 ? Math.sqrt(x ** (1 / w.durationExponent) / 100) : 0;
  }
  function durationFor(w, loot) {
    return w.durationFactor * ((100 * loot * loot) ** w.durationExponent + w.durationInitial);
  }
  function usable(v, o) {
    const out = {};
    for (const u of o.units) {
      if (!(u in CARRY)) continue;
      const home = v.home[u] ?? 0;
      const keep = Math.max(0, Math.floor(o.keep[u] ?? 0));
      const max = o.max[u];
      const away = v.options.reduce((sum, opt) => sum + (opt.out?.[u] ?? 0), 0);
      const go = Math.min(home - keep, max === void 0 ? Infinity : Math.floor(max) - away);
      if (go > 0) out[u] = go;
    }
    return out;
  }
  var capacity = (units2, carryFactor) => Object.entries(units2).reduce((sum, [u, n]) => sum + n * (CARRY[u] ?? 0) * carryFactor, 0);
  function marginalRate(w, c) {
    const loot = c * w.lootFactor;
    const p = (100 * loot * loot) ** w.durationExponent;
    const t = durationFor(w, loot);
    return w.lootFactor * w.durationFactor * ((1 - 2 * w.durationExponent) * p + w.durationInitial) / (t * t);
  }
  var BISECTIONS = 36;
  function rateSplit(options, total, caps) {
    if (caps.reduce((a, b) => a + b, 0) <= total) return [...caps];
    const capacityAt = (gain) => options.map((w, k) => {
      let lo2 = 0;
      let hi2 = Math.min(caps[k], total);
      if (marginalRate(w, 0) <= gain) return 0;
      if (marginalRate(w, hi2) >= gain) return hi2;
      for (let i = 0; i < BISECTIONS; i++) {
        const mid = (lo2 + hi2) / 2;
        if (marginalRate(w, mid) > gain) lo2 = mid;
        else hi2 = mid;
      }
      return lo2;
    });
    const sum = (c) => c.reduce((a, b) => a + b, 0);
    let lo = 0;
    let hi = Math.max(...options.map((w) => marginalRate(w, 0)));
    for (let i = 0; i < BISECTIONS; i++) {
      const mid = (lo + hi) / 2;
      if (sum(capacityAt(mid)) > total) lo = mid;
      else hi = mid;
    }
    return capacityAt(hi);
  }
  function planVillage(v, world, o) {
    if (!v.hasRallyPoint) return null;
    const free = v.options.filter((opt) => o.options.includes(opt.id) && !opt.locked && !opt.out && world.some((w) => w.id === opt.id)).map((opt) => world.find((w) => w.id === opt.id));
    let go = usable(v, o);
    const total = capacity(go, v.carryFactor);
    if (!free.length || total <= 0) return null;
    const caps = free.map((w) => o.maxHours > 0 ? lootFor(w, o.maxHours * 3600) / w.lootFactor : Infinity);
    let weights;
    let scale;
    if (o.split === "rate") {
      weights = rateSplit(free, total, caps);
      const capSum = caps.reduce((a, b) => a + b, 0);
      scale = capSum < total ? capSum / total : 1;
    } else {
      weights = free.map((w) => 1 / LOOT_FACTORS[w.id - 1]);
      const sum = weights.reduce((a, b) => a + b, 0);
      scale = Math.min(1, ...free.map((_, k) => caps[k] / (total * (weights[k] / sum))));
    }
    if (scale < 1) go = Object.fromEntries(Object.entries(go).map(([u, n]) => [u, Math.floor(n * scale)]));
    const squads = [...splitByWeight(go, new Map(free.map((w, k) => [w.id, weights[k]])))].map(([optionId, units2]) => ({ optionId, units: units2 })).sort((a, b) => a.optionId - b.optionId);
    if (!squads.length) return null;
    const sent = {};
    for (const s of squads) for (const [u, n] of Object.entries(s.units)) sent[u] = (sent[u] ?? 0) + n;
    return { village: v, squads, sent };
  }
  function planAll(villages, world, o) {
    return villages.map((v) => planVillage(v, world, o)).filter((p) => !!p);
  }
  function groups(plans, max = MAX_SQUADS) {
    const out = [];
    let squads = Infinity;
    for (const p of plans) {
      if (squads + p.squads.length > max) {
        out.push([]);
        squads = 0;
      }
      out[out.length - 1].push(p);
      squads += p.squads.length;
    }
    return out;
  }
  function totals(plans) {
    const sum = {};
    for (const p of plans) for (const [u, n] of Object.entries(p.sent)) sum[u] = (sum[u] ?? 0) + n;
    return sum;
  }
  function squadRequests(group, worldUnits) {
    const scavengers = worldUnits.filter((u) => u in CARRY);
    return group.flatMap((p) => p.squads.map((s) => ({
      village_id: p.village.id,
      candidate_squad: { unit_counts: Object.fromEntries(scavengers.map((u) => [u, s.units[u] ?? 0])), carry_max: 9999999999 },
      option_id: s.optionId,
      use_premium: false
    })));
  }

  // src/mass-scavenge/version.ts
  var VERSION = "3.0.0";

  // src/mass-scavenge/main.ts
  var NAME = "mass-scavenge";
  var TITLE = "Mass Scavenge";
  var MAX_PAGES = 100;
  var SPLITS = [["even", "Return together"], ["rate", "Most resources/h"]];
  var SHORT = {
    spear: "Spear",
    sword: "Sword",
    axe: "Axe",
    archer: "Archer",
    light: "LC",
    marcher: "MA",
    heavy: "HC",
    knight: "Paladin"
  };
  function squadSender() {
    const tw = window.TribalWars;
    if (typeof tw?.post !== "function") return null;
    const post = tw.post;
    return (requests, ok, fail) => post.call(tw, "scavenge_api", { ajaxaction: "send_squads" }, { squad_requests: requests }, ok, fail);
  }
  var unitList = (u) => Object.keys(SHORT).filter((k) => (u[k] ?? 0) > 0).map((k) => `${SHORT[k]} ${u[k].toLocaleString()}`).join(" · ") || "–";
  function refused(r) {
    const list = r?.squad_responses;
    const bad = Array.isArray(list) ? list.filter((x) => x?.success === false) : [];
    return { count: bad.length, first: bad.length ? errorText(bad[0]) : "" };
  }
  async function loadVillages(ctx, status) {
    const http = new GameHttp();
    const villages = /* @__PURE__ */ new Map();
    let world = [];
    let last = 0;
    for (let p = 0; p <= last && p < MAX_PAGES; p++) {
      status(`Loading page ${p + 1}${last ? ` of ${last + 1}` : ""} …`);
      const doc = await http.page(gameUrl(ctx.villageId, "place", { mode: "scavenge_mass", page: p, ...sitterParams() }));
      const data = readMassPage(doc);
      if (!data) throw new Error("Mass scavenging page not readable.");
      if (p === 0) {
        world = data.world;
        last = lastPage(doc);
      }
      data.villages.forEach((v) => villages.set(v.id, v));
    }
    return { world, villages: [...villages.values()] };
  }
  function start() {
    const ctx = readGameContext();
    if (!ctx) return;
    if (ctx.screen !== "place" || ctx.mode !== "scavenge_mass") {
      location.assign(gameUrl(ctx.villageId, "place", { mode: "scavenge_mass", ...sitterParams() }));
      return;
    }
    const send = squadSender();
    const scavengers = ctx.units.filter((u) => u in CARRY);
    const settings = lastSettings(NAME, ctx);
    const o = scavengeOptions(settings.load(), scavengers);
    const unitHead = el("tr", {}, el("th", { textContent: "Unit" }));
    const keepRow = el("tr", {}, el("td", { textContent: "Keep home" }));
    const maxRow = el("tr", {}, el("td", { textContent: "Send at most" }));
    const number = (value, label, placeholder = "") => {
      const input = el("input", { type: "number", min: "0", value, placeholder, "aria-label": label });
      input.style.width = "60px";
      return input;
    };
    const fields = scavengers.map((u) => {
      const name = SHORT[u] ?? u;
      const use = el("input", { type: "checkbox", checked: o.units.includes(u) });
      const keep = number(String(o.keep[u] ?? 0), `Keep home ${name}`);
      const max = number(o.max[u] === void 0 ? "" : String(o.max[u]), `Send at most ${name}`, "∞");
      unitHead.append(el("th", {}, el("label", {}, use, ` ${name}`)));
      keepRow.append(el("td", {}, keep));
      maxRow.append(el("td", {}, max));
      return { u, use, keep, max };
    });
    const optionBoxes = OPTION_IDS.map((id) => el("input", { type: "checkbox", checked: o.options.includes(id), value: String(id), "aria-label": `Option ${id}` }));
    const hours = el("input", { type: "number", min: "0", step: "0.5", value: String(o.maxHours) });
    hours.style.width = "50px";
    const split = el("select", {}, ...SPLITS.map(([value, text]) => el("option", { value, textContent: text })));
    split.value = o.split;
    const calcBtn = el("button", { type: "button", className: "btn", textContent: "Calculate" });
    const status = statusText();
    const result = el("div");
    const panel = openPanel(
      NAME,
      TITLE,
      VERSION,
      line(el("table", { className: "vis" }, el("tbody", {}, unitHead, keepRow, maxRow)), " (per village)"),
      line(
        "Options: ",
        ...optionBoxes.flatMap((b) => [el("label", {}, b, ` ${b.value}`), " "]),
        " ",
        el("label", {}, "Max. runtime (h) ", hours),
        " ",
        el("label", {}, "Split ", split)
      ),
      line(calcBtn, " ", status),
      result
    );
    const setStatus = (s) => {
      status.textContent = s;
    };
    if (!send || !scavengers.length) {
      calcBtn.disabled = true;
      setStatus("Mass scavenging not available.");
      return;
    }
    const readOptions = () => scavengeOptions({
      units: fields.filter((f) => f.use.checked).map((f) => f.u),
      keep: Object.fromEntries(fields.map((f) => [f.u, Number(f.keep.value)])),
      max: Object.fromEntries(fields.filter((f) => f.max.value.trim() !== "").map((f) => [f.u, Number(f.max.value)])),
      options: optionBoxes.filter((b) => b.checked).map((b) => Number(b.value)),
      maxHours: Number(hours.value),
      split: split.value
    }, scavengers);
    for (const type of ["input", "change"]) panel.addEventListener(type, () => settings.save(readOptions()));
    let busy = false;
    function groupRow(group, n, of) {
      const squads = group.reduce((s, p) => s + p.squads.length, 0);
      const btn = el("button", { type: "button", className: "btn", textContent: "Send" });
      const note = el("span");
      btn.addEventListener("click", () => {
        if (busy) return;
        if (botCheckVisible()) {
          setStatus(new BotCheckError().message);
          return;
        }
        busy = true;
        btn.disabled = true;
        note.textContent = " …";
        send(squadRequests(group, scavengers), (r) => {
          busy = false;
          const bad = refused(r);
          note.textContent = bad.count ? ` ${bad.count} refused: ${bad.first}` : " sent";
        }, (r) => {
          busy = false;
          btn.disabled = false;
          note.textContent = ` ${errorText(r)}`;
        });
      });
      return el(
        "tr",
        {},
        el("td", { textContent: of > 1 ? `Group ${n}` : "All" }),
        el("td", { textContent: `${plural(group.length, "village", "villages")}, ${plural(squads, "squad", "squads")}` }),
        el("td", {}, btn, note)
      );
    }
    function villageTable(plans) {
      const rows = plans.map((p) => el(
        "tr",
        {},
        el("td", { textContent: p.village.name }),
        el("td", { textContent: p.squads.map((s) => s.optionId).join(", ") }),
        el("td", { textContent: unitList(p.sent) })
      ));
      const table = el(
        "table",
        { className: "vis" },
        el("thead", {}, el("tr", {}, ...["Village", "Options", "Units"].map((t) => el("th", { textContent: t })))),
        el("tbody", {}, ...rows)
      );
      table.style.width = "100%";
      return el("details", {}, el("summary", { textContent: "Show villages" }), table);
    }
    calcBtn.addEventListener("click", async () => {
      const opts = readOptions();
      settings.save(opts);
      calcBtn.disabled = true;
      result.replaceChildren();
      try {
        if (!opts.units.length || !opts.options.length) throw new Error("Choose at least one unit and one option.");
        if (botCheckVisible()) throw new BotCheckError();
        const { world, villages } = await loadVillages(ctx, setStatus);
        const plans = planAll(villages, world, opts);
        if (!plans.length) {
          setStatus("Nothing to send.");
          return;
        }
        const parts = groups(plans);
        const squads = plans.reduce((s, p) => s + p.squads.length, 0);
        setStatus(`${plural(squads, "squad", "squads")} from ${plural(plans.length, "village", "villages")}`);
        const table = el("table", { className: "vis" }, el("tbody", {}, ...parts.map((g, i) => groupRow(g, i + 1, parts.length))));
        result.append(line("Total: ", unitList(totals(plans))), line(table), line(villageTable(plans)));
      } catch (e) {
        setStatus(errorText(e));
      } finally {
        calcBtn.disabled = false;
      }
    });
  }
  start();
})();
