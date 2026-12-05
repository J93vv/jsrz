// Loads game pages: same origin only, one request at a time at least
// MIN_INTERVAL_MS apart, a few retries when the server is busy, and a stop as
// soon as a page shows the game's bot check.

/** Minimum gap between two requests to the game. */
export const MIN_INTERVAL_MS = 300;
const RETRY_STATUSES = new Set([429, 502, 503, 504]);
const MAX_RETRIES = 3;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Elements the game shows while its bot check is open. */
export const BOT_CHECK_SELECTORS = ['#bot_check', '#popup_box_bot_protection', '#botprotection_quest', '.bot-protection-row'];

export class BotCheckError extends Error {
  constructor() {
    super('Bot protection is active: solve it in the game first.');
    this.name = 'BotCheckError';
  }
}

/** True if a page's HTML contains the game's bot check. */
export function showsBotCheck(html: string): boolean {
  return /id=["'](?:bot_check|popup_box_bot_protection|botprotection_quest)["']/.test(html);
}

/** Accepts only paths on the game's own origin, e.g. `/game.php?screen=main`. */
export function assertGamePath(path: string): void {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error(`Only paths on the game server are allowed, not: ${path}`);
}

/** Spaces calls at least `minIntervalMs` apart, in call order. */
export class RateLimiter {
  private next = 0;

  constructor(
    private readonly minIntervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly wait: (ms: number) => Promise<void> = sleep,
  ) {}

  async take(): Promise<void> {
    const t = this.now();
    const at = Math.max(t, this.next);
    this.next = at + this.minIntervalMs;
    if (at > t) await this.wait(at - t);
  }
}

export class GameHttp {
  private stopped = false;

  constructor(private readonly limiter = new RateLimiter(MIN_INTERVAL_MS)) {}

  /** HTML of a game page. Throws BotCheckError once a page showed the bot check, also for every later call. */
  async page(path: string): Promise<Document> {
    assertGamePath(path);
    for (let attempt = 0; ; attempt++) {
      if (this.stopped) throw new BotCheckError();
      await this.limiter.take();
      const res = await fetch(path, { credentials: 'same-origin' });
      if (RETRY_STATUSES.has(res.status) && attempt < MAX_RETRIES) {
        await sleep(2000 * 2 ** attempt);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
      const html = await res.text();
      if (showsBotCheck(html)) {
        this.stopped = true;
        throw new BotCheckError();
      }
      return new DOMParser().parseFromString(html, 'text/html');
    }
  }
}
