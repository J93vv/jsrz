// The built Tribe Troops (dist/phis-tribe-troops.js) on the fake tribe page.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { VERSION } from '../src/phis-tribe-troops/version';
import { clickScriptLink, expect, ORIGIN, runScript, scriptKeys, test } from './fake-game';

const FILE = 'dist/phis-tribe-troops.js';
const TITLE = 'Tribe Troops';
const MEMBERS = `${ORIGIN}/game.php?village=1&screen=ally&mode=members`;
const run = (page: Page) => runScript(page, FILE);
const HEAD = 'Player,Coords,spear,sword,axe,spy,light,heavy,ram,catapult,knight,snob';

test('opens the tribe members page when started elsewhere, keeping the sitter parameter', async ({ page }) => {
  await page.goto(`${ORIGIN}/game.php?village=1&screen=main&t=77`);
  await Promise.all([page.waitForURL(/screen=ally.*mode=members.*t=77/), run(page)]);
});

test('the built file is readable and starts with its name and version', async ({ page }) => {
  const code = readFileSync(FILE, 'utf8');
  expect(code.split('\n')[0]).toBe(`// phis-tribe-troops ${VERSION}`);
  expect(code).toContain('function readTribe(');
  await page.goto(MEMBERS);
  await run(page);
  await expect(page.getByRole('region', { name: TITLE }).getByRole('heading')).toHaveText(`${TITLE} ${VERSION} by PhiS`);
});

test('runs from a quick bar link that holds the whole script', async ({ page }) => {
  const LINK = 'dist/phis-tribe-troops.quickbar.txt';
  expect(readFileSync(LINK, 'utf8').startsWith(`javascript:/*phis-tribe-troops ${VERSION} by PhiS*/`)).toBe(true);
  await page.goto(MEMBERS);
  await clickScriptLink(page, LINK);
  await page.getByRole('button', { name: 'Read' }).click();
  await expect(page.getByRole('status')).toHaveText('3 villages from 2 members, 1 not shared');
});

test('reads the troops of all members as CSV and downloads it', async ({ page }) => {
  await page.goto(MEMBERS);
  await run(page);
  await expect(page.getByLabel('Troops', { exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Read' }).click();
  await expect(page.getByRole('status')).toHaveText('3 villages from 2 members, 1 not shared');
  const csv = [
    HEAD,
    'Player A,500|500,1200,0,6000,50,2500,0,300,50,1,0',
    'Player A,510|499,8000,7500,0,100,0,900,0,0,0,0',
    'Player A,520|501,100,100,100,0,0,0,0,0,0,0',
    '',
  ].join('\n');
  await expect(page.getByLabel('CSV')).toHaveValue(csv);

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  expect(file.suggestedFilename()).toBe('tribe-troops-de999-troops.csv');
  expect(readFileSync(await file.path(), 'utf8')).toBe(csv);

  // starting it again replaces the panel
  await run(page);
  await expect(page.getByRole('region', { name: TITLE })).toHaveCount(1);
});

test('reads the defense page and filters by "at least"', async ({ page }) => {
  await page.goto(MEMBERS);
  await run(page);
  await page.getByLabel('Defense').check();
  await page.getByLabel('At least Spear').fill('5000');
  await page.getByRole('button', { name: 'Read' }).click();
  await expect(page.getByRole('status')).toHaveText('1 village from 2 members, 1 not shared');
  await expect(page.getByLabel('CSV')).toHaveValue(`${HEAD}\nPlayer A,510|499,9000,8000,0,100,0,1000,0,0,0,0\n`);
});

test('remembers the last settings per player and world', async ({ page }) => {
  await page.goto(MEMBERS);
  await run(page);
  await page.getByLabel('Defense').check();
  await page.getByLabel('At least Axe').fill('3000'); // saved on change, without pressing Read

  await page.reload();
  await run(page);
  await expect(page.getByLabel('Defense')).toBeChecked();
  await expect(page.getByLabel('At least Axe')).toHaveValue('3000');
  await expect(page.getByLabel('At least Spear')).toHaveValue('');
  expect(await scriptKeys(page)).toEqual(['phis-tribe-troops::42@de999']);
});

test('loads every page with the sitter parameter', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'fetch') loaded.push(r.url()); });
  await page.goto(`${MEMBERS}&t=77`);
  await run(page);
  await page.getByRole('button', { name: 'Read' }).click();
  await expect(page.getByRole('status')).toHaveText(/ from /);
  expect(loaded.map((u) => new URL(u).searchParams.get('player_id'))).toEqual([null, '42', '43']);
  for (const url of loaded) expect(new URL(url).searchParams.get('t')).toBe('77');
});

test('does not read while the bot check is open', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'fetch') loaded.push(r.url()); });
  await page.goto(MEMBERS);
  await run(page);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="popup_box_bot_protection">Bot protection</div>'));
  await page.getByRole('button', { name: 'Read' }).click();
  await expect(page.getByRole('status')).toHaveText('Bot protection is active: solve it in the game first.');
  expect(loaded).toEqual([]);
});
