// Pure planning: which units each village sends to which scavenging option.
// Rules: docs/phis-mass-scavenge.md, "Behaviour".
import type { UnitCounts } from '../shared/game';
import type { MassVillage, WorldOption } from './parse';

/** Units that can scavenge, with their carry capacity. */
export const CARRY: Record<string, number> = { spear: 25, sword: 15, axe: 10, archer: 10, light: 80, marcher: 50, heavy: 50, knight: 100 };

/** Loot factor of option 1-4 (index 0-3). */
export const LOOT_FACTORS = [0.1, 0.25, 0.5, 0.75];

/**
 * Splits the units over the free options (indexes 0-3) so that all of them
 * return at the same time; options that get nothing are left out.
 *
 * An option's duration grows with carry capacity x loot factor, so equal
 * durations mean capacity proportional to 1 / loot factor (10 : 4 : 2 : 1.33).
 * Splitting every unit type in that ratio gives exactly that.
 */
export function splitScavenge(available: UnitCounts, freeOptions: number[]): Map<number, UnitCounts> {
  const opts = freeOptions.filter((i) => LOOT_FACTORS[i] !== undefined).sort((a, b) => a - b);
  const weights = opts.map((i) => 1 / LOOT_FACTORS[i]!);
  const sum = weights.reduce((a, b) => a + b, 0);
  const result = new Map<number, UnitCounts>(opts.map((i) => [i, {}]));

  for (const [unit, total] of Object.entries(available)) {
    if (total <= 0 || !opts.length) continue;
    const shares = weights.map((w) => Math.floor((total * w) / sum));
    // what rounding left over goes to the options with the biggest weight (lowest index)
    let rest = total - shares.reduce((a, b) => a + b, 0);
    for (let k = 0; rest > 0; k = (k + 1) % shares.length, rest--) shares[k]!++;
    opts.forEach((opt, k) => { if (shares[k]! > 0) result.get(opt)![unit] = shares[k]!; });
  }
  for (const [opt, units] of result) if (!Object.keys(units).length) result.delete(opt);
  return result;
}

export interface ScavengeOptions {
  /** Chosen units. */
  units: string[];
  /** Per unit: stays home in every village ("Keep home"); missing = 0. */
  keep: UnitCounts;
  /** Per unit: at most this many out scavenging per village ("Send at most"); missing = no limit. */
  max: UnitCounts;
  /** Allowed option ids 1-4. */
  options: number[];
  /** 0 = no limit. */
  maxHours: number;
}

/** Scavenging options of every world. */
export const OPTION_IDS = [1, 2, 3, 4];

/**
 * Options from saved or typed-in values; a missing or broken field gets its
 * default (all units but the paladin, keep 0 home, no maximum, all options, no
 * time limit). `scavengers`: the scavenging units of this world.
 */
export function scavengeOptions(raw: unknown, scavengers: string[]): ScavengeOptions {
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
  const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const positive = (v: unknown) => (isNum(v) ? Math.max(0, v) : 0);
  const amount = (v: unknown) => Math.floor(positive(v));
  const r = obj(raw);
  const keep = obj(r.keep);
  const max = obj(r.max);
  const units = Array.isArray(r.units) ? r.units as unknown[] : null;
  const options = Array.isArray(r.options) ? r.options as unknown[] : null;
  return {
    units: units ? scavengers.filter((u) => units.includes(u)) : scavengers.filter((u) => u !== 'knight'),
    keep: Object.fromEntries(scavengers.map((u) => [u, amount(keep[u])])),
    max: Object.fromEntries(scavengers.filter((u) => isNum(max[u])).map((u) => [u, amount(max[u])])),
    options: options ? OPTION_IDS.filter((id) => options.includes(id)) : [...OPTION_IDS],
    maxHours: positive(r.maxHours),
  };
}

export interface Squad { optionId: number; units: UnitCounts }

export interface VillagePlan {
  village: MassVillage;
  squads: Squad[];
  /** Units sent in all squads together. */
  sent: UnitCounts;
}

/** Squads sent in one request at most; larger requests are not known to work. */
export const MAX_SQUADS = 200;

/** Loot an option brings in `seconds` (inverse of the game's duration formula). */
export function lootFor(w: WorldOption, seconds: number): number {
  const x = seconds / w.durationFactor - w.durationInitial;
  return x > 0 ? Math.sqrt(x ** (1 / w.durationExponent) / 100) : 0;
}

/** The game's duration in seconds for a squad that brings `loot`. */
export function durationFor(w: WorldOption, loot: number): number {
  return w.durationFactor * ((100 * loot * loot) ** w.durationExponent + w.durationInitial);
}

/**
 * Units of the village that may go: home minus "Keep home", and no more than
 * "Send at most" minus what is already out scavenging; the smaller wins.
 */
export function usable(v: MassVillage, o: ScavengeOptions): UnitCounts {
  const out: UnitCounts = {};
  for (const u of o.units) {
    if (!(u in CARRY)) continue;
    const home = v.home[u] ?? 0;
    const keep = Math.max(0, Math.floor(o.keep[u] ?? 0));
    const max = o.max[u];
    const away = v.options.reduce((sum, opt) => sum + (opt.out?.[u] ?? 0), 0);
    const go = Math.min(home - keep, max === undefined ? Infinity : Math.floor(max) - away);
    if (go > 0) out[u] = go;
  }
  return out;
}

const capacity = (units: UnitCounts, carryFactor: number) =>
  Object.entries(units).reduce((sum, [u, n]) => sum + n * (CARRY[u] ?? 0) * carryFactor, 0);

/** Squads of one village, or null if it sends nothing. */
export function planVillage(v: MassVillage, world: WorldOption[], o: ScavengeOptions): VillagePlan | null {
  if (!v.hasRallyPoint) return null;
  const free = v.options
    .filter((opt) => o.options.includes(opt.id) && !opt.locked && !opt.out && world.some((w) => w.id === opt.id))
    .map((opt) => opt.id);
  let go = usable(v, o);
  const total = capacity(go, v.carryFactor);
  if (!free.length || total <= 0) return null;

  if (o.maxHours > 0) {
    // splitScavenge gives option i the share w_i / sum(w) of every unit type: scale
    // all types down until no option carries more than it can loot in the max. runtime.
    const weights = free.map((id) => 1 / LOOT_FACTORS[id - 1]!);
    const sum = weights.reduce((a, b) => a + b, 0);
    const scale = Math.min(1, ...free.map((id, k) => {
      const w = world.find((x) => x.id === id)!;
      return lootFor(w, o.maxHours * 3600) / w.lootFactor / (total * (weights[k]! / sum));
    }));
    go = Object.fromEntries(Object.entries(go).map(([u, n]) => [u, Math.floor(n * scale)]));
  }

  const squads = [...splitScavenge(go, free.map((id) => id - 1))].map(([i, units]) => ({ optionId: i + 1, units }));
  if (!squads.length) return null;
  const sent: UnitCounts = {};
  for (const s of squads) for (const [u, n] of Object.entries(s.units)) sent[u] = (sent[u] ?? 0) + n;
  return { village: v, squads, sent };
}

export function planAll(villages: MassVillage[], world: WorldOption[], o: ScavengeOptions): VillagePlan[] {
  return villages.map((v) => planVillage(v, world, o)).filter((p): p is VillagePlan => !!p);
}

/** Whole villages per group, at most `max` squads per group. */
export function groups(plans: VillagePlan[], max = MAX_SQUADS): VillagePlan[][] {
  const out: VillagePlan[][] = [];
  let squads = Infinity;
  for (const p of plans) {
    if (squads + p.squads.length > max) { out.push([]); squads = 0; }
    out[out.length - 1]!.push(p);
    squads += p.squads.length;
  }
  return out;
}

export function totals(plans: VillagePlan[]): UnitCounts {
  const sum: UnitCounts = {};
  for (const p of plans) for (const [u, n] of Object.entries(p.sent)) sum[u] = (sum[u] ?? 0) + n;
  return sum;
}

/** The `squad_requests` of one group, as the game's `send_squads` expects them. */
export function squadRequests(group: VillagePlan[], worldUnits: string[]) {
  const scavengers = worldUnits.filter((u) => u in CARRY);
  return group.flatMap((p) => p.squads.map((s) => ({
    village_id: p.village.id,
    candidate_squad: { unit_counts: Object.fromEntries(scavengers.map((u) => [u, s.units[u] ?? 0])), carry_max: 9999999999 },
    option_id: s.optionId,
    use_premium: false,
  })));
}
