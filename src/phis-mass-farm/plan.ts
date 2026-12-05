// Pure planning: which own village farms which target with which template.
// Rules: docs/phis-mass-farm.md, "Behaviour".
import type { UnitCounts } from '../shared/game';

export interface Coord { x: number; y: number }

/** Distance in fields, as the game measures it. */
export const distance = (a: Coord, b: Coord) => Math.hypot(a.x - b.x, a.y - b.y);

export interface OwnVillage {
  id: number;
  name: string;
  coord: Coord;
  /** Troops in the village. */
  units: UnitCounts;
}

export interface FarmTarget {
  id: number;
  coord: Coord;
  /** Dot of the last report: green, yellow, red, red_yellow, blue, ... or null. */
  color: string | null;
  /** The last attack brought full loot. */
  maxLoot: boolean;
  attackRunning: boolean;
}

export interface Template {
  id: number;
  units: UnitCounts;
}

export type TemplateName = 'a' | 'b';
export type Templates = Partial<Record<TemplateName, Template>>;

export interface FarmOptions {
  /** Fields; 0 = no limit. */
  maxDistance: number;
  sendYellow: boolean;
}

export const DEFAULT_OPTIONS: FarmOptions = { maxDistance: 20, sendYellow: false };

/** Options from saved or typed-in values; a missing or broken field gets its default. */
export function farmOptions(raw: unknown): FarmOptions {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof FarmOptions, unknown>>;
  const d = r.maxDistance;
  return {
    maxDistance: typeof d === 'number' && Number.isFinite(d) ? Math.max(0, d) : DEFAULT_OPTIONS.maxDistance,
    sendYellow: typeof r.sendYellow === 'boolean' ? r.sendYellow : DEFAULT_OPTIONS.sendYellow,
  };
}

export interface PlannedFarm {
  origin: OwnVillage;
  target: FarmTarget;
  distance: number;
  template: TemplateName;
  templateId: number;
}

export function wanted(t: FarmTarget, o: FarmOptions): boolean {
  if (t.attackRunning || t.color?.startsWith('red')) return false;
  return o.sendYellow || t.color !== 'yellow';
}

const usable = (t: Template | undefined): t is Template => !!t && Object.values(t.units).some((n) => n > 0);

const covers = (units: UnitCounts, t: Template) =>
  Object.entries(t.units).every(([u, n]) => (units[u] ?? 0) >= n);

/** Templates to try, in order: after full loot B, then A (if no village can pay B); else A (B if A is empty). */
export function templatesFor(target: FarmTarget, tpl: Templates): TemplateName[] {
  const order: TemplateName[] = target.maxLoot ? ['b', 'a'] : usable(tpl.a) ? ['a'] : ['b'];
  return order.filter((n) => usable(tpl[n]));
}

/** Each target once, from the nearest village in range that has the troops. Sorted by village, then distance. */
export function planFarms(villages: OwnVillage[], targets: FarmTarget[], tpl: Templates, o: FarmOptions): PlannedFarm[] {
  const left = new Map(villages.map((v) => [v.id, { ...v.units }]));
  const inRange = (d: number) => o.maxDistance <= 0 || d <= o.maxDistance;
  const candidates = targets
    .filter((t) => wanted(t, o))
    .map((t) => ({
      target: t,
      near: villages
        .map((v) => ({ v, d: distance(v.coord, t.coord) }))
        .filter((x) => inRange(x.d))
        .sort((a, b) => a.d - b.d),
    }))
    .filter((c) => c.near.length > 0)
    .sort((a, b) => a.near[0]!.d - b.near[0]!.d);

  const plan: PlannedFarm[] = [];
  for (const { target, near } of candidates) {
    for (const name of templatesFor(target, tpl)) {
      const t = tpl[name]!;
      const hit = near.find((x) => covers(left.get(x.v.id)!, t));
      if (!hit) continue;
      const units = left.get(hit.v.id)!;
      for (const [u, n] of Object.entries(t.units)) units[u] = (units[u] ?? 0) - n;
      plan.push({ origin: hit.v, target, distance: hit.d, template: name, templateId: t.id });
      break;
    }
  }
  const order = new Map(villages.map((v, i) => [v.id, i]));
  return plan.sort((a, b) => order.get(a.origin.id)! - order.get(b.origin.id)! || a.distance - b.distance);
}
