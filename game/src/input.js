// Keyboard and mouse input for Lanterndeep. Keys are tracked as a held-set so diagonal
// movement feels right; mouse positions are converted into the fixed 1280x720 canvas
// space, whatever size the canvas is displayed at.

export function createInput(canvas, view) {
  const held = new Set();
  const input = {
    held,
    mouse: { x: -100, y: -100, down: false },
    /** Desired movement direction from held keys, plus sprint. */
    direction() {
      let x = 0;
      let y = 0;
      if (held.has("a") || held.has("arrowleft")) x -= 1;
      if (held.has("d") || held.has("arrowright")) x += 1;
      if (held.has("w") || held.has("arrowup")) y -= 1;
      if (held.has("s") || held.has("arrowdown")) y += 1;
      return { x, y, sprint: held.has("shift") };
    },
    onKeyDown: null, // (key, event) => void, set by main.js
    onClick: null, // (x, y) => void in canvas space
  };

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    if (!event.repeat) {
      held.add(key === " " ? "space" : key);
      if (input.onKeyDown) input.onKeyDown(key === " " ? "space" : key, event);
    }
  });
  window.addEventListener("keyup", (event) => {
    const key = event.key.toLowerCase();
    held.delete(key === " " ? "space" : key);
  });
  window.addEventListener("blur", () => held.clear());

  const toCanvas = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * view.w,
      y: ((event.clientY - rect.top) / rect.height) * view.h,
    };
  };
  canvas.addEventListener("mousemove", (event) => { Object.assign(input.mouse, toCanvas(event)); });
  canvas.addEventListener("mousedown", (event) => {
    Object.assign(input.mouse, toCanvas(event), { down: true });
    canvas.focus();
    if (input.onClick) input.onClick(input.mouse.x, input.mouse.y);
  });
  window.addEventListener("mouseup", () => { input.mouse.down = false; });
  canvas.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    if (!touch) return;
    event.preventDefault();
    Object.assign(input.mouse, toCanvas(touch), { down: true });
    if (input.onClick) input.onClick(input.mouse.x, input.mouse.y);
  }, { passive: false });
  return input;
}

/** Which drawn button (if any) contains a canvas-space point. */
export function hitButton(buttons, x, y) {
  return buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
}
