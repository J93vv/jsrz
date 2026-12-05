// phis-mass-farm 2.0.0
// Farm assistant: farms for all villages, one click per farm.
// By PhiS. License: MIT. Source: https://github.com/J93vv/jsrz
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
  var AUTHOR = "PhiS";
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
    const panel = el("section", { id, className: "vis", "aria-label": title }, el("h4", { textContent: `${title} ${version} by ${AUTHOR}` }), ...kids);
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

  // src/phis-mass-farm/parse.ts
  function intFrom(text) {
    const m = (text ?? "").replace(/[.,\s\u00a0\u202f]/g, "").match(/-?\d+/);
    return m ? Number(m[0]) : null;
  }
  function lastCoord(text) {
    const all = [...text.matchAll(/(\d{1,3})\|(\d{1,3})/g)];
    const m = all[all.length - 1];
    return m ? { x: +m[1], y: +m[2] } : null;
  }
  function dotColor(src) {
    const m = (src ?? "").match(/dots\/([a-z_]+)\.(?:webp|png|gif)/i);
    return m ? m[1].toLowerCase() : null;
  }
  function readOwnVillages(doc, units) {
    const out = [];
    doc.querySelectorAll("#combined_table tr").forEach((tr) => {
      const vn = tr.querySelector(".quickedit-vn[data-id]");
      const label = tr.querySelector(".quickedit-label")?.textContent?.trim() ?? "";
      const coord = lastCoord(label);
      if (!vn || !coord) return;
      const troops = {};
      tr.querySelectorAll("td.unit-item").forEach((td, i) => {
        const u = units[i];
        if (u) troops[u] = intFrom(td.textContent) ?? 0;
      });
      out.push({ id: Number(vn.dataset.id), name: label, coord, units: troops });
    });
    return out;
  }
  function readFarmTargets(doc) {
    const out = [];
    doc.querySelectorAll('#plunder_list tr[id^="village_"]').forEach((tr) => {
      const id = Number(tr.id.replace("village_", ""));
      const link = tr.querySelector('a[href*="screen=report"]')?.textContent ?? "";
      const coord = lastCoord(link) ?? lastCoord(tr.textContent ?? "");
      if (!id || !coord) return;
      out.push({
        id,
        coord,
        color: dotColor(tr.querySelector('img[src*="/dots/"]')?.getAttribute("src")),
        maxLoot: !!tr.querySelector('img[src*="max_loot/1"]'),
        attackRunning: !!tr.querySelector('img[src*="command/attack"]')
      });
    });
    return out;
  }
  function readTemplates(doc) {
    const out = {};
    let name = null;
    doc.querySelectorAll('form[action*="action=edit_all"] tr').forEach((tr) => {
      const icon = tr.querySelector("a.farm_icon_a, a.farm_icon_b");
      if (icon) name = icon.classList.contains("farm_icon_a") ? "a" : "b";
      const idInput = tr.querySelector('input[type="hidden"][name*="template"][name*="[id]"]');
      if (!idInput || !name) return;
      const units = {};
      tr.querySelectorAll('input[type="text"], input[type="number"]').forEach((input) => {
        const n = intFrom(input.value) ?? 0;
        if (n > 0) units[input.name.split("[")[0]] = n;
      });
      out[name] = { id: Number(idInput.value), units };
      name = null;
    });
    return out;
  }

  // src/phis-mass-farm/plan.ts
  var distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  var DEFAULT_OPTIONS = { maxDistance: 20, sendYellow: false };
  function farmOptions(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const d = r.maxDistance;
    return {
      maxDistance: typeof d === "number" && Number.isFinite(d) ? Math.max(0, d) : DEFAULT_OPTIONS.maxDistance,
      sendYellow: typeof r.sendYellow === "boolean" ? r.sendYellow : DEFAULT_OPTIONS.sendYellow
    };
  }
  function wanted(t, o) {
    if (t.attackRunning || t.color?.startsWith("red")) return false;
    return o.sendYellow || t.color !== "yellow";
  }
  var usable = (t) => !!t && Object.values(t.units).some((n) => n > 0);
  var covers = (units, t) => Object.entries(t.units).every(([u, n]) => (units[u] ?? 0) >= n);
  function templatesFor(target, tpl) {
    const order = target.maxLoot ? ["b", "a"] : usable(tpl.a) ? ["a"] : ["b"];
    return order.filter((n) => usable(tpl[n]));
  }
  function planFarms(villages, targets, tpl, o) {
    const left = new Map(villages.map((v) => [v.id, { ...v.units }]));
    const inRange = (d) => o.maxDistance <= 0 || d <= o.maxDistance;
    const candidates = targets.filter((t) => wanted(t, o)).map((t) => ({
      target: t,
      near: villages.map((v) => ({ v, d: distance(v.coord, t.coord) })).filter((x) => inRange(x.d)).sort((a, b) => a.d - b.d)
    })).filter((c) => c.near.length > 0).sort((a, b) => a.near[0].d - b.near[0].d);
    const plan = [];
    for (const { target, near } of candidates) {
      for (const name of templatesFor(target, tpl)) {
        const t = tpl[name];
        const hit = near.find((x) => covers(left.get(x.v.id), t));
        if (!hit) continue;
        const units = left.get(hit.v.id);
        for (const [u, n] of Object.entries(t.units)) units[u] = (units[u] ?? 0) - n;
        plan.push({ origin: hit.v, target, distance: hit.d, template: name, templateId: t.id });
        break;
      }
    }
    const order = new Map(villages.map((v, i) => [v.id, i]));
    return plan.sort((a, b) => order.get(a.origin.id) - order.get(b.origin.id) || a.distance - b.distance);
  }

  // src/phis-mass-farm/version.ts
  var VERSION = "2.0.0";

  // src/phis-mass-farm/main.ts
  var NAME = "phis-mass-farm";
  var TITLE = "Mass Farm";
  var MAX_PAGES = 100;
  function farmSender() {
    const page = window;
    const link = page.Accountmanager?.send_units_link;
    const tw = page.TribalWars;
    if (typeof link !== "string" || typeof tw?.post !== "function") return null;
    const post = tw.post;
    return (f, ok, fail) => post.call(
      tw,
      link.replace(/village=\d+/, `village=${f.origin.id}`),
      null,
      { target: f.target.id, template_id: f.templateId, source: f.origin.id },
      ok,
      fail
    );
  }
  async function loadPlan(ctx, o, status) {
    const http = new GameHttp();
    const read = (screen, params) => http.page(gameUrl(ctx.villageId, screen, { ...params, ...sitterParams() }));
    status("Loading villages …");
    const villages = readOwnVillages(await read("overview_villages", { mode: "combined", group: 0, page: -1 }), ctx.units);
    if (!villages.length) throw new Error("Combined overview not readable (needs a premium account).");
    const targets = /* @__PURE__ */ new Map();
    let templates = {};
    for (let p = 0; p < MAX_PAGES; p++) {
      status(`Loading farm assistant, page ${p + 1} …`);
      const doc = await read("am_farm", { Farm_page: p });
      if (p === 0) templates = readTemplates(doc);
      const fresh = readFarmTargets(doc).filter((t) => !targets.has(t.id));
      if (!fresh.length) break;
      fresh.forEach((t) => targets.set(t.id, t));
    }
    if (!templates.a && !templates.b) throw new Error("Templates A/B not readable in the farm assistant.");
    return planFarms(villages, [...targets.values()], templates, o);
  }
  function start() {
    const ctx = readGameContext();
    if (!ctx) return;
    if (ctx.screen !== "am_farm") {
      location.assign(gameUrl(ctx.villageId, "am_farm", sitterParams()));
      return;
    }
    const send = farmSender();
    const settings = lastSettings(NAME, ctx);
    const o = farmOptions(settings.load());
    const dist = el("input", { type: "number", min: "0", value: String(o.maxDistance) });
    dist.style.width = "50px";
    const yellow = el("input", { type: "checkbox", checked: o.sendYellow });
    const loadBtn = el("button", { type: "button", className: "btn", textContent: "Load" });
    const status = statusText();
    const rows = el("tbody");
    const table = el(
      "table",
      { className: "vis" },
      el("thead", {}, el("tr", {}, ...["Village", "Target", "Fields", "Template", ""].map((t) => el("th", { textContent: t })))),
      rows
    );
    table.style.width = "100%";
    const panel = openPanel(
      NAME,
      TITLE,
      VERSION,
      line(el("label", {}, "Max. distance ", dist), " ", el("label", {}, yellow, " Farm yellow reports"), " ", loadBtn, " ", status),
      table
    );
    const setStatus = (s) => {
      status.textContent = s;
    };
    if (!send) {
      loadBtn.disabled = true;
      setStatus("Farm assistant not available.");
      return;
    }
    const readOptions = () => farmOptions({ maxDistance: Number(dist.value), sendYellow: yellow.checked });
    for (const type of ["input", "change"]) panel.addEventListener(type, () => settings.save(readOptions()));
    let busy = false;
    let sent = 0;
    const showCount = () => setStatus(`${sent} sent, ${rows.children.length} open`);
    function row(f) {
      const btn = el("button", { type: "button", className: "btn", textContent: "Send" });
      const note = el("span");
      const tr = el(
        "tr",
        {},
        el("td", { textContent: f.origin.name }),
        el("td", { textContent: `${f.target.coord.x}|${f.target.coord.y}` }),
        el("td", { textContent: f.distance.toFixed(1) }),
        el("td", { textContent: f.template.toUpperCase() }),
        el("td", {}, btn, note)
      );
      btn.addEventListener("click", () => {
        if (busy) return;
        if (botCheckVisible()) {
          setStatus(new BotCheckError().message);
          return;
        }
        busy = true;
        btn.disabled = true;
        note.textContent = "";
        send(f, () => {
          busy = false;
          sent++;
          tr.remove();
          showCount();
        }, (r) => {
          busy = false;
          btn.disabled = false;
          note.textContent = ` ${errorText(r)}`;
        });
      });
      return tr;
    }
    loadBtn.addEventListener("click", async () => {
      const opts = readOptions();
      settings.save(opts);
      loadBtn.disabled = true;
      rows.replaceChildren();
      sent = 0;
      try {
        if (botCheckVisible()) throw new BotCheckError();
        const plan = await loadPlan(ctx, opts, setStatus);
        rows.append(...plan.map(row));
        const villages = new Set(plan.map((f) => f.origin.id)).size;
        setStatus(plan.length ? `${plural(plan.length, "farm", "farms")} from ${plural(villages, "village", "villages")}` : "No farms possible.");
      } catch (e) {
        setStatus(errorText(e));
      } finally {
        loadBtn.disabled = false;
      }
    });
  }
  start();
})();
