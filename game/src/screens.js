// Full screens for Lanterndeep: title with difficulty choice, how-to-play, pause,
// depth-clear tally, game over and the victory ledger. Each returns clickable buttons.
import { VIEW, panel, text, drawButton, drawSunKey, wrapText } from "./render.js";
import { DIFFICULTIES, formatTime, exploredPct } from "./state.js";

function dim(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(4,6,11,${alpha})`;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
}
function bigTitle(ctx, y) {
  text(ctx, "LANTERNDEEP", VIEW.w / 2, y, { size: 84, color: "#ffd873", align: "center", weight: "bold", spacing: 6 });
  text(ctx, "five sunken mazes · one lantern · every run timed and counted",
    VIEW.w / 2, y + 58, { size: 21, color: "#d8e2f2", align: "center" });
}

/** Title screen over the first maze: pitch, difficulty cards, start and how-to. */
export function drawTitle(ctx, { difficultyIndex, best, hoverId, t }) {
  dim(ctx, 0.55);
  drawSunKey(ctx, VIEW.w / 2 - 462, 150, 46, t);
  drawSunKey(ctx, VIEW.w / 2 + 462, 150, 46, t + 2);
  bigTitle(ctx, 148);
  panel(ctx, 290, 238, 700, 118, "rgba(9,13,21,0.88)", "rgba(255,196,110,0.4)");
  wrapText(ctx,
    "Carry your lantern down through five stone mazes. Gather each depth's sun-keys from its dead ends, " +
    "slip past the wardens, and reach the glowing EXIT portal. Your map charts itself as you explore — " +
    "and the clock and step counter never stop.",
    330, 272, 620, 27, { size: 19.5, color: "#f3e9d2" });
  const buttons = [];
  DIFFICULTIES.forEach((diff, i) => {
    const x = 290 + i * 240;
    const selected = i === difficultyIndex;
    const rect = drawButton(ctx, x, 382, 220, 78, diff.label, {
      primary: selected, hover: hoverId === `diff-${i}`, sub: diff.note,
    });
    buttons.push({ id: `diff-${i}`, ...rect });
  });
  buttons.push({ id: "start", ...drawButton(ctx, 440, 492, 400, 68, "▶  Begin the descent", { primary: true, hover: hoverId === "start", sub: "or press Enter" }) });
  buttons.push({ id: "help", ...drawButton(ctx, 510, 578, 260, 52, "How to play", { hover: hoverId === "help" }) });
  if (best && best.totalTime) {
    text(ctx, `Best descent so far: ${formatTime(best.totalTime)} · ${best.totalSteps} steps · ${best.totalMotes} motes (${best.difficulty})`,
      VIEW.w / 2, 668, { size: 17, color: "#9fb4d8", align: "center" });
  } else {
    text(ctx, "Keyboard + mouse · works fully offline · progress and best times stay on this device",
      VIEW.w / 2, 668, { size: 16, color: "#8fa3c4", align: "center" });
  }
  return buttons;
}

/** How-to-play overlay: controls, rules, and what everything on screen means. */
export function drawHelp(ctx, { hoverId }) {
  dim(ctx, 0.78);
  panel(ctx, 240, 70, 800, 580, "rgba(9,13,21,0.97)", "rgba(255,196,110,0.5)");
  text(ctx, "HOW TO PLAY", VIEW.w / 2, 118, { size: 38, color: "#ffd873", align: "center", weight: "bold", spacing: 3 });
  const rows = [
    ["Move", "WASD / arrow keys — or click any corridor and the keeper walks the shortest route there."],
    ["Sprint", "Hold SHIFT. Stamina drains, then refills; wardens hear a sprint sooner."],
    ["Goal", "Collect every sun-key (gold, hidden in dead ends), then step into the EXIT portal."],
    ["The map", "The right-hand map fills in as your lantern charts new stone. EXIT is always beacon-marked."],
    ["Wardens", "Ash-grey sentries patrol and chase your light. A catch costs a heart, +10 seconds, and sends you back to the stair."],
    ["Lantern oil", "Oil burns down and your light shrinks. Ember motes (+5) and green flasks (+45) feed it."],
    ["Scoring", "Each depth is timed and step-counted against par. Finish all five depths for the victory ledger."],
    ["Keys", "P / Esc pause · R restart depth · M mute · Enter confirm."],
  ];
  rows.forEach(([label, body], i) => {
    const y = 168 + i * 52;
    text(ctx, label, 300, y, { size: 19, color: "#ffd873", weight: "bold" });
    wrapText(ctx, body, 470, y, 510, 23, { size: 17.5, color: "#e6edf9" });
  });
  return [{ id: "help-back", ...drawButton(ctx, 500, 578, 280, 54, "Back", { primary: true, hover: hoverId === "help-back" }) }];
}

export function drawPause(ctx, { level, hoverId }) {
  dim(ctx, 0.66);
  panel(ctx, 390, 190, 500, 340, "rgba(9,13,21,0.97)", "rgba(255,196,110,0.5)");
  text(ctx, "PAUSED", VIEW.w / 2, 248, { size: 46, color: "#ffd873", align: "center", weight: "bold", spacing: 4 });
  text(ctx, `Depth ${level.depthIndex + 1} · ${level.spec.name} — ${formatTime(level.time)} · ${level.steps} steps · ${exploredPct(level)}% charted`,
    VIEW.w / 2, 296, { size: 18, color: "#d8e2f2", align: "center" });
  return [
    { id: "resume", ...drawButton(ctx, 490, 336, 300, 58, "Resume", { primary: true, hover: hoverId === "resume" }) },
    { id: "restart-depth", ...drawButton(ctx, 490, 408, 300, 54, "Restart this depth (R)", { hover: hoverId === "restart-depth" }) },
    { id: "quit-title", ...drawButton(ctx, 490, 472, 300, 54, "Abandon run", { hover: hoverId === "quit-title" }) },
  ];
}

/** Depth-clear tally: time, steps vs par, motes, charted %, stars, next depth. */
export function drawDepthClear(ctx, { level, result, hoverId, isFinal }) {
  dim(ctx, 0.6);
  panel(ctx, 340, 130, 600, 460, "rgba(9,13,21,0.97)", "rgba(255,216,115,0.65)");
  text(ctx, isFinal ? "THE LAST GATE OPENS" : "DEPTH CLEARED", VIEW.w / 2, 188,
    { size: 42, color: "#ffd873", align: "center", weight: "bold", spacing: 2 });
  text(ctx, `Depth ${level.depthIndex + 1} · ${level.spec.name}`, VIEW.w / 2, 230, { size: 20, color: "#d8e2f2", align: "center" });
  for (let i = 0; i < 3; i++) drawStar(ctx, VIEW.w / 2 - 64 + i * 64, 286, 27, i < result.stars ? "#ffd873" : "rgba(255,216,115,0.2)");
  const rows = [
    ["Time", formatTime(result.time)],
    ["Steps", `${result.steps}  (par ${result.par})`],
    ["Ember motes", `✦ ${result.motes}`],
    ["Map charted", `${result.charted}%`],
    ["Hearts left", "♥".repeat(Math.max(0, result.hearts)) || "—"],
  ];
  rows.forEach(([label, value], i) => {
    const y = 344 + i * 40;
    text(ctx, label, 470, y, { size: 19, color: "#9fb4d8" });
    text(ctx, value, 810, y, { size: 21, color: "#ffffff", align: "right", weight: "bold" });
  });
  return [{
    id: isFinal ? "to-victory" : "next-depth",
    ...drawButton(ctx, 470, 552, 340, 62, isFinal ? "See the victory ledger ▶" : "Descend deeper ▶",
      { primary: true, hover: hoverId === "next-depth" || hoverId === "to-victory", sub: "or press Enter" }),
  }];
}
function drawStar(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.fill();
}

export function drawGameOver(ctx, { level, run, hoverId }) {
  dim(ctx, 0.72);
  panel(ctx, 340, 150, 600, 420, "rgba(14,9,13,0.97)", "rgba(255,106,122,0.55)");
  text(ctx, "THE LANTERN GOES OUT", VIEW.w / 2, 216, { size: 40, color: "#ff8a96", align: "center", weight: "bold" });
  wrapText(ctx,
    `The wardens of ${level.spec.name} caught you for the last time at ${formatTime(level.time)}, ` +
    `${level.steps} steps in, with ${exploredPct(level)}% of the map charted.`,
    420, 272, 440, 28, { size: 19, color: "#f3e9d2" });
  text(ctx, `Depths cleared this run: ${run.depthResults.length} · motes gathered: ${run.totalMotes}`,
    VIEW.w / 2, 372, { size: 18, color: "#d8e2f2", align: "center" });
  return [
    { id: "retry", ...drawButton(ctx, 470, 412, 340, 62, "Try the descent again", { primary: true, hover: hoverId === "retry", sub: "same mazes, fresh hearts" }) },
    { id: "quit-title", ...drawButton(ctx, 510, 490, 260, 52, "Back to title", { hover: hoverId === "quit-title" }) },
  ];
}

/** Victory ledger: per-depth rows plus the run totals that get saved as your best. */
export function drawVictory(ctx, { run, best, isNewBest, hoverId, t }) {
  dim(ctx, 0.58);
  panel(ctx, 300, 78, 680, 564, "rgba(9,13,21,0.97)", "rgba(255,216,115,0.7)");
  drawSunKey(ctx, 392, 140, 40, t);
  drawSunKey(ctx, 888, 140, 40, t + 2);
  text(ctx, "☀  DAWN, AT LAST  ☀", VIEW.w / 2, 140, { size: 44, color: "#ffd873", align: "center", weight: "bold" });
  text(ctx, `All five depths cleared on ${run.difficulty.label} — the lantern keeper walks out into morning.`,
    VIEW.w / 2, 184, { size: 18.5, color: "#d8e2f2", align: "center" });
  run.depthResults.forEach((r, i) => {
    const y = 232 + i * 44;
    text(ctx, `${i + 1}. ${r.name}`, 380, y, { size: 19, color: "#f3e9d2" });
    text(ctx, `${formatTime(r.time)} · ${r.steps} steps · ✦ ${r.motes} · ${"★".repeat(r.stars)}`,
      900, y, { size: 19, color: "#ffffff", align: "right", weight: "bold" });
  });
  ctx.strokeStyle = "rgba(255,216,115,0.5)"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(380, 462); ctx.lineTo(900, 462); ctx.stroke();
  text(ctx, "TOTAL", 380, 494, { size: 20, color: "#ffd873", weight: "bold", spacing: 1.5 });
  text(ctx, `${formatTime(run.totalTime)} · ${run.totalSteps} steps · ✦ ${run.totalMotes} · caught ${run.catches}×`,
    900, 494, { size: 20, color: "#ffe9b0", align: "right", weight: "bold" });
  text(ctx, isNewBest ? "★ New best descent — saved on this device ★"
    : best && best.totalTime ? `Best descent: ${formatTime(best.totalTime)} · ${best.totalSteps} steps (${best.difficulty})` : "",
    VIEW.w / 2, 532, { size: 18, color: "#9fe8cf", align: "center" });
  return [
    { id: "play-again", ...drawButton(ctx, 400, 562, 300, 58, "New descent", { primary: true, hover: hoverId === "play-again", sub: "fresh mazes" }) },
    { id: "quit-title", ...drawButton(ctx, 724, 562, 220, 58, "Title", { hover: hoverId === "quit-title" }) },
  ];
}
