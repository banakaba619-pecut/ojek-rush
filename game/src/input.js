// Keyboard, mouse and pointer input. Held keys give a steering direction; one-shot
// presses (start or restart, pause, mute) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost and never counted twice.
// The mouse steers too: the bike chases the pointer's x while the pointer is down
// or moving over the canvas.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let actions = 0;
  let mouseX = null;
  let mouseActive = false;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
    mouseActive = false;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    mouseX = event.clientX;
    mouseActive = true;
  });
  target.addEventListener('pointermove', (event) => {
    mouseX = event.clientX;
    mouseActive = true;
  });
  target.addEventListener('pointerup', () => {
    mouseActive = false;
  });
  target.addEventListener('pointerleave', () => {
    mouseActive = false;
  });

  return {
    /** -1 for left, 1 for right, 0 for neither or both. */
    directionX() {
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    /** -1 for up, 1 for down, 0 for neither or both. */
    directionY() {
      return (down ? 1 : 0) - (up ? 1 : 0);
    },
    /** The pointer's x in CSS pixels, or null when the pointer is not steering. */
    pointerX() {
      return mouseActive ? mouseX : null;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
