# Script Library check

Each script checked against the [Script Library rules](script-library-rules.md)
(2026-12-09: Mass Farm 3.0.0, Mass Scavenge 3.0.0, Tribe Troops 2.0.0).
OK = meets the rule; **Risk** = the support team may see it differently.

## Not allowed

| Rule | Mass Farm | Mass Scavenge | Tribe Troops |
|---|---|---|---|
| Requests without direct player action | OK: pages are read only after *Load*, nothing runs on its own | OK: pages are read only after *Calculate* | OK: pages are read only after *Read* |
| Sends troops for the player, or fewer clicks to do so | **Risk:** one click per farm, like the farm assistant's A/B button, but farms of all villages are in one list, so no village switching | **Risk:** one click sends one group of up to 200 squads (whole villages) with the mass scavenging page's own request, which also takes many squads at once | OK: sends nothing |
| Focus or auto-click Attack/Support/Send | OK: never focuses or clicks a game button | OK | OK |
| World data more than once per hour | OK: no world data (`/map/*.txt`, `interface.php`); reads the player's own pages | OK: same | OK: reads the tribe's member pages, no world data |
| Too many requests | OK: one page at a time, at least 300 ms apart, stops on errors and the bot check; up to 1 + 100 pages per *Load* | OK: same; one page per 100 villages or so | OK: same; 1 + one page per member |
| Third-party pages or servers | OK: game server only, same origin enforced (`shared/http.ts`) | OK | OK |
| Replicates Premium Account functions | OK: needs a premium account (farm assistant, combined overview) and only uses them | OK: needs the premium mass scavenging page; always sends `use_premium: false` | OK: uses tribe pages only |
| Premium Exchange | OK: not touched | OK | OK |
| Bot check: bypass, tamper, alarm | OK: only stops and blocks sending while it is shown, with a line of text; no sound, no notification, never touches it | OK | OK |
| Cookies | OK: no `document.cookie`; settings in `localStorage` (requests carry the session cookie like every game page) | OK | OK |
| One action per click | OK: one farm per click | **Risk:** one request per click, but it starts up to 200 squads | OK: no actions; *Download* saves the CSV locally |

## Submission requirements

| Requirement | Status |
|---|---|
| Clear description | Short descriptions are ready; they must name the premium account for Mass Farm and Mass Scavenge |
| Hosted in the Script Library | Submit the code of `dist/<script>.js`; the jsDelivr links are only for use outside the Library |
| Configuration interface | OK: every setting is in the script's panel, remembered per player and world |
| Rules of all markets | Page parsers use ids, classes and JSON, not page text; English interface; market rules not checked one by one |
| Disclaimer (license to InnoGames) | The code is our own (MIT); the uploader must be able to grant it |
| Premium Account indicated | Mass Farm, Mass Scavenge: needs Premium Account (say so in the description) |

## Open points

- **Mass Scavenge, up to 200 squads per click**: the biggest risk. The game's
  own mass scavenging page sends many squads in one request, so the script
  does not do more per click than the game does; if support wants it
  stricter, a group can be made smaller (e.g. one village per click).
- **Mass Farm, all villages in one list**: one click per farm stays, but the
  village switching of the farm assistant is gone. Mention it in the
  description; the reviewers decide.
