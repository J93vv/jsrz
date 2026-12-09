// Mass Scavenge: a quick bar script for the mass scavenging page
// (docs/mass-scavenge.md). It plans scavenging for all villages; the script only
// reads pages and plans, every group of squads is sent by one click of the
// player, with the same request as the mass scavenging page itself.
import { gameUrl, readGameContext, sitterParams, type GameContext, type UnitCounts } from '../shared/game';
import { BotCheckError, GameHttp } from '../shared/http';
import { botCheckVisible, el, errorText, lastSettings, line, openPanel, plural, statusText } from '../shared/panel';
import { lastPage, readMassPage, type MassVillage, type WorldOption } from './parse';
import { CARRY, groups, OPTION_IDS, planAll, scavengeOptions, squadRequests, totals, type Split, type VillagePlan } from './plan';
import { VERSION } from './version';

const NAME = 'mass-scavenge';
const TITLE = 'Mass Scavenge';
/** Mass scavenging pages read at most. */
const MAX_PAGES = 100;
const SPLITS: [Split, string][] = [['even', 'Return together'], ['rate', 'Most resources/h']];
const SHORT: Record<string, string> = {
  spear: 'Spear', sword: 'Sword', axe: 'Axe', archer: 'Archer', light: 'LC', marcher: 'MA', heavy: 'HC', knight: 'Paladin',
};

type Post = (screen: string, query: Record<string, string>, data: unknown, ok: (r: unknown) => void, fail: (r: unknown) => void) => void;

/** The mass scavenging page's own send request. */
function squadSender(): ((requests: unknown[], ok: (r: unknown) => void, fail: (r: unknown) => void) => void) | null {
  const tw = (window as unknown as { TribalWars?: { post?: unknown } }).TribalWars;
  if (typeof tw?.post !== 'function') return null;
  const post = tw.post as Post;
  return (requests, ok, fail) => post.call(tw, 'scavenge_api', { ajaxaction: 'send_squads' }, { squad_requests: requests }, ok, fail);
}

const unitList = (u: UnitCounts) =>
  Object.keys(SHORT).filter((k) => (u[k] ?? 0) > 0).map((k) => `${SHORT[k]} ${u[k]!.toLocaleString()}`).join(' · ') || '–';

/** Squads the game refused in an otherwise successful answer. */
function refused(r: unknown): { count: number; first: string } {
  const list = (r as { squad_responses?: unknown } | null)?.squad_responses;
  const bad = Array.isArray(list) ? list.filter((x) => (x as { success?: unknown } | null)?.success === false) : [];
  return { count: bad.length, first: bad.length ? errorText(bad[0]) : '' };
}

/** Reads all mass scavenging pages, one request at a time. */
async function loadVillages(ctx: GameContext, status: (s: string) => void): Promise<{ world: WorldOption[]; villages: MassVillage[] }> {
  const http = new GameHttp();
  const villages = new Map<number, MassVillage>();
  let world: WorldOption[] = [];
  let last = 0;
  for (let p = 0; p <= last && p < MAX_PAGES; p++) {
    status(`Loading page ${p + 1}${last ? ` of ${last + 1}` : ''} …`);
    const doc = await http.page(gameUrl(ctx.villageId, 'place', { mode: 'scavenge_mass', page: p, ...sitterParams() }));
    const data = readMassPage(doc);
    if (!data) throw new Error('Mass scavenging page not readable.');
    if (p === 0) { world = data.world; last = lastPage(doc); }
    data.villages.forEach((v) => villages.set(v.id, v));
  }
  return { world, villages: [...villages.values()] };
}

function start(): void {
  const ctx = readGameContext();
  if (!ctx) return;
  if (ctx.screen !== 'place' || ctx.mode !== 'scavenge_mass') {
    // the player starts the script again on the mass scavenging page
    location.assign(gameUrl(ctx.villageId, 'place', { mode: 'scavenge_mass', ...sitterParams() }));
    return;
  }
  const send = squadSender();
  const scavengers = ctx.units.filter((u) => u in CARRY);
  const settings = lastSettings(NAME, ctx);
  const o = scavengeOptions(settings.load(), scavengers);

  // ---- settings: per unit "Keep home" and "Send at most" (empty = no limit), both apply ----
  const unitHead = el('tr', {}, el('th', { textContent: 'Unit' }));
  const keepRow = el('tr', {}, el('td', { textContent: 'Keep home' }));
  const maxRow = el('tr', {}, el('td', { textContent: 'Send at most' }));
  const number = (value: string, label: string, placeholder = '') => {
    const input = el('input', { type: 'number', min: '0', value, placeholder, 'aria-label': label });
    input.style.width = '60px';
    return input;
  };
  const fields = scavengers.map((u) => {
    const name = SHORT[u] ?? u;
    const use = el('input', { type: 'checkbox', checked: o.units.includes(u) });
    const keep = number(String(o.keep[u] ?? 0), `Keep home ${name}`);
    const max = number(o.max[u] === undefined ? '' : String(o.max[u]), `Send at most ${name}`, '∞');
    unitHead.append(el('th', {}, el('label', {}, use, ` ${name}`)));
    keepRow.append(el('td', {}, keep));
    maxRow.append(el('td', {}, max));
    return { u, use, keep, max };
  });

  const optionBoxes = OPTION_IDS.map((id) =>
    el('input', { type: 'checkbox', checked: o.options.includes(id), value: String(id), 'aria-label': `Option ${id}` }));
  const hours = el('input', { type: 'number', min: '0', step: '0.5', value: String(o.maxHours) });
  hours.style.width = '50px';
  const split = el('select', {}, ...SPLITS.map(([value, text]) => el('option', { value, textContent: text })));
  split.value = o.split;
  const calcBtn = el('button', { type: 'button', className: 'btn', textContent: 'Calculate' });
  const status = statusText();
  const result = el('div');
  const panel = openPanel(NAME, TITLE, VERSION,
    line(el('table', { className: 'vis' }, el('tbody', {}, unitHead, keepRow, maxRow)), ' (per village)'),
    line('Options: ', ...optionBoxes.flatMap((b) => [el('label', {}, b, ` ${b.value}`), ' ']),
      ' ', el('label', {}, 'Max. runtime (h) ', hours), ' ', el('label', {}, 'Split ', split)),
    line(calcBtn, ' ', status),
    result);

  const setStatus = (s: string) => { status.textContent = s; };
  if (!send || !scavengers.length) {
    calcBtn.disabled = true;
    setStatus('Mass scavenging not available.');
    return;
  }

  const readOptions = () => scavengeOptions({
    units: fields.filter((f) => f.use.checked).map((f) => f.u),
    keep: Object.fromEntries(fields.map((f) => [f.u, Number(f.keep.value)])),
    max: Object.fromEntries(fields.filter((f) => f.max.value.trim() !== '').map((f) => [f.u, Number(f.max.value)])),
    options: optionBoxes.filter((b) => b.checked).map((b) => Number(b.value)),
    maxHours: Number(hours.value),
    split: split.value,
  }, scavengers);
  for (const type of ['input', 'change']) panel.addEventListener(type, () => settings.save(readOptions()));

  // ---- result: one row per group, one click sends one group ----
  let busy = false;

  function groupRow(group: VillagePlan[], n: number, of: number): HTMLTableRowElement {
    const squads = group.reduce((s, p) => s + p.squads.length, 0);
    const btn = el('button', { type: 'button', className: 'btn', textContent: 'Send' });
    const note = el('span');
    btn.addEventListener('click', () => {
      if (busy) return; // one request at a time
      if (botCheckVisible()) { setStatus(new BotCheckError().message); return; }
      busy = true;
      btn.disabled = true;
      note.textContent = ' …';
      send!(squadRequests(group, scavengers), (r) => {
        busy = false;
        const bad = refused(r);
        note.textContent = bad.count ? ` ${bad.count} refused: ${bad.first}` : ' sent';
      }, (r) => {
        busy = false;
        btn.disabled = false;
        note.textContent = ` ${errorText(r)}`;
      });
    });
    return el('tr', {},
      el('td', { textContent: of > 1 ? `Group ${n}` : 'All' }),
      el('td', { textContent: `${plural(group.length, 'village', 'villages')}, ${plural(squads, 'squad', 'squads')}` }),
      el('td', {}, btn, note));
  }

  function villageTable(plans: VillagePlan[]): HTMLElement {
    const rows = plans.map((p) => el('tr', {},
      el('td', { textContent: p.village.name }),
      el('td', { textContent: p.squads.map((s) => s.optionId).join(', ') }),
      el('td', { textContent: unitList(p.sent) })));
    const table = el('table', { className: 'vis' },
      el('thead', {}, el('tr', {}, ...['Village', 'Options', 'Units'].map((t) => el('th', { textContent: t })))),
      el('tbody', {}, ...rows));
    table.style.width = '100%';
    return el('details', {}, el('summary', { textContent: 'Show villages' }), table);
  }

  calcBtn.addEventListener('click', async () => {
    const opts = readOptions();
    settings.save(opts);
    calcBtn.disabled = true;
    result.replaceChildren();
    try {
      if (!opts.units.length || !opts.options.length) throw new Error('Choose at least one unit and one option.');
      if (botCheckVisible()) throw new BotCheckError();
      const { world, villages } = await loadVillages(ctx, setStatus);
      const plans = planAll(villages, world, opts);
      if (!plans.length) { setStatus('Nothing to send.'); return; }
      const parts = groups(plans);
      const squads = plans.reduce((s, p) => s + p.squads.length, 0);
      setStatus(`${plural(squads, 'squad', 'squads')} from ${plural(plans.length, 'village', 'villages')}`);
      const table = el('table', { className: 'vis' }, el('tbody', {}, ...parts.map((g, i) => groupRow(g, i + 1, parts.length))));
      result.append(line('Total: ', unitList(totals(plans))), line(table), line(villageTable(plans)));
    } catch (e) {
      setStatus(errorText(e));
    } finally {
      calcBtn.disabled = false;
    }
  });
}

start();
