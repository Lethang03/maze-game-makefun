// Run state and simulation for Lanterndeep: depths, themes, the lantern keeper,
// patrolling wardens, keys, motes, oil, hearts, and the timed-and-counted run record.
import { generateMaze, findPath, corridorDistances, cellIndex, hasWall, parSteps } from "./maze.js";
import { makeRng } from "./rng.js";

/** The five depths: bigger mazes, more keys, more wardens, a new stone palette each. */
export const DEPTHS = [
  { name: "The Moss Gate", cols: 17, rows: 13, keys: 2, wardens: 1,
    theme: { floorA: "#2a4034", floorB: "#22362c", wall: "#3d5c4a", wallTop: "#5d8a6c", wallEdge: "#0d1712", accent: "#8fe3b0", fog: "#060a09" } },
  { name: "The Drowned Stair", cols: 19, rows: 13, keys: 2, wardens: 2,
    theme: { floorA: "#27354f", floorB: "#202d44", wall: "#33507e", wallTop: "#4f74ad", wallEdge: "#0a1120", accent: "#7cc4ff", fog: "#05080f" } },
  { name: "The Ember Vault", cols: 21, rows: 15, keys: 3, wardens: 2,
    theme: { floorA: "#42291f", floorB: "#38221a", wall: "#6e3b2a", wallTop: "#9c5a3d", wallEdge: "#170c08", accent: "#ffb066", fog: "#0d0605" } },
  { name: "The Violet Deep", cols: 23, rows: 15, keys: 3, wardens: 3,
    theme: { floorA: "#372a52", floorB: "#2e2347", wall: "#4c3a7d", wallTop: "#7159ad", wallEdge: "#100a20", accent: "#c9a7ff", fog: "#080512" } },
  { name: "The Gilded Dark", cols: 25, rows: 17, keys: 3, wardens: 4,
    theme: { floorA: "#40371f", floorB: "#362e1a", wall: "#6d5a2e", wallTop: "#a88944", wallEdge: "#141007", accent: "#ffd873", fog: "#0b0903" } },
];

export const DIFFICULTIES = [
  { id: "story", label: "Story", note: "Slower wardens, 4 hearts", hearts: 4, wardenSpeed: 0.72, sizeBonus: 0 },
  { id: "standard", label: "Standard", note: "The intended descent", hearts: 3, wardenSpeed: 1, sizeBonus: 0 },
  { id: "brutal", label: "Brutal", note: "Bigger mazes, swift wardens", hearts: 3, wardenSpeed: 1.28, sizeBonus: 2 },
];

const BEST_KEY = "lanterndeep-best-v1";
export function loadBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch { return {}; }
}
export function saveBest(best) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* private mode: play on */ }
}

/** Fresh run record: what the HUD counts and the victory screen totals. */
export function newRun(difficulty, seedBase) {
  return {
    difficulty, seedBase,
    depthIndex: 0, totalTime: 0, totalSteps: 0, totalMotes: 0, catches: 0,
    depthResults: [], startedAt: null,
  };
}

/**
 * Build one depth: maze, pickups in far corners, wardens on patrol, fog unexplored.
 * Positions are in cell units (cell centres at x+0.5); the renderer scales to pixels.
 */
export function buildDepth(run, depthIndex) {
  const spec = DEPTHS[Math.min(depthIndex, DEPTHS.length - 1)];
  const extra = depthIndex >= DEPTHS.length ? (depthIndex - DEPTHS.length + 1) * 2 : 0;
  const cols = spec.cols + run.difficulty.sizeBonus + extra;
  const rows = spec.rows + (extra ? 2 : 0);
  const maze = generateMaze({
    cols, rows, keyCount: spec.keys,
    seed: `${run.seedBase}-depth-${depthIndex + 1}`,
  });
  const rng = makeRng(`${run.seedBase}-loot-${depthIndex + 1}`);
  const taken = new Set([cellIndex(maze, maze.start.x, maze.start.y), cellIndex(maze, maze.exit.x, maze.exit.y),
    ...maze.keys.map((k) => cellIndex(maze, k.x, k.y))]);
  const freeCells = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (!taken.has(cellIndex(maze, x, y)) && maze.distFromStart[cellIndex(maze, x, y)] > 3) freeCells.push({ x, y });
  }
  const shuffled = rng.shuffle(freeCells);
  const motes = shuffled.slice(0, 14 + depthIndex * 4).map((c) => ({ ...c, taken: false, phase: rng.range(0, 6.28) }));
  const oils = shuffled.slice(motes.length, motes.length + 2).map((c) => ({ ...c, taken: false }));
  const wardenCount = spec.wardens + (depthIndex >= DEPTHS.length ? 1 : 0);
  const farCells = [...freeCells].sort((a, b) =>
    maze.distFromStart[cellIndex(maze, b.x, b.y)] - maze.distFromStart[cellIndex(maze, a.x, a.y)]);
  const wardens = [];
  for (let i = 0; i < wardenCount; i++) {
    const home = farCells[Math.floor((i + 0.5) * farCells.length / wardenCount)] || maze.exit;
    wardens.push({
      x: home.x + 0.5, y: home.y + 0.5, home, path: [], pathAt: 0, wait: rng.range(0, 1.5),
      speed: (1.55 + depthIndex * 0.16) * run.difficulty.wardenSpeed, phase: rng.range(0, 6.28), alert: 0,
    });
  }
  const level = {
    spec, depthIndex, maze, motes, oils, wardens,
    keysHeld: 0, keysTotal: maze.keys.length,
    keyState: maze.keys.map((k) => ({ ...k, taken: false })),
    player: {
      x: maze.start.x + 0.5, y: maze.start.y + 0.5, vx: 0, vy: 0, facing: 1, walkPhase: 0,
      cellX: maze.start.x, cellY: maze.start.y, invuln: 0, stamina: 1,
    },
    hearts: run.difficulty.hearts, oil: 100,
    time: 0, steps: 0, motesHeld: 0, par: parSteps(maze),
    explored: new Uint8Array(cols * rows), exploredCount: 0,
    walkPath: [], message: "", messageUntil: 0, shake: 0, finished: false,
  };
  revealAround(level, lanternRadius(level));
  return level;
}

/** Lantern light radius in cells: bright with fresh oil, a shrinking pool as it burns. */
export function lanternRadius(level) {
  return 1.95 + (level.oil / 100) * 2.0;
}

/** Mark every cell inside the lantern's reach as explored: this is the map filling in. */
export function revealAround(level, radius) {
  const { maze, player } = level;
  const r = Math.ceil(radius);
  const cx = Math.floor(player.x);
  const cy = Math.floor(player.y);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      const d = Math.hypot(x + 0.5 - player.x, y + 0.5 - player.y);
      const i = cellIndex(maze, x, y);
      if (d <= radius && !level.explored[i]) { level.explored[i] = 1; level.exploredCount++; }
    }
  }
}
export const exploredPct = (level) =>
  Math.round((level.exploredCount / (level.maze.cols * level.maze.rows)) * 100);

/** Can a circle of radius r stand at (x, y)? Checks nearby wall segments, not just cells. */
export function circleFree(maze, x, y, r) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  for (let gy = cy - 1; gy <= cy + 1; gy++) {
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      if (gx < 0 || gy < 0 || gx >= maze.cols || gy >= maze.rows) {
        if (x < r || y < r || x > maze.cols - r || y > maze.rows - r) return false;
        continue;
      }
      if (hasWall(maze, gx, gy, "north") && segmentDistance(x, y, gx, gy, gx + 1, gy) < r) return false;
      if (hasWall(maze, gx, gy, "west") && segmentDistance(x, y, gx, gy, gx, gy + 1) < r) return false;
      if (gy === maze.rows - 1 && segmentDistance(x, y, gx, gy + 1, gx + 1, gy + 1) < r) return false;
      if (gx === maze.cols - 1 && segmentDistance(x, y, gx + 1, gy, gx + 1, gy + 1) < r) return false;
    }
  }
  return true;
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Advance the simulation one tick. Input is a desired direction plus sprint; a queued
 * click-to-walk path steers when no key is held. Returns event names for sound/screens:
 * mote, oil, key, unlock, hurt, caught-out, exit, step.
 */
export function updateLevel(level, run, input, dt) {
  const events = [];
  const { maze, player } = level;
  level.time += dt;
  level.oil = Math.max(0, level.oil - dt * 0.55);
  player.invuln = Math.max(0, player.invuln - dt);
  level.shake = Math.max(0, level.shake - dt * 2.4);

  let dirX = input.x;
  let dirY = input.y;
  if ((dirX || dirY) && level.walkPath.length) level.walkPath = [];
  if (!dirX && !dirY && level.walkPath.length) {
    const target = level.walkPath[0];
    const tx = target.x + 0.5 - player.x;
    const ty = target.y + 0.5 - player.y;
    if (Math.hypot(tx, ty) < 0.09) level.walkPath.shift();
    else { const m = Math.hypot(tx, ty); dirX = tx / m; dirY = ty / m; }
  }
  const moving = Boolean(dirX || dirY);
  const sprinting = moving && input.sprint && player.stamina > 0.02;
  player.stamina = Math.max(0, Math.min(1, player.stamina + (sprinting ? -dt * 0.34 : dt * 0.22)));
  const speed = sprinting ? 6.1 : 4.15;
  if (moving) {
    const m = Math.hypot(dirX, dirY) || 1;
    const vx = (dirX / m) * speed;
    const vy = (dirY / m) * speed;
    const r = 0.27;
    const nextX = player.x + vx * dt;
    const nextY = player.y + vy * dt;
    let bumped = false;
    if (circleFree(maze, nextX, player.y, r)) player.x = nextX; else bumped = true;
    if (circleFree(maze, player.x, nextY, r)) player.y = nextY; else bumped = true;
    if (bumped && (input.x || input.y)) events.push("bump");
    player.vx = vx; player.vy = vy;
    if (dirX) player.facing = dirX > 0 ? 1 : -1;
    player.walkPhase += dt * (sprinting ? 13 : 9.5);
    const cellX = Math.floor(player.x);
    const cellY = Math.floor(player.y);
    if (cellX !== player.cellX || cellY !== player.cellY) {
      player.cellX = cellX; player.cellY = cellY;
      level.steps++;
      events.push("step");
    }
  } else { player.vx = 0; player.vy = 0; }
  revealAround(level, lanternRadius(level));

  for (const mote of level.motes) {
    if (!mote.taken && Math.hypot(mote.x + 0.5 - player.x, mote.y + 0.5 - player.y) < 0.42) {
      mote.taken = true; level.motesHeld++; level.oil = Math.min(100, level.oil + 5);
      events.push("mote");
    }
  }
  for (const flask of level.oils) {
    if (!flask.taken && Math.hypot(flask.x + 0.5 - player.x, flask.y + 0.5 - player.y) < 0.45) {
      flask.taken = true; level.oil = Math.min(100, level.oil + 45);
      say(level, "Lantern oil +45 — the light blooms wider.", 2.2);
      events.push("oil");
    }
  }
  for (const key of level.keyState) {
    if (!key.taken && Math.hypot(key.x + 0.5 - player.x, key.y + 0.5 - player.y) < 0.48) {
      key.taken = true; level.keysHeld++;
      if (level.keysHeld >= level.keysTotal) {
        say(level, "Every sun-key held — the exit gate grinds open. Follow the beacon!", 3.4);
        events.push("unlock");
      } else {
        say(level, `Sun-key ${level.keysHeld} of ${level.keysTotal}. ${level.keysTotal - level.keysHeld} still hidden in the dark.`, 3);
        events.push("key");
      }
    }
  }

  updateWardens(level, dt, events);

  const atExit = Math.hypot(maze.exit.x + 0.5 - player.x, maze.exit.y + 0.5 - player.y) < 0.46;
  if (atExit && level.keysHeld >= level.keysTotal && !level.finished) {
    level.finished = true;
    events.push("exit");
  } else if (atExit && level.keysHeld < level.keysTotal && level.time - (level.lockedWarnAt || -9) > 2.5) {
    level.lockedWarnAt = level.time;
    say(level, `The exit gate is chained: ${level.keysTotal - level.keysHeld} sun-key(s) still missing.`, 2.6);
    events.push("bump");
  }
  return events;
}

/** Wardens patrol corridor to corridor; smell the lantern nearby and give chase. */
function updateWardens(level, dt, events) {
  const { maze, player } = level;
  for (const warden of level.wardens) {
    const distToPlayer = Math.hypot(warden.x - player.x, warden.y - player.y);
    const chasing = distToPlayer < 3.4;
    warden.alert = Math.max(0, Math.min(1, warden.alert + (chasing ? dt * 2.2 : -dt)));
    if (chasing && distToPlayer > 2.6 && level.time - (warden.warnedAt || -9) > 4) {
      warden.warnedAt = level.time;
      events.push("wardenNear");
    }
    if (warden.wait > 0 && !chasing) { warden.wait -= dt; continue; }
    if (!warden.path.length || (chasing && level.time - (warden.repathAt || 0) > 0.7)) {
      warden.repathAt = level.time;
      const from = { x: Math.floor(warden.x), y: Math.floor(warden.y) };
      let to;
      if (chasing) to = { x: Math.floor(player.x), y: Math.floor(player.y) };
      else {
        const dist = corridorDistances(maze, from);
        const reachable = [];
        for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
          const d = dist[cellIndex(maze, x, y)];
          if (d >= 5 && d <= 11) reachable.push({ x, y });
        }
        to = reachable.length ? reachable[Math.floor(Math.random() * reachable.length)] : warden.home;
      }
      warden.path = findPath(maze, from, to).slice(1);
      if (!warden.path.length) warden.wait = 0.8;
    }
    const target = warden.path[0];
    if (!target) continue;
    const tx = target.x + 0.5 - warden.x;
    const ty = target.y + 0.5 - warden.y;
    const d = Math.hypot(tx, ty);
    const speed = warden.speed * (chasing ? 1.22 : 0.82);
    if (d < 0.08) warden.path.shift();
    else { warden.x += (tx / d) * speed * dt; warden.y += (ty / d) * speed * dt; }
    warden.phase += dt * 6;

    if (distToPlayer < 0.46 && player.invuln <= 0) {
      level.hearts--;
      level.shake = 1;
      player.invuln = 2.2;
      level.time += 10;
      events.push("hurt");
      if (level.hearts <= 0) {
        events.push("caught-out");
      } else {
        say(level, `Caught by a warden! Back to the stair, +10s. ${level.hearts} heart(s) left.`, 3.2);
        player.x = maze.start.x + 0.5;
        player.y = maze.start.y + 0.5;
        player.cellX = maze.start.x;
        player.cellY = maze.start.y;
        level.walkPath = [];
        revealAround(level, lanternRadius(level));
      }
    }
  }
}

/** Queue a click-to-walk route to a maze cell (mouse control, BFS along corridors). */
export function walkTo(level, cellX, cellY) {
  const { maze, player } = level;
  if (cellX < 0 || cellY < 0 || cellX >= maze.cols || cellY >= maze.rows) return false;
  const path = findPath(maze, { x: Math.floor(player.x), y: Math.floor(player.y) }, { x: cellX, y: cellY });
  if (path.length < 2) return false;
  level.walkPath = path.slice(1);
  level.walkTarget = { x: cellX, y: cellY };
  return true;
}

export function say(level, text, seconds = 2.6) {
  level.message = text;
  level.messageUntil = level.time + seconds;
}

/** Objective line for the HUD/sidebar: what to find next, in plain words. */
export function objective(level) {
  if (level.keysHeld < level.keysTotal) {
    return `Find ${level.keysTotal - level.keysHeld} more sun-key${level.keysTotal - level.keysHeld > 1 ? "s" : ""} hidden in dead ends`;
  }
  return "Gate open — reach the glowing EXIT portal";
}

/** Nearest current goal cell (unheld key, else the exit) for the compass arrow. */
export function currentGoal(level) {
  const unheld = level.keyState.filter((k) => !k.taken);
  if (!unheld.length) return { ...level.maze.exit, kind: "exit" };
  const { player } = level;
  unheld.sort((a, b) =>
    Math.hypot(a.x + 0.5 - player.x, a.y + 0.5 - player.y) -
    Math.hypot(b.x + 0.5 - player.x, b.y + 0.5 - player.y));
  return { ...unheld[0], kind: "key" };
}

/** Star rating for a finished depth: time against par, hearts and exploration. */
export function depthStars(level) {
  const parTime = level.par / 3.4;
  let stars = 1;
  if (level.time <= parTime * 1.7) stars = 2;
  if (level.time <= parTime * 1.15 && level.hearts >= 2) stars = 3;
  return stars;
}

export function formatTime(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${String(m).padStart(2, "0")}:${rest.toFixed(1).padStart(4, "0")}`;
}
