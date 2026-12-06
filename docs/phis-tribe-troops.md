# Tribe Troops (`src/phis-tribe-troops/`)

## What it does

On the tribe page it reads the troops of **all** tribe members, village by
village, and shows them as one CSV table (player, coordinate, one column per
unit) to copy or download. Two modes, like the tribe's own tabs:

- **Troops**: the members' own troops per village (`mode=members_troops`).
- **Defense**: the troops standing in each village (`mode=members_defense`).

An optional filter lists only villages with at least N of a unit.

The script only reads pages. It changes nothing in the game and sends
nothing.

## Where it runs

Started from the quick bar on any game page. Not on `screen=ally` → it opens
the tribe members page of the current village; the player clicks the quick
bar entry again there. It loads pages one at a time, at least 300 ms apart,
with a few retries when the server is busy. While sitting an account, the `t`
parameter of the current URL is kept on every page it loads or opens.

Members only show up if they share their troops with the tribe and the player
has the tribe right to see them; the game decides that, the script reads what
the game shows.

## Game interface

Assumed markup, verify with a saved page:

- `ally&mode=members`: the members, one link per member
  `#ally_content a[href*="screen=info_player"]` with the player id in `id=`
  and the name as link text.
- `ally&mode=members_troops&player_id=<id>` and
  `ally&mode=members_defense&player_id=<id>`: one table `table.vis.w100`; a
  village row has the village with its coordinate ("Name (x|y) Kxx") in a
  cell, followed by the unit counts in the order of `game_data.units`
  (thousands separators such as `1.234` or `1,234`). Other cells after the
  village cell that are not a number (e.g. a row label) are skipped; numbers
  after the units (e.g. commands) are ignored. Rows without a coordinate are
  not villages. In defense mode each village has more than one row; the first
  one, the troops in the village, is read, so each coordinate counts once per
  member. No such table → the member does not share troops.

## Settings

Saved on every change in the page's `localStorage` under
`phis-tribe-troops::<playerId>@<world>`. Missing or broken values get the
default (`tribeOptions`).

| Setting | Type | Default | Meaning |
|---|---|---|---|
| Troops / Defense | radio | Troops | which tribe page is read |
| At least (per unit) | number | empty | only villages with at least this many of the unit; empty or 0 = no filter |

## Behaviour

1. The player clicks the quick bar entry → a panel above the tribe page with
   the last settings (a region named by its title; a second start replaces
   it). The heading shows the version.
2. The player presses **Read** → the script reads the members page, then the
   troops or defense page of each member, one after another; the status line
   shows the progress.
3. Every village of every member that passes the filter becomes one CSV row:
   `Player,Coords,<unit>,...` with the world's units as columns, members in
   the order of the members page.
4. Result: the CSV in a read-only text field (select and copy) and
   **Download** (`tribe-troops-<world>-<mode>.csv`). The status line says how
   many villages from how many members, and how many members don't share
   their troops.

## Stops when

- A loaded page shows the bot check: reading stops with a message, nothing is
  shown. The bot check is open on the page: **Read** refuses until it is
  solved.
- The members page lists no members (no tribe): message.
- A page can't be read (server error): message.

## Tests

`test/phis-tribe-troops.test.ts`: parsers on `ally_members.txt`,
`ally_members_troops.txt`, `ally_members_defense.txt`, `ally_not_shared.txt`;
filter, CSV, settings check.
`e2e/phis-tribe-troops.spec.ts`: the built script on the fake tribe page:
opens the members page, reads both modes, filter, download, remembered
settings, version line, quick bar link, sitting, bot check.
