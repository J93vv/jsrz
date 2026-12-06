// Pure part of Tribe Troops: settings check, filter and CSV.
// Rules: docs/phis-tribe-troops.md, "Settings" and "Behaviour".
import type { UnitCounts } from '../shared/game';

export type Mode = 'troops' | 'defense';

/** The tribe page (`screen=ally&mode=...`) of each mode. */
export const PAGE_MODE: Record<Mode, string> = { troops: 'members_troops', defense: 'members_defense' };

export interface TribeOptions {
  mode: Mode;
  /** Only villages with at least this many of a unit; units without a filter are left out. */
  min: UnitCounts;
}

/** Options from saved or typed-in values; anything missing or broken gets its default (troops, no filter). */
export function tribeOptions(raw: unknown, units: string[]): TribeOptions {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const min = (r.min && typeof r.min === 'object' && !Array.isArray(r.min) ? r.min : {}) as Record<string, unknown>;
  const filters: UnitCounts = {};
  for (const u of units) {
    const n = min[u];
    if (typeof n === 'number' && Number.isFinite(n) && n >= 1) filters[u] = Math.floor(n);
  }
  return { mode: r.mode === 'defense' ? 'defense' : 'troops', min: filters };
}

export interface Member { id: number; name: string }

export interface TribeVillage {
  /** "x|y" */
  coord: string;
  units: UnitCounts;
}

/** The village has at least the filter's count of every filtered unit. */
export const passes = (v: TribeVillage, min: UnitCounts) =>
  Object.entries(min).every(([u, n]) => (v.units[u] ?? 0) >= n);

/** A CSV field, quoted when it holds a comma, quote or line break. */
const field = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** CSV with a header line `Player,Coords,<unit>,...` and one line per village. */
export function toCsv(rows: { player: string; village: TribeVillage }[], units: string[]): string {
  const lines = [['Player', 'Coords', ...units], ...rows.map((r) => [r.player, r.village.coord, ...units.map((u) => String(r.village.units[u] ?? 0))])];
  return lines.map((l) => l.map(field).join(',')).join('\n') + '\n';
}
