// Mass Farm: a quick bar script for the farm assistant (docs/phis-mass-farm.md).
// It lists farms for all own villages in one table. The script only reads
// pages and plans; every farm is sent by one click of the player, with the
// same request as the farm assistant's own A/B button.
import { gameUrl, readGameContext, sitterParams, type GameContext } from '../shared/game';
import { BotCheckError, GameHttp } from '../shared/http';
import { botCheckVisible, el, errorText, lastSettings, line, openPanel, plural, statusText } from '../shared/panel';
import { readFarmTargets, readOwnVillages, readTemplates } from './parse';
import { farmOptions, planFarms, type FarmOptions, type FarmTarget, type PlannedFarm, type Templates } from './plan';
import { VERSION } from './version';

const NAME = 'phis-mass-farm';
const TITLE = 'Mass Farm';
/** Farm assistant pages read at most. */
const MAX_PAGES = 100;

type Post = (url: string, query: null, data: Record<string, number>, ok: (r: unknown) => void, fail: (r: unknown) => void) => void;

interface PageGlobals {
  Accountmanager?: { send_units_link?: unknown };
  TribalWars?: { post?: unknown };
}

/** The farm assistant's own send request (the game defines it on screen=am_farm only). */
function farmSender(): ((f: PlannedFarm, ok: () => void, fail: (r: unknown) => void) => void) | null {
  const page = window as unknown as PageGlobals;
  const link = page.Accountmanager?.send_units_link;
  const tw = page.TribalWars;
  if (typeof link !== 'string' || typeof tw?.post !== 'function') return null;
  const post = tw.post as Post;
  return (f, ok, fail) => post.call(tw, link.replace(/village=\d+/, `village=${f.origin.id}`), null,
    { target: f.target.id, template_id: f.templateId, source: f.origin.id }, ok, fail);
}

/** Reads the combined overview and all farm assistant pages, one request at a time. */
async function loadPlan(ctx: GameContext, o: FarmOptions, status: (s: string) => void): Promise<PlannedFarm[]> {
  const http = new GameHttp();
  const read = (screen: string, params: Record<string, string | number>) =>
    http.page(gameUrl(ctx.villageId, screen, { ...params, ...sitterParams() }));

  status('Loading villages …');
  const villages = readOwnVillages(await read('overview_villages', { mode: 'combined', group: 0, page: -1 }), ctx.units);
  if (!villages.length) throw new Error('Combined overview not readable (needs a premium account).');

  const targets = new Map<number, FarmTarget>();
  let templates: Templates = {};
  for (let p = 0; p < MAX_PAGES; p++) {
    status(`Loading farm assistant, page ${p + 1} …`);
    const doc = await read('am_farm', { Farm_page: p });
    if (p === 0) templates = readTemplates(doc);
    const fresh = readFarmTargets(doc).filter((t) => !targets.has(t.id));
    if (!fresh.length) break;
    fresh.forEach((t) => targets.set(t.id, t));
  }
  if (!templates.a && !templates.b) throw new Error('Templates A/B not readable in the farm assistant.');
  return planFarms(villages, [...targets.values()], templates, o);
}

function start(): void {
  const ctx = readGameContext();
  if (!ctx) return;
  if (ctx.screen !== 'am_farm') {
    // the player starts the script again on the farm assistant
    location.assign(gameUrl(ctx.villageId, 'am_farm', sitterParams()));
    return;
  }
  const send = farmSender();
  const settings = lastSettings(NAME, ctx);
  const o = farmOptions(settings.load());

  const dist = el('input', { type: 'number', min: '0', value: String(o.maxDistance) });
  dist.style.width = '50px';
  const yellow = el('input', { type: 'checkbox', checked: o.sendYellow });
  const loadBtn = el('button', { type: 'button', className: 'btn', textContent: 'Load' });
  const status = statusText();
  const rows = el('tbody');
  const table = el('table', { className: 'vis' },
    el('thead', {}, el('tr', {}, ...['Village', 'Target', 'Fields', 'Template', ''].map((t) => el('th', { textContent: t })))),
    rows);
  table.style.width = '100%';
  const panel = openPanel(NAME, TITLE, VERSION,
    line(el('label', {}, 'Max. distance ', dist), ' ', el('label', {}, yellow, ' Farm yellow reports'), ' ', loadBtn, ' ', status),
    table);

  const setStatus = (s: string) => { status.textContent = s; };
  if (!send) {
    loadBtn.disabled = true;
    setStatus('Farm assistant not available.');
    return;
  }

  const readOptions = () => farmOptions({ maxDistance: Number(dist.value), sendYellow: yellow.checked });
  for (const type of ['input', 'change']) panel.addEventListener(type, () => settings.save(readOptions()));

  let busy = false;
  let sent = 0;
  const showCount = () => setStatus(`${sent} sent, ${rows.children.length} open`);

  function row(f: PlannedFarm): HTMLTableRowElement {
    const btn = el('button', { type: 'button', className: 'btn', textContent: 'Send' });
    const note = el('span');
    const tr = el('tr', {},
      el('td', { textContent: f.origin.name }),
      el('td', { textContent: `${f.target.coord.x}|${f.target.coord.y}` }),
      el('td', { textContent: f.distance.toFixed(1) }),
      el('td', { textContent: f.template.toUpperCase() }),
      el('td', {}, btn, note));
    btn.addEventListener('click', () => {
      if (busy) return; // one request at a time, like the farm assistant
      if (botCheckVisible()) { setStatus(new BotCheckError().message); return; }
      busy = true;
      btn.disabled = true;
      note.textContent = '';
      send!(f, () => {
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

  loadBtn.addEventListener('click', async () => {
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
      setStatus(plan.length ? `${plural(plan.length, 'farm', 'farms')} from ${plural(villages, 'village', 'villages')}` : 'No farms possible.');
    } catch (e) {
      setStatus(errorText(e));
    } finally {
      loadBtn.disabled = false;
    }
  });
}

start();
