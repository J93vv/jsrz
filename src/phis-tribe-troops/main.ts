// Tribe Troops: a quick bar script for the tribe page (docs/phis-tribe-troops.md).
// It reads the troops (or the defense) of all tribe members, village by
// village, and shows them as CSV to copy or download. It only reads pages and
// changes nothing in the game.
import { gameUrl, readGameContext, sitterParams, type GameContext } from '../shared/game';
import { BotCheckError, GameHttp } from '../shared/http';
import { botCheckVisible, el, errorText, lastSettings, line, openPanel, plural, statusText } from '../shared/panel';
import { readMembers, readVillages } from './parse';
import { PAGE_MODE, passes, toCsv, tribeOptions, type Mode, type TribeOptions, type TribeVillage } from './plan';
import { VERSION } from './version';

const NAME = 'phis-tribe-troops';
const TITLE = 'Tribe Troops';
const SHORT: Record<string, string> = {
  spear: 'Spear', sword: 'Sword', axe: 'Axe', archer: 'Archer', spy: 'Scout', light: 'LC', marcher: 'MA', heavy: 'HC',
  ram: 'Ram', catapult: 'Cat', knight: 'Paladin', snob: 'Noble', militia: 'Militia',
};

interface Result {
  rows: { player: string; village: TribeVillage }[];
  members: number;
  notShared: number;
}

/** Reads the members page, then the troops or defense page of every member, one request at a time. */
async function readTribe(ctx: GameContext, o: TribeOptions, status: (s: string) => void): Promise<Result> {
  const http = new GameHttp();
  const read = (params: Record<string, string | number>) => http.page(gameUrl(ctx.villageId, 'ally', { ...params, ...sitterParams() }));

  status('Loading members …');
  const members = readMembers(await read({ mode: 'members' }));
  if (!members.length) throw new Error('No tribe members found.');

  const rows: Result['rows'] = [];
  let notShared = 0;
  for (const [i, m] of members.entries()) {
    status(`Reading ${i + 1} of ${members.length}: ${m.name} …`);
    const villages = readVillages(await read({ mode: PAGE_MODE[o.mode], player_id: m.id }), ctx.units);
    if (!villages) { notShared++; continue; }
    for (const v of villages) if (passes(v, o.min)) rows.push({ player: m.name, village: v });
  }
  return { rows, members: members.length, notShared };
}

/** Saves a text as a file through the browser's download. */
function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function start(): void {
  const ctx = readGameContext();
  if (!ctx) return;
  if (ctx.screen !== 'ally') {
    // the player starts the script again on the tribe page
    location.assign(gameUrl(ctx.villageId, 'ally', { mode: 'members', ...sitterParams() }));
    return;
  }
  const settings = lastSettings(NAME, ctx);
  const o = tribeOptions(settings.load(), ctx.units);

  const radio = (mode: Mode, text: string) =>
    el('label', {}, el('input', { type: 'radio', name: `${NAME}-mode`, value: mode, checked: o.mode === mode }), ` ${text}`);
  const modes = [radio('troops', 'Troops'), radio('defense', 'Defense')];

  // ---- filter: "at least N" per unit (empty = no filter) ----
  const unitHead = el('tr', {}, el('th', { textContent: 'Unit' }));
  const minRow = el('tr', {}, el('td', { textContent: 'At least' }));
  const mins = ctx.units.map((u) => {
    const name = SHORT[u] ?? u;
    const input = el('input', { type: 'number', min: '0', value: o.min[u] ? String(o.min[u]) : '', 'aria-label': `At least ${name}` });
    input.style.width = '55px';
    unitHead.append(el('th', { textContent: name }));
    minRow.append(el('td', {}, input));
    return { u, input };
  });

  const readBtn = el('button', { type: 'button', className: 'btn', textContent: 'Read' });
  const status = statusText();
  const result = el('div');
  const panel = openPanel(NAME, TITLE, VERSION,
    line(...modes.flatMap((m) => [m, ' ']), ' ', readBtn, ' ', status),
    line(el('table', { className: 'vis' }, el('tbody', {}, unitHead, minRow))),
    result);
  const setStatus = (s: string) => { status.textContent = s; };

  const readOptions = () => tribeOptions({
    mode: panel.querySelector<HTMLInputElement>(`input[name="${NAME}-mode"]:checked`)?.value,
    min: Object.fromEntries(mins.map((m) => [m.u, Number(m.input.value)])),
  }, ctx.units);
  for (const type of ['input', 'change']) panel.addEventListener(type, () => settings.save(readOptions()));

  readBtn.addEventListener('click', async () => {
    const opts = readOptions();
    settings.save(opts);
    readBtn.disabled = true;
    result.replaceChildren();
    try {
      if (botCheckVisible()) throw new BotCheckError();
      const r = await readTribe(ctx, opts, setStatus);
      const csv = toCsv(r.rows, ctx.units);
      const text = el('textarea', { readOnly: true, value: csv, 'aria-label': 'CSV' });
      text.style.width = '100%';
      text.style.height = '200px';
      const save = el('button', { type: 'button', className: 'btn', textContent: 'Download' });
      save.addEventListener('click', () => download(`tribe-troops-${ctx.world}-${opts.mode}.csv`, csv));
      result.append(line(text), line(save));
      setStatus(`${plural(r.rows.length, 'village', 'villages')} from ${plural(r.members, 'member', 'members')}`
        + (r.notShared ? `, ${r.notShared} not shared` : ''));
    } catch (e) {
      setStatus(errorText(e));
    } finally {
      readBtn.disabled = false;
    }
  });
}

start();
