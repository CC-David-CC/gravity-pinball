# Gravity Pinball

Gravity Pinball is a browser preview of the planned Three.js and Rapier table. It
has a playable three-ball loop, independently held left/right flippers, a
hold-and-release plunger, three target lights, a bonus sequence, limited nudges,
stuck-ball recovery, score display and a local high score.

Press **Start / Resume** to begin. Press and hold the launch button to charge the plunger, then
release it. Use the large left and right flipper controls, or Left/Right Shift on
a keyboard. Space operates the plunger, N nudges and P or Escape pauses. Losing
window focus, changing workspaces, minimizing, rolling up or leaving the browser
pauses the game and clears held input.

**Open from My files** and **Save to My files** exchange validated
`.game.json` checkpoints. A checkpoint includes the Rapier world snapshot and
logical score, balls, target lights, cooldowns, bonus count and nudge budget.
Loading starts paused. File conflicts and changed saved files leave the live
table intact.

The score uses a text display. Final
`pinball-marquee.riv` artwork, immersive XR entry, physical-phone testing,
audible speaker testing and the full three-table acceptance run remain open.

## Guest checkpoints

In the matching WebOS desktop preview, double-click a saved `.game.json` file in Files to open it paused. Files checks the selected revision before launch. If the checkpoint changed, refresh Files and open it again.

Use the toolbar. Choose **Save to guest Files**, then
**Open from guest Files** to restore a paused game. Guest saves last only
in this tab. Download the checkpoint from Files before leaving. Signed-in
players use **My files**.

## Chromium preview checks on 15 December 2026

We played on the WebOS guest desktop with a locally built package at
1366 × 810. We launched the ball, used the flippers, canceled a restart and then confirmed one.
We downloaded the checkpoint, tiled and maximized the window, closed the
game and reopened the checkpoint from inside the game.

| WebGL 2 renderer | Guest workflow | Time through reopening |
| --- | --- | --- |
| NVIDIA RTX PRO 6000 | Passed | 6.357 s |
| Explicitly enabled SwiftShader | Passed | 6.821 s |

These timings include automated controls and screenshots. Default software
fallback, other graphics adapters and signed-in browser recovery still
need separate verification. An active WebGL 2 context is required.

## Run the repository checks

From this repository with Node 24, run the following commands.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

Open `tests/resize.html` in a desktop browser with a 1366-pixel viewport.
The board should return to its original dimensions after each resize.

## Design requirements

The original [design brief, controls, save rules, artwork and acceptance plans](design/README.md) are retained as reference. They describe targets; the implementation and qualification status above takes precedence.
