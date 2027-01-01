// Every way of steering, reduced to one small state: move (x right, y forward, length ≤ 1), look deltas in radians, a few buttons.
// Pointer lock is preferred; where it is refused (embedded frames, some browsers) holding the mouse button and dragging looks around.
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] }, LOOK = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], PageUp: [0, -1], PageDown: [0, 1] };

export class Input extends EventTarget {
  constructor(canvas) {
    super(); this.canvas = canvas; this.keys = new Set(); this.move = { x: 0, y: 0 }; this.dx = 0; this.dy = 0; this.sensitivity = 1; this.invertY = false; this.enabled = false; this.locked = false; this.dragging = false; this.sprint = false; this.crouch = false; this.crouchDownAt = 0; this.touch = null; this.padButtons = []; this.lockWanted = false; this.lockRefused = false; this.everLocked = false; this.asking = false; this.tries = 0; this.lastDevice = 'keyboard'; this.finger = false; this.driving = false; this.horn = this.brake = false;
    const on = (t, e, f, o) => { t.addEventListener(e, f, o); (this.off ??= []).push(() => t.removeEventListener(e, f, o)); };
    on(window, 'keydown', e => this.key(e, true)); on(window, 'keyup', e => this.key(e, false)); on(window, 'blur', () => this.release());
    // A locked pointer freezes the coordinates of every touch as well, so a finger always lets go of it (laptops with touch screens have both).
    on(window, 'pointerdown', e => { this.finger = e.pointerType === 'touch'; if (this.finger && (this.locked || this.asking)) this.unlock(); }, true);
    on(window, 'pointermove', e => { if (this.finger && e.pointerType === 'mouse' && Math.abs(e.movementX) + Math.abs(e.movementY) > 3) { this.finger = false; if (this.enabled && !this.locked) this.emit('mouseback'); } }, true);
    on(document, 'pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; this.asking = false; if (this.locked) { this.lockRefused = false; this.everLocked = true; this.tries = 0; if (this.finger) { this.locked = false; this.unlock(); return; } } if (was !== this.locked) this.emit('lock', { locked: this.locked }); });
    on(document, 'pointerlockerror', () => this.refused());
    on(document, 'mousemove', e => { if (!this.enabled || !(this.locked || this.dragging)) return; const m = e.movementX, n = e.movementY; if (Math.abs(m) > 400 || Math.abs(n) > 400) return; this.dx += m * .0021 * this.sensitivity; this.dy += n * .0021 * this.sensitivity; this.lastDevice = 'keyboard'; });       // some drivers report one absurd jump after locking
    on(canvas, 'mousedown', e => { if (!this.enabled) return; if (this.locked) { if (e.button === 0) { if (this.driving) this.click = true; else this.emit('interact'); } return; } if (e.button === 0) { this.dragging = true; this.tries = 0; if (!this.lockRefused || this.everLocked) this.lock(); } });
    on(window, 'mouseup', () => { this.dragging = this.click = false; }); on(canvas, 'contextmenu', e => e.preventDefault());
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  /** Must be called from a user gesture. Never throws. Does nothing when that gesture was a finger. */
  lock() { if (this.finger) { this.lockWanted = false; return; } this.lockWanted = this.asking = true; try { if (!this.canvas.requestPointerLock) this.refused(); else this.canvas.requestPointerLock()?.catch?.(() => this.refused()); } catch { this.refused(); } }
  /** Browsers say no for about a second after Esc, and some frames always do. The first kind is worth asking again. */
  refused() {
    if (!this.asking) return; this.asking = false; if (this.everLocked && this.tries++ < 3) { setTimeout(() => { if (this.lockWanted && !this.locked && this.enabled) this.lock(); }, 600); return; }
    this.lockRefused = true; this.emit('lockrefused');
  }
  unlock() { this.lockWanted = false; if (document.pointerLockElement) try { document.exitPointerLock(); } catch { /* already gone */ } }
  key(e, down) {
    if (e.target?.closest?.('input,select,textarea')) return; const c = e.code; if (this.enabled && (MOVE[c] || LOOK[c] || c === 'Tab' || c === 'Space')) e.preventDefault();
    if (down && e.repeat) return; down ? this.keys.add(c) : this.keys.delete(c); this.lastDevice = 'keyboard'; if (down) this.finger = false; if (c === 'Escape' && down && !this.locked) { this.emit('pause'); return; } if (!this.enabled) return;
    // crouch: a tap toggles, holding works like holding
    if (c === 'KeyC' && !this.driving) { if (down) { this.crouchDownAt = performance.now(); this.crouchWas = this.crouch; this.crouch = true; } else if (this.crouchWas || performance.now() - this.crouchDownAt > 280) this.crouch = false; }
    if (!down) return; if (c === 'KeyE' || c === 'KeyF' || c === 'Enter') this.emit('interact'); else if (c === 'KeyQ' || c === 'Tab') this.emit('pass'); else if (c === 'KeyM') this.emit('map'); else if (c === 'KeyP') this.emit('pause');
  }
  release() { if (this.keys.has('KeyC') && !this.crouchWas) this.crouch = false; this.keys.clear(); this.dragging = this.click = false; this.dx = this.dy = 0; }
  /** Call once per frame before reading. */
  poll(dt) {
    let x = 0, y = 0; for (const k of this.keys) { const m = MOVE[k], l = LOOK[k]; if (m) { x += m[0]; y += m[1]; } if (l && this.driving && !l[1]) x += l[0]; else if (l) { this.dx += l[0] * 1.9 * dt * this.sensitivity; this.dy += l[1] * 1.2 * dt * this.sensitivity; } } this.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); let analog = 1;
    this.horn = this.keys.has('KeyH') || !!this.click; this.brake = this.keys.has('Space');                                        // only a car has these
    const t = this.touch; if (t) { this.horn ||= !!t.horn; this.brake ||= !!t.brake; if (Math.hypot(t.move.x, t.move.y) > .02) { x = t.move.x; y = t.move.y; this.lastDevice = 'touch'; } this.dx += t.look.dx * .0052 * this.sensitivity; this.dy += t.look.dy * .0052 * this.sensitivity; t.look.dx = t.look.dy = 0; if (t.sprint) this.sprint = true; if (t.crouch !== undefined && t.crouch !== this.touchCrouch) { this.touchCrouch = t.crouch; this.crouch = t.crouch; } }
    let pad = null; try { pad = [...navigator.getGamepads?.() ?? []].find(p => p && p.connected && p.mapping === 'standard'); } catch { /* a frame without permission for gamepads throws */ }
    if (pad) {
      const dz = v => { const a = Math.abs(v); return a < .14 ? 0 : Math.sign(v) * (a - .14) / .86; }, lx = dz(pad.axes[0]), ly = -dz(pad.axes[1]), rx = dz(pad.axes[2]), ry = dz(pad.axes[3]); if (lx || ly) { x = lx; y = ly; this.lastDevice = 'gamepad'; } if (this.enabled && (rx || ry)) { this.dx += Math.sign(rx) * rx * rx * 3.1 * dt * this.sensitivity; this.dy += Math.sign(ry) * ry * ry * 2.2 * dt * this.sensitivity; this.lastDevice = 'gamepad'; }
      const b = pad.buttons.map(q => q.pressed), hit = i => b[i] && !this.padButtons[i]; if (b.some(Boolean)) this.lastDevice = 'gamepad'; if (hit(0) || (hit(2) && !this.driving)) this.emit('interact'); if (this.driving) { const q = i => pad.buttons[i]?.value || 0, gas = q(7) - q(6); if (Math.abs(gas) > .04) { y = gas; this.lastDevice = 'gamepad'; } else if (ly) y = 0; if (b[2]) this.horn = true; if (b[1]) this.brake = true; } else if (hit(1) && this.enabled) this.crouch = !this.crouch; if (hit(3)) this.emit('pass'); if (hit(8)) this.emit('map'); if (hit(9)) this.emit('pause'); if (b[4] || b[5] || (b[7] && !this.driving) || b[10]) this.sprint = true; this.padButtons = b;
    }
    const l = Math.hypot(x, y); if (this.driving) { x = Math.max(-1, Math.min(1, x)); y = Math.max(-1, Math.min(1, y)); } else if (l > 1) { x /= l; y /= l; } this.move.x = this.enabled ? x * analog : 0; this.move.y = this.enabled ? y * analog : 0; if (!this.enabled) this.dx = this.dy = 0; return this;
  }
  takeLook(out) { out.x = this.dx; out.y = this.dy * (this.invertY ? -1 : 1); this.dx = this.dy = 0; return out; }
  dispose() { this.off.forEach(f => f()); }
}
