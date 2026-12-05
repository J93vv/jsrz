// Reads the mass scavenging page. Pure: text/Document in, data out.
// The page data these parsers expect: docs/phis-mass-scavenge.md, "Game interface".
import type { UnitCounts } from '../shared/game';

/** One scavenging option of the world (id 1-4). */
export interface WorldOption {
  id: number;
  lootFactor: number;
  durationFactor: number;
  durationExponent: number;
  durationInitial: number;
}

export interface VillageOption {
  id: number;
  locked: boolean;
  /** Units of the squad running in this option; null when the option is free. */
  out: UnitCounts | null;
}

export interface MassVillage {
  id: number;
  name: string;
  hasRallyPoint: boolean;
  home: UnitCounts;
  carryFactor: number;
  options: VillageOption[];
}

export interface MassPage {
  world: WorldOption[];
  villages: MassVillage[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);

/** The JSON values ({...} or [...]) passed to `name(...)` in a script text. */
export function constructorArgs(script: string, name: string): unknown[] {
  const start = script.indexOf(`${name}(`);
  if (start < 0) return [];
  const out: unknown[] = [];
  let depth = 0;
  let from = -1;
  let quote = '';
  for (let i = start + name.length + 1; i < script.length; i++) {
    const c = script[i]!;
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '{' || c === '[') {
      if (depth++ === 0) from = i;
    } else if (c === '}' || c === ']') {
      if (--depth === 0) {
        try { out.push(JSON.parse(script.slice(from, i + 1))); } catch { /* not JSON: skipped */ }
      }
    } else if (c === ')' && depth === 0) {
      break;
    }
  }
  return out;
}

function units(raw: unknown): UnitCounts {
  const out: UnitCounts = {};
  if (isObj(raw)) for (const [u, n] of Object.entries(raw)) if (num(n) > 0) out[u] = num(n);
  return out;
}

function readWorld(raw: Obj): WorldOption[] {
  return Object.entries(raw)
    .filter((e): e is [string, Obj] => isObj(e[1]) && 'loot_factor' in e[1])
    .map(([key, o]) => ({
      id: num(o.id, num(key)),
      lootFactor: num(o.loot_factor),
      durationFactor: num(o.duration_factor, 1),
      durationExponent: num(o.duration_exponent, 0.45),
      durationInitial: num(o.duration_initial_seconds, 1800),
    }))
    .filter((o) => o.id >= 1 && o.id <= 4 && o.lootFactor > 0)
    .sort((a, b) => a.id - b.id);
}

function readVillage(v: Obj): MassVillage {
  const options = Object.entries(isObj(v.options) ? v.options : {})
    .filter((e): e is [string, Obj] => isObj(e[1]))
    .map(([key, o]) => {
      const squad = o.scavenging_squad;
      return {
        id: num(o.base_id, num(key)),
        locked: o.is_locked !== false,
        // a running squad without readable units still blocks the option
        out: squad ? units(isObj(squad) ? squad.unit_counts : null) : null,
      };
    })
    .sort((a, b) => a.id - b.id);
  return {
    id: num(v.village_id),
    name: String(v.village_name ?? v.village_id),
    hasRallyPoint: v.has_rally_point !== false,
    home: units(v.unit_counts_home),
    carryFactor: num(v.unit_carry_factor, 1),
    options,
  };
}

/** World options and villages of one `scavenge_mass` page; null if the page has no such data. */
export function readMassPage(doc: Document): MassPage | null {
  const script = Array.from(doc.querySelectorAll('script'), (s) => s.textContent ?? '').find((t) => t.includes('ScavengeMassScreen('));
  if (!script) return null;
  const args = constructorArgs(script, 'ScavengeMassScreen');
  const world = args.filter(isObj).map(readWorld).find((w) => w.length) ?? [];
  const list = args.find((a): a is unknown[] => Array.isArray(a) && a.some((v) => isObj(v) && 'village_id' in v));
  if (!world.length || !list) return null;
  return { world, villages: list.filter(isObj).map(readVillage).filter((v) => v.id > 0) };
}

/** Highest page number linked in the page's paging (0 when there is only one page). */
export function lastPage(doc: Document): number {
  let max = 0;
  doc.querySelectorAll<HTMLAnchorElement>('a.paged-nav-item').forEach((a) => {
    const m = (a.getAttribute('href') ?? '').match(/[?&]page=(\d+)/);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return max;
}
