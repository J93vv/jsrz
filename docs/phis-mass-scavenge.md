# Mass Scavenge (`src/phis-mass-scavenge/`)

## What it does

On the mass scavenging page it plans scavenging for **all** villages of the
selected village group and sends it in groups, one group per click of the
player. Per unit type the player sets a number to keep at home (**Keep home**)
and a number to send at most (**Send at most**); both are per village and both
apply.

The script never sends on its own: no loop, no timer, no automatic clicks.

## Where it runs

Started from the quick bar on any game page. Not on `place&mode=scavenge_mass`
→ it opens that page; the player clicks the quick bar entry again there. It
loads pages one at a time, at least 300 ms apart, with a few retries when the
server is busy. The village group selected in the game decides which villages
are on the pages. While sitting an account, the `t` parameter of the current
URL is kept on every page it loads or opens.

## Game interface

- `place&mode=scavenge_mass&page=<n>`: pages 0 … highest `page=` of the
  `.paged-nav-item` links. Data from the JSON arguments of
  `new ScavengeMassScreen(...)` in an inline script: the options object (keys
  1–4, `loot_factor`, `duration_*`) and the village array (`has_rally_point`,
  `unit_counts_home`, `unit_carry_factor`, `options` with `is_locked` and
  `scavenging_squad`). They are picked by their content, not their position.
- Sending: `TribalWars.post('scavenge_api', {ajaxaction: 'send_squads'},
  {squad_requests}, ok, fail)` with `use_premium: false` and
  `carry_max: 9999999999` (no limit), the request of the mass scavenging page
  itself. The game's function adds the CSRF token and handles the game's
  errors and bot check itself. At most 200 squads per request, whole villages
  only.

## Settings

Saved on every change in the page's `localStorage` under
`phis-mass-scavenge::<playerId>@<world>`. Missing or broken values get the default;
units and options the world doesn't have are dropped (`scavengeOptions`).

| Setting | Type | Default | Meaning |
|---|---|---|---|
| Units | checkbox per scavenging unit of the world | all but the paladin | which units go |
| Keep home | number per unit (labelled "Keep home Spear" …) | 0 | stays home per village |
| Send at most | number per unit (labelled "Send at most Spear" …) | empty | at most out per village; empty = no limit, 0 = none |
| Options | checkbox 1–4 (labelled "Option 1" …) | all | which options may be used |
| Max. runtime (h) | number | 0 | 0 = no limit; else no option runs longer |

Units that can scavenge: spear, sword, axe, archer, light, marcher, heavy, knight.

## Behaviour

1. The player clicks the quick bar entry → a panel above the page with the
   last settings (a region named by its title; a second start replaces it).
   The heading shows the version.
2. The player presses **Calculate** → the script reads all `scavenge_mass`
   pages.
3. Planning (pure), per village with a rally point and at least one free
   chosen option (not locked, no squad running):
   - usable per unit: the smaller of home − *Keep home* and *Send at most* −
     units of that type already out scavenging in this village (not below 0;
     no *Send at most* = no limit). So the units out scavenging per village
     **never exceed that number**, also when the script runs again later, and
     *Keep home* always stays home.
   - every unit type is split over the free options in the ratio
     1 / loot factor (10 : 4 : 2 : 1.33), so all options return at the same
     time. Rounding down only.
   - max. runtime: the loot that fits the time is inverted from the game's
     duration formula; if the usable troops carry more than that, all unit
     types are scaled down by the same factor (the rest stays home).
4. Result: "N squads from M villages" in the status line, the total per unit,
   one row per group with **Send**, and a collapsed list per village.
5. **The player** clicks **Send** → one `send_squads` request for that group.
   Success: the row shows "sent" (or how many squads the game refused, with
   its first message). Error: the row shows the message and can be sent again.
   While a request is open, further clicks are ignored.

## Stops when

- A loaded page shows the bot check: loading stops with a message. The bot
  check is open on the page: **Send** refuses until it is solved.
- A page can't be read: message, nothing is planned.

## Tests

`test/phis-mass-scavenge.test.ts`: argument extraction, page parser on
`scavenge_mass.txt`, split, planner (both limits alone and together, units
already out, locked/running options, runtime limit, groups), settings check.
`e2e/phis-mass-scavenge.spec.ts`: the built script on the fake mass scavenging page
(two pages): plan, send a group, game error, bot check, remembered settings,
version line, sitting.
