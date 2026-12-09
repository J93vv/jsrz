# Script Library rules

The rules of the game's in-game Script Library, as shown in the game
(copied 2026-12-09, unchanged). They decide what the scripts may and may not
do; the check of each script against them is in
[script-library-check.md](script-library-check.md).

## Not Allowed

### Automation & Server Interaction

- Features that automatically execute requests to the server or react to events on a player's account without direct player action
- Features that send an attack, support, or troops on the player's behalf, or reduce the number of clicks required to do so
- Features that focus or auto-click the Attack, Support, or Send button on the rally point or attack confirmation page
- Features that collect world data more than once per hour
- Features that send too many server requests
- Features that send requests to third-party pages or external servers

### Unfair Advantage

- Features that simulate or replicate Premium Account functions
- Features that interact with the Premium Exchange
- Features that bypass, tamper with, or use an alarm for the bot check

### Technical Restrictions

- Features that use cookies
- Scripts may only perform one action per click, except for renaming commands, villages, or report titles

## Submission Requirements

To be accepted into the Script Library, a submitted script must also meet the following:

- A clear, meaningful description is mandatory; vague or empty descriptions will not be accepted
- Scripts must be hosted within the official Script Library environment; externally hosted scripts will not be approved
- Scripts must include a configuration interface (e.g. an in-game menu) if they require player-specific settings such as coordinates or values; editing raw code is not supported
- Scripts must comply with the rules of all markets where they are intended to be available; market-specific restrictions may apply
- Authors must agree to the submission disclaimer regarding rights and responsibilities upon submitting:

  > By uploading a user-generated mod for use with Tribal Wars, the creator grants InnoGames a perpetual, irrevocable, worldwide, royalty-free, non-exclusive license to use, reproduce, distribute, publicly display, modify, and create derivative works of the mod. This license permits InnoGames to incorporate the mod into any aspect of the game and its related services, including promotional and commercial endeavors, without any requirement for compensation or attribution to the uploader. The uploader represents and warrants that they have the legal right to grant this license and that the mod does not infringe upon any third-party rights. German law applies.

## Good to Know

- Script availability may vary by market due to legacy rules and local arrangements
- Some scripts may require a Premium Account for specific in-game features to function; this must be clearly indicated by the author
- All submitted scripts go through a security review and approval process before becoming publicly available
- Approved scripts will be versioned, and authors can submit updates, which will also go through review
- Already have a script in the library? If it was added before the in-game submission feature launched, create a support ticket on the market where your script was submitted to link your beta player ID to it so you can continue managing it in the future.
- Exceptions may be granted on a case-by-case basis by the Tribal Wars team.
