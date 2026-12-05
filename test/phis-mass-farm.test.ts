// @vitest-environment jsdom
// Mass Farm (src/phis-mass-farm/): page parsers on the example pages, the planner and the settings check.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dotColor, intFrom, lastCoord, readFarmTargets, readOwnVillages, readTemplates } from '../src/phis-mass-farm/parse';
import { DEFAULT_OPTIONS, farmOptions, planFarms, wanted, type FarmTarget, type OwnVillage, type Templates } from '../src/phis-mass-farm/plan';

const UNITS = ['spear', 'sword', 'axe', 'spy', 'light', 'heavy', 'ram', 'catapult', 'knight', 'snob'];
const doc = (name: string) =>
  new DOMParser().parseFromString(readFileSync(join(process.cwd(), 'test/fixtures', `${name}.txt`), 'utf8'), 'text/html');

describe('parse', () => {
  it('takes the last coordinate of a label', () => {
    expect(lastCoord('Village 1|2 (510|500) K55')).toEqual({ x: 510, y: 500 });
    expect(lastCoord('no village')).toBeNull();
  });

  it('reads numbers with thousands separators and report dot colours', () => {
    expect(intFrom('1.000')).toBe(1000);
    expect(intFrom('1,000')).toBe(1000);
    expect(intFrom('-')).toBeNull();
    expect(dotColor('https://x/graphic/dots/red_yellow.webp?1')).toBe('red_yellow');
    expect(dotColor(undefined)).toBeNull();
  });

  it('reads own villages and their troops from the combined overview', () => {
    const v = readOwnVillages(doc('overview_combined'), UNITS);
    expect(v.map((x) => [x.id, x.coord])).toEqual([[1, { x: 500, y: 500 }], [2, { x: 510, y: 500 }]]);
    expect(v[0]!.units).toMatchObject({ spear: 100, sword: 0, axe: 50, light: 10, knight: 1 });
    expect(v[1]!.units.light).toBe(1000);
  });

  it('reads farm targets with report colour, full loot and running attack', () => {
    const t = readFarmTargets(doc('am_farm'));
    expect(t.map((x) => x.id)).toEqual([101, 102, 103, 104]);
    expect(t[0]).toEqual({ id: 101, coord: { x: 501, y: 500 }, color: 'green', maxLoot: true, attackRunning: false });
    expect(t[2]).toMatchObject({ color: 'yellow', attackRunning: true });
  });

  it('reads templates A and B without empty units', () => {
    expect(readTemplates(doc('am_farm'))).toEqual({ a: { id: 11, units: { light: 5 } }, b: { id: 12, units: { light: 20 } } });
  });
});

const village = (id: number, x: number, light: number): OwnVillage => ({ id, name: `D${id}`, coord: { x, y: 500 }, units: { light } });
const target = (id: number, x: number, extra: Partial<FarmTarget> = {}): FarmTarget =>
  ({ id, coord: { x, y: 500 }, color: 'green', maxLoot: false, attackRunning: false, ...extra });
const TPL: Templates = { a: { id: 11, units: { light: 5 } }, b: { id: 12, units: { light: 20 } } };
const OPTS = { maxDistance: 20, sendYellow: false };

describe('planFarms', () => {
  it('skips red, running and (by default) yellow targets', () => {
    expect(wanted(target(1, 0, { color: 'red_yellow' }), OPTS)).toBe(false);
    expect(wanted(target(1, 0, { attackRunning: true }), OPTS)).toBe(false);
    expect(wanted(target(1, 0, { color: 'yellow' }), OPTS)).toBe(false);
    expect(wanted(target(1, 0, { color: 'yellow' }), { ...OPTS, sendYellow: true })).toBe(true);
    expect(wanted(target(1, 0, { color: null }), OPTS)).toBe(true);
  });

  it('sends each target once from the nearest village that still has troops', () => {
    const plan = planFarms([village(1, 500, 10), village(2, 510, 100)], [target(101, 501), target(102, 502), target(103, 503)], TPL, OPTS);
    expect(plan.map((f) => [f.origin.id, f.target.id, f.template])).toEqual([
      [1, 101, 'a'], [1, 102, 'a'], // village 1 has troops for two A
      [2, 103, 'a'], // the third goes to the next village
    ]);
    expect(plan[2]!.distance).toBe(7);
  });

  it('uses B after full loot, A otherwise, and respects max. distance', () => {
    const plan = planFarms([village(1, 500, 100)], [target(101, 501, { maxLoot: true }), target(102, 502), target(104, 540)], TPL, OPTS);
    expect(plan.map((f) => [f.target.id, f.template, f.templateId])).toEqual([[101, 'b', 12], [102, 'a', 11]]);
    expect(planFarms([village(1, 500, 100)], [target(104, 540)], TPL, { ...OPTS, maxDistance: 0 })).toHaveLength(1);
  });

  it('sends A after full loot when no village in range can pay B', () => {
    const plan = planFarms([village(1, 500, 10)], [target(101, 501, { maxLoot: true })], TPL, OPTS);
    expect(plan.map((f) => [f.origin.id, f.template])).toEqual([[1, 'a']]);
  });

  it('falls back to B when A is empty, and plans nothing without templates', () => {
    expect(planFarms([village(1, 500, 100)], [target(101, 501)], { b: TPL.b! }, OPTS)[0]!.template).toBe('b');
    expect(planFarms([village(1, 500, 100)], [target(101, 501)], { a: { id: 11, units: {} } }, OPTS)).toEqual([]);
  });
});

describe('farmOptions', () => {
  it('takes saved values and falls back to the defaults for missing or broken ones', () => {
    expect(farmOptions(null)).toEqual(DEFAULT_OPTIONS);
    expect(farmOptions({ maxDistance: 35.5, sendYellow: true })).toEqual({ maxDistance: 35.5, sendYellow: true });
    expect(farmOptions({ maxDistance: 0 })).toEqual({ maxDistance: 0, sendYellow: false });
    expect(farmOptions({ maxDistance: -3 }).maxDistance).toBe(0);
    expect(farmOptions({ maxDistance: '30', sendYellow: 'yes' })).toEqual(DEFAULT_OPTIONS);
    expect(farmOptions({ maxDistance: NaN }).maxDistance).toBe(20);
    expect(farmOptions('text')).toEqual(DEFAULT_OPTIONS);
  });
});
