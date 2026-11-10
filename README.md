# Gravity Pinball

Gravity Pinball is a browser preview of the planned Three.js and Rapier table. It
has a playable three-ball loop, independently held left/right flippers, a
hold-and-release plunger, three target lights, a bonus sequence, limited nudges,
stuck-ball recovery, score display and a local high score.

Start pauses the table at launch. Hold **Launch** to charge the plunger, then
release it. Use the large left and right flipper controls, or Left/Right Shift on
a keyboard. Space operates the plunger, N nudges and P or Escape pauses. Losing
window focus, changing workspaces, minimizing, rolling up or leaving the browser
pauses the game and clears held input.

**Open from My files** and **Save to My files** exchange validated
`.game.json` checkpoints. A checkpoint includes the Rapier world snapshot and
logical score, balls, target lights, cooldowns, bonus count and nudge budget.
Loading starts paused. File conflicts and changed saved files leave the live
table intact.

The score marquee is a labeled procedural fallback. Final
`pinball-marquee.riv` artwork, immersive XR entry, physical-phone testing,
audible speaker testing and the full three-table acceptance run remain open.

## Test

```sh
npm ci --prefix apps/games/02-three-physics-xr/gravity-pinball --ignore-scripts
npm run typecheck --prefix apps/games/02-three-physics-xr/gravity-pinball
npm test --prefix apps/games/02-three-physics-xr/gravity-pinball
node tests/gravity-pinball-browser.test.mjs
CODI_PHONE=1 node tests/gravity-pinball-browser.test.mjs
node tests/gravity-pinball-account.test.mjs
```

The browser tests require a separately built app bundle and a disposable
Puppeteer session. The account test must target an isolated loopback server.

The browser-local high score is scoped to the signed-in account. Older shared
scores are not imported. Keyboard shortcuts act only in the focused game
window and do not consume text-field input. A local registered-account test
covers those rules, server sync, and reopening at a phone-sized viewport;
physical touch was not tested.

## Design requirements

The original [design brief, controls, save rules, artwork and acceptance plans](design/README.md) are retained as reference. They describe targets; the implementation and qualification status above takes precedence.
