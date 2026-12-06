// A fake game server for the browser tests. Nothing here talks to a real game
// server: every request to ORIGIN is answered locally and every other request
// is blocked. Pages are built from test/fixtures plus small fake versions of
// the game functions the scripts call (TribalWars.post and the farm
// assistant's send link). They are injected as source (fn.toString()), so they
// only use browser globals and the helpers injected with them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';

export const ORIGIN = 'https://de999.die-staemme.de';

const fixture = (name: string) => readFileSync(join(process.cwd(), 'test/fixtures', `${name}.txt`), 'utf8');

// ---- code that runs inside the fake page -----------------------------------

declare const game_data: { village: { id: number } };

/** Appends a value to a JSON list in localStorage, for the tests to read. */
function pushLog(key: string, value: string): void {
  localStorage.setItem(key, JSON.stringify([...JSON.parse(localStorage.getItem(key) ?? '[]'), value]));
}

const FAKES: Record<string, () => void> = {
  am_farm: () => {
    // The farm assistant's send request: recorded, answered after 50 ms.
    const w = window as unknown as Record<string, unknown>;
    w.Accountmanager = { send_units_link: `/game.php?village=${game_data.village.id}&screen=am_farm&mode=farm&ajaxaction=farm&json=1` };
    w.TribalWars = {
      post: (url: string, _query: null, data: Record<string, number>, ok: (r: unknown) => void, fail: (r: unknown) => void) => {
        pushLog('fake:farmPosts', JSON.stringify({ url, ...data }));
        const error = localStorage.getItem('fake:farmFail');
        setTimeout(() => (error ? fail(error) : ok({ success: 'Farm sent' })), 50);
      },
    };
  },
  scavenge_mass: () => {
    // The mass scavenging page's send_squads request: recorded, answered after 50 ms.
    (window as unknown as Record<string, unknown>).TribalWars = {
      post: (screen: string, query: Record<string, string>, data: unknown, ok: (r: unknown) => void, fail: (r: unknown) => void) => {
        pushLog('fake:scavengePosts', JSON.stringify({ screen, query, data }));
        const error = localStorage.getItem('fake:scavengeFail');
        setTimeout(() => (error ? fail(error) : ok({ squad_responses: [{ success: true }] })), 50);
      },
    };
  },
};

// ---- pages ------------------------------------------------------------------

function page(url: URL): string {
  const screen = url.searchParams.get('screen') ?? 'overview';
  const mode = url.searchParams.get('mode') ?? '';
  const village = Number(url.searchParams.get('village') ?? 1);
  const gameData = {
    world: 'de999', screen, mode,
    units: ['spear', 'sword', 'axe', 'spy', 'light', 'heavy', 'ram', 'catapult', 'knight', 'snob'],
    player: { id: 42 },
    village: { id: village },
  };
  let body = '<p>Overview</p>';
  let fake: (() => void) | undefined;
  if (screen === 'am_farm') { body = fixture('am_farm'); fake = FAKES.am_farm; }
  if (screen === 'place' && mode === 'scavenge_mass') {
    body = fixture(url.searchParams.get('page') === '1' ? 'scavenge_mass_1' : 'scavenge_mass');
    fake = FAKES.scavenge_mass;
  }
  if (screen === 'overview_villages' && mode === 'combined') body = fixture('overview_combined');
  if (screen === 'ally') {
    // members page; player 42 shares troops, every other member does not
    const shared = url.searchParams.get('player_id') === '42';
    body = fixture(mode === 'members_troops' || mode === 'members_defense' ? (shared ? `ally_${mode}` : 'ally_not_shared') : 'ally_members');
  }
  const script = fake ? `${pushLog}\n(${fake})();` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Fake game</title>
<script>window.game_data = ${JSON.stringify(gameData)};</script></head>
<body><div id="content">${body}</div>
<script>${script}</script></body></html>`;
}

// ---- Playwright helpers -----------------------------------------------------

const outside = new WeakMap<Page, string[]>();

/** Requests that tried to leave the fake game (they were blocked). Must stay empty. */
export const outsideRequests = (p: Page) => outside.get(p) ?? [];

/** Answers every request to ORIGIN from the fake game and blocks all others. */
export async function openFakeGame(p: Page): Promise<void> {
  outside.set(p, []);
  // data: and blob: URLs stay in the browser (a blob: URL is a download the script made)
  const local = (u: string) => u.startsWith(`${ORIGIN}/`) || u.startsWith('data:') || u.startsWith(`blob:${ORIGIN}/`);
  p.on('request', (r) => { if (!local(r.url())) outside.get(p)!.push(r.url()); });
  // Playwright tries routes in reverse order: this catch-all registered first
  // only gets what the fake game route below does not answer.
  await p.route('**/*', (route) => route.abort('blockedbyclient'));
  await p.route(`${ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url());
    // Never a redirect: Playwright does not route a redirected request, it would leave the fake game.
    if (url.pathname === '/game.php') return route.fulfill({ contentType: 'text/html', body: page(url) });
    return route.fulfill({ status: 404, body: '' });
  });
}

/** Runs a built script on the page, the way the quick bar's $.getScript would. */
export const runScript = (p: Page, file: string) =>
  p.addScriptTag({ content: readFileSync(join(process.cwd(), file), 'utf8') });

/**
 * Clicks a link that holds a whole script (dist/<name>.quickbar.txt), the way
 * a quick bar entry with that link runs it.
 */
export async function clickScriptLink(p: Page, file: string): Promise<void> {
  const href = readFileSync(join(process.cwd(), file), 'utf8').trim();
  await p.evaluate((h) => {
    const a = document.createElement('a');
    a.href = h;
    a.textContent = 'quick bar entry';
    document.body.prepend(a);
  }, href);
  await p.getByRole('link', { name: 'quick bar entry' }).click();
}

export const localJson = (p: Page, key: string) =>
  p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown, key);

/** localStorage keys the script wrote (not the fake game's). */
export const scriptKeys = (p: Page) =>
  p.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('fake:')));

export const test = base.extend({
  page: async ({ page }, use) => {
    await openFakeGame(page);
    await use(page);
    expect(outsideRequests(page), 'requests outside the fake game').toEqual([]);
  },
});
export { expect };
