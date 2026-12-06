// @vitest-environment jsdom
// Tribe Troops (src/phis-tribe-troops/): page parsers on the example pages, filter, CSV and the settings check.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { coordIn, count, readMembers, readVillages } from '../src/phis-tribe-troops/parse';
import { passes, toCsv, tribeOptions, type TribeVillage } from '../src/phis-tribe-troops/plan';

const UNITS = ['spear', 'sword', 'axe', 'spy', 'light', 'heavy', 'ram', 'catapult', 'knight', 'snob'];
const doc = (name: string) =>
  new DOMParser().parseFromString(readFileSync(join(process.cwd(), 'test/fixtures', `${name}.txt`), 'utf8'), 'text/html');

describe('parse', () => {
  it('reads whole numbers with thousands separators only', () => {
    expect(count('1.200')).toBe(1200);
    expect(count(' 1,200 ')).toBe(1200);
    expect(count('0')).toBe(0);
    expect(count('in the village')).toBeNull();
    expect(count('')).toBeNull();
  });

  it('takes the last coordinate of a village label', () => {
    expect(coordIn('Village 1|2 (510|499) K45')).toBe('510|499');
    expect(coordIn('no village')).toBeNull();
  });

  it('reads the members in page order', () => {
    expect(readMembers(doc('ally_members'))).toEqual([{ id: 42, name: 'Player A' }, { id: 43, name: 'Player, B' }]);
  });

  it('reads the villages of the troops page in unit order, ignoring the commands column', () => {
    const v = readVillages(doc('ally_members_troops'), UNITS)!;
    expect(v.map((x) => x.coord)).toEqual(['500|500', '510|499', '520|501']);
    expect(v[0]!.units).toEqual({ spear: 1200, sword: 0, axe: 6000, spy: 50, light: 2500, heavy: 0, ram: 300, catapult: 50, knight: 1, snob: 0 });
    expect(v[1]!.units).toMatchObject({ spear: 8000, sword: 7500, heavy: 900 });
  });

  it('reads only the troops in the village from the defense page', () => {
    const v = readVillages(doc('ally_members_defense'), UNITS)!;
    expect(v.map((x) => x.coord)).toEqual(['500|500', '510|499']);
    expect(v[0]!.units).toMatchObject({ spear: 3200, sword: 2000, heavy: 400, knight: 1 });
  });

  it('returns null when the member does not share troops', () => {
    expect(readVillages(doc('ally_not_shared'), UNITS)).toBeNull();
  });
});

const village = (coord: string, units: Record<string, number>): TribeVillage => ({ coord, units });

describe('filter and CSV', () => {
  it('keeps villages with at least the filtered counts', () => {
    const v = village('500|500', { axe: 6000, light: 2500 });
    expect(passes(v, {})).toBe(true);
    expect(passes(v, { axe: 6000, light: 2000 })).toBe(true);
    expect(passes(v, { axe: 6001 })).toBe(false);
    expect(passes(v, { ram: 1 })).toBe(false);
  });

  it('writes one line per village with the world units as columns, quoting where needed', () => {
    const csv = toCsv([
      { player: 'Player A', village: village('500|500', { spear: 1200, axe: 6000 }) },
      { player: 'Player, "B"', village: village('510|499', { spear: 8000 }) },
    ], ['spear', 'axe']);
    expect(csv).toBe('Player,Coords,spear,axe\nPlayer A,500|500,1200,6000\n"Player, ""B""",510|499,8000,0\n');
    expect(toCsv([], ['spear'])).toBe('Player,Coords,spear\n');
  });
});

describe('tribeOptions', () => {
  it('takes saved values and falls back to the defaults for missing or broken ones', () => {
    expect(tribeOptions(null, UNITS)).toEqual({ mode: 'troops', min: {} });
    expect(tribeOptions({ mode: 'defense', min: { axe: 3000, light: 0, spear: -5, sword: '9', ram: 2.7, unknown: 5 } }, UNITS))
      .toEqual({ mode: 'defense', min: { axe: 3000, ram: 2 } });
    expect(tribeOptions({ mode: 'other', min: [1] }, UNITS)).toEqual({ mode: 'troops', min: {} });
    expect(tribeOptions({ min: { axe: NaN } }, UNITS).min).toEqual({});
  });
});
