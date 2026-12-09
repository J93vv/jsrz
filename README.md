# Tribal Wars quick bar scripts

Three scripts for the quick bar of *Tribal Wars* (*Die Stämme*). Each does
one thing for **all** your villages (or your tribe's) at once and leaves every
action to you: they read game pages and plan, and each request that changes
the game is sent by one click of yours. Tribe Troops only reads.

| Script | Page | What it does |
|---|---|---|
| [Mass Farm](docs/mass-farm.md) | farm assistant | one list of farms for all villages; each target once, from the nearest village with the troops for template A or B; **Send** per farm |
| [Mass Scavenge](docs/mass-scavenge.md) | mass scavenging | squads for all villages, split so all options return together or for the most resources per hour; per unit "Keep home" and "Send at most", options 1–4, max. runtime; **Send** per group of up to 200 squads |
| [Tribe Troops](docs/tribe-troops.md) | tribe | troops or defense of every tribe member, village by village, as CSV to copy or **Download**; filter "at least N" per unit |

Mass Farm and Mass Scavenge need a premium account (farm assistant, combined
overview, mass scavenging page). Tribe Troops shows the members that share
their troops with the tribe, as far as your tribe rights let you see them.

## What the scripts do and don't do

- **One request per click.** Sending uses the game's own request, exactly like
  the farm assistant's A/B button or the mass scavenging page. No loops, no
  timers, nothing is sent without a click.
- **Reading pages:** after you press *Load* / *Calculate* / *Read*, the script
  reads the pages it needs (overview and farm assistant, the mass scavenging
  pages, or the tribe's member pages) one at a time, at least 300 ms apart.
- **Bot check:** when the game shows its bot check, the scripts stop and do not
  send until you have solved it. They never touch the bot check.
- **Self-contained:** each script is one readable file with no external code,
  no tracking and no requests to any server but the game's own.
- **Stored data:** only the last settings, in the page's `localStorage` under
  `<script>::<player id>@<world>` (e.g. `mass-farm::<player id>@<world>`).

Check your server's rules before using any script: scripts must be approved
by the game's support team, and the game is moving to an in-game Script
Library. Its rules and how each script meets them:
[docs/script-library-rules.md](docs/script-library-rules.md),
[docs/script-library-check.md](docs/script-library-check.md).

## Use

1. In the game's quick bar settings, add an entry with one of these URLs:
   - newest version, the link never changes:
     `javascript:$.getScript('https://cdn.jsdelivr.net/gh/J93vv/jsrz@main/dist/mass-farm.js');`
   - one fixed version (each release has a tag such as `mass-farm-v3.0.0`):
     `javascript:$.getScript('https://cdn.jsdelivr.net/gh/J93vv/jsrz@mass-farm-v3.0.0/dist/mass-farm.js');`

   - no URL at all: paste the whole content of
     `dist/mass-farm.quickbar.txt` (one long `javascript:` line with the
     whole script, minified) as the entry's URL. It only runs the version you
     pasted; paste the new file for a new version.

   Use `mass-scavenge` or `tribe-troops` instead of
   `mass-farm` for the other scripts.
2. Click the entry. Not on the right page → the script opens it; click the
   entry again there.

**Mass Farm:** set *Max. distance* (0 = no limit) and *Farm yellow reports*,
press **Load**, then **Send** per row. A sent row disappears; if the game
refuses (e.g. not enough units), the row stays with the game's message. Red
reports and targets already under attack are never listed; filters set in the
farm assistant also hide targets.

**Mass Scavenge:** tick the units and fill in *Keep home* and/or *Send at most*
(per village; units already out scavenging count towards *Send at most*, so
running it twice never sends more), tick the options and optionally a
*Max. runtime* in hours, choose the *Split*, press **Calculate**, check the
total, then **Send** per group. *Return together*: all options of a village
come back at the same time. *Most resources/h*: the split that brings the most
resources per hour if you send each option again when it is back; the options
return at different times, and with many troops and no *Max. runtime* the
higher options run very long. Choose a village group in the game first if only some villages
should go.

**Tribe Troops:** choose *Troops* (the members' own troops) or *Defense* (the
troops standing in their villages), optionally *At least* per unit, press
**Read**, then copy the CSV or press **Download**. Members who don't share
their troops are counted in the status line and left out.

## Build and test

Needs Node.js 24 or newer.

```sh
npm install
npm run build      # dist/<script>.js (readable) and dist/<script>.quickbar.txt (quick bar link)
npm run check      # typecheck, unit tests, build, browser tests
```

The source is TypeScript in `src/` (`shared/`: game context, page loading,
panel; one folder per script with `parse.ts` for the page parsers, `plan.ts`
for the pure planner and `main.ts` for the panel). Unit tests in `test/` run on
hand-written example pages; the browser tests in `e2e/` run the built files
against a fake game server and fail if any request leaves it.

## License

[MIT](LICENSE)
