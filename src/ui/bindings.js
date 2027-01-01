// What does what on each device. The controls summary, the prompts and the game's input all read this one table,
// so the screen can never promise a key that does nothing. `keys` are KeyboardEvent.code values (position, not letter).
export const BINDINGS = {
  move:     { label: 'Walk',          keys: ['KeyW', 'KeyA', 'KeyS', 'KeyD'], pad: ['LS'], alt: ['ArrowUp', 'ArrowDown'] },
  look:     { label: 'Look',          keys: ['Mouse', 'ArrowLeft', 'ArrowRight'], pad: ['RS'], alt: ['PageUp', 'PageDown'] },
  sprint:   { label: 'Run',           keys: ['ShiftLeft'], pad: ['LB'], alt: ['ShiftRight'] },
  crouch:   { label: 'Crouch',        keys: ['KeyC'],      pad: ['B'] },
  interact: { label: 'Use',           keys: ['KeyE'],      pad: ['A'], alt: ['KeyF'] },
  pass:     { label: 'Boarding pass', keys: ['KeyQ'],      pad: ['Y'], alt: ['Tab'] },
  map:      { label: 'Map',           keys: ['KeyM'],      pad: ['View'] },
  pause:    { label: 'Pause',         keys: ['Escape'],    pad: ['Start'], alt: ['KeyP'] },
};
/** Standard-mapping button indices for the names used above. */
export const PAD_BUTTON = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, Back: 8, Start: 9, L3: 10, R3: 11, Up: 12, Down: 13, Left: 14, Right: 15 };

const CAPS = {
  ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', Escape: 'Esc', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Mouse: 'Mouse',
  ArrowUp: '\u2191', ArrowDown: '\u2193', ArrowLeft: '\u2190', ArrowRight: '\u2192',
};
let layout = null;
/** What is printed on that key: "KeyW" is Z on a French keyboard where the browser can tell us, W otherwise. */
export function capOf(code) {
  if (CAPS[code]) return CAPS[code];
  const printed = layout?.get(code);
  return printed ? printed.toUpperCase() : code.replace(/^(Key|Digit)/, '');
}
/** Ask for the real keyboard layout (Chromium only, and often refused inside frames). Resolves true if labels changed. */
export async function readLayout() {
  try { layout = await navigator.keyboard?.getLayoutMap?.() ?? null; } catch { layout = null; }
  return !!layout && layout.get('KeyW') !== 'w';
}
