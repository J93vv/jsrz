# Mass Farm (`src/phis-mass-farm/`)

## What it does

On the farm assistant it shows one list of farms for **all** own villages:
each farm assistant target once, assigned to the nearest own village that
still has the troops for the template. Every row has a **Send** button; one
click sends that one farm from the planned village, with the same request as
the farm assistant's A/B button. The village you have open does not matter.

The script never sends on its own: no loop, no timer, no automatic clicks.

## Where it runs

Started from the quick bar on any game page. Not on `screen=am_farm` → it opens
the farm assistant of the current village; the player clicks the quick bar
entry again there. It loads pages one at a time, at least 300 ms apart, with a
few retries when the server is busy. While sitting an account, the `t`
parameter of the current URL is kept on every page it loads or opens.

## Game interface

- `overview_villages&mode=combined&group=0&page=-1`: all own villages on one
  page. Row: `.quickedit-vn[data-id]` (village id), `.quickedit-label`
  (name with coordinate), `td.unit-item` cells in the order of
  `game_data.units` (troops in the village). Needs a premium account, like the
  farm assistant itself. `group=0` also makes "all" the selected group in the
  game's overviews.
- `am_farm&Farm_page=<n>`: farm targets, `#plunder_list tr[id^=village_<id>]`,
  coordinate in the report link text, report dot `img[src*="/dots/<colour>"]`,
  full loot `img[src*="max_loot/1"]`, running attack `img[src*="command/attack"]`.
  Pages are read until a page brings no new target (at most 100).
- Templates A/B: `form[action*="action=edit_all"]` on `am_farm`; per template
  a row with `a.farm_icon_a` / `a.farm_icon_b`, followed by a row with the hidden
  `template[...][id]` input and one input per unit, named `<unit>[...]`.
- Sending: `TribalWars.post(<Accountmanager.send_units_link with village=<origin>>, null,
  {target, template_id, source}, ok, error)`, the request of the farm
  assistant's own A/B button. The game's function adds the CSRF token and
  handles the game's errors and bot check itself, so a send is exactly a normal
  game request. `Accountmanager` exists only on `am_farm`, hence the script
  runs there.

## Settings

Saved on every change in the page's `localStorage` under
`phis-mass-farm::<playerId>@<world>`. Missing or broken values get the default
(`farmOptions`).

| Setting | Type | Default | Meaning |
|---|---|---|---|
| Max. distance | number | 20 | fields between own village and target; 0 = no limit |
| Farm yellow reports | checkbox | off | also farm targets whose last report is yellow |

## Behaviour

1. The player clicks the quick bar entry → a panel above the farm assistant
   with the last settings (a region named by its title; a second start
   replaces it). The heading shows the version.
2. The player presses **Load** → the script reads the combined overview, then
   all farm assistant pages.
3. Planning (pure): drop red, yellow (unless switched on) and targets with a
   running attack. Targets nearest to any own village first; each goes to the
   nearest village in range whose troops cover the template. Full loot last
   time: B if a village in range can pay it, else A. Otherwise A (B only if A
   is empty). The troops of that village are reduced by the template.
4. List: own village, target, distance, template and **Send**, grouped by own
   village. The status line says how many farms there are and, after sending,
   "N sent, M open".
5. **The player** clicks **Send** → one farm request. Success: the row
   disappears. Game error (e.g. not enough units): the row stays with the
   message. While a request is open, further clicks are ignored.

## Stops when

- A loaded page shows the bot check: loading stops with a message. The bot
  check is open on the page: **Send** refuses until it is solved.
- A page can't be read (no premium account, no farm assistant, server error):
  message, nothing is planned.

## Tests

`test/phis-mass-farm.test.ts`: parsers on `overview_combined.txt` and `am_farm.txt`,
planner (distance, colours, troops, A/B), settings check.
`e2e/phis-mass-farm.spec.ts`: the built script on the fake farm assistant: plan, send
a row, game error, bot check, remembered settings, version line, sitting.
