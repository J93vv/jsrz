// Pure planning: which units each village sends to which scavenging option.
// Rules: docs/mass-scavenge.md, "Behaviour".
import type { UnitCounts } from '../shared/game';
import type { MassVillage, WorldOption } from './parse';

/** Units that can scavenge, with their carry capacity. */
export const CARRY: Record<string, number> = { spear: 25, sword: 15, axe: 10, archer: 10, light: 80, marcher: 50, heavy: 50, knight: 100 };

/** Loot factor of option 1-4 (index 0-3). */
export const LOOT_FACTORS = [0.1, 0.25, 0.5, 0.75];

/**
 * Splits every unit type over the options in the ratio of their weights
 * (key -> weight), rounding down; what rounding leaves over goes to the
 * heaviest options (on equal weight the lowest key). Options that get nothing
 * are left out.
 */
export function splitByWeight(available: UnitCounts, weights: Map<number, number>): Map<number, UnitCounts> {
  const opts = [...weights].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const sum = opts.reduce((a, [, w]) => a + w, 0);
  const result = new Map<number, UnitCounts>(opts.map(([key]) => [key, {}]));

  for (const [unit, total] of Object.entries(available)) {
    if (total <= 0 || !opts.length) continue;
    const shares = opts.map(([, w]) => Math.floor((total * w) / sum));
    let rest = total - shares.reduce((a, b) => a + b, 0);
    for (let k = 0; rest > 0; k = (k + 1) % shares.length, rest--) shares[k]!++;
    opts.forEach(([key], k) => { if (shares[k]! > 0) result.get(key)![unit] = shares[k]!; });
  }
  for (const [key, units] of result) if (!Object.keys(units).length) result.delete(key);
  return result;
}

/**
 * Splits the units over the free options (indexes 0-3) so that all of them
 * return at the same time; options that get nothing are left out.
 *
 * An option's duration grows with carry capacity x loot factor, so equal
 * durations mean capacity proportional to 1 / loot factor (10 : 4 : 2 : 1.33).
 * Splitting every unit type in that ratio gives exactly that.
 */
export function splitScavenge(available: UnitCounts, freeOptions: number[]): Map<number, UnitCounts> {
  const opts = freeOptions.filter((i) => LOOT_FACTORS[i] !== undefined);
  return splitByWeight(available, new Map(opts.map((i) => [i, 1 / LOOT_FACTORS[i]!])));
}

/** How the troops are split over the options. */
export type Split =
  /** all options return at the same time */
  | 'even'
  /** the most resources per hour; the options return at different times */
  | 'rate';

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
  split: Split;
}

/** Scavenging options of every world. */
export const OPTION_IDS = [1, 2, 3, 4];

/**
 * Options from saved or typed-in values; a missing or broken field gets its
 * default (all units but the paladin, keep 0 home, no maximum, all options, no
 * time limit, all options return together). `scavengers`: the scavenging units
 * of this world.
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
    split: r.split === 'rate' ? 'rate' : 'even',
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

/**
 * How much more loot per second an option brings per extra unit of carry
 * capacity, at capacity `c` (the derivative of loot / duration).
 */
export function marginalRate(w: WorldOption, c: number): number {
  const loot = c * w.lootFactor;
  const p = (100 * loot * loot) ** w.durationExponent;
  const t = durationFor(w, loot);
  return (w.lootFactor * w.durationFactor * ((1 - 2 * w.durationExponent) * p + w.durationInitial)) / (t * t);
}

/** Steps of each bisection in rateSplit: precise to far below one unit, fast for thousands of villages. */
const BISECTIONS = 36;

/**
 * Carry capacity per option (same order as `options`) that brings the most
 * resources per hour from `total` capacity, each option at most its `caps`
 * entry (Infinity = no cap).
 *
 * An option's loot per hour grows ever more slowly with its capacity, so the
 * best split gives every used option the same marginal gain: a few troops all
 * go to the option with the highest loot factor, many troops are spread over
 * all of them. The common gain is found by bisection.
 */
export function rateSplit(options: WorldOption[], total: number, caps: number[]): number[] {
  if (caps.reduce((a, b) => a + b, 0) <= total) return [...caps];
  const capacityAt = (gain: number) => options.map((w, k) => {
    let lo = 0;
    let hi = Math.min(caps[k]!, total);
    if (marginalRate(w, 0) <= gain) return 0;
    if (marginalRate(w, hi) >= gain) return hi;
    for (let i = 0; i < BISECTIONS; i++) {
      const mid = (lo + hi) / 2;
      if (marginalRate(w, mid) > gain) lo = mid;
      else hi = mid;
    }
    return lo;
  });
  const sum = (c: number[]) => c.reduce((a, b) => a + b, 0);
  let lo = 0;
  let hi = Math.max(...options.map((w) => marginalRate(w, 0)));
  for (let i = 0; i < BISECTIONS; i++) {
    const mid = (lo + hi) / 2;
    if (sum(capacityAt(mid)) > total) lo = mid;
    else hi = mid;
  }
  return capacityAt(hi);
}

/** Squads of one village, or null if it sends nothing. */
export function planVillage(v: MassVillage, world: WorldOption[], o: ScavengeOptions): VillagePlan | null {
  if (!v.hasRallyPoint) return null;
  const free = v.options
    .filter((opt) => o.options.includes(opt.id) && !opt.locked && !opt.out && world.some((w) => w.id === opt.id))
    .map((opt) => world.find((w) => w.id === opt.id)!);
  let go = usable(v, o);
  const total = capacity(go, v.carryFactor);
  if (!free.length || total <= 0) return null;

  // most capacity per option within the max. runtime
  const caps = free.map((w) => (o.maxHours > 0 ? lootFor(w, o.maxHours * 3600) / w.lootFactor : Infinity));
  // weight of each option (capacity in proportion) and the share of the troops that goes
  let weights: number[];
  let scale: number;
  if (o.split === 'rate') {
    weights = rateSplit(free, total, caps);
    const capSum = caps.reduce((a, b) => a + b, 0);
    scale = capSum < total ? capSum / total : 1;
  } else {
    // option k gets the share w_k / sum(w) of every unit type: scale all types
    // down until no option carries more than it can loot in the max. runtime
    weights = free.map((w) => 1 / LOOT_FACTORS[w.id - 1]!);
    const sum = weights.reduce((a, b) => a + b, 0);
    scale = Math.min(1, ...free.map((_, k) => caps[k]! / (total * (weights[k]! / sum))));
  }
  if (scale < 1) go = Object.fromEntries(Object.entries(go).map(([u, n]) => [u, Math.floor(n * scale)]));

  const squads = [...splitByWeight(go, new Map(free.map((w, k) => [w.id, weights[k]!])))]
    .map(([optionId, units]) => ({ optionId, units }))
    .sort((a, b) => a.optionId - b.optionId);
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
