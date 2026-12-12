// Maze generation and route-finding for Lanterndeep.
// A maze is a cols x rows grid of cells; each cell owns its north and west wall flags
// (east/south walls are the neighbour's west/north), which keeps every wall stored once.
import { makeRng } from "./rng.js";

export const DIRS = [
  { name: "north", dx: 0, dy: -1 },
  { name: "east", dx: 1, dy: 0 },
  { name: "south", dx: 0, dy: 1 },
  { name: "west", dx: -1, dy: 0 },
];

export const cellIndex = (maze, x, y) => y * maze.cols + x;
export const inBounds = (maze, x, y) => x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;

/** Is there a wall on one side of a cell? The outer rim is always walled. */
export function hasWall(maze, x, y, dirName) {
  if (!inBounds(maze, x, y)) return true;
  const cell = maze.cells[cellIndex(maze, x, y)];
  if (dirName === "north") return cell.north;
  if (dirName === "west") return cell.west;
  if (dirName === "east") return x === maze.cols - 1 || maze.cells[cellIndex(maze, x + 1, y)].west;
  return y === maze.rows - 1 || maze.cells[cellIndex(maze, x, y + 1)].north; // south
}

/** Open neighbours of a cell: the corridors a walker (or a warden) may actually take. */
export function openNeighbours(maze, x, y) {
  const out = [];
  for (const dir of DIRS) {
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inBounds(maze, nx, ny) && !hasWall(maze, x, y, dir.name)) out.push({ x: nx, y: ny, dir: dir.name });
  }
  return out;
}

/**
 * Generate one braided maze: a recursive-backtracker perfect maze, then a share of
 * dead-end walls knocked through so wrong turns loop back instead of always trapping
 * you. The exit is the cell farthest (by corridor distance) from the start corner,
 * and the sun-keys hide in far dead ends, spread apart so no single corridor wins.
 */
export function generateMaze({ cols, rows, seed, keyCount, braid = 0.32 }) {
  const rng = makeRng(seed);
  const cells = Array.from({ length: cols * rows }, () => ({ north: true, west: true, visited: false }));
  const maze = { cols, rows, cells, seed };
  const stack = [{ x: 0, y: rows - 1 }];
  cells[cellIndex(maze, 0, rows - 1)].visited = true;
  while (stack.length) {
    const here = stack[stack.length - 1];
    const options = DIRS
      .map((dir) => ({ dir, x: here.x + dir.dx, y: here.y + dir.dy }))
      .filter((o) => inBounds(maze, o.x, o.y) && !cells[cellIndex(maze, o.x, o.y)].visited);
    if (!options.length) { stack.pop(); continue; }
    const step = rng.pick(options);
    knockWall(maze, here.x, here.y, step.dir.name);
    cells[cellIndex(maze, step.x, step.y)].visited = true;
    stack.push({ x: step.x, y: step.y });
  }
  braidDeadEnds(maze, rng, braid);

  const start = { x: 0, y: rows - 1 };
  const dist = corridorDistances(maze, start);
  let exit = start;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (dist[cellIndex(maze, x, y)] > dist[cellIndex(maze, exit.x, exit.y)]) exit = { x, y };
    }
  }
  const keys = placeKeys(maze, dist, start, exit, keyCount, rng);
  return { ...maze, start, exit, keys, distFromStart: dist };
}

function knockWall(maze, x, y, dirName) {
  if (dirName === "north") maze.cells[cellIndex(maze, x, y)].north = false;
  else if (dirName === "west") maze.cells[cellIndex(maze, x, y)].west = false;
  else if (dirName === "east" && x + 1 < maze.cols) maze.cells[cellIndex(maze, x + 1, y)].west = false;
  else if (dirName === "south" && y + 1 < maze.rows) maze.cells[cellIndex(maze, x, y + 1)].north = false;
}

/** Knock through a wall at a share of dead ends, making loops worth learning. */
function braidDeadEnds(maze, rng, braid) {
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (openNeighbours(maze, x, y).length !== 1 || !rng.chance(braid)) continue;
      const closed = DIRS.filter((dir) => {
        const nx = x + dir.dx;
        const ny = y + dir.dy;
        return inBounds(maze, nx, ny) && hasWall(maze, x, y, dir.name);
      });
      if (closed.length) knockWall(maze, x, y, rng.pick(closed).name);
    }
  }
}

/** Breadth-first corridor distances from one cell; -1 where unreachable (never, here). */
export function corridorDistances(maze, from) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [from];
  dist[cellIndex(maze, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    for (const next of openNeighbours(maze, here.x, here.y)) {
      const i = cellIndex(maze, next.x, next.y);
      if (dist[i] === -1) {
        dist[i] = dist[cellIndex(maze, here.x, here.y)] + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/** Shortest corridor path between two cells, inclusive of both ends (click-to-walk). */
export function findPath(maze, from, to) {
  if (from.x === to.x && from.y === to.y) return [{ ...from }];
  const prev = new Map([[cellIndex(maze, from.x, from.y), null]]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    for (const next of openNeighbours(maze, here.x, here.y)) {
      const i = cellIndex(maze, next.x, next.y);
      if (prev.has(i)) continue;
      prev.set(i, here);
      if (next.x === to.x && next.y === to.y) {
        const path = [{ x: to.x, y: to.y }];
        let cursor = here;
        while (cursor) { path.push({ ...cursor }); cursor = prev.get(cellIndex(maze, cursor.x, cursor.y)); }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return [];
}

/** Dead-end cells (one open corridor), the natural hiding places for keys and oil. */
export function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (openNeighbours(maze, x, y).length === 1) out.push({ x, y });
    }
  }
  return out;
}

/** Hide the sun-keys in far, well-spread dead ends; fall back to far cells if needed. */
function placeKeys(maze, dist, start, exit, keyCount, rng) {
  const far = (cell) => dist[cellIndex(maze, cell.x, cell.y)];
  let pool = deadEnds(maze)
    .filter((c) => !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y))
    .sort((a, b) => far(b) - far(a));
  if (pool.length < keyCount) {
    pool = [];
    for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) pool.push({ x, y });
    pool = pool.filter((c) => far(c) > 6 && !(c.x === exit.x && c.y === exit.y)).sort((a, b) => far(b) - far(a));
  }
  const keys = [];
  const shuffledTop = rng.shuffle(pool.slice(0, Math.max(keyCount * 4, 8)));
  for (const candidate of shuffledTop) {
    if (keys.length >= keyCount) break;
    if (keys.every((k) => Math.abs(k.x - candidate.x) + Math.abs(k.y - candidate.y) >= 5)) keys.push(candidate);
  }
  for (const candidate of pool) {
    if (keys.length >= keyCount) break;
    if (!keys.some((k) => k.x === candidate.x && k.y === candidate.y)) keys.push(candidate);
  }
  return keys;
}

/** Par step count: start -> each key in greedy order -> exit, along real corridors. */
export function parSteps(maze) {
  let at = maze.start;
  let total = 0;
  const remaining = [...maze.keys];
  while (remaining.length) {
    const dist = corridorDistances(maze, at);
    remaining.sort((a, b) => dist[cellIndex(maze, a.x, a.y)] - dist[cellIndex(maze, b.x, b.y)]);
    const next = remaining.shift();
    total += dist[cellIndex(maze, next.x, next.y)];
    at = next;
  }
  const dist = corridorDistances(maze, at);
  return total + dist[cellIndex(maze, maze.exit.x, maze.exit.y)];
}
