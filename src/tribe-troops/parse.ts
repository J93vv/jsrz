// Reads the tribe pages. Pure: Document in, data out.
// The markup these parsers expect: docs/tribe-troops.md, "Game interface".
import type { UnitCounts } from '../shared/game';
import type { Member, TribeVillage } from './plan';

/** A whole number with optional thousands separators ("1.234", "1,234", "1 234"), else null. */
export function count(text: string | null | undefined): number | null {
  const s = (text ?? '').replace(/[.,\s\u00a0\u202f]/g, '');
  return /^\d+$/.test(s) ? Number(s) : null;
}

/** Last "x|y" in a text ("Village (500|501) K55" -> "500|501"). */
export function coordIn(text: string): string | null {
  const all = [...text.matchAll(/(\d{1,3})\|(\d{1,3})/g)];
  const m = all[all.length - 1];
  return m ? `${m[1]}|${m[2]}` : null;
}

/** Members page: each member once, in page order. */
export function readMembers(doc: Document): Member[] {
  const out = new Map<number, Member>();
  doc.querySelectorAll<HTMLAnchorElement>('#ally_content a[href*="screen=info_player"]').forEach((a) => {
    const query = (a.getAttribute('href') ?? '').split('?')[1]?.split('#')[0] ?? '';
    const id = Number(new URLSearchParams(query).get('id'));
    const name = a.textContent?.trim() ?? '';
    if (id > 0 && name && !out.has(id)) out.set(id, { id, name });
  });
  return [...out.values()];
}

/**
 * Troops or defense page of one member: villages with their unit counts, in
 * the order of `units` (the world's units). Null if the page has no troop
 * table (the member does not share troops).
 */
export function readVillages(doc: Document, units: string[]): TribeVillage[] | null {
  const table = doc.querySelector('table.vis.w100');
  if (!table) return null;
  const out: TribeVillage[] = [];
  const seen = new Set<string>();
  table.querySelectorAll('tr').forEach((tr) => {
    const cells = [...tr.cells].filter((c) => c.tagName === 'TD');
    const at = cells.findIndex((td) => coordIn(td.textContent ?? '') !== null);
    if (at < 0) return;
    const coord = coordIn(cells[at]!.textContent ?? '')!;
    if (seen.has(coord)) return; // further rows of a village (defense)
    seen.add(coord);
    const numbers = cells.slice(at + 1).map((td) => count(td.textContent)).filter((n): n is number => n !== null);
    const counts: UnitCounts = {};
    units.forEach((u, i) => { counts[u] = numbers[i] ?? 0; });
    out.push({ coord, units: counts });
  });
  return out;
}
