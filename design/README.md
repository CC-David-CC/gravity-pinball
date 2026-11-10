> Original design reference from 2026-10-30. This describes intended behavior, not current implementation or qualification. The current app README is authoritative for status. Pseudocode and template JSON here are documentation, not build entries.

# Gravity Pinball

**Single-player physical pinball · Three.js + Rapier · single-player · phone required · immersive XR required**

> Planned design, not implemented or browser-tested. `index.pseudo.mjs` is an explanatory entry point, not a playable game.

## Experience

A small physical pinball table with crisp flippers, three balls and a readable sequence of light-up targets.

## What this demonstrates

- Motorized joints and fast-ball CCD
- Contact event filtering
- Instrument panels and real-time performance

## Rules and complete loop

- Two bounded flipper motors, plunger and three balls. Scoring uses contact entry/cooldown rules, not every solver callback.
- Complete a three-target sequence to open a bonus lane. No multiball in the first polished release.
- Reset-ball recovery is explicit after a stuck-ball timeout and does not award points.

## Bounded polished release

One original polished table, three target sequences and local high score.

- Strong flipper feel with synchronized audio
- Strobe-free bonus mode available
- Score marquee remains legible on phone and in XR

No multiplayer, accounts, server simulation or generic editor is required. Start, rules/help, play/activity, pause, outcome/goal feedback and retry must all be complete. Settings include volume/mute, reduced motion, contrast and game-specific options where meaningful. State changes occur in the game model; animations illustrate them.

## Rive inside this app

Animated score marquee and lane indicators rendered on the table. The requested asset is `pinball-marquee.riv`; it is **not included**. See [RIVE.md](RIVE.md) for the authoring/integration contract. A placeholder or unrelated animated logo does not satisfy this requirement.

## Save behavior

Same-build physics snapshot plus all logical timers and counters. See [SAVE.md](SAVE.md). Loading starts paused; resume is explicit. Entering/exiting XR preserves the live current state even when exported saves are checkpoints.

## Build sequence

Implement the rule loop in [gameplay.pseudo.txt](gameplay.pseudo.txt); bind the exact app lifecycle from [index.pseudo.mjs](index.pseudo.mjs); complete [CONTROLS.md](CONTROLS.md); author/integrate [RIVE.md](RIVE.md); then satisfy [ACCEPTANCE.md](ACCEPTANCE.md). The full XR flow and game-specific presentation are in [XR.md](XR.md).

Target wave: **3**. Integrator first reads [AGENTS.md](../../../../../docs/games/design-reference/ORIGINAL-INSTRUCTIONS.md); do not guess host APIs from symbolic helper names.

Use original/licensed artwork and audio. Keep the scope small enough to polish; expand content only after the release gates pass.
