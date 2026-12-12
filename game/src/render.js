// Canvas rendering for Lanterndeep: stone maze, lantern fog, the map that fills in,
// HUD counters, and every screen (title, pause, depth-clear, victory). All art is
// drawn with paths and gradients here — the game ships no image or font files.
import { hasWall, cellIndex } from "./maze.js";
import { exploredPct, lanternRadius, objective, currentGoal, formatTime, DEPTHS } from "./state.js";
import { cellNoise } from "./rng.js";

export const VIEW = { w: 1280, h: 720, mazeX: 24, mazeY: 88, mazeW: 928, mazeH: 576, sideX: 976, sideW: 280 };
const FONT = 'Georgia, "Times New Roman", serif';

/** Pixel geometry of one maze inside the viewport (cell size, origin). */
export function mazeGeometry(maze) {
  const cell = Math.floor(Math.min(VIEW.mazeW / maze.cols, VIEW.mazeH / maze.rows));
  return {
    cell,
    ox: VIEW.mazeX + Math.floor((VIEW.mazeW - cell * maze.cols) / 2),
    oy: VIEW.mazeY + Math.floor((VIEW.mazeH - cell * maze.rows) / 2),
  };
}
/** Canvas pixel -> maze cell, or null outside the maze (mouse click-to-walk). */
export function pixelToCell(maze, px, py) {
  const g = mazeGeometry(maze);
  const x = Math.floor((px - g.ox) / g.cell);
  const y = Math.floor((py - g.oy) / g.cell);
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows ? { x, y } : null;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, fill = "rgba(10,14,22,0.82)", stroke = "rgba(255,196,110,0.28)") {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(ctx, str, x, y, { size = 18, color = "#f3e9d2", align = "left", weight = "normal", font = FONT, spacing = 0 } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  if (spacing && "letterSpacing" in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(str, x, y);
  if (spacing && "letterSpacing" in ctx) ctx.letterSpacing = "0px";
}

/** Backdrop: deep stone gradient with drifting dust motes (deterministic per frame t). */
export function drawBackdrop(ctx, t, theme) {
  const grad = ctx.createRadialGradient(470, 360, 80, 640, 360, 900);
  grad.addColorStop(0, "#182233");
  grad.addColorStop(0.55, "#0c111c");
  grad.addColorStop(1, "#05070c");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  for (let i = 0; i < 70; i++) {
    const x = (cellNoise(i, 7, 31) * VIEW.w + Math.sin(t * 0.13 + i) * 14 + VIEW.w) % VIEW.w;
    const y = (cellNoise(i, 13, 37) * VIEW.h + t * (4 + cellNoise(i, 3, 41) * 7)) % VIEW.h;
    ctx.fillStyle = `rgba(255,214,150,${0.05 + cellNoise(i, 5, 43) * 0.13})`;
    ctx.beginPath(); ctx.arc(x, y, 1 + cellNoise(i, 11, 47) * 1.8, 0, 6.29); ctx.fill();
  }
  if (theme) {
    ctx.fillStyle = theme.accent;
    ctx.globalAlpha = 0.05;
    ctx.fillRect(0, 0, VIEW.w, 4);
    ctx.globalAlpha = 1;
  }
}

/** The maze itself: floors, beveled stone walls, fog of war, pickups, portal, actors. */
export function drawMaze(ctx, level, t, particles) {
  const { maze, player } = level;
  const theme = level.spec.theme;
  const g = mazeGeometry(maze);
  const { cell, ox, oy } = g;
  const shakeX = level.shake ? (Math.random() - 0.5) * 9 * level.shake : 0;
  const shakeY = level.shake ? (Math.random() - 0.5) * 9 * level.shake : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);

  // Stone frame around the maze board.
  panel(ctx, ox - 12, oy - 12, cell * maze.cols + 24, cell * maze.rows + 24, "rgba(8,11,17,0.92)", "rgba(255,196,110,0.35)");

  // Floors: explored cells stay readable, the unexplored stay near-black.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const px = ox + x * cell;
      const py = oy + y * cell;
      const seen = level.explored[cellIndex(maze, x, y)];
      if (!seen) {
        ctx.fillStyle = theme.fog;
        ctx.fillRect(px, py, cell, cell);
        if (cellNoise(x, y, 91) > 0.72) {
          ctx.fillStyle = "rgba(160,180,220,0.10)";
          ctx.beginPath(); ctx.arc(px + cell * cellNoise(x, y, 93), py + cell * cellNoise(x, y, 97), 1.6, 0, 6.29); ctx.fill();
        }
        continue;
      }
      ctx.fillStyle = (x + y) % 2 ? theme.floorA : theme.floorB;
      ctx.fillRect(px, py, cell, cell);
      // Worn flagstone detail: a crack or a moss/water sheen, stable per cell.
      const n = cellNoise(x, y, 101);
      if (n > 0.8) {
        ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + cell * 0.2, py + cell * cellNoise(x, y, 103));
        ctx.lineTo(px + cell * 0.55, py + cell * 0.5);
        ctx.lineTo(px + cell * 0.85, py + cell * cellNoise(x, y, 107));
        ctx.stroke();
      } else if (n < 0.14) {
        ctx.fillStyle = "rgba(140,200,255,0.10)";
        ctx.beginPath();
        ctx.ellipse(px + cell / 2, py + cell * 0.68, cell * 0.3, cell * 0.13, 0, 0, 6.29);
        ctx.fill();
      }
    }
  }

  drawWalls(ctx, level, g);
  drawLanternLight(ctx, level, g, t);
  // Glowing things punch through the fog: portal beacon, keys, motes, actors.
  drawExitPortal(ctx, level, g, t);
  drawPickups(ctx, level, g, t);
  drawWalkTarget(ctx, level, g, t);
  for (const warden of level.wardens) drawWarden(ctx, level, g, warden, t);
  drawKeeper(ctx, level, g, t);
  drawParticles(ctx, particles);
  ctx.restore();
  return g;
}

/** Beveled walls: dark base, lit top edge, mossy speckle — corridors read at a glance. */
function drawWalls(ctx, level, g) {
  const { maze } = level;
  const theme = level.spec.theme;
  const { cell, ox, oy } = g;
  const thick = Math.max(5, cell * 0.2);
  const segments = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const seen = level.explored[cellIndex(maze, x, y)];
      const nearSeen = seen || neighboursSeen(level, x, y);
      if (!nearSeen) continue;
      if (hasWall(maze, x, y, "north")) segments.push([ox + x * cell, oy + y * cell, ox + (x + 1) * cell, oy + y * cell, x, y]);
      if (hasWall(maze, x, y, "west")) segments.push([ox + x * cell, oy + y * cell, ox + x * cell, oy + (y + 1) * cell, x, y]);
      if (y === maze.rows - 1) segments.push([ox + x * cell, oy + (y + 1) * cell, ox + (x + 1) * cell, oy + (y + 1) * cell, x, y]);
      if (x === maze.cols - 1) segments.push([ox + (x + 1) * cell, oy + y * cell, ox + (x + 1) * cell, oy + (y + 1) * cell, x, y]);
    }
  }
  ctx.lineCap = "round";
  for (const pass of [
    { width: thick + 3, color: theme.wallEdge, dy: 2 },
    { width: thick, color: theme.wall, dy: 0 },
    { width: Math.max(2, thick * 0.42), color: theme.wallTop, dy: -thick * 0.18 },
  ]) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = pass.width;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of segments) { ctx.moveTo(x1, y1 + pass.dy); ctx.lineTo(x2, y2 + pass.dy); }
    ctx.stroke();
  }
  // Corner posts where walls meet, so junctions look built rather than drawn.
  ctx.fillStyle = theme.wallTop;
  for (let y = 0; y <= maze.rows; y++) {
    for (let x = 0; x <= maze.cols; x++) {
      const seen = [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]]
        .some(([cx, cy]) => cx >= 0 && cy >= 0 && cx < maze.cols && cy < maze.rows && level.explored[cellIndex(maze, cx, cy)]);
      if (!seen) continue;
      ctx.beginPath(); ctx.arc(ox + x * cell, oy + y * cell, thick * 0.34, 0, 6.29); ctx.fill();
    }
  }
}
function neighboursSeen(level, x, y) {
  const { maze } = level;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
    const nx = x + dx; const ny = y + dy;
    return nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows && level.explored[cellIndex(maze, nx, ny)];
  });
}

/** The way out: a chained gate while keys are missing, a swirling portal once open.
 *  Its beacon pierces the fog, so the goal is always marked even before it is seen. */
function drawExitPortal(ctx, level, g, t) {
  const { maze } = level;
  const { cell, ox, oy } = g;
  const cx = ox + (maze.exit.x + 0.5) * cell;
  const cy = oy + (maze.exit.y + 0.5) * cell;
  const open = level.keysHeld >= level.keysTotal;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
  // Beacon of light rising from the exit, visible through unexplored dark.
  const beam = ctx.createLinearGradient(cx, cy - cell * 2.6, cx, cy);
  beam.addColorStop(0, "rgba(255,214,120,0)");
  beam.addColorStop(1, open ? `rgba(255,214,120,${0.34 + pulse * 0.2})` : "rgba(255,180,90,0.20)");
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(cx - cell * 0.16, cy);
  ctx.lineTo(cx, cy - cell * 2.6);
  ctx.lineTo(cx + cell * 0.16, cy);
  ctx.closePath(); ctx.fill();
  // Portal ring.
  const r = cell * 0.38;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, r * 2.1);
  glow.addColorStop(0, open ? "rgba(255,236,180,0.95)" : "rgba(255,190,110,0.55)");
  glow.addColorStop(0.45, open ? "rgba(255,170,60,0.55)" : "rgba(200,120,50,0.30)");
  glow.addColorStop(1, "rgba(255,150,50,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, r * 2.1, 0, 6.29); ctx.fill();
  ctx.strokeStyle = open ? "#ffe9b0" : "#c98a4b";
  ctx.lineWidth = Math.max(3, cell * 0.09);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.stroke();
  // Swirl arcs inside the ring.
  ctx.strokeStyle = open ? "rgba(255,255,230,0.9)" : "rgba(255,220,170,0.55)";
  ctx.lineWidth = Math.max(2, cell * 0.05);
  for (let i = 0; i < 3; i++) {
    const a = t * (open ? 2.4 : 0.7) + (i * 6.29) / 3;
    ctx.beginPath(); ctx.arc(cx, cy, r * (0.62 - i * 0.16), a, a + 2.1); ctx.stroke();
  }
  if (!open) {
    // Chains across the gate, one link per missing key.
    ctx.strokeStyle = "#8d99ad"; ctx.lineWidth = Math.max(2.5, cell * 0.07);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.85, cy + s * r * 0.55);
      ctx.quadraticCurveTo(cx, cy + s * r * 0.1, cx + r * 0.85, cy - s * r * 0.55);
      ctx.stroke();
    }
    drawLock(ctx, cx, cy, cell * 0.3);
  }
  // EXIT label with a backing pill: the way out is named, not just glowing.
  const label = open ? "EXIT — OPEN" : "EXIT";
  ctx.font = `bold ${Math.max(12, cell * 0.34)}px ${FONT}`;
  const w = ctx.measureText(label).width + 16;
  roundRect(ctx, cx - w / 2, cy - cell * 0.98, w, Math.max(20, cell * 0.5), 9);
  ctx.fillStyle = "rgba(20,12,4,0.85)"; ctx.fill();
  ctx.strokeStyle = open ? "#ffd873" : "rgba(255,196,110,0.6)"; ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, label, cx, cy - cell * 0.98 + Math.max(20, cell * 0.5) / 2 + 1,
    { size: Math.max(12, cell * 0.34), color: open ? "#ffe9b0" : "#ffcf8a", align: "center", weight: "bold" });
}
function drawLock(ctx, cx, cy, s) {
  ctx.fillStyle = "#d8b25c";
  roundRect(ctx, cx - s * 0.55, cy - s * 0.25, s * 1.1, s * 0.95, s * 0.18); ctx.fill();
  ctx.strokeStyle = "#d8b25c"; ctx.lineWidth = s * 0.22;
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.25, s * 0.38, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = "#3a2a10";
  ctx.beginPath(); ctx.arc(cx, cy + s * 0.16, s * 0.16, 0, 6.29); ctx.fill();
  ctx.fillRect(cx - s * 0.07, cy + s * 0.16, s * 0.14, s * 0.34);
}

/** Sun-keys, ember motes and oil flasks — only where the map has been explored. */
function drawPickups(ctx, level, g, t) {
  const { cell, ox, oy } = g;
  const seen = (c) => level.explored[cellIndex(level.maze, c.x, c.y)];
  for (const mote of level.motes) {
    if (mote.taken || !seen(mote)) continue;
    const cx = ox + (mote.x + 0.5) * cell;
    const cy = oy + (mote.y + 0.5) * cell + Math.sin(t * 2.4 + mote.phase) * cell * 0.06;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, cell * 0.34);
    glow.addColorStop(0, "rgba(255,220,150,0.9)");
    glow.addColorStop(1, "rgba(255,170,60,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, cell * 0.34, 0, 6.29); ctx.fill();
    ctx.fillStyle = "#ffe6ae";
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(2.4, cell * 0.09), 0, 6.29); ctx.fill();
  }
  for (const flask of level.oils) {
    if (flask.taken || !seen(flask)) continue;
    const cx = ox + (flask.x + 0.5) * cell;
    const cy = oy + (flask.y + 0.5) * cell;
    const s = cell * 0.34;
    ctx.fillStyle = "rgba(120,220,190,0.25)";
    ctx.beginPath(); ctx.arc(cx, cy, s * 1.25, 0, 6.29); ctx.fill();
    ctx.fillStyle = "#2e8f76";
    roundRect(ctx, cx - s * 0.42, cy - s * 0.3, s * 0.84, s * 1.0, s * 0.3); ctx.fill();
    ctx.fillStyle = "#bff5df";
    roundRect(ctx, cx - s * 0.42, cy + s * 0.08, s * 0.84, s * 0.62, s * 0.3); ctx.fill();
    ctx.fillStyle = "#8a5a33";
    ctx.fillRect(cx - s * 0.18, cy - s * 0.62, s * 0.36, s * 0.34);
    text(ctx, "OIL", cx, cy + s * 0.95, { size: Math.max(10, cell * 0.26), color: "#9fe8cf", align: "center", weight: "bold" });
  }
  for (const key of level.keyState) {
    if (key.taken || !seen(key)) continue;
    const cx = ox + (key.x + 0.5) * cell;
    const cy = oy + (key.y + 0.5) * cell + Math.sin(t * 2 + key.x) * cell * 0.07;
    drawSunKey(ctx, cx, cy, cell * 0.52, t);
  }
}
/** One golden sun-key: ring bow, shaft, two teeth, radiating sparkle. */
export function drawSunKey(ctx, cx, cy, s, t = 0) {
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, s * 1.15);
  glow.addColorStop(0, "rgba(255,226,150,0.85)");
  glow.addColorStop(1, "rgba(255,180,60,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, s * 1.15, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(t * 1.6) * 0.14 - 0.5);
  ctx.strokeStyle = "#ffd873";
  ctx.lineWidth = Math.max(3, s * 0.16);
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(-s * 0.34, 0, s * 0.3, 0, 6.29); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-s * 0.06, 0); ctx.lineTo(s * 0.62, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(s * 0.42, 0); ctx.lineTo(s * 0.42, s * 0.3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(s * 0.62, 0); ctx.lineTo(s * 0.62, s * 0.4); ctx.stroke();
  ctx.restore();
}

function drawWalkTarget(ctx, level, g, t) {
  if (!level.walkPath.length || !level.walkTarget) return;
  const { cell, ox, oy } = g;
  ctx.strokeStyle = "rgba(255,214,140,0.5)";
  ctx.lineWidth = 3;
  ctx.setLineDash([2, 9]);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(ox + level.player.x * cell, oy + level.player.y * cell);
  for (const step of level.walkPath) ctx.lineTo(ox + (step.x + 0.5) * cell, oy + (step.y + 0.5) * cell);
  ctx.stroke();
  ctx.setLineDash([]);
  const cx = ox + (level.walkTarget.x + 0.5) * cell;
  const cy = oy + (level.walkTarget.y + 0.5) * cell;
  ctx.strokeStyle = "#ffd873";
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, cell * (0.3 + 0.05 * Math.sin(t * 5)), 0, 6.29); ctx.stroke();
}

/** The lantern keeper: hooded cloak, swinging lantern, soft shadow, hurt flash. */
function drawKeeper(ctx, level, g, t) {
  const { cell, ox, oy } = g;
  const p = level.player;
  const cx = ox + p.x * cell;
  const cy = oy + p.y * cell;
  const s = cell;
  const moving = Math.hypot(p.vx, p.vy) > 0.1;
  const bob = moving ? Math.abs(Math.sin(p.walkPhase)) * s * 0.05 : Math.sin(t * 2) * s * 0.015;
  if (p.invuln > 0 && Math.floor(t * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.34, s * 0.3, s * 0.12, 0, 0, 6.29); ctx.fill();
  // Cloak.
  const cloak = ctx.createLinearGradient(cx, cy - s * 0.42, cx, cy + s * 0.36);
  cloak.addColorStop(0, "#e8b34b");
  cloak.addColorStop(1, "#9c6420");
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.44 - bob);
  ctx.quadraticCurveTo(cx + s * 0.34, cy - s * 0.1 - bob, cx + s * 0.3, cy + s * 0.34);
  ctx.quadraticCurveTo(cx, cy + s * 0.44, cx - s * 0.3, cy + s * 0.34);
  ctx.quadraticCurveTo(cx - s * 0.34, cy - s * 0.1 - bob, cx, cy - s * 0.44 - bob);
  ctx.fill();
  // Hood and face in shadow, two bright eyes toward facing.
  ctx.fillStyle = "#5d3d14";
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.26 - bob, s * 0.21, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#1c1206";
  ctx.beginPath(); ctx.arc(cx + p.facing * s * 0.04, cy - s * 0.24 - bob, s * 0.15, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#ffe9b0";
  for (const e of [-0.06, 0.06]) {
    ctx.beginPath(); ctx.arc(cx + p.facing * s * 0.05 + e * s, cy - s * 0.25 - bob, Math.max(1.6, s * 0.032), 0, 6.29); ctx.fill();
  }
  // Lantern on a swinging arm.
  const swing = Math.sin(p.walkPhase * 0.9) * (moving ? 0.16 : 0.05);
  const lx = cx + p.facing * s * 0.38;
  const ly = cy + s * 0.02 - bob + swing * s * 0.3;
  ctx.strokeStyle = "#7a4d16"; ctx.lineWidth = Math.max(2.5, s * 0.07); ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(cx + p.facing * s * 0.14, cy - s * 0.08 - bob); ctx.lineTo(lx, ly - s * 0.16); ctx.stroke();
  const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, s * 0.55);
  flame.addColorStop(0, "rgba(255,244,200,0.98)");
  flame.addColorStop(0.35, "rgba(255,190,90,0.75)");
  flame.addColorStop(1, "rgba(255,150,50,0)");
  ctx.fillStyle = flame;
  ctx.beginPath(); ctx.arc(lx, ly, s * 0.55, 0, 6.29); ctx.fill();
  ctx.strokeStyle = "#3a2a10"; ctx.lineWidth = Math.max(2, s * 0.055);
  roundRect(ctx, lx - s * 0.11, ly - s * 0.17, s * 0.22, s * 0.34, s * 0.05); ctx.stroke();
  ctx.fillStyle = "#fff3c4";
  ctx.beginPath(); ctx.ellipse(lx, ly + s * 0.02, s * 0.055, s * 0.1 + Math.sin(t * 11) * s * 0.012, 0, 0, 6.29); ctx.fill();
  ctx.globalAlpha = 1;
  // Compass needle: a small arrow orbiting the keeper toward the current goal.
  const goal = currentGoal(level);
  const angle = Math.atan2(goal.y + 0.5 - p.y, goal.x + 0.5 - p.x);
  const ax = cx + Math.cos(angle) * s * 0.78;
  const ay = cy + Math.sin(angle) * s * 0.78;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = goal.kind === "exit" ? "#ffd873" : "#ffe9b0";
  ctx.beginPath();
  ctx.moveTo(s * 0.17, 0); ctx.lineTo(-s * 0.11, -s * 0.1); ctx.lineTo(-s * 0.05, 0); ctx.lineTo(-s * 0.11, s * 0.1);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** A warden: tall ash-grey sentry with a red eye; its ring reddens as it catches scent. */
function drawWarden(ctx, level, g, warden, t) {
  const { cell, ox, oy } = g;
  if (!level.explored[cellIndex(level.maze, Math.floor(warden.x), Math.floor(warden.y))]) return;
  const cx = ox + warden.x * cell;
  const cy = oy + warden.y * cell;
  const s = cell;
  const hover = Math.sin(warden.phase) * s * 0.04;
  ctx.strokeStyle = `rgba(255,80,70,${0.16 + warden.alert * 0.5})`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, s * (0.52 + 0.05 * Math.sin(t * 4 + warden.phase)), 0, 6.29); ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.38, s * 0.28, s * 0.1, 0, 0, 6.29); ctx.fill();
  const robe = ctx.createLinearGradient(cx, cy - s * 0.52, cx, cy + s * 0.4);
  robe.addColorStop(0, "#4a4f63");
  robe.addColorStop(1, "#191c28");
  ctx.fillStyle = robe;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.54 + hover);
  ctx.quadraticCurveTo(cx + s * 0.32, cy - s * 0.16 + hover, cx + s * 0.26, cy + s * 0.38);
  ctx.lineTo(cx + s * 0.1, cy + s * 0.28);
  ctx.lineTo(cx, cy + s * 0.4);
  ctx.lineTo(cx - s * 0.1, cy + s * 0.28);
  ctx.lineTo(cx - s * 0.26, cy + s * 0.38);
  ctx.quadraticCurveTo(cx - s * 0.32, cy - s * 0.16 + hover, cx, cy - s * 0.54 + hover);
  ctx.fill();
  // Horned helm and the single red eye.
  ctx.strokeStyle = "#9aa3b8"; ctx.lineWidth = Math.max(2.5, s * 0.07); ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * s * 0.13, cy - s * 0.46 + hover);
    ctx.quadraticCurveTo(cx + side * s * 0.34, cy - s * 0.56 + hover, cx + side * s * 0.36, cy - s * 0.34 + hover);
    ctx.stroke();
  }
  ctx.fillStyle = "#0c0e16";
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.34 + hover, s * 0.17, 0, 6.29); ctx.fill();
  const eyeGlow = ctx.createRadialGradient(cx, cy - s * 0.34 + hover, 1, cx, cy - s * 0.34 + hover, s * 0.3);
  eyeGlow.addColorStop(0, `rgba(255,90,70,${0.65 + warden.alert * 0.35})`);
  eyeGlow.addColorStop(1, "rgba(255,60,50,0)");
  ctx.fillStyle = eyeGlow;
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.34 + hover, s * 0.3, 0, 6.29); ctx.fill();
  ctx.fillStyle = "#ff6a55";
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.34 + hover, Math.max(2.2, s * 0.055), 0, 6.29); ctx.fill();
}

/** Warm lantern light over the board; explored-but-distant stone cools into blue. */
function drawLanternLight(ctx, level, g, t) {
  const { cell, ox, oy } = g;
  const px = ox + level.player.x * cell;
  const py = oy + level.player.y * cell;
  const radius = lanternRadius(level) * cell * (1 + Math.sin(t * 7.3) * 0.012);
  const light = ctx.createRadialGradient(px, py, cell * 0.4, px, py, radius * 1.55);
  light.addColorStop(0, "rgba(255,196,110,0.20)");
  light.addColorStop(0.55, "rgba(255,170,80,0.07)");
  light.addColorStop(0.8, "rgba(10,16,34,0.16)");
  light.addColorStop(1, "rgba(4,7,16,0.36)");
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox - 12, oy - 12, cell * level.maze.cols + 24, cell * level.maze.rows + 24);
  ctx.clip();
  ctx.fillStyle = light;
  ctx.fillRect(ox - 12, oy - 12, cell * level.maze.cols + 24, cell * level.maze.rows + 24);
  ctx.restore();
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Top HUD bar: depth, the run clock, step counter, keys, hearts, motes, best. */
export function drawHud(ctx, level, run, best, muted) {
  panel(ctx, 24, 16, VIEW.w - 48, 58, "rgba(9,13,21,0.9)", "rgba(255,196,110,0.4)");
  text(ctx, "LANTERNDEEP", 44, 45, { size: 24, color: "#ffd873", weight: "bold", spacing: 2 });
  text(ctx, `Depth ${level.depthIndex + 1} · ${level.spec.name}`, 44, 66, { size: 14.5, color: "#b9c6dc" });
  const stats = [
    { label: "TIME", value: formatTime(level.time), color: "#ffe9b0" },
    { label: "STEPS", value: String(level.steps), color: "#ffffff" },
    { label: "PAR", value: String(level.par), color: "#9fb4d8" },
    { label: "MOTES", value: `✦ ${level.motesHeld}`, color: "#ffd873" },
  ];
  let x = 470;
  for (const stat of stats) {
    text(ctx, stat.label, x, 33, { size: 12.5, color: "#8fa3c4", weight: "bold", spacing: 1.5 });
    text(ctx, stat.value, x, 58, { size: 25, color: stat.color, weight: "bold" });
    x += stat.label === "TIME" ? 138 : 104;
  }
  // Sun-keys held, drawn as little keys (filled) or ghosts (still hidden).
  text(ctx, "SUN-KEYS", x, 33, { size: 12.5, color: "#8fa3c4", weight: "bold", spacing: 1.5 });
  for (let i = 0; i < level.keysTotal; i++) {
    ctx.globalAlpha = i < level.keysHeld ? 1 : 0.28;
    drawSunKey(ctx, x + 22 + i * 42, 57, 26, 0);
    ctx.globalAlpha = 1;
  }
  x += 30 + level.keysTotal * 42;
  text(ctx, "HEARTS", x, 33, { size: 12.5, color: "#8fa3c4", weight: "bold", spacing: 1.5 });
  for (let i = 0; i < run.difficulty.hearts; i++) {
    drawHeart(ctx, x + 16 + i * 34, 57, 13, i < level.hearts ? "#ff6a7a" : "rgba(255,106,122,0.22)");
  }
  const bestText = best && best.totalTime ? `Best descent ${formatTime(best.totalTime)}` : muted ? "Sound off (M)" : "Sound on (M)";
  text(ctx, bestText, VIEW.w - 44, 45, { size: 15, color: "#b9c6dc", align: "right" });
}
function drawHeart(ctx, cx, cy, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.25, cy - s * 0.1, cx - s * 0.62, cy - s * 1.05, cx, cy - s * 0.38);
  ctx.bezierCurveTo(cx + s * 0.62, cy - s * 1.05, cx + s * 1.25, cy - s * 0.1, cx, cy + s * 0.85);
  ctx.fill();
}

/** Right sidebar: the explored map filling in, objective, oil/stamina, legend, hints. */
export function drawSidebar(ctx, level, t) {
  const x = VIEW.sideX;
  const w = VIEW.sideW;
  panel(ctx, x, 88, w, 576, "rgba(9,13,21,0.9)", "rgba(255,196,110,0.35)");
  text(ctx, "EXPLORED MAP", x + 20, 114, { size: 15, color: "#ffd873", weight: "bold", spacing: 2 });
  text(ctx, `${exploredPct(level)}% charted`, x + w - 20, 114, { size: 14.5, color: "#b9c6dc", align: "right" });
  drawMinimap(ctx, level, x + 20, 132, w - 40, 252, t);

  text(ctx, "OBJECTIVE", x + 20, 408, { size: 13, color: "#8fa3c4", weight: "bold", spacing: 2 });
  wrapText(ctx, objective(level), x + 20, 432, w - 40, 21, { size: 18.5, color: "#f3e9d2" });

  // Lantern oil and sprint stamina bars.
  bar(ctx, x + 20, 486, w - 40, "LANTERN OIL", level.oil / 100, level.oil < 25 ? "#ff8a5c" : "#ffb84d",
    level.oil < 25 ? "low — find a flask!" : `${Math.round(level.oil)}%`);
  bar(ctx, x + 20, 530, w - 40, "SPRINT (SHIFT)", level.player.stamina, "#7cc4ff", "");
  // Legend: what the glowing things are.
  const legendY = 576;
  text(ctx, "LEGEND", x + 20, legendY, { size: 13, color: "#8fa3c4", weight: "bold", spacing: 2 });
  const items = [
    ["#ffd873", "exit portal (beacon)"],
    ["#ffe9b0", "sun-key in a dead end"],
    ["#ff6a55", "warden — do not touch"],
    ["#9fe8cf", "oil flask widens light"],
  ];
  items.forEach(([color, label], i) => {
    const ly = legendY + 24 + i * 22;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x + 28, ly, 5.5, 0, 6.29); ctx.fill();
    text(ctx, label, x + 44, ly + 1, { size: 15.5, color: "#d8e2f2" });
  });
}
function bar(ctx, x, y, w, label, frac, color, note) {
  text(ctx, label, x, y, { size: 12.5, color: "#8fa3c4", weight: "bold", spacing: 1.5 });
  if (note) text(ctx, note, x + w, y, { size: 13.5, color: "#d8e2f2", align: "right" });
  roundRect(ctx, x, y + 10, w, 11, 5.5);
  ctx.fillStyle = "rgba(255,255,255,0.10)"; ctx.fill();
  if (frac > 0) {
    roundRect(ctx, x, y + 10, Math.max(11, w * Math.min(1, frac)), 11, 5.5);
    ctx.fillStyle = color; ctx.fill();
  }
}
function wrapText(ctx, str, x, y, maxWidth, lineHeight, style) {
  ctx.font = `${style.weight || "normal"} ${style.size}px ${FONT}`;
  const words = str.split(" ");
  let line = "";
  let ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, ly, style);
      line = word; ly += lineHeight;
    } else line = trial;
  }
  if (line) text(ctx, line, x, ly, style);
  return ly;
}

/**
 * The map that fills as you go: explored corridors are charted in parchment tones,
 * unexplored stone stays blank dark, and the exit beacon + keeper are always marked.
 */
export function drawMinimap(ctx, level, x, y, w, h, t) {
  const { maze, player } = level;
  const theme = level.spec.theme;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = "#070b12"; ctx.fill();
  ctx.strokeStyle = "rgba(255,196,110,0.3)"; ctx.lineWidth = 1.5; ctx.stroke();
  const cell = Math.min(w / maze.cols, h / maze.rows);
  const ox = x + (w - cell * maze.cols) / 2;
  const oy = y + (h - cell * maze.rows) / 2;
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      if (!level.explored[cellIndex(maze, cx, cy)]) continue;
      ctx.fillStyle = (cx + cy) % 2 ? "#2c3a52" : "#26334a";
      ctx.fillRect(ox + cx * cell, oy + cy * cell, cell, cell);
    }
  }
  ctx.strokeStyle = theme.wallTop;
  ctx.lineWidth = Math.max(1.6, cell * 0.24);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      if (!level.explored[cellIndex(maze, cx, cy)]) continue;
      if (hasWall(maze, cx, cy, "north")) { ctx.moveTo(ox + cx * cell, oy + cy * cell); ctx.lineTo(ox + (cx + 1) * cell, oy + cy * cell); }
      if (hasWall(maze, cx, cy, "west")) { ctx.moveTo(ox + cx * cell, oy + cy * cell); ctx.lineTo(ox + cx * cell, oy + (cy + 1) * cell); }
      if (cy === maze.rows - 1) { ctx.moveTo(ox + cx * cell, oy + (cy + 1) * cell); ctx.lineTo(ox + (cx + 1) * cell, oy + (cy + 1) * cell); }
      if (cx === maze.cols - 1) { ctx.moveTo(ox + (cx + 1) * cell, oy + cy * cell); ctx.lineTo(ox + (cx + 1) * cell, oy + (cy + 1) * cell); }
    }
  }
  ctx.stroke();
  // Charted keys sparkle on the map; uncharted ones stay secret.
  for (const key of level.keyState) {
    if (key.taken || !level.explored[cellIndex(maze, key.x, key.y)]) continue;
    ctx.fillStyle = "#ffd873";
    ctx.beginPath(); ctx.arc(ox + (key.x + 0.5) * cell, oy + (key.y + 0.5) * cell, Math.max(3, cell * 0.3), 0, 6.29); ctx.fill();
  }
  // Exit beacon marker: always on the map, pulsing, labelled.
  const ex = ox + (maze.exit.x + 0.5) * cell;
  const ey = oy + (maze.exit.y + 0.5) * cell;
  const open = level.keysHeld >= level.keysTotal;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
  ctx.strokeStyle = `rgba(255,216,115,${0.45 + pulse * 0.5})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(ex, ey, cell * (0.75 + pulse * 0.45), 0, 6.29); ctx.stroke();
  ctx.fillStyle = open ? "#ffe9b0" : "#ffb84d";
  ctx.beginPath(); ctx.arc(ex, ey, Math.max(4, cell * 0.42), 0, 6.29); ctx.fill();
  text(ctx, "EXIT", Math.max(x + 24, Math.min(x + w - 36, ex)), Math.max(y + 12, ey - cell * 1.15), { size: 13, color: "#ffd873", align: "center", weight: "bold", spacing: 1 });
  // Start stair and the keeper.
  ctx.fillStyle = "#8fa3c4";
  ctx.fillRect(ox + (maze.start.x + 0.28) * cell, oy + (maze.start.y + 0.28) * cell, cell * 0.44, cell * 0.44);
  const px = ox + player.x * cell;
  const py = oy + player.y * cell;
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px, py, Math.max(5, cell * 0.55), 0, 6.29); ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(px, py, Math.max(3, cell * 0.34), 0, 6.29); ctx.fill();
}

/** Bottom strip: controls reminder + the current message toast above the maze. */
export function drawFooterAndMessage(ctx, level) {
  text(ctx, "WASD / arrows move · click a corridor to walk there · SHIFT sprint · P pause · R restart depth · M mute",
    VIEW.mazeX + 4, 694, { size: 15.5, color: "#93a7c9" });
  if (level.message && level.time < level.messageUntil) {
    ctx.font = `bold 19px ${FONT}`;
    const w = Math.min(860, ctx.measureText(level.message).width + 44);
    panel(ctx, VIEW.mazeX + (VIEW.mazeW - w) / 2, 96, w, 42, "rgba(24,16,6,0.92)", "rgba(255,216,115,0.75)");
    text(ctx, level.message, VIEW.mazeX + VIEW.mazeW / 2, 118, { size: 19, color: "#ffe9b0", align: "center", weight: "bold" });
  }
}

/** A clickable button; returns its rect so input.js can hit-test the same geometry. */
export function drawButton(ctx, x, y, w, h, label, { primary = false, hover = false, sub = "" } = {}) {
  roundRect(ctx, x, y, w, h, 12);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (primary) { grad.addColorStop(0, hover ? "#ffc95e" : "#f5b93f"); grad.addColorStop(1, hover ? "#e09a26" : "#c9821c"); }
  else { grad.addColorStop(0, hover ? "#26334e" : "#1b2539"); grad.addColorStop(1, hover ? "#1a2438" : "#121a2a"); }
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = primary ? "#ffe9b0" : "rgba(255,196,110,0.45)";
  ctx.lineWidth = 1.8; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 - (sub ? 11 : 0),
    { size: 21, color: primary ? "#2c1c05" : "#f3e9d2", align: "center", weight: "bold" });
  if (sub) text(ctx, sub, x + w / 2, y + h / 2 + 16,
    { size: 14.5, color: primary ? "#5d3d14" : "#9fb4d8", align: "center" });
  return { x, y, w, h };
}

export { panel, text, roundRect, wrapText, drawHeart };
export const DEPTH_NAMES = DEPTHS.map((d) => d.name);
