// The built Mass Farm (dist/phis-mass-farm.js) on the fake farm assistant.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { VERSION } from '../src/phis-mass-farm/version';
import { clickScriptLink, expect, localJson, ORIGIN, runScript, scriptKeys, test } from './fake-game';

const FILE = 'dist/phis-mass-farm.js';
const TITLE = 'Mass Farm';
const run = (page: Page) => runScript(page, FILE);
/** Rows of the planned farms. */
const farmRows = (page: Page) => page.locator('#phis-mass-farm tbody tr');

test('opens the farm assistant when started elsewhere, keeping the sitter parameter', async ({ page }) => {
  await page.goto(`${ORIGIN}/game.php?village=1&screen=main&t=77`);
  await Promise.all([page.waitForURL(/screen=am_farm.*t=77/), run(page)]);
});

test('the built file is readable and starts with its name and version', async ({ page }) => {
  const code = readFileSync(FILE, 'utf8');
  expect(code.split('\n')[0]).toBe(`// phis-mass-farm ${VERSION}`);
  expect(code).toContain('function farmSender(');
  await page.goto(`${ORIGIN}/game.php?village=1&screen=am_farm`);
  await run(page);
  await expect(page.getByRole('region', { name: TITLE }).getByRole('heading')).toHaveText(`${TITLE} ${VERSION} by PhiS`);
});

test('runs from a quick bar link that holds the whole script', async ({ page }) => {
  const LINK = 'dist/phis-mass-farm.quickbar.txt';
  expect(readFileSync(LINK, 'utf8').startsWith(`javascript:/*phis-mass-farm ${VERSION} by PhiS*/`)).toBe(true);
  await page.goto(`${ORIGIN}/game.php?village=1&screen=am_farm`);
  await clickScriptLink(page, LINK);
  await expect(page.getByRole('region', { name: TITLE }).getByRole('heading')).toHaveText(`${TITLE} ${VERSION} by PhiS`);
  await page.getByLabel('Max. distance').fill('40');
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('status')).toHaveText('2 farms from 1 village');
});

test('plans farms for all villages; each click sends one farm', async ({ page }) => {
  await page.goto(`${ORIGIN}/game.php?village=1&screen=am_farm`);
  await run(page);
  await page.getByLabel('Max. distance').fill('40');
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('status')).toHaveText('2 farms from 1 village');

  const rows = farmRows(page);
  // full-loot target: village 1 (10 LC) cannot pay B (20 LC), village 2 can;
  // 540|500 is nearer to village 2; red, yellow and the target under attack are left out
  await expect(rows).toHaveText([/\(510\|500\).*501\|500.*9\.0.*B/, /\(510\|500\).*540\|500.*30\.0.*A/]);
  expect(await localJson(page, 'fake:farmPosts')).toBeNull(); // loading sends nothing

  await page.evaluate(() => localStorage.setItem('fake:farmFail', 'Not enough units'));
  await rows.nth(0).getByRole('button', { name: 'Send' }).click();
  await expect(rows.nth(0)).toContainText('Not enough units');

  await page.evaluate(() => localStorage.removeItem('fake:farmFail'));
  await rows.nth(0).getByRole('button', { name: 'Send' }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole('status')).toHaveText('1 sent, 1 open');
  const posts = ((await localJson(page, 'fake:farmPosts')) as string[]).map((p) => JSON.parse(p) as Record<string, unknown>);
  expect(posts).toHaveLength(2);
  expect(posts[1]).toEqual({
    url: '/game.php?village=2&screen=am_farm&mode=farm&ajaxaction=farm&json=1',
    target: 101, template_id: 12, source: 2,
  });

  // starting it again replaces the panel
  await run(page);
  await expect(page.getByRole('region', { name: TITLE })).toHaveCount(1);
});

test('remembers the last settings per player and world', async ({ page }) => {
  await page.goto(`${ORIGIN}/game.php?village=1&screen=am_farm`);
  await run(page);
  await expect(page.getByLabel('Max. distance')).toHaveValue('20');
  await expect(page.getByLabel('Farm yellow reports')).not.toBeChecked();
  await page.getByLabel('Max. distance').fill('35');
  await page.getByLabel('Farm yellow reports').check(); // saved on change, without pressing Load

  await page.reload();
  await run(page);
  await expect(page.getByLabel('Max. distance')).toHaveValue('35');
  await expect(page.getByLabel('Farm yellow reports')).toBeChecked();
  expect(await scriptKeys(page)).toEqual(['phis-mass-farm::42@de999']);
});

test('loads every page with the sitter parameter', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'fetch') loaded.push(r.url()); });
  await page.goto(`${ORIGIN}/game.php?village=1&screen=am_farm&t=77`);
  await run(page);
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('status')).toHaveText(/ from /);
  expect(loaded.length).toBeGreaterThan(1);
  for (const url of loaded) expect(new URL(url).searchParams.get('t')).toBe('77');
});

test('does not send while the bot check is open', async ({ page }) => {
  await page.goto(`${ORIGIN}/game.php?village=1&screen=am_farm`);
  await run(page);
  await page.getByLabel('Max. distance').fill('40');
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(farmRows(page)).toHaveCount(2);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="popup_box_bot_protection">Bot protection</div>'));
  await farmRows(page).first().getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('status')).toHaveText('Bot protection is active: solve it in the game first.');
  expect(await localJson(page, 'fake:farmPosts')).toBeNull();
});
