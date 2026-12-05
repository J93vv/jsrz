// The panel a script shows above the game page, its remembered settings and
// small DOM helpers. Every control has a label and every panel has one status
// line (role="status"), so screen readers can follow what a button did.
import { BOT_CHECK_SELECTORS } from './http';

type Props = Record<string, string | number | boolean>;

/** Shown in every panel heading. */
export const AUTHOR = 'PhiS';

/** Creates an element. `role` and `aria-*` become attributes, everything else is set as a property. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'role' || k.startsWith('aria-')) e.setAttribute(k, String(v));
    else (e as unknown as Record<string, unknown>)[k] = v;
  }
  e.append(...kids);
  return e;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function isShown(e: Element | null): boolean {
  if (!(e instanceof HTMLElement)) return false;
  return !e.hidden && e.style.display !== 'none' && !e.closest('[style*="display: none"], [style*="display:none"]');
}

/** The game shows its bot check on this page. */
export const botCheckVisible = () => BOT_CHECK_SELECTORS.some((s) => isShown(document.querySelector(s)));

/** Readable text of a game error answer (string, {error}, {message} or an Error). */
export function errorText(r: unknown): string {
  const o = r as { error?: unknown; message?: unknown } | null;
  const raw = typeof r === 'string' ? r : o?.error ?? o?.message;
  return String(raw ?? 'Error').replace(/<[^>]*>/g, '').trim() || 'Error';
}

/**
 * Shows the panel of a script on top of the game's content, replacing the
 * panel of an earlier start. `id` is the script's name; the heading is
 * "<title> <version> by <AUTHOR>" and the panel is a region named `title`.
 */
export function openPanel(id: string, title: string, version: string, ...kids: Node[]): HTMLElement {
  document.getElementById(id)?.remove();
  const panel = el('section', { id, className: 'vis', 'aria-label': title }, el('h4', { textContent: `${title} ${version} by ${AUTHOR}` }), ...kids);
  panel.style.marginBottom = '10px';
  (document.getElementById('content_value') ?? document.body).prepend(panel);
  return panel;
}

/** A line of the panel. */
export function line(...kids: (Node | string)[]): HTMLDivElement {
  const d = el('div', {}, ...kids);
  d.style.padding = '4px';
  return d;
}

/** The status line of a panel. */
export const statusText = () => el('span', { role: 'status' });

/** The parts of `Storage` we use (tests pass their own). */
export type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * The last settings of a script, in the page's localStorage under
 * `<name>::<playerId>@<world>`. Never throws: blocked storage or a broken
 * value just means nothing is remembered. `load` returns whatever was stored;
 * the script checks it.
 */
export function lastSettings(name: string, ctx: { playerId: number; world: string }, storage: () => SettingsStorage = () => localStorage) {
  const key = `${name}::${ctx.playerId}@${ctx.world}`;
  return {
    load(): unknown {
      try { return JSON.parse(storage().getItem(key) ?? 'null'); } catch { return null; }
    },
    save(value: object): void {
      try { storage().setItem(key, JSON.stringify(value)); } catch { /* blocked or full: not remembered */ }
    },
  };
}
