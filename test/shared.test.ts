// Code shared by both scripts (src/shared/).
import { describe, expect, it } from 'vitest';
import { parseGameData, sitterParams } from '../src/shared/game';
import { assertGamePath, RateLimiter, showsBotCheck } from '../src/shared/http';
import { errorText, lastSettings, type SettingsStorage } from '../src/shared/panel';

describe('parseGameData', () => {
  it('reads the fields the scripts need', () => {
    const ctx = parseGameData({
      world: 'de262', screen: 'place', mode: 'scavenge_mass', units: ['spear', 'militia'],
      player: { id: '42' }, village: { id: 6202 },
    });
    expect(ctx).toEqual({ world: 'de262', playerId: 42, villageId: 6202, screen: 'place', mode: 'scavenge_mass', units: ['spear', 'militia'] });
    expect(parseGameData({ world: 'de1', player: { id: 1 }, village: { id: 2 }, mode: null })).toMatchObject({ mode: '', units: [] });
  });

  it('returns null without game_data', () => {
    expect(parseGameData(undefined)).toBeNull();
    expect(parseGameData({ world: 'de1' })).toBeNull();
  });
});

describe('sitterParams', () => {
  it('keeps t of the current URL', () => {
    expect(sitterParams('?village=1&screen=main&t=77')).toEqual({ t: '77' });
    expect(sitterParams('?village=1')).toEqual({});
  });
});

describe('http', () => {
  it('detects the bot check in a page', () => {
    expect(showsBotCheck('<div id="bot_check">')).toBe(true);
    expect(showsBotCheck('<div id="content">')).toBe(false);
  });

  it('spaces requests at least the minimum interval apart', async () => {
    let now = 0;
    const waits: number[] = [];
    const limiter = new RateLimiter(300, () => now, async (ms) => { waits.push(ms); now += ms; });
    await limiter.take();
    await limiter.take();
    now += 1000;
    await limiter.take();
    expect(waits).toEqual([300]);
  });

  it('allows only paths on the game server', () => {
    expect(() => assertGamePath('/game.php?screen=main')).not.toThrow();
    expect(() => assertGamePath('https://example.com/x')).toThrow();
    expect(() => assertGamePath('//example.com/x')).toThrow();
  });
});

describe('lastSettings', () => {
  const fakeStorage = () => {
    const data = new Map<string, string>();
    const storage: SettingsStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
    return { data, storage };
  };
  const ctx = { playerId: 42, world: 'de1' };

  it('keeps the last settings per player and world under the given name', () => {
    const { data, storage } = fakeStorage();
    const s = lastSettings('tw-test', ctx, () => storage);
    expect(s.load()).toBeNull();
    s.save({ a: 1 });
    expect(s.load()).toEqual({ a: 1 });
    expect([...data.keys()]).toEqual(['tw-test::42@de1']);
    expect(lastSettings('tw-test', { ...ctx, world: 'de2' }, () => storage).load()).toBeNull();
  });

  it('never throws: broken values and blocked storage mean nothing is remembered', () => {
    const { data, storage } = fakeStorage();
    data.set('tw-test::42@de1', '{broken');
    expect(lastSettings('tw-test', ctx, () => storage).load()).toBeNull();
    const blocked = lastSettings('tw-test', ctx, () => { throw new Error('SecurityError'); });
    expect(blocked.load()).toBeNull();
    expect(() => blocked.save({ a: 1 })).not.toThrow();
  });
});

describe('errorText', () => {
  it('reads the game\'s error answers without markup', () => {
    expect(errorText('<b>Not enough</b> units')).toBe('Not enough units');
    expect(errorText({ error: 'Target locked' })).toBe('Target locked');
    expect(errorText(new Error('HTTP 500'))).toBe('HTTP 500');
    expect(errorText(null)).toBe('Error');
    expect(errorText('<br>')).toBe('Error');
  });
});
