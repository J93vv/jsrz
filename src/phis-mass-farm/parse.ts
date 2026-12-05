// Reads the game pages the planner needs. Pure: Document in, data out.
// The markup these parsers expect: docs/phis-mass-farm.md, "Game interface".
import type { UnitCounts } from '../shared/game';
import type { Coord, FarmTarget, OwnVillage, Templates } from './plan';

/** First integer in a text, ignoring thousands separators ("1.234" -> 1234). */
export function intFrom(text: string | null | undefined): number | null {
  const m = (text ?? '').replace(/[.,\s\u00a0\u202f]/g, '').match(/-?\d+/);
  return m ? Number(m[0]) : null;
}

/** Last "x|y" in a text ("Village 1|2 (500|500) K55" -> 500|500). */
export function lastCoord(text: string): Coord | null {
  const all = [...text.matchAll(/(\d{1,3})\|(\d{1,3})/g)];
  const m = all[all.length - 1];
  return m ? { x: +m[1]!, y: +m[2]! } : null;
}

/** Colour of a report dot from its image path ("graphic/dots/red_yellow.webp" -> "red_yellow"). */
export function dotColor(src: string | null | undefined): string | null {
  const m = (src ?? '').match(/dots\/([a-z_]+)\.(?:webp|png|gif)/i);
  return m ? m[1]!.toLowerCase() : null;
}

/** Combined overview: own villages with the troops in them. `units`: the world's units, in column order. */
export function readOwnVillages(doc: Document, units: string[]): OwnVillage[] {
  const out: OwnVillage[] = [];
  doc.querySelectorAll('#combined_table tr').forEach((tr) => {
    const vn = tr.querySelector<HTMLElement>('.quickedit-vn[data-id]');
    const label = tr.querySelector('.quickedit-label')?.textContent?.trim() ?? '';
    const coord = lastCoord(label);
    if (!vn || !coord) return;
    const troops: UnitCounts = {};
    tr.querySelectorAll('td.unit-item').forEach((td, i) => {
      const u = units[i];
      if (u) troops[u] = intFrom(td.textContent) ?? 0;
    });
    out.push({ id: Number(vn.dataset.id), name: label, coord, units: troops });
  });
  return out;
}

/** Farm assistant rows of one page. */
export function readFarmTargets(doc: Document): FarmTarget[] {
  const out: FarmTarget[] = [];
  doc.querySelectorAll<HTMLTableRowElement>('#plunder_list tr[id^="village_"]').forEach((tr) => {
    const id = Number(tr.id.replace('village_', ''));
    const link = tr.querySelector('a[href*="screen=report"]')?.textContent ?? '';
    const coord = lastCoord(link) ?? lastCoord(tr.textContent ?? '');
    if (!id || !coord) return;
    out.push({
      id,
      coord,
      color: dotColor(tr.querySelector('img[src*="/dots/"]')?.getAttribute('src')),
      maxLoot: !!tr.querySelector('img[src*="max_loot/1"]'),
      attackRunning: !!tr.querySelector('img[src*="command/attack"]'),
    });
  });
  return out;
}

/** Templates A and B from the farm assistant's template form (units with 0 left out). */
export function readTemplates(doc: Document): Templates {
  const out: Templates = {};
  let name: 'a' | 'b' | null = null;
  doc.querySelectorAll('form[action*="action=edit_all"] tr').forEach((tr) => {
    const icon = tr.querySelector('a.farm_icon_a, a.farm_icon_b');
    if (icon) name = icon.classList.contains('farm_icon_a') ? 'a' : 'b';
    const idInput = tr.querySelector<HTMLInputElement>('input[type="hidden"][name*="template"][name*="[id]"]');
    if (!idInput || !name) return;
    const units: UnitCounts = {};
    tr.querySelectorAll<HTMLInputElement>('input[type="text"], input[type="number"]').forEach((input) => {
      const n = intFrom(input.value) ?? 0;
      if (n > 0) units[input.name.split('[')[0]!] = n;
    });
    out[name] = { id: Number(idInput.value), units };
    name = null;
  });
  return out;
}
