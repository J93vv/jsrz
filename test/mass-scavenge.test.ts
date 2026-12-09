// @vitest-environment jsdom
// Mass Scavenge (src/mass-scavenge/): page parser on the example pages, the planner and the settings check.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { constructorArgs, lastPage, readMassPage, type MassVillage, type VillageOption, type WorldOption } from '../src/mass-scavenge/parse';
import { CARRY, durationFor, groups, LOOT_FACTORS, lootFor, marginalRate, planAll, planVillage, rateSplit, scavengeOptions, splitByWeight, splitScavenge, squadRequests, totals, usable, type ScavengeOptions, type VillagePlan } from '../src/mass-scavenge/plan';

const UNITS = ['spear', 'sword', 'axe', 'spy', 'light', 'heavy', 'ram', 'catapult', 'knight', 'snob'];
const doc = (name: string) =>
  new DOMParser().parseFromString(readFileSync(join(process.cwd(), 'test/fixtures', `${name}.txt`), 'utf8'), 'text/html');

describe('parse', () => {
  it('takes the JSON arguments of a constructor call, also with brackets and quotes in strings', () => {
    expect(constructorArgs('x = new S({"a":"]}\\")"}, 12, [1, [2]], foo);', 'S')).toEqual([{ a: ']}")' }, [1, [2]]]);
    expect(constructorArgs('nothing here', 'S')).toEqual([]);
  });

  it('reads world options and villages of a mass scavenging page', () => {
    const page = readMassPage(doc('scavenge_mass'))!;
    expect(page.world.map((w) => [w.id, w.lootFactor])).toEqual([[1, 0.1], [2, 0.25], [3, 0.5], [4, 0.75]]);
    expect(page.world[0]).toMatchObject({ durationFactor: 1, durationExponent: 0.45, durationInitial: 1800 });
    expect(page.villages.map((v) => [v.id, v.name, v.hasRallyPoint])).toEqual([
      [1, 'Dorf 1 (500|500) K55', true], [2, 'Dorf "Zwei" (510|500) K55', true], [3, 'Dorf 3 (520|500) K55', false],
    ]);
    expect(page.villages[0]!.home).toEqual({ spear: 1000, axe: 300, light: 50, knight: 1 });
    expect(page.villages[0]!.options.map((o) => [o.id, o.locked, o.out])).toEqual([[1, false, null], [2, false, null], [3, false, null], [4, true, null]]);
    expect(page.villages[1]!.options[0]!.out).toEqual({ spear: 100 });
  });

  it('reads the highest page of the paging', () => {
    expect(lastPage(doc('scavenge_mass'))).toBe(1);
    expect(readMassPage(doc('scavenge_mass_1'))!.villages.map((v) => v.id)).toEqual([4]);
    expect(readMassPage(doc('am_farm'))).toBeNull(); // a page without scavenging data
  });
});

const WORLD: WorldOption[] = [0.1, 0.25, 0.5, 0.75].map((lootFactor, i) =>
  ({ id: i + 1, lootFactor, durationFactor: 1, durationExponent: 0.45, durationInitial: 1800 }));
const free = (id: number): VillageOption => ({ id, locked: false, out: null });
const village = (home: Record<string, number>, options = [free(1), free(2), free(3), free(4)]): MassVillage =>
  ({ id: 7, name: 'D7', hasRallyPoint: true, home, carryFactor: 1, options });
const KEEP: ScavengeOptions = { units: ['spear', 'sword', 'axe', 'light'], keep: {}, max: {}, options: [1, 2, 3, 4], maxHours: 0, split: 'even' };
const RATE: ScavengeOptions = { ...KEEP, split: 'rate' };
/** Seconds a squad runs. */
const seconds = (optionId: number, units: Record<string, number>) => {
  const w = WORLD[optionId - 1]!;
  return durationFor(w, Object.entries(units).reduce((sum, [u, n]) => sum + n * CARRY[u]!, 0) * w.lootFactor);
};
/** Resources per hour of a plan, every option sent again as soon as it is back. */
const perHour = (p: VillagePlan | null) => (p?.squads ?? []).reduce((sum, s) => {
  const w = WORLD[s.optionId - 1]!;
  const loot = Object.entries(s.units).reduce((a, [u, n]) => a + n * CARRY[u]!, 0) * w.lootFactor;
  return sum + (3600 * loot) / seconds(s.optionId, s.units);
}, 0);
const byOption = (p: VillagePlan | null) => Object.fromEntries((p?.squads ?? []).map((s) => [s.optionId, s.units]));

describe('splitScavenge', () => {
  it('splits troops inversely to the loot factor so all options return together', () => {
    const plan = splitScavenge({ spear: 160 }, [0, 1, 2]);
    // weights 10 : 4 : 2
    expect(plan.get(0)).toEqual({ spear: 100 });
    expect(plan.get(1)).toEqual({ spear: 40 });
    expect(plan.get(2)).toEqual({ spear: 20 });
    // capacity x factor equal for all options
    const v = [0, 1, 2].map((i) => plan.get(i)!.spear! * LOOT_FACTORS[i]!);
    expect(new Set(v).size).toBe(1);
  });

  it('keeps every unit and drops empty options', () => {
    const plan = splitScavenge({ axe: 7, light: 1 }, [0, 1, 2, 3]);
    const sum = (u: string) => [...plan.values()].reduce((a, c) => a + (c[u] ?? 0), 0);
    expect(sum('axe')).toBe(7);
    expect(sum('light')).toBe(1);
    expect(splitScavenge({}, [0]).size).toBe(0);
  });

  it('splits by any weights, the rest to the heaviest option, and skips weight 0', () => {
    const plan = splitByWeight({ spear: 10 }, new Map([[1, 1], [2, 3], [3, 0]]));
    expect([...plan]).toEqual([[2, { spear: 8 }], [1, { spear: 2 }]]); // 7.5 and 2.5: the rest to option 2
  });
});

describe('planVillage', () => {
  it('keeps the number home and splits the rest 10 : 4 : 2 over the free options', () => {
    const v = readMassPage(doc('scavenge_mass'))!.villages[0]!;
    const p = planVillage(v, WORLD, { ...KEEP, keep: { axe: 100 } })!;
    expect(byOption(p)).toEqual({
      1: { spear: 625, axe: 125, light: 32 },
      2: { spear: 250, axe: 50, light: 12 },
      3: { spear: 125, axe: 25, light: 6 },
    });
    expect(p.sent).toEqual({ spear: 1000, axe: 200, light: 50 }); // knight not chosen
  });

  it('sends at most the number, counting units already out scavenging', () => {
    const v = village({ spear: 500, sword: 200 }, [{ id: 1, locked: false, out: { spear: 100 } }, free(2), free(3), free(4)]);
    const max = { ...KEEP, max: { spear: 150, sword: 0 } };
    expect(usable(v, max)).toEqual({ spear: 50 }); // 150 - 100 out; sword 0 = none
    expect(planVillage(v, WORLD, max)!.sent).toEqual({ spear: 50 });
    expect(usable(v, { ...max, max: { spear: 90 } })).toEqual({ sword: 200 }); // spear: already more out than allowed; sword: no limit
    expect(usable(v, { ...max, max: { spear: 9999, sword: 9999 } })).toEqual({ spear: 500, sword: 200 }); // not more than home
  });

  it('applies "Keep home" and "Send at most" together: the smaller wins', () => {
    const both = { ...KEEP, keep: { spear: 200 }, max: { spear: 1000 } };
    expect(usable(village({ spear: 2000 }), both)).toEqual({ spear: 1000 }); // max limits
    expect(usable(village({ spear: 700 }), both)).toEqual({ spear: 500 }); // keeping home limits
    const out = village({ spear: 700 }, [{ id: 1, locked: false, out: { spear: 900 } }, free(2), free(3), free(4)]);
    expect(usable(out, both)).toEqual({ spear: 100 }); // 1000 - 900 out
    expect(usable(village({ spear: 150 }), both)).toEqual({}); // less than kept home
  });

  it('never sends more than "Send at most"', () => {
    for (const n of [0, 1, 7, 33, 150, 999, 5000]) {
      const p = planVillage(village({ spear: 1000, light: 77 }), WORLD, { ...KEEP, max: { spear: n, light: n } });
      expect(p?.sent.spear ?? 0).toBeLessThanOrEqual(Math.min(n, 1000));
      expect(p?.sent.light ?? 0).toBeLessThanOrEqual(Math.min(n, 77));
    }
  });

  it('uses only chosen, unlocked and free options and skips villages without rally point', () => {
    const v = village({ spear: 100 }, [{ id: 1, locked: false, out: { spear: 1 } }, free(2), { id: 3, locked: true, out: null }, free(4)]);
    expect(Object.keys(byOption(planVillage(v, WORLD, KEEP)))).toEqual(['2', '4']);
    expect(Object.keys(byOption(planVillage(v, WORLD, { ...KEEP, options: [4] })))).toEqual(['4']);
    expect(planVillage(v, WORLD, { ...KEEP, options: [1, 3] })).toBeNull();
    expect(planVillage({ ...v, hasRallyPoint: false }, WORLD, KEEP)).toBeNull();
    expect(planVillage(v, WORLD, { ...KEEP, keep: { spear: 100 } })).toBeNull(); // all kept home
  });

  it('with a max. runtime no option runs longer, and all end at about the same time', () => {
    const v = village({ spear: 10000, light: 2000 });
    const p = planVillage(v, WORLD, { ...KEEP, maxHours: 2 })!;
    expect(p.sent.spear).toBeLessThan(10000);
    for (const s of p.squads) {
      const carry = Object.entries(s.units).reduce((sum, [u, n]) => sum + n * CARRY[u]!, 0);
      const seconds = durationFor(WORLD[s.optionId - 1]!, carry * WORLD[s.optionId - 1]!.lootFactor);
      expect(seconds).toBeLessThanOrEqual(2 * 3600 + 30);
      expect(seconds).toBeGreaterThan(2 * 3600 - 120);
    }
    // few troops: the runtime limit changes nothing
    expect(planVillage(village({ spear: 16 }), WORLD, { ...KEEP, maxHours: 2 })!.sent).toEqual({ spear: 16 });
  });

  it('"Most resources/h": a few troops all go to option 4', () => {
    expect(byOption(planVillage(village({ spear: 4 }), WORLD, RATE))).toEqual({ 4: { spear: 4 } });
  });

  it('"Most resources/h" sends all troops and brings more per hour than "Return together"', () => {
    for (const spear of [40, 400, 4000, 40000]) {
      const rate = planVillage(village({ spear, light: spear / 10 }), WORLD, RATE)!;
      const even = planVillage(village({ spear, light: spear / 10 }), WORLD, KEEP)!;
      expect(rate.sent).toEqual({ spear, light: spear / 10 });
      expect(perHour(rate)).toBeGreaterThan(perHour(even));
    }
    // many troops: every option gets some, the higher options run longer
    const p = planVillage(village({ spear: 4000 }), WORLD, RATE)!;
    expect(p.squads.map((s) => s.optionId)).toEqual([1, 2, 3, 4]);
    const hours = p.squads.map((s) => seconds(s.optionId, s.units));
    expect([...hours].sort((a, b) => a - b)).toEqual(hours);
  });

  it('"Most resources/h" with a max. runtime: no option runs longer', () => {
    for (const spear of [400, 4000, 40000]) {
      const p = planVillage(village({ spear }), WORLD, { ...RATE, maxHours: 2 })!;
      for (const s of p.squads) expect(seconds(s.optionId, s.units)).toBeLessThanOrEqual(2 * 3600 + 30);
    }
    // more troops than all options can use in 2 h: the same as "Return together", the rest stays home
    const many = village({ spear: 40000 });
    expect(planVillage(many, WORLD, { ...RATE, maxHours: 2 })!.sent).toEqual(planVillage(many, WORLD, { ...KEEP, maxHours: 2 })!.sent);
  });

  it('rateSplit gives every used option the same marginal gain', () => {
    const c = rateSplit(WORLD, 20000, WORLD.map(() => Infinity));
    expect(c.reduce((a, b) => a + b, 0)).toBeCloseTo(20000, 0);
    const gains = WORLD.map((w, k) => marginalRate(w, c[k]!));
    for (const g of gains) expect(g / gains[0]!).toBeCloseTo(1, 4);
    expect(rateSplit(WORLD, 1000, [100, 100, 100, 100])).toEqual([100, 100, 100, 100]); // caps too small: all at their cap
  });

  it('inverts the duration formula', () => {
    const w = WORLD[0]!;
    expect(durationFor(w, lootFor(w, 3600))).toBeCloseTo(3600, 6);
    expect(lootFor(w, 1000)).toBe(0); // shorter than the fixed part
  });
});

describe('groups and requests', () => {
  const plans = planAll([1, 2, 3].map((id) => ({ ...village({ spear: 100 }), id })), WORLD, KEEP);

  it('puts whole villages into groups of at most N squads', () => {
    expect(groups(plans, 8).map((g) => g.map((p) => p.village.id))).toEqual([[1, 2], [3]]);
    expect(groups(plans).length).toBe(1);
    expect(totals(plans)).toEqual({ spear: 300 });
  });

  it('builds the squad requests with every scavenging unit of the world', () => {
    const r = squadRequests([plans[0]!], UNITS);
    expect(r).toHaveLength(4);
    expect(r[0]).toEqual({
      village_id: 1,
      candidate_squad: { unit_counts: { spear: 58, sword: 0, axe: 0, light: 0, heavy: 0, knight: 0 }, carry_max: 9999999999 },
      option_id: 1,
      use_premium: false,
    });
  });
});

describe('scavengeOptions', () => {
  const SCAV = ['spear', 'sword', 'axe', 'light', 'heavy', 'knight'];

  it('defaults: all units but the paladin, keep 0 home, no maximum, all options, no time limit, return together', () => {
    expect(scavengeOptions(null, SCAV)).toEqual({
      units: ['spear', 'sword', 'axe', 'light', 'heavy'],
      keep: { spear: 0, sword: 0, axe: 0, light: 0, heavy: 0, knight: 0 },
      max: {},
      options: [1, 2, 3, 4],
      maxHours: 0,
      split: 'even',
    });
  });

  it('takes saved values, only for units and options of this world', () => {
    const o = scavengeOptions({
      units: ['knight', 'archer', 'spear'],
      keep: { spear: 150.7, archer: 5, axe: -1 },
      max: { spear: 300, sword: 0, light: -5, axe: 'x', archer: 9 },
      options: [4, 2, 9],
      maxHours: 2.5,
      split: 'rate',
    }, SCAV);
    expect(o).toEqual({
      units: ['spear', 'knight'],
      keep: { spear: 150, sword: 0, axe: 0, light: 0, heavy: 0, knight: 0 },
      max: { spear: 300, sword: 0, light: 0 },
      options: [2, 4],
      maxHours: 2.5,
      split: 'rate',
    });
    expect(scavengeOptions({ units: [], options: [] }, SCAV)).toMatchObject({ units: [], options: [] }); // nothing chosen stays nothing
  });

  it('ignores broken values', () => {
    expect(scavengeOptions({ units: 'spear', keep: [1, 2], max: 'x', options: '1', maxHours: 'x', split: 'fast' }, SCAV))
      .toEqual(scavengeOptions(null, SCAV));
  });
});
