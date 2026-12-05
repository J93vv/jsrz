// The game page as the scripts see it: who is playing, on which world and
// screen, read from the page's `game_data`. Read only, nothing is changed.

export type UnitCounts = Record<string, number>;

export interface GameContext {
  world: string;
  playerId: number;
  villageId: number;
  screen: string;
  mode: string;
  /** Unit ids of this world, in the game's order. */
  units: string[];
}

interface RawGameData {
  world?: string;
  screen?: string;
  mode?: string | null;
  units?: unknown;
  player?: { id?: string | number };
  village?: { id?: string | number };
}

export function parseGameData(raw: unknown): GameContext | null {
  if (!raw || typeof raw !== 'object') return null;
  const gd = raw as RawGameData;
  const playerId = Number(gd.player?.id);
  const villageId = Number(gd.village?.id);
  if (!gd.world || !Number.isFinite(playerId) || !Number.isFinite(villageId)) return null;
  return {
    world: gd.world,
    playerId,
    villageId,
    screen: gd.screen ?? '',
    mode: gd.mode ?? '',
    units: Array.isArray(gd.units) ? gd.units.map(String) : [],
  };
}

export function readGameContext(): GameContext | null {
  return parseGameData((window as unknown as { game_data?: unknown }).game_data);
}

/** `t` of the current URL (set while sitting an account), kept on every page a script loads or opens. */
export function sitterParams(search: string = location.search): Record<string, string> {
  const t = new URLSearchParams(search).get('t');
  return t ? { t } : {};
}

/** URL of a game page for a village, e.g. gameUrl(1, 'place', { mode: 'scavenge_mass' }). */
export function gameUrl(villageId: number, screen: string, params: Record<string, string | number> = {}): string {
  const q = new URLSearchParams({ village: String(villageId), screen });
  for (const [k, v] of Object.entries(params)) q.set(k, String(v));
  return `/game.php?${q.toString()}`;
}
