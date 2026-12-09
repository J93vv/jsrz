// The built Mass Scavenge (dist/mass-scavenge.js) on the fake mass scavenging page (two pages).
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { VERSION } from '../src/mass-scavenge/version';
import { clickScriptLink, expect, localJson, ORIGIN, runScript, scriptKeys, test } from './fake-game';

const FILE = 'dist/mass-scavenge.js';
const TITLE = 'Mass Scavenge';
const MASS = `${ORIGIN}/game.php?village=1&screen=place&mode=scavenge_mass`;
const run = (page: Page) => runScript(page, FILE);

interface SquadRequest { village_id: number; option_id: number; use_premium: boolean; candidate_squad: { unit_counts: Record<string, number> } }
const posts = async (page: Page) => ((await localJson(page, 'fake:scavengePosts')) as string[] | null ?? [])
  .map((p) => JSON.parse(p) as { screen: string; query: unknown; data: { squad_requests: SquadRequest[] } });
/** Units per village over all squads of one request. */
const perVillage = (requests: SquadRequest[], unit: string) => {
  const out: Record<number, number> = {};
  for (const r of requests) out[r.village_id] = (out[r.village_id] ?? 0) + r.candidate_squad.unit_counts[unit]!;
  return out;
};

test('opens the mass scavenging page when started elsewhere, keeping the sitter parameter', async ({ page }) => {
  await page.goto(`${ORIGIN}/game.php?village=1&screen=main&t=77`);
  await Promise.all([page.waitForURL(/mode=scavenge_mass.*t=77/), run(page)]);
});

test('the built file is readable and starts with its name and version', async ({ page }) => {
  const code = readFileSync(FILE, 'utf8');
  expect(code.split('\n')[0]).toBe(`// mass-scavenge ${VERSION}`);
  expect(code).toContain('function squadSender(');
  await page.goto(MASS);
  await run(page);
  await expect(page.getByRole('region', { name: TITLE }).getByRole('heading')).toHaveText(`${TITLE} ${VERSION}`);
});

test('runs from a quick bar link that holds the whole script', async ({ page }) => {
  const LINK = 'dist/mass-scavenge.quickbar.txt';
  expect(readFileSync(LINK, 'utf8').startsWith(`javascript:/*mass-scavenge ${VERSION}*/`)).toBe(true);
  await page.goto(MASS);
  await clickScriptLink(page, LINK);
  await page.getByLabel('Keep home Axe').fill('100');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByRole('status')).toHaveText('5 squads from 3 villages');
  // "·" is not ASCII: it only shows right if the link was encoded right
  await expect(page.getByText('Total: Spear 1,540 · Sword 200 · Axe 200 · LC 50')).toBeVisible();
  await expect(page.getByLabel('Send at most Spear')).toHaveAttribute('placeholder', '∞');
});

test('keeps units home, plans all pages and sends one group per click', async ({ page }) => {
  await page.goto(MASS);
  await run(page);
  await page.getByLabel('Keep home Axe').fill('100');
  await page.getByRole('button', { name: 'Calculate' }).click();
  // village 1: options 1-3, village 2: option 2 (1 runs, 3/4 locked), village 3: no rally point, village 4 (page 2): option 1
  await expect(page.getByRole('status')).toHaveText('5 squads from 3 villages');
  await expect(page.getByText('Total: Spear 1,540 · Sword 200 · Axe 200 · LC 50')).toBeVisible();
  expect(await posts(page)).toEqual([]); // calculating sends nothing

  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('sent', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();
  const [post] = await posts(page);
  expect(post!.screen).toBe('scavenge_api');
  expect(post!.query).toEqual({ ajaxaction: 'send_squads' });
  expect(post!.data.squad_requests.map((r) => [r.village_id, r.option_id, r.use_premium])).toEqual([[1, 1, false], [1, 2, false], [1, 3, false], [2, 2, false], [4, 1, false]]);
  expect(perVillage(post!.data.squad_requests, 'axe')).toEqual({ 1: 200, 2: 0, 4: 0 });
  expect(perVillage(post!.data.squad_requests, 'knight')).toEqual({ 1: 0, 2: 0, 4: 0 });

  // starting it again replaces the panel
  await run(page);
  await expect(page.getByRole('region', { name: TITLE })).toHaveCount(1);
});

test('remembers the last settings per player and world', async ({ page }) => {
  await page.goto(MASS);
  await run(page);
  await expect(page.getByLabel('Paladin', { exact: true })).not.toBeChecked();
  await expect(page.getByLabel('Send at most Spear')).toHaveValue(''); // empty = no limit
  await page.getByLabel('Send at most Spear').fill('150');
  await page.getByLabel('Keep home Sword').fill('20');
  await page.getByLabel('Axe', { exact: true }).uncheck();
  await page.getByLabel('Option 4').uncheck();
  await page.getByLabel('Max. runtime (h)').fill('2.5');
  await expect(page.getByLabel('Split')).toHaveValue('even');
  await page.getByLabel('Split').selectOption('rate');

  await page.reload();
  await run(page);
  await expect(page.getByLabel('Send at most Spear')).toHaveValue('150');
  await expect(page.getByLabel('Send at most Sword')).toHaveValue('');
  await expect(page.getByLabel('Keep home Sword')).toHaveValue('20');
  await expect(page.getByLabel('Keep home Spear')).toHaveValue('0');
  await expect(page.getByLabel('Axe', { exact: true })).not.toBeChecked();
  await expect(page.getByLabel('Spear', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Option 4')).not.toBeChecked();
  await expect(page.getByLabel('Option 3')).toBeChecked();
  await expect(page.getByLabel('Max. runtime (h)')).toHaveValue('2.5');
  await expect(page.getByLabel('Split')).toHaveValue('rate');
  expect(await scriptKeys(page)).toEqual(['mass-scavenge::42@de999']);
});

test('"Most resources/h" sends the same troops, split differently', async ({ page }) => {
  await page.goto(MASS);
  await run(page);
  await page.getByLabel('Keep home Axe').fill('100');
  await page.getByLabel('Split').selectOption('rate');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByText('Total: Spear 1,540 · Sword 200 · Axe 200 · LC 50')).toBeVisible();

  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('sent', { exact: true })).toBeVisible();
  const reqs = (await posts(page))[0]!.data.squad_requests;
  expect(perVillage(reqs, 'axe')).toEqual({ 1: 200, 2: 0, 4: 0 });
});

test('"Send at most" sends at most the number per village, counting units out', async ({ page }) => {
  await page.goto(MASS);
  await run(page);
  await page.getByLabel('Send at most Spear').fill('150');
  for (const u of ['Sword', 'Axe', 'LC']) await page.getByLabel(`Send at most ${u}`).fill('0');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByText('Total: Spear 240')).toBeVisible(); // 150 + (150 - 100 out) + 40 home

  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('sent', { exact: true })).toBeVisible();
  const reqs = (await posts(page))[0]!.data.squad_requests;
  expect(perVillage(reqs, 'spear')).toEqual({ 1: 150, 2: 50, 4: 40 });
  for (const u of ['sword', 'axe', 'light']) expect(Object.values(perVillage(reqs, u)).every((n) => n === 0)).toBe(true);
});

test('shows the game error and the bot check stops sending', async ({ page }) => {
  await page.goto(MASS);
  await run(page);
  await page.getByRole('button', { name: 'Calculate' }).click();
  const send = page.getByRole('button', { name: 'Send' });

  await page.evaluate(() => localStorage.setItem('fake:scavengeFail', 'Not enough units'));
  await send.click();
  await expect(page.getByText('Not enough units')).toBeVisible();
  await expect(send).toBeEnabled();

  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="popup_box_bot_protection">Bot protection</div>'));
  await send.click();
  await expect(page.getByRole('status')).toHaveText('Bot protection is active: solve it in the game first.');
  expect(await posts(page)).toHaveLength(1);
});
