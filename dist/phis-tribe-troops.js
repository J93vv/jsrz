// phis-tribe-troops 1.0.0
// Troops of all tribe members, village by village, as CSV.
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

  // src/phis-tribe-troops/parse.ts
  function count(text) {
    const s = (text ?? "").replace(/[.,\s\u00a0\u202f]/g, "");
    return /^\d+$/.test(s) ? Number(s) : null;
  }
  function coordIn(text) {
    const all = [...text.matchAll(/(\d{1,3})\|(\d{1,3})/g)];
    const m = all[all.length - 1];
    return m ? `${m[1]}|${m[2]}` : null;
  }
  function readMembers(doc) {
    const out = /* @__PURE__ */ new Map();
    doc.querySelectorAll('#ally_content a[href*="screen=info_player"]').forEach((a) => {
      const id = Number(new URL(a.getAttribute("href") ?? "", "https://x/").searchParams.get("id"));
      const name = a.textContent?.trim() ?? "";
      if (id > 0 && name && !out.has(id)) out.set(id, { id, name });
    });
    return [...out.values()];
  }
  function readVillages(doc, units) {
    const table = doc.querySelector("table.vis.w100");
    if (!table) return null;
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    table.querySelectorAll("tr").forEach((tr) => {
      const cells = [...tr.cells].filter((c) => c.tagName === "TD");
      const at = cells.findIndex((td) => coordIn(td.textContent ?? "") !== null);
      if (at < 0) return;
      const coord = coordIn(cells[at].textContent ?? "");
      if (seen.has(coord)) return;
      seen.add(coord);
      const numbers = cells.slice(at + 1).map((td) => count(td.textContent)).filter((n) => n !== null);
      const counts = {};
      units.forEach((u, i) => {
        counts[u] = numbers[i] ?? 0;
      });
      out.push({ coord, units: counts });
    });
    return out;
  }

  // src/phis-tribe-troops/plan.ts
  var PAGE_MODE = { troops: "members_troops", defense: "members_defense" };
  function tribeOptions(raw, units) {
    const r = raw && typeof raw === "object" ? raw : {};
    const min = r.min && typeof r.min === "object" && !Array.isArray(r.min) ? r.min : {};
    const filters = {};
    for (const u of units) {
      const n = min[u];
      if (typeof n === "number" && Number.isFinite(n) && n >= 1) filters[u] = Math.floor(n);
    }
    return { mode: r.mode === "defense" ? "defense" : "troops", min: filters };
  }
  var passes = (v, min) => Object.entries(min).every(([u, n]) => (v.units[u] ?? 0) >= n);
  var field = (s) => /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  function toCsv(rows, units) {
    const lines = [["Player", "Coords", ...units], ...rows.map((r) => [r.player, r.village.coord, ...units.map((u) => String(r.village.units[u] ?? 0))])];
    return lines.map((l) => l.map(field).join(",")).join("\n") + "\n";
  }

  // src/phis-tribe-troops/version.ts
  var VERSION = "1.0.0";

  // src/phis-tribe-troops/main.ts
  var NAME = "phis-tribe-troops";
  var TITLE = "Tribe Troops";
  var SHORT = {
    spear: "Spear",
    sword: "Sword",
    axe: "Axe",
    archer: "Archer",
    spy: "Scout",
    light: "LC",
    marcher: "MA",
    heavy: "HC",
    ram: "Ram",
    catapult: "Cat",
    knight: "Paladin",
    snob: "Noble",
    militia: "Militia"
  };
  async function readTribe(ctx, o, status) {
    const http = new GameHttp();
    const read = (params) => http.page(gameUrl(ctx.villageId, "ally", { ...params, ...sitterParams() }));
    status("Loading members …");
    const members = readMembers(await read({ mode: "members" }));
    if (!members.length) throw new Error("No tribe members found.");
    const rows = [];
    let notShared = 0;
    for (const [i, m] of members.entries()) {
      status(`Reading ${i + 1} of ${members.length}: ${m.name} …`);
      const villages = readVillages(await read({ mode: PAGE_MODE[o.mode], player_id: m.id }), ctx.units);
      if (!villages) {
        notShared++;
        continue;
      }
      for (const v of villages) if (passes(v, o.min)) rows.push({ player: m.name, village: v });
    }
    return { rows, members: members.length, notShared };
  }
  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = el("a", { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1e4);
  }
  function start() {
    const ctx = readGameContext();
    if (!ctx) return;
    if (ctx.screen !== "ally") {
      location.assign(gameUrl(ctx.villageId, "ally", { mode: "members", ...sitterParams() }));
      return;
    }
    const settings = lastSettings(NAME, ctx);
    const o = tribeOptions(settings.load(), ctx.units);
    const radio = (mode, text) => el("label", {}, el("input", { type: "radio", name: `${NAME}-mode`, value: mode, checked: o.mode === mode }), ` ${text}`);
    const modes = [radio("troops", "Troops"), radio("defense", "Defense")];
    const unitHead = el("tr", {}, el("th", { textContent: "Unit" }));
    const minRow = el("tr", {}, el("td", { textContent: "At least" }));
    const mins = ctx.units.map((u) => {
      const name = SHORT[u] ?? u;
      const input = el("input", { type: "number", min: "0", value: o.min[u] ? String(o.min[u]) : "", "aria-label": `At least ${name}` });
      input.style.width = "55px";
      unitHead.append(el("th", { textContent: name }));
      minRow.append(el("td", {}, input));
      return { u, input };
    });
    const readBtn = el("button", { type: "button", className: "btn", textContent: "Read" });
    const status = statusText();
    const result = el("div");
    const panel = openPanel(
      NAME,
      TITLE,
      VERSION,
      line(...modes.flatMap((m) => [m, " "]), " ", readBtn, " ", status),
      line(el("table", { className: "vis" }, el("tbody", {}, unitHead, minRow))),
      result
    );
    const setStatus = (s) => {
      status.textContent = s;
    };
    const readOptions = () => tribeOptions({
      mode: panel.querySelector(`input[name="${NAME}-mode"]:checked`)?.value,
      min: Object.fromEntries(mins.map((m) => [m.u, Number(m.input.value)]))
    }, ctx.units);
    for (const type of ["input", "change"]) panel.addEventListener(type, () => settings.save(readOptions()));
    readBtn.addEventListener("click", async () => {
      const opts = readOptions();
      settings.save(opts);
      readBtn.disabled = true;
      result.replaceChildren();
      try {
        if (botCheckVisible()) throw new BotCheckError();
        const r = await readTribe(ctx, opts, setStatus);
        const csv = toCsv(r.rows, ctx.units);
        const text = el("textarea", { readOnly: true, value: csv, "aria-label": "CSV" });
        text.style.width = "100%";
        text.style.height = "200px";
        const save = el("button", { type: "button", className: "btn", textContent: "Download" });
        save.addEventListener("click", () => download(`tribe-troops-${ctx.world}-${opts.mode}.csv`, csv));
        result.append(line(text), line(save));
        setStatus(`${plural(r.rows.length, "village", "villages")} from ${plural(r.members, "member", "members")}` + (r.notShared ? `, ${r.notShared} not shared` : ""));
      } catch (e) {
        setStatus(errorText(e));
      } finally {
        readBtn.disabled = false;
      }
    });
  }
  start();
})();
