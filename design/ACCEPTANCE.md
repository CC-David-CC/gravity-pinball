> Original design reference from 2026-10-30. This describes intended behavior, not current implementation or qualification. The current app README is authoritative for status. Pseudocode and template JSON here are documentation, not build entries.

# Acceptance — Gravity Pinball

**All runtime cases are NOT RUN.** This file is a plan; document checks are not gameplay evidence.

Apply all C01–C24 in [common acceptance](../../../../../docs/games/design-reference/ACCEPTANCE-COMMON.md). Also apply X01–X16 on the actual Galaxy XR.

## Game-specific cases

| ID | Experiment / invariant | Status |
|---|---|---|
| gravity-pinball-G01 | One sustained contact does not generate unlimited score. | not_run |
| gravity-pinball-G02 | Flipper held during pause is neutralized on resume. | not_run |
| gravity-pinball-G03 | No fast-ball tunneling within tested speed cap. | not_run |
| gravity-pinball-G04 | Stuck recovery grants no score. | not_run |
| gravity-pinball-G05 | Two touch pointers operate independent flippers. | not_run |
| gravity-pinball-G06 | XR entry does not step physics twice. | not_run |

## Release evidence

Record rules/content and dependency versions, actual asset names/hashes, desktop browser, real phone and (where required) Galaxy XR build, commands/logs, complete-playthrough result, save restoration result, multiwindow/late-disposal behavior, frame timing and unresolved defects. Exercise actual Rive properties and texture input rather than substituting an HTML mock.

A pure rules unit test, a visual smoke test and a hardware XR test are different evidence. Preserve that distinction. All promised features must be demonstrated or explicitly left incomplete; do not relabel a generic engine scene as the finished game.
