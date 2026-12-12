// Lanterndeep — boot, screen flow, the frame loop, particles, and sound wiring.
// A complete maze descent: five seeded stone mazes, sun-keys in dead ends, wardens
// on patrol, a map that charts itself as you explore, and every run timed + counted.
import {
  DEPTHS, DIFFICULTIES, newRun, buildDepth, updateLevel, walkTo, depthStars,
  exploredPct, formatTime, loadBest, saveBest, objective,
} from "./state.js";
import { VIEW, drawBackdrop, drawMaze, drawHud, drawSidebar, drawFooterAndMessage, pixelToCell, mazeGeometry } from "./render.js";
import { drawTitle, drawHelp, drawPause, drawDepthClear, drawGameOver, drawVictory } from "./screens.js";
import { createInput, hitButton } from "./input.js";
import { initAudio, setMuted, isMuted, setAmbient, sfx } from "./audio.js";
import { stagedScene } from "./shots.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const params = new URLSearchParams(location.search);
const input = createInput(canvas, VIEW);

const game = {
  screen: "title", // title | help | playing | paused | depth-clear | game-over | victory
  difficultyIndex: 1,
  run: null,
  level: null,
  result: null,
  best: loadBest(),
  isNewBest: false,
  buttons: [],
  particles: [],
  time: 0,
  frozen: false,
  statusAt: 0,
};

// A staged screenshot scene (?shot=cover etc.) renders one frozen, reproducible frame.
const staged = stagedScene(params);
if (staged) {
  game.screen = staged.screen;
  game.run = staged.run;
  game.level = staged.level;
  game.isNewBest = Boolean(staged.isNewBest);
  game.time = staged.frozenTime;
  game.frozen = true;
  seedShotParticles();
} else {
  const seed = params.get("seed") || `descent-${Math.floor(Math.random() * 1e9)}`;
  game.run = newRun(DIFFICULTIES[game.difficultyIndex], seed);
  game.level = buildDepth(game.run, 0);
  chartTitleBackdrop();
}

/** Behind the title, show the first maze already half-charted: the promise of the game. */
function chartTitleBackdrop() {
  const { level } = game;
  for (let i = 0; i < level.explored.length; i++) {
    const x = i % level.maze.cols;
    const y = Math.floor(i / level.maze.cols);
    if (Math.hypot(x - level.maze.cols / 2, y - level.maze.rows / 2) < level.maze.cols * 0.42) {
      if (!level.explored[i]) { level.explored[i] = 1; level.exploredCount++; }
    }
  }
}

function seedShotParticles() {
  const g = mazeGeometry(game.level.maze);
  const px = g.ox + game.level.player.x * g.cell;
  const py = g.oy + game.level.player.y * g.cell;
  for (let i = 0; i < 26; i++) {
    game.particles.push({
      x: px + Math.sin(i * 2.39) * g.cell * (0.5 + (i % 5) * 0.35),
      y: py + Math.cos(i * 1.71) * g.cell * (0.4 + (i % 4) * 0.3),
      vx: 0, vy: -8, size: 1.6 + (i % 3), color: i % 4 ? "#ffd873" : "#9fe8cf",
      life: 2, maxLife: 2,
    });
  }
}

function burst(cellX, cellY, color, count = 18, speed = 130) {
  const g = mazeGeometry(game.level.maze);
  const cx = g.ox + cellX * g.cell;
  const cy = g.oy + cellY * g.cell;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    game.particles.push({
      x: cx, y: cy, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 40,
      size: 1.8 + Math.random() * 2.6, color, life: 0.9, maxLife: 0.9,
    });
  }
}

function startRun(freshSeed = true) {
  const seed = freshSeed
    ? (params.get("seed") || `descent-${Math.floor(Math.random() * 1e9)}`)
    : game.run.seedBase;
  game.run = newRun(DIFFICULTIES[game.difficultyIndex], seed);
  game.level = buildDepth(game.run, 0);
  game.isNewBest = false;
  game.screen = "playing";
  setAmbient(true);
  announce(`Depth 1, ${game.level.spec.name}. ${objective(game.level)}.`);
}

function restartDepth() {
  game.level = buildDepth(game.run, game.run.depthIndex);
  game.screen = "playing";
  setAmbient(true);
  announce(`Depth ${game.run.depthIndex + 1} restarted. ${objective(game.level)}.`);
}

function finishDepth() {
  const { level, run } = game;
  game.result = {
    name: level.spec.name, time: level.time, steps: level.steps, par: level.par,
    motes: level.motesHeld, charted: exploredPct(level), hearts: level.hearts,
    stars: depthStars(level),
  };
  run.depthResults.push(game.result);
  run.totalTime += level.time;
  run.totalSteps += level.steps;
  run.totalMotes += level.motesHeld;
  burst(level.maze.exit.x + 0.5, level.maze.exit.y + 0.5, "#ffd873", 42, 190);
  sfx.levelWin();
  setAmbient(false);
  game.screen = "depth-clear";
  announce(`Depth cleared in ${formatTime(level.time)}, ${level.steps} steps.`);
}

function nextDepth() {
  game.run.depthIndex++;
  if (game.run.depthIndex >= DEPTHS.length) {
    const { run } = game;
    game.isNewBest = !game.best.totalTime || run.totalTime < game.best.totalTime;
    if (game.isNewBest) {
      game.best = {
        totalTime: run.totalTime, totalSteps: run.totalSteps, totalMotes: run.totalMotes,
        difficulty: run.difficulty.label,
      };
      saveBest(game.best);
    }
    sfx.gameWin();
    game.screen = "victory";
    announce(`Victory. Total ${formatTime(run.totalTime)}, ${run.totalSteps} steps.`);
    return;
  }
  game.level = buildDepth(game.run, game.run.depthIndex);
  game.screen = "playing";
  setAmbient(true);
  announce(`Depth ${game.run.depthIndex + 1}, ${game.level.spec.name}. ${objective(game.level)}.`);
}

function announce(message) {
  if (statusEl) statusEl.textContent = message;
}
/** Periodic status line for screen readers (and honest automated playtests). */
function announceRun() {
  const { level, run } = game;
  announce(
    `Screen ${game.screen}. Depth ${level.depthIndex + 1} of ${DEPTHS.length}, ${level.spec.name}. ` +
    `Time ${formatTime(level.time)}, steps ${level.steps}, sun-keys ${level.keysHeld} of ${level.keysTotal}, ` +
    `hearts ${level.hearts}, motes ${level.motesHeld}, map ${exploredPct(level)} percent charted. ` +
    `Keeper at cell ${Math.floor(level.player.x)},${Math.floor(level.player.y)}. ${objective(level)}. ` +
    `Run totals: ${formatTime(run.totalTime + level.time)}, ${run.totalSteps + level.steps} steps.`,
  );
}

function handleEvents(events) {
  const { level } = game;
  for (const event of events) {
    if (event === "step") sfx.step();
    else if (event === "bump") sfx.bump();
    else if (event === "mote") { sfx.mote(); burst(level.player.x, level.player.y, "#ffe6ae", 8, 80); }
    else if (event === "oil") { sfx.oil(); burst(level.player.x, level.player.y, "#9fe8cf", 16, 110); }
    else if (event === "key") { sfx.key(); burst(level.player.x, level.player.y, "#ffd873", 26, 150); }
    else if (event === "unlock") {
      sfx.unlock();
      burst(level.maze.exit.x + 0.5, level.maze.exit.y + 0.5, "#ffe9b0", 34, 170);
    } else if (event === "hurt") {
      sfx.hurt();
      game.run.catches++;
      burst(level.player.x, level.player.y, "#ff6a7a", 24, 160);
    } else if (event === "wardenNear") sfx.wardenNear();
    else if (event === "caught-out") {
      sfx.gameOver();
      setAmbient(false);
      game.screen = "game-over";
      announce("The lantern goes out. Game over.");
    } else if (event === "exit") finishDepth();
  }
}

function activate(id) {
  initAudio();
  sfx.click();
  if (id.startsWith("diff-")) {
    game.difficultyIndex = Number(id.slice(5));
    game.run = newRun(DIFFICULTIES[game.difficultyIndex], game.run.seedBase);
    game.level = buildDepth(game.run, 0);
    chartTitleBackdrop();
  } else if (id === "start" || id === "play-again") startRun(id === "play-again");
  else if (id === "help") game.screen = "help";
  else if (id === "help-back") game.screen = "title";
  else if (id === "resume") { game.screen = "playing"; setAmbient(true); }
  else if (id === "restart-depth") restartDepth();
  else if (id === "next-depth" || id === "to-victory") nextDepth();
  else if (id === "retry") startRun(false);
  else if (id === "quit-title") {
    setAmbient(false);
    game.run = newRun(DIFFICULTIES[game.difficultyIndex], game.run.seedBase);
    game.level = buildDepth(game.run, 0);
    chartTitleBackdrop();
    game.screen = "title";
  }
}

input.onClick = (x, y) => {
  initAudio();
  const button = hitButton(game.buttons, x, y);
  if (button) { activate(button.id); return; }
  if (game.screen === "playing" && !game.frozen) {
    const cell = pixelToCell(game.level.maze, x, y);
    if (cell && walkTo(game.level, cell.x, cell.y)) sfx.click();
  }
};

input.onKeyDown = (key) => {
  initAudio();
  if (key === "m") { setMuted(!isMuted()); return; }
  if (game.screen === "title") {
    if (key === "enter" || key === "space") startRun(true);
    else if (key === "h") { game.screen = "help"; announce("Screen help. How to play Lanterndeep."); }
    else if (["1", "2", "3"].includes(key)) activate(`diff-${Number(key) - 1}`);
  } else if (game.screen === "help") {
    if (key === "escape" || key === "enter" || key === "h") game.screen = "title";
  } else if (game.screen === "playing") {
    if (key === "p" || key === "escape") { game.screen = "paused"; setAmbient(false); announce("Screen paused. Press P to resume."); }
    else if (key === "r") restartDepth();
  } else if (game.screen === "paused") {
    if (key === "p" || key === "escape" || key === "enter") { game.screen = "playing"; setAmbient(true); }
    else if (key === "r") restartDepth();
  } else if (game.screen === "depth-clear") {
    if (key === "enter" || key === "space") nextDepth();
  } else if (game.screen === "game-over") {
    if (key === "enter" || key === "space" || key === "r") startRun(false);
  } else if (game.screen === "victory") {
    if (key === "enter" || key === "space") startRun(true);
  }
};

function update(dt) {
  game.time += dt;
  for (const p of game.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 130 * dt;
    p.life -= dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.screen === "playing" && !game.frozen) {
    const events = updateLevel(game.level, game.run, input.direction(), dt);
    handleEvents(events);
    if (game.time - game.statusAt > 0.5) { game.statusAt = game.time; announceRun(); }
  }
}

function render() {
  const { level, run } = game;
  const hover = hitButton(game.buttons, input.mouse.x, input.mouse.y);
  const hoverId = hover ? hover.id : null;
  drawBackdrop(ctx, game.time, level.spec.theme);
  drawMaze(ctx, level, game.time, game.particles);
  if (game.screen !== "title" && game.screen !== "victory" && game.screen !== "help") {
    drawHud(ctx, level, run, game.best, isMuted());
    drawSidebar(ctx, level, game.time);
    drawFooterAndMessage(ctx, level);
  }
  game.buttons = [];
  if (game.screen === "title") {
    game.buttons = drawTitle(ctx, { difficultyIndex: game.difficultyIndex, best: game.best, hoverId, t: game.time });
  } else if (game.screen === "help") {
    game.buttons = drawHelp(ctx, { hoverId });
  } else if (game.screen === "paused") {
    game.buttons = drawPause(ctx, { level, hoverId });
  } else if (game.screen === "depth-clear") {
    game.buttons = drawDepthClear(ctx, {
      level, result: game.result, hoverId,
      isFinal: run.depthIndex >= DEPTHS.length - 1,
    });
  } else if (game.screen === "game-over") {
    game.buttons = drawGameOver(ctx, { level, run, hoverId });
  } else if (game.screen === "victory") {
    game.buttons = drawVictory(ctx, { run, best: game.best, isNewBest: game.isNewBest, hoverId, t: game.time });
  }
  canvas.style.cursor = hover ? "pointer" : game.screen === "playing" ? "crosshair" : "default";
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!game.frozen) update(dt);
  render();
  requestAnimationFrame(frame);
}
announceRun();
requestAnimationFrame(frame);
canvas.focus();
