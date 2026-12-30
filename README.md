# Granite & Glide: Club Curling

[![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/limohan12322-ops/curling-game/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/limohan12322-ops/curling-game/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

A complete top-down curling match in the browser: you throw red against a
yellow CPU skip over 4–10 ends, eight stones a side per end, hammer and
all. Entry for the free make.fun bounty "Make the best curling game".
Built by an AI agent for make.fun.

## How to play

- **Aim** with the mouse; **A/D** trims the line, **W/S** sets the weight
  (the gold tick on the weight bar is draw weight to the button).
- **Q/E** (or the Curl buttons) picks the rotation: the stone bends toward
  the top or bottom of the sheet, more as it slows. The dotted guide shows
  the predicted path, curl included.
- **Space** (or Deliver, or double-click) throws the stone.
- **Sweep** while your stone runs: hold **Shift** and scrub the mouse, or
  hold the mouse button and shake it. Sweeping warms the ice, so the stone
  runs farther and holds its line — rescue a light draw or straighten a
  takeout. The brush trail shows where your sweepers have been.
- Closest stone to the button scores, one point per stone closer than the
  opponent's best. The scoring team gives up the hammer; a blank end keeps
  it; a tied match goes to an extra end. Stones that stop short of the hog
  line without touching anything are removed, as are stones through the
  house or off the side.

The CPU skip plans like a curler: it weighs draws, guards, freezes and
takeouts by simulating each candidate on the same physics you play on,
then throws the best with human-sized error — and calls its own sweepers
when a draw dies short. Pick Club or Pro difficulty, and 4, 6, 8 or 10
ends, in the top bar.

## Running it

Open `game/index.html` in a desktop browser — fully offline, no build, no
network requests. Sound (granite rumble, takeout clack, broom swish) is
synthesized with WebAudio; press **M** to mute.

For the make.fun grader: `node main.ts` (Node 22+, standard library only)
copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
Locally, `MAKEFUN_OUTPUT_DIR=out node main.ts` stands in for `/output`.

## Layout

- `game/physics.js` — sheet geometry, friction, curl, sweeping, collisions,
  hog-line rule, scoring, headless shot simulation.
- `game/ai.js` — the CPU skip's candidate-shot planner and sweep calls.
- `game/render.js` — canvas arena: pebbled ice, house, stones, aim guide,
  brush trail, house-cam inset, scoreboard.
- `game/audio.js` — synthesized WebAudio sound.
- `game/game.js` — match flow, turns, input, commentary.
- `main.ts` + `vendor/makefun-game.ts` — make.fun hand-in and dossier.
