[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/bohemian343/space-exploration-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/bohemian343/space-exploration-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

# Far Chart — a survey of the Hush Sector

A complete, single-player **space exploration game** for the desktop browser.
You captain the survey ship **Second Lantern**, charting a procedurally grown
sector of 46+ star systems to recover the five **Echo Vaults** of the vanished
Meridian Choir — and bring them home.

![cover](screenshots/1-start.jpg)

## The voyage

- **A seeded sector.** Every seed grows a different sector: stars of five
  classes, nebulae ("the Hush"), planets of nine kinds, three deep starports,
  and five vaults hidden on landable worlds in systems of depth ≳ 0.5. Fog of
  war hides everything beyond sensor range; a relay chain guarantees the
  whole sector is reachable in jump-range hops.
- **Routes are decisions.** Jumps burn fuel by distance, so you hop star to
  star rather than crossing the map. Deep systems pay more data and samples —
  and their surfaces, weather and encounters bite harder.
- **Scan, then survey.** Scanning a system resolves its worlds and flags
  anomalies. Surveying pays data and samples, sometimes finds a supply cache,
  an ancient battlefield, a signal that answers back — or the vault itself.
- **Fuel is a plan.** Buy it at starports with data, scoop it from gas giants
  (deep vault systems keep a giant for the trip home), or feed hull plating to
  the converters in an emergency burn.
- **Refits.** Ports fit an Ionspike Engine, Deepwell Tanks, a Long Choir
  Scanner, Aegis Plating and a Survey Rig — each changes how you route.
- **Twelve encounters** with real choices: the Derelict, the Pedlar of Lamps,
  the Long Swimmer, the Mirror Monolith, the Gravity Ghost… Some will pin a
  vault's bearing on your chart, which changes where you go next.
- **Win** by bringing all five vaults home to Home Beacon; **lose** by losing
  the hull, or drifting out of fuel with nothing to scoop and nothing to burn.
  The score rewards data earned, samples, vaults, charted systems — and
  bringing the ship home quickly and intact.

## Controls

Mouse: click a system to plot it, double-click to jump, drag to pan, wheel to
zoom. Keys: **J** jump · **S** scan · **H** help · **M** sound. The Captain's
Log at the bottom records everything the voyage finds.

## Run it

No build step, no network: the game is the static files under `game/`.

```sh
node serve.ts            # then open http://localhost:8080
```

Any static file server pointed at `game/` works just as well. A fixed sector
can be shared or photographed with a query string: `?seed=7`, and the maker's
screenshot scenes with `?shot=start|play|planet|end&seed=7` (see `shots.json`).

## Tests

```sh
node test-logic.mjs
```

120 checks: sector determinism and reachability across seeds, vault
placement, the jump/scan/survey economy, ports and refits, event resolution,
play determinism — and an autopilot captain that plays whole voyages through
the public rules and wins on three seeds.

## Layout

| File | Job |
| --- | --- |
| `game/index.html`, `game/style.css` | The page and the chart-table look |
| `game/src/config.js` | Every tuning number in one place |
| `game/src/random.js` | The seeded RNG everything grows from |
| `game/src/names.js` | Procedural system names, planet flavour, star classes |
| `game/src/world.js` | Sector generation: systems, planets, nebulae, ports, vaults |
| `game/src/events.js` | The twelve-encounter deck and its choices |
| `game/src/game.js` | The rules: jumps, scans, surveys, ports, endings, score |
| `game/src/render.js` | The canvas star map and the planet portraits |
| `game/src/audio.js` | A pocket WebAudio synthesiser (no audio files) |
| `game/src/main.js` | The browser layer: HUD, panel, log, overlays, input, screenshots staging |
| `main.ts` | The hand-in program: copies `game/` + `screenshots/` out and writes the dossier |
| `serve.ts` | A pocket static server for local play |
| `test-logic.mjs` | The headless test suite above |

## Handing it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

writes `out/game`, `out/screenshots` and `out/dossier.json` (built by the
kit's `vendor/makefun-game.ts`, kept byte-for-byte unchanged so the gate
rebuilds the identical dossier).

MIT licensed (see `LICENSE`).
