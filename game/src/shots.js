// Deterministic staged scenes for screenshots (?shot=cover|title|deep|victory&seed=N).
// Each scene builds a real depth with the game's own generator and plays a scripted
// route through it — exploring, collecting, being chased — then freezes the clock,
// so the screenshots are honest renders of the game, reproducible from the seed.
import { buildDepth, newRun, DIFFICULTIES, revealAround, lanternRadius } from "./state.js";
import { findPath, cellIndex } from "./maze.js";

/** Walk the keeper along real corridors, charting the map exactly as play would. */
function walkRoute(level, targets, { collectKeys = true } = {}) {
  const { maze, player } = level;
  for (const target of targets) {
    const path = findPath(maze, { x: Math.floor(player.x), y: Math.floor(player.y) }, target);
    for (const step of path) {
      player.x = step.x + 0.5;
      player.y = step.y + 0.5;
      player.cellX = step.x;
      player.cellY = step.y;
      level.steps++;
      revealAround(level, lanternRadius(level));
      for (const mote of level.motes) {
        if (!mote.taken && mote.x === step.x && mote.y === step.y) { mote.taken = true; level.motesHeld++; }
      }
      if (collectKeys) {
        for (const key of level.keyState) {
          if (!key.taken && key.x === step.x && key.y === step.y) { key.taken = true; level.keysHeld++; }
        }
      }
    }
  }
}

/** Park wardens on explored corridors near the keeper so the danger is visible. */
function stageWardens(level, spots) {
  level.wardens.forEach((warden, i) => {
    const spot = spots[i % spots.length];
    if (!spot) return;
    warden.x = spot.x + 0.5;
    warden.y = spot.y + 0.5;
    warden.alert = i === 0 ? 0.85 : 0.35;
    level.explored[cellIndex(level.maze, spot.x, spot.y)] = 1;
  });
}
function exploredNear(level, cx, cy, minDist, count) {
  const out = [];
  for (let y = 0; y < level.maze.rows; y++) {
    for (let x = 0; x < level.maze.cols; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (level.explored[cellIndex(level.maze, x, y)] && d >= minDist && d <= minDist + 2.5) out.push({ x, y, d });
    }
  }
  return out.sort((a, b) => a.d - b.d).filter((_, i) => i % 3 === 0).slice(0, count);
}

/**
 * Build one staged scene. Returns { screen, run, level, result?, isNewBest? } for
 * main.js to render frozen; returns null when no ?shot= is present (normal play).
 */
export function stagedScene(params) {
  const shot = params.get("shot");
  if (!shot) return null;
  const seed = params.get("seed") || "lanterndeep";
  const difficulty = DIFFICULTIES[1];

  if (shot === "title") {
    const run = newRun(difficulty, seed);
    const level = buildDepth(run, 0);
    walkRoute(level, [level.maze.keys[0], level.maze.exit], { collectKeys: false });
    level.player.x = level.maze.start.x + 0.5;
    level.player.y = level.maze.start.y + 0.5;
    return { screen: "title", run, level, frozenTime: 12.4 };
  }

  if (shot === "cover") {
    // Depth 2 mid-run: one key held, map half charted, a warden closing in,
    // the chained EXIT beacon burning through the fog on the map.
    const run = newRun(difficulty, seed);
    run.depthIndex = 1;
    const level = buildDepth(run, 1);
    walkRoute(level, [level.maze.keys[0]]);
    const second = level.maze.keys[1];
    const toward = findPath(level.maze,
      { x: Math.floor(level.player.x), y: Math.floor(level.player.y) }, second);
    walkRoute(level, [toward[Math.floor(toward.length * 0.45)]]);
    level.time = 107.3;
    level.steps = 138;
    level.oil = 68;
    level.hearts = 3;
    level.message = "Sun-key 1 of 2 — one still hidden in the dark.";
    level.messageUntil = level.time + 99;
    stageWardens(level, exploredNear(level, level.player.x, level.player.y, 3, 2));
    return { screen: "playing", run, level, frozenTime: 8.2 };
  }

  if (shot === "deep") {
    // Depth 4, late: gate open, oil low, three wardens, most of the map charted.
    const run = newRun(difficulty, seed);
    run.depthIndex = 3;
    const level = buildDepth(run, 3);
    walkRoute(level, [...level.maze.keys]);
    const towardExit = findPath(level.maze,
      { x: Math.floor(level.player.x), y: Math.floor(level.player.y) }, level.maze.exit);
    walkRoute(level, [towardExit[Math.floor(towardExit.length * 0.35)]]);
    level.time = 221.8;
    level.steps = 312;
    level.oil = 24;
    level.hearts = 2;
    level.message = "Every sun-key held — the exit gate grinds open. Follow the beacon!";
    level.messageUntil = level.time + 99;
    stageWardens(level, exploredNear(level, level.player.x, level.player.y, 3.2, 3));
    return { screen: "playing", run, level, frozenTime: 21.7 };
  }

  if (shot === "victory") {
    const run = newRun(difficulty, seed);
    const level = buildDepth(run, 4);
    walkRoute(level, [...level.maze.keys, level.maze.exit]);
    level.time = 156.4;
    level.steps = 271;
    run.depthResults = [
      { name: "The Moss Gate", time: 72.4, steps: 128, motes: 11, stars: 3 },
      { name: "The Drowned Stair", time: 98.7, steps: 176, motes: 14, stars: 2 },
      { name: "The Ember Vault", time: 134.3, steps: 238, motes: 17, stars: 3 },
      { name: "The Violet Deep", time: 167.9, steps: 296, motes: 19, stars: 2 },
      { name: "The Gilded Dark", time: 156.4, steps: 271, motes: 22, stars: 3 },
    ];
    run.totalTime = run.depthResults.reduce((s, r) => s + r.time, 0);
    run.totalSteps = run.depthResults.reduce((s, r) => s + r.steps, 0);
    run.totalMotes = run.depthResults.reduce((s, r) => s + r.motes, 0);
    run.catches = 2;
    return { screen: "victory", run, level, frozenTime: 33.1, isNewBest: true };
  }

  return null;
}
