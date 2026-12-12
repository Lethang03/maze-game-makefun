# Lanterndeep — a timed maze descent

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Lethang03/maze-game-makefun/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Lethang03/maze-game-makefun/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

An original maze game for the [make.fun "Make the best maze game" bounty](https://make.fun/bounty/best-maze-game-20261212-1200).
Carry your lantern down through five sunken stone mazes. Gather each depth's
sun-keys from its dead ends, slip past the patrolling wardens, and step into the
glowing EXIT portal. The map charts itself as you explore, your lantern oil
burns down and shrinks your light, and every run is timed and step-counted
against par.

![Lanterndeep mid-run: fog-of-war maze, chained EXIT beacon, explored map filling in, timer and step counter](screenshots/1-cover.jpg)

## Play

Static files, no build step, no network requests, fully offline:

```sh
node serve.ts            # then open http://localhost:8080
```

or serve `game/` with any static HTTP server and open `game/index.html` in a
desktop browser.

- **Move** — WASD / arrow keys, or click any corridor to walk the shortest route there
- **Sprint** — hold Shift (stamina drains and refills)
- **Goal** — collect every sun-key, then reach the EXIT portal; its beacon is always marked on the map
- **Wardens** — ash-grey sentries patrol and chase your light; a catch costs a heart, +10s, and sends you back to the stair
- **Lantern oil** — burns down and shrinks your light; ember motes (+5) and oil flasks (+45) feed it
- **Pause / restart / mute** — P or Esc · R · M
- Three difficulties (Story / Standard / Brutal), five depths with escalating
  maze size, key count, warden count and a new stone palette each; best descent
  is saved on your device. Add `?seed=anything` for a reproducible set of mazes.

All art and sound are generated in code (canvas paths/gradients, WebAudio
synthesis) — the game ships no image, font or audio files and loads nothing
from the network.

## Layout

- `game/index.html` + `game/style.css` — page shell (1280×720 canvas, letterboxed)
- `game/src/maze.js` — seeded braided-maze generation, BFS routes, key placement, par
- `game/src/state.js` — depths/themes, run state, movement, wardens, fog, scoring
- `game/src/render.js` — maze, lantern light, explored minimap, HUD
- `game/src/screens.js` — title, help, pause, depth-clear, game-over, victory
- `game/src/input.js` — keyboard + mouse (click-to-walk)
- `game/src/audio.js` — procedural WebAudio sound effects and ambience
- `game/src/shots.js` — deterministic staged scenes for the screenshots (`?shot=cover|title|deep|victory`)
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the output and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, copied unchanged
- `screenshots/` — four real renders of the game

## Hand in / verify locally

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed — see [LICENSE](LICENSE).
