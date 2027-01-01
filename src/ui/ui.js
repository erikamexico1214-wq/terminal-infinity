// TERMINAL ∞, everything that is not the terminal: sign, ticket, head-up display, menus, ending, and whatever is in the player's hand.
//
//   const ui = new UI(document.getElementById('ui'));        // after loadFonts(), over the canvas
//   ui.addEventListener('start', () => { input.lock(); audio.resume(); });      // still inside the click
//   ui.setLoading(.4, 'Laying the carpet'); … ui.setReady();
//
// Events are CustomEvents. start, resume, restart, title and pause also have a default action (change to the matching
// screen); call event.preventDefault() to take over and drive the screens with the methods instead. The sound of a button
// is emitted after its event: by then a 'start' or 'resume' handler has woken the audio that is going to play it.
import { el, settle } from './dom.js';
import { icon } from './theme.js';
import { installStyles } from './styles.js';
import { BINDINGS, readLayout } from './bindings.js';
import { Captions, Hud } from './hud.js';
import { BoardingPass, heading, metres } from './pass.js';
import { TerminalMap } from './map.js';
import { Reader } from './reader.js';
import { Ending, Pause, Title } from './screens.js';
import { Lids, PartTwo } from './field.js';
import { Settings, SettingsSheet } from './settings.js';
import { Touch } from './touch.js';
import { PadNav } from './padnav.js';

export { BINDINGS, PAD_BUTTON } from './bindings.js';
export { CRYSTALS, COLOR } from './theme.js';
export { DEFAULTS as DEFAULT_SETTINGS } from './settings.js';
export { heading, metres };

const FACES = ['Inter500', 'Inter700', 'B612 Mono400', 'B612 Mono700'];
const FOCUSABLE = 'button:not([tabindex="-1"]), input:not([tabindex="-1"])';
const DEVICE = { keyboard: 'keys', mouse: 'keys', gamepad: 'pad' };          // other people's names for the same things
const NO_WAY = { machine: null };
/** How a thing sounds when it is picked up, and when it is put down if that is different: paper, unless it says something else. */
const RUSTLE = { phone: ['touch'], tag: ['touch'], screen: [null], slip: [null, 'paper'] }, PAPER = ['paper'];          // the till and the computers make their own noise
const rustle = (kind, up) => { const s = RUSTLE[kind] || PAPER; return up || s.length < 2 ? s[0] : s[1]; };
const query = q => { try { return matchMedia(q); } catch { return { matches: false }; } };
const bound = (action, code) => BINDINGS[action].keys.includes(code) || !!BINDINGS[action].alt?.includes(code);

export class UI extends EventTarget {
  /**
   * @param {HTMLElement} rootElement  positioned element covering the game canvas
   * @param {object}  [options]
   * @param {boolean} [options.touch]       force (true) or forbid (false) the thumb controls; by default a coarse pointer decides
   * @param {string}  [options.storageKey]  localStorage key of the settings
   * @param {object}  [options.defaults]    settings for a first visit, over DEFAULT_SETTINGS
   * @param {boolean} [options.hudKeys]     false: the game handles Esc, P, M, Q and Tab itself while walking
   * @param {boolean} [options.grab]        true: the UI takes clicks and drags on the view while the pointer is not locked
   *                                        ('lock' event, takeLook()); by default they reach the canvas and the UI only shows the hint
   */
  constructor(rootElement, options = {}) {
    super();
    this.options = { hudKeys: true, grab: false, storageKey: 'terminal-infinity.settings.v1', ...options };
    this.calmQuery = query('(prefers-reduced-motion: reduce)');
    this.coarse = query('(pointer: coarse)');
    this.removeStyles = installStyles();
    this.timers = new Set();
    this.abort = new AbortController();
    this.state = 'title'; this.openedAt = 0;
    this.ready = false; this.leaving = false; this.sheetOpen = false;
    this.pointer = 'locked'; this.device = ''; this.padId = ''; this.driving = this.taught = false;
    /** Live input from thumbs (and from drags, with options.grab). The game reads it every frame and zeroes the look. */
    this.touch = { active: false, move: { x: 0, y: 0 }, look: { dx: 0, dy: 0 }, sprint: false, crouch: false, interact: false, brake: false, horn: false };
    this.settings = new Settings(this.options.storageKey, this.calmQuery.matches, options.defaults);

    // back to front: the hand, the display, the veil, the words, the screens
    this.box = el('div.ti'); this.inner = el('div.ti-in'); this.box.append(this.inner);
    this.grab = el('div.ti-grab', { onpointerdown: e => this.onGrab(e) });
    this.inner.append(this.grab);
    this.hud = new Hud(this.inner);
    const hooks = { sound: (n, o) => this.sound(n, o), reduced: () => this.calm };
    this.pass = new BoardingPass(this.inner, hooks); this.map = new TerminalMap(this.inner, hooks); this.reader = new Reader(this.inner, hooks); this.hasMap = false;
    for (const p of [this.map, this.reader]) this.inner.insertBefore(p.view, this.hud.root);                     // they are large: the verb lies on them
    this.two = new PartTwo(); this.grab.after(this.two.root);                                                   // they stand in the picture: whatever one holds is nearer
    this.hint = el('div.ti-hint', { role: 'status', html: icon('mouse') });
    this.hint.append(this.hintText = el('span'));
    this.inner.append(this.hint);
    this.thumbs = new Touch(this.inner, this.touch, { action: (name, pressed) => this.onThumb(name, pressed), passKey: (down, at) => this.passKey(down, at), mapKey: (down, at) => this.mapKey(down, at) });
    this.lids = new Lids(); this.veil = el('div.ti-fade'); this.inner.append(this.lids.root, this.veil);
    this.captions = new Captions(this.inner);

    const sound = n => this.sound(n), settings = () => this.openSettings();
    this.title = new Title({ start: () => this.leave(), settings, flashing: () => this.change('reduceFlashing', !this.settings.values.reduceFlashing) });
    this.title.onopen = () => { this.ready = true; if (this.state === 'title' && !this.sheetOpen) sound('print'); };
    this.pause = new Pause({ resume: () => this.resume(), settings, restart: () => this.restart(), title: () => this.quit(), sound });
    this.ending = new Ending({ again: () => this.restart(), title: () => this.quit() });
    this.sheet = new SettingsSheet(this.settings, { change: (k, v) => this.change(k, v), close: () => this.closeSettings() });
    this.screens = { title: this.title.root, pause: this.pause.root, ending: this.ending.root };
    for (const s of Object.values(this.screens)) { s.inert = true; this.inner.append(s); }
    this.inner.append(this.sheet.root);
    this.root = rootElement; this.rootEvents = rootElement.style.pointerEvents; rootElement.style.pointerEvents = 'none';      // the canvas under it still needs the mouse
    rootElement.append(this.box);

    this.padnav = new PadNav({
      move: d => this.moveFocus(d), adjust: d => this.adjust(d), back: () => this.back(),
      press: () => { const at = document.activeElement; if (this.layer?.contains(at)) at.click(); else this.moveFocus(1); },
      start: () => { if (this.state === 'pause') this.resume(); else if (this.state === 'title') this.leave(); },
      active: id => { this.box.classList.add('kbd'); this.setDevice('pad', id); },
    });
    this.listen(); this.awaitType(); this.measure(); this.applySettings();      // awaitType first: nothing has been styled yet, so nothing has to fade
    const pad = PadNav.first(), thumbs = options.touch ?? this.coarse.matches;
    this.setDevice(thumbs ? 'touch' : pad ? 'pad' : 'keys', pad?.id);
    this.showTitle();
    readLayout().then(changed => { if (changed && !this.abort.signal.aborted) { const d = this.device; this.device = ''; this.setDevice(d); } });
  }

  // --- plumbing -------------------------------------------------------------------------------------------------
  get calm() { return this.calmQuery.matches; }
  get menuOpen() { return this.state !== 'hud' || this.sheetOpen; }
  get passUp() { return this.pass.up; }
  get mapUp() { return this.map.up; }
  get thingUp() { return this.reader.up; }
  /** Is there anything in the player's hand? */
  get holding() { return this.pass.up || this.map.up || this.reader.up; }
  /** The layer that has the keyboard, if any. */
  get layer() { return this.sheetOpen ? this.sheet.root : this.screens[this.state] || null; }

  /** @returns {boolean} false if a listener called preventDefault() */
  emit(name, detail = {}, cancelable = false) { return this.dispatchEvent(new CustomEvent(name, { detail, cancelable })); }
  sound(name, options) { this.emit('sound', { name, options }); }
  /** The sign is drawn, but every other word waits for its typeface: letters that change shape under your eyes look broken. */
  awaitType(since = performance.now()) {
    const here = new Set(); document.fonts?.forEach(f => here.add(f.family.replace(/["']/g, '') + f.weight));
    const wait = !!document.fonts && !FACES.every(f => here.has(f)) && performance.now() - since < 3000;
    this.box.classList.toggle('untyped', wait);
    if (wait) this.after(40, () => this.awaitType(since)); else this.after(50, () => { this.pass.prepare(); this.map.changed(); });      // painted now, while nobody is walking
  }
  after(ms, fn) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); this.timers.add(t); return t; }

  listen() {
    const on = (target, type, fn, o) => target.addEventListener(type, fn, { signal: this.abort.signal, ...o });
    on(window, 'keydown', e => this.onKey(e), { capture: true });
    on(window, 'keyup', e => { if (!this.options.hudKeys) return; if (bound('pass', e.code)) this.passKey(false, e.timeStamp); else if (bound('map', e.code)) this.mapKey(false, e.timeStamp); }, { capture: true });
    on(window, 'pointerdown', e => {
      this.box.classList.remove('kbd');
      if (this.options.touch !== undefined) return;
      this.setDevice(e.pointerType === 'mouse' ? 'keys' : 'touch');
    }, { capture: true });
    on(window, 'pointermove', e => {
      if (this.device === 'pad' && e.pointerType === 'mouse' && Math.abs(e.movementX) + Math.abs(e.movementY) > 3) this.setDevice('keys');
    }, { passive: true });
    on(window, 'gamepadconnected', e => {
      if (this.device !== 'touch') this.setDevice('pad', e.gamepad.id);
      this.padnav.run(this.menuOpen);
      // menus poll the pad themselves; while walking it is enough to notice now and then that somebody picked it up again
      this.padWatch ||= setInterval(() => { const p = !this.menuOpen && this.device === 'keys' && PadNav.busy(); if (p) this.setDevice('pad', p.id); }, 250);
    });
    on(window, 'gamepaddisconnected', () => { if (this.device === 'pad') this.setDevice(this.coarse.matches ? 'touch' : 'keys'); });
    on(window, 'pagehide', () => this.settings.save());
    on(document, 'visibilitychange', () => { if (document.hidden) this.askPause('hidden'); });
    // the yellow row is both hover and focus: one selection, whoever moves it
    on(this.box, 'pointerover', e => {
      const row = e.pointerType === 'mouse' && e.target.closest?.('.ti-row:not(.ti-ask), .ti-ask button');
      if (row && row !== document.activeElement) row.focus({ preventScroll: true });
    });
    on(this.box, 'focusin', e => { if (e.target.matches('.ti-row, .ti-ask button, .ti-sheet input, .ti-sheet button')) this.sound('hover'); });
    on(this.box, 'contextmenu', e => e.preventDefault());
    this.sizes = new ResizeObserver(() => this.measure()); this.sizes.observe(this.box);
  }

  measure() {
    const w = this.box.clientWidth, h = this.box.clientHeight; if (!w || !h) return;
    this.hud.width = w; this.hud.guideX = NaN;
    for (const p of [this.pass, this.map, this.reader]) p.resize(w, h, window.devicePixelRatio || 1);
    this.thumbs.home(w, h);
  }

  /** Which hands are on the game: 'keys', 'pad' or 'touch'. Follows the player by itself; call it only to overrule that. */
  setDevice(device, padId = this.padId) {
    device = DEVICE[device] || device; if (device === this.device && padId === this.padId) return;
    this.device = device; this.padId = padId || ''; this.box.dataset.device = device; this.touch.active = device === 'touch';
    this.title.setDevice(device, this.padId); this.pause.setDevice(device, this.padId);
    this.hud.setDevice(device, this.padId); this.sheet.setDevice(device);
    if (device !== 'touch') this.thumbs.release();
    this.setPointerState(this.pointer); this.padnav.run(this.menuOpen);
  }

  // --- screens ----------------------------------------------------------------------------------------------------
  go(state) {
    this.closeSettings(true); this.pause.settleAsk();
    this.state = state; this.box.dataset.state = state; this.openedAt = performance.now(); this.leaving = false; for (const p of [this.pass, this.map, this.reader]) p.hold(state === 'pause');
    for (const [name, node] of Object.entries(this.screens)) { node.classList.toggle('on', name === state); node.inert = name !== state; }
    if (state === 'hud') { if (this.box.contains(document.activeElement)) document.activeElement.blur(); }
    else { this.thumbs.release(state !== 'pause'); this.passPressed = this.mapPressed = false; }
    this.setPointerState(this.pointer); this.padnav.run(this.menuOpen);
  }
  /** Hand the focus to a freshly opened layer, unless somebody has already moved it inside. */
  focus(node, ms = 30) {
    this.after(ms, () => { const l = this.layer; if (l?.contains(node) && !l.contains(document.activeElement)) node.focus({ preventScroll: true }); });
  }

  /** p 0..1, label names what is arriving ("Laying the carpet"). */
  setLoading(p, label) { this.title.setLoading(p, label); }
  setReady() { this.title.setReady(); this.pass.prepare(); if (this.device !== 'touch') this.focus(this.title.ticket); }
  /** Nothing can be drawn (any more). The ticket says so and cannot be used, unless `retry` gives it something to do. */
  setError(title = 'Gate closed', message = 'This browser cannot draw the terminal. It needs WebGL 2.', retry = null) { this.ready = false; this.title.fail(title, message, retry); }

  showTitle() {
    this.go('title'); this.setDriving(false, true); this.title.tear(false); this.partTwo(false, { instant: true }); this.eyelids(1); this.lower(); this.hud.reset(); this.caption(null);
    if (this.title.ready && this.device !== 'touch') this.focus(this.title.ticket);
  }
  showHUD() { if (this.state !== 'hud') this.go('hud'); }
  /** Only while walking; from anywhere else it does nothing, so it is safe to call whenever the pointer lock is lost. */
  showPause() { if (this.state !== 'hud') return; this.go('pause'); this.focus(this.pause.resume); }
  hidePause() { if (this.state === 'pause') this.go('hud'); }
  /**
   * stats: { time (s), distance (m), gates, noticed, read, order: [crystal ids, first found first] }
   * The other ending: also { kind: 'sold', sold: [ids in the order they were sold], paid: how many the Machine had been given }. Its heading is partTwo().
   */
  showEnding(stats) {
    this.setDriving(false, true); this.partTwo(stats?.kind === 'sold');
    this.ending.set(stats, Math.min(2, window.devicePixelRatio || 1));
    this.lower(); this.hud.reset(); this.caption(null); this.go('ending');
    this.focus(this.ending.go, this.calm ? 50 : 1500);                      // after the words have been read
  }
  /** Forget the run: empty pass, no map, empty lozenges, no captions. Settings stay. */
  reset() { this.setDriving(false, true); this.taught = false; this.partTwo(false, { instant: true }); this.eyelids(1); this.lower(); this.pass.set({ stamps: [0, 0, 0, 0, 0], machine: null }); this.giveMap(false); this.map.reset(); this.hud.reset(); this.caption(null); this.thumbs.release(true); }

  leave() {
    if (!this.ready || this.leaving || this.state !== 'title') return;
    this.leaving = true;
    const board = () => {
      const mine = this.emit('start', {}, true);                            // first, because pointer lock and audio need the click itself
      this.sound('tear'); this.title.tear(true);
      if (mine) this.after(this.calm ? 60 : 560, () => { if (this.state === 'title') this.showHUD(); });
    };
    // somebody who boards while the title is still fading in is not kept waiting, but whoever awaits that fade goes first
    if (this.veilDone) { this.veilDone(); queueMicrotask(board); } else board();
  }
  /** Pause as if the player had asked for it: 'pause' is emitted first. For buttons only the game can see, like Start on a gamepad. */
  askPause(reason = 'button') { if (this.state === 'hud' && this.emit('pause', { reason }, true)) this.showPause(); }
  resume() { if (this.state === 'pause') this.choose('resume', () => this.hidePause()); }
  restart() { this.choose('restart', () => { this.reset(); this.showHUD(); }); }
  quit() { this.choose('title', () => this.showTitle()); }
  /** A choice that leads away from this screen. A game that takes over may fade for a while first; meanwhile the menu is spent. */
  choose(name, act) {
    if (this.leaving) return; const from = this.state, menu = this.screens[from];
    const mine = this.emit(name, { from }, true); this.sound('press');
    if (mine) act(); else if (this.state === from) {
      this.leaving = true; menu.inert = true;
      this.after(6000, () => { if (this.leaving && this.state === from) { this.leaving = false; menu.inert = this.sheetOpen; } });      // it changed its mind
    }
  }

  openSettings() {
    if (this.sheetOpen) return; this.opener = document.activeElement; this.sheetOpen = true; this.sound('press');
    const under = this.screens[this.state]; if (under) under.inert = true;
    this.sheet.refresh(); this.sheet.root.inert = false; settle(this.sheet.root); this.sheet.root.classList.add('on');
    this.padnav.run(true); this.focus(this.sheet.root.querySelector('input'));
  }
  closeSettings(silent) {
    if (!this.sheetOpen) return; this.sheetOpen = false; this.settings.save();
    this.sheet.root.classList.remove('on'); this.sheet.root.inert = true;
    const under = this.screens[this.state]; if (under) under.inert = false;
    if (!silent) { this.sound('back'); if (this.opener) this.focus(this.opener); }
    this.padnav.run(this.menuOpen);
  }

  // --- while walking ----------------------------------------------------------------------------------------------------
  /** Verb for the thing in front of you, or null. 'Take the crystal' */
  setPrompt(verb, action = 'interact', bright = false) { this.hud.setPrompt(verb || null, action, bright); this.thumbs.setPrompt(!!verb && action === 'interact'); }
  /** { carried: [bool x5], deposited: [bool x5], sold?: [bool x5], hold?: true to keep the lozenges up }. Also stamps, punches and cancels the pass. */
  setCrystals(state) {
    const news = this.hud.setCrystals(state, this.state !== 'hud'); if (news) this.captions.live.textContent = news;
    this.pass.set({ stamps: [0, 1, 2, 3, 4].map(i => state.sold?.[i] ? 3 : state.deposited?.[i] ? 2 : state.carried?.[i] ? 1 : 0) });
  }
  /** Bring the lozenges up for a few seconds without a change. */
  showCrystals(seconds) { this.hud.showCrystals(seconds); }
  /** 0..1; the hairline appears only while tired. */
  setStamina(v) { this.hud.setStamina(v); }
  /** { bearing: radians from straight ahead, + right; distance: metres; label } or null. Feeds the pass as well. */
  setGuide(guide) {
    this.hud.setGuide(guide);
    if (guide) { this.way ||= { machine: null }; this.way.machine = guide; this.pass.set(this.way); } else this.pass.set(NO_WAY);
  }
  /** Any of { name, from, to, gate, seat, flight, date, group, stamps: [0|1|2|3 x5], machine: {bearing, distance, label}|null }; a stamp is none, there, paid in or sold */
  setPass(data) { this.pass.set(data); }

  /** Raise or lower the pass. Returns whether it is up. */
  togglePass(on = !this.pass.up, instant = false) {
    on = !!on && this.state === 'hud'; if (on === this.pass.up) return on;
    if (on) { this.lower('pass'); this.hud.hideCrystals(); }                // the pass says the same thing, larger
    this.pass.raise(on, instant); this.box.classList.toggle('reading', on); this.sound(on ? 'paper-up' : 'paper-down');
    this.emit('pass', { up: on }); return on;
  }
  /** Two hands, one thing at a time: put away whatever is up, except one. */
  lower(except) { if (except !== 'pass') this.lowerPass(); if (except !== 'map') this.toggleMap(false); if (except !== 'thing') this.lowerThing(); }
  lowerPass() { if (this.pass.up) { this.pass.raise(false); this.box.classList.remove('reading'); this.emit('pass', { up: false }); } }
  /** Feed any device's boarding-pass button here: a tap toggles, a hold only peeks. `at` is when it happened (event.timeStamp). */
  passKey(down, at = performance.now()) {
    if (this.state !== 'hud') return;
    if (down) { if (this.passPressed) return; this.passPressed = true; this.passAt = at; this.passWas = this.pass.up; this.togglePass(true); return; }
    if (!this.passPressed) return; this.passPressed = false;
    if (this.passWas || at - this.passAt > 260) this.togglePass(false);
  }
  /**
   * At the wheel, or on foot again. Other things under the thumbs, other keys in the pause menu, no dot, no breath; the first time in a run the keys are told in
   * the corner. Call it once the player has sat down, and when they are out. silent: nobody got out, the run is over.
   */
  setDriving(on, silent = false) {
    on = !!on; if (on === this.driving) return; this.driving = on; this.box.classList.toggle('driving', on); this.thumbs.setDriving(on); this.pause.setDriving(on);
    if (!silent) this.captions.live.textContent = on ? 'You are driving.' : 'You have got out.';
    if (!on) this.hud.drive(0); else if (!this.taught && this.state === 'hud') { this.taught = true; this.hud.drive(); }
  }
  // ---- the map, and things that belong to somebody else
  /** From now on there is a map to look at, or there is none any more. */
  giveMap(on) { this.hasMap = !!on; this.box.classList.toggle('hasmap', this.hasMap); if (!on) this.toggleMap(false, true); }
  /** Print the sheet before anybody asks for it, so that the first one comes as quickly as the next. Call setMap() first. */
  prepareMap() { this.map.prepare(); }
  /** See TerminalMap.set(): where everything is, and the car ({ x, z } or null) with it, every frame while mapUp. */
  setMap(state) { this.map.set(state); }
  /** Raise or lower the map. Returns whether it is up. */
  toggleMap(on = !this.map.up, instant = false) {
    on = !!on && this.state === 'hud' && this.hasMap; if (on === this.map.up) return on;
    if (on) { this.lower('map'); this.hud.hideCrystals(); this.hud.tip(null); this.emit('map', { up: true }); }                 // whoever listens sets the map before it is raised
    this.map.raise(on, instant); this.box.classList.toggle('mapping', on); this.thumbs.map.setAttribute('aria-pressed', String(on)); if (!instant) this.sound('map', { up: on }); if (on) this.captions.live.textContent = this.map.words(); else this.emit('map', { up: false }); return on;
  }
  /** Like passKey(): a tap toggles, a hold only peeks. */
  mapKey(down, at = performance.now()) {
    if (this.state !== 'hud') return; if (down && !this.hasMap) { this.tip('You have no map. The yellow stands do.'); return; }
    if (down) { if (this.mapPressed) return; this.mapPressed = true; this.mapAt = at; this.mapWas = this.map.up; this.toggleMap(true); return; }
    if (!this.mapPressed) return; this.mapPressed = false; if (this.mapWas || at - this.mapAt > 260) this.toggleMap(false);
  }
  /** Pick something up and look at it: a kind of reader.js and its data from world/messages.js. */
  showThing(kind, data) {
    if (this.state !== 'hud') return; this.lower('thing'); this.hud.hideCrystals(); this.reader.show(kind, data); this.box.classList.add('using'); this.held = kind; const s = rustle(kind, true); if (s) this.sound(s, { up: true }); this.captions.live.textContent = this.reader.words();
  }
  /** instant: nobody puts it down, it is simply gone. */
  lowerThing(instant = false) { if (!this.reader.up) return; const s = rustle(this.held, false); this.reader.raise(false, instant); this.box.classList.remove('using'); if (s && !instant) this.sound(s, { up: false, soft: true }); }
  /** One line in the corner, with the key it is about ('map', 'pass') or none. */
  tip(text, action, seconds) { if (this.state === 'hud') this.hud.tip(text, action, seconds); }
  /** For people who are listening rather than looking: what a screen in the hall has just answered, line by line. A line that begins small goes on with the sentence before it. */
  tell(lines) { this.captions.live.textContent = lines.reduce((s, t) => s + (/[.?!]$/.test(s) || !/^[\p{Lu}\d]/u.test(t) ? ' ' : '. ') + t).replace(/[^.?!]$/, '$&.').replace(/ ?\u221e/g, ' infinity'); }

  /** Optional, every frame: radians the view turned to the right and down, walking speed in m/s. Paper lags behind the hand. */
  swayPass(yaw, pitch, speed) { const bob = this.settings.values.headBob; this.pass.sway(yaw, pitch, speed, bob); this.map.sway(yaw, pitch, speed, bob); this.reader.sway(yaw, pitch, speed, bob); }
  /** Optional, every frame while passUp: the 18 floats of World.ambientAt() where the player stands, or a colour (1, 1, 1 under the tubes). */
  setPassLight(r, g, b) { this.pass.setLight(r, g, b); }
  /** The same for everything one can hold. */
  setHeldLight(r, g, b) { this.pass.setLight(r, g, b); this.map.setLight(r, g, b); this.reader.setLight(r, g, b); }

  /** text may contain runs of ▒ for words nobody could make out. options: { seconds, speaker }. null clears. Not on the title. */
  caption(text, options) { if (!text || this.state !== 'title') this.captions.say(text, options); }

  // ---- the field
  /** PART 2 / COMING SOON over the picture. It does not take the pointer, it arrives slowly and then it stays, until off, reset() or showTitle(). Behind the pause menu it steps back. */
  partTwo(on, { instant = false } = {}) {
    on = !!on; if (on && !this.two.up && this.state === 'hud') this.captions.live.textContent = 'Part 2. Coming soon.';
    this.two.show(on, instant); this.box.classList.toggle('two', on);
  }
  /** Every frame while one wakes up: 0 closed … 1 open. Over the picture and the display, under captions and menus. Open costs nothing. */
  eyelids(k) { this.lids.set(k, this.calm || this.settings.values.reduceFlashing); }

  /** Full-screen veil under the menus and captions, over everything else. Resolves when it has arrived. */
  fade(color = '#000', opacity = 1, seconds = .6) {
    const v = this.veil, from = getComputedStyle(v).opacity;                // wherever the last fade had got to
    this.veilDone?.(); this.veilRun?.cancel(); this.veilRun = null;
    if (opacity > 0) v.style.background = color; v.style.opacity = opacity;
    if (!(seconds > 0) || !v.animate) return Promise.resolve();
    const run = this.veilRun = v.animate([{ opacity: from }, { opacity }], { duration: seconds * 1000, easing: 'ease-in-out' });
    return new Promise(done => {
      this.veilDone = () => { this.veilDone = null; done(); };
      run.onfinish = () => { if (this.veilRun === run) { this.veilRun = null; this.veilDone?.(); } };
    });
  }

  /** 'locked' (nothing to say), 'lost' (click to look around) or 'refused' (hold and drag to look around). */
  setPointerState(state) {
    const key = state + this.state + this.device; if (key === this.pointerKey) return; this.pointerKey = key; this.pointer = state;
    const show = this.state === 'hud' && this.device === 'keys' && state !== 'locked', drag = state === 'refused';
    clearTimeout(this.hintTimer); this.hint.classList.toggle('on', show);
    this.grab.classList.toggle('on', show && this.options.grab); this.grab.classList.toggle('drag', drag);
    if (!show) return;
    this.hintText.replaceChildren(drag ? 'Hold and drag to look around' : 'Click to look around', el('small', null, drag ? 'This window will not hold the pointer.' : 'Esc lets go of the pointer.'));
    if (drag) this.hintTimer = this.after(7000, () => this.hint.classList.remove('on'));      // nothing more to do about it, so it does not stay
  }
  /** With options.grab: the click that asks for the pointer back, or a drag that looks around. */
  onGrab(e) {
    if (e.pointerType === 'mouse' && e.button) return;
    if (this.pointer === 'lost') { this.emit('lock'); return; }
    const id = e.pointerId, t = this.grab, look = this.touch.look, over = new AbortController(), o = { signal: over.signal }; let x = e.clientX, y = e.clientY;
    try { t.setPointerCapture(id); } catch { /* released already */ }
    t.addEventListener('pointermove', m => { if (m.pointerId !== id) return; look.dx += m.clientX - x; look.dy += m.clientY - y; x = m.clientX; y = m.clientY; }, o);
    for (const end of ['pointerup', 'pointercancel']) t.addEventListener(end, m => { if (m.pointerId === id) over.abort(); }, o);
  }
  /** Look travel in CSS pixels since the last call, from a thumb or a drag. Pass an object to avoid allocating. */
  takeLook(out = { dx: 0, dy: 0 }) { const l = this.touch.look; out.dx = l.dx; out.dy = l.dy; l.dx = l.dy = 0; return out; }
  onThumb(name, pressed) { if (name === 'pause') this.askPause('button'); else this.emit('action', { name, pressed }); }

  // --- settings ------------------------------------------------------------------------------------------------------------
  getSettings() { return { ...this.settings.values }; }
  /** Change a setting from the game. Returns whether anything changed; does not emit 'setting'. */
  setSetting(key, value) { if (!this.settings.set(key, value)) return false; this.sheet.refresh(key); this.applySettings(); return true; }
  /** A change made by the player. */
  change(key, value) {
    if (!this.setSetting(key, value)) return;
    this.sound(typeof value === 'number' ? 'tick' : 'switch'); this.emit('setting', { key, value: this.settings.values[key] });
  }
  /** For the settings sheet: what the renderer is doing right now. Cheap; once a second is plenty. */
  setPerformance({ fps, quality }) { this.sheet.setPerformance(fps, quality); }
  applySettings() {
    const s = this.settings.values; this.captions.setEnabled(s.captions); this.title.flash.setAttribute('aria-pressed', String(s.reduceFlashing));
    this.box.classList.toggle('steady', s.reduceFlashing); this.box.classList.toggle('calm', this.calm);
  }

  // --- keys ------------------------------------------------------------------------------------------------------------------
  onKey(e) {
    if (e.defaultPrevented || e.isComposing) return;
    if (/^(Tab|Arrow)/.test(e.code)) this.box.classList.add('kbd');
    if (!this.options.touch && /^(Key|Arrow|Shift|Space|Enter|Esc|Tab)/.test(e.code)) this.setDevice('keys');       // not the volume keys of a phone
    if (e.ctrlKey || e.metaKey || e.altKey) return;                         // those belong to the browser
    if (this.menuOpen) this.onMenuKey(e); else if (this.options.hudKeys) this.onWalkKey(e);
  }
  onWalkKey(e) {
    const pause = bound('pause', e.code), map = bound('map', e.code); if (!pause && !map && !bound('pass', e.code)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (map) this.mapKey(true, e.timeStamp); else if (!pause) this.passKey(true, e.timeStamp); else if (!e.repeat) this.askPause('key');
  }
  onMenuKey(e) {
    const k = e.code, at = document.activeElement, slider = at?.type === 'range', radio = at?.type === 'radio', enter = k === 'Enter' || k === 'NumpadEnter';
    e.stopImmediatePropagation();                                           // a menu is open: whatever this key does, nobody walks
    if (k === 'Escape' || (k === 'KeyP' && this.state === 'pause')) {
      e.preventDefault();
      // the Esc that let go of the pointer can arrive again as a key press, after the pause it caused has already opened
      // and the browser takes a pointer it has just given back away again while the key is still down: so go back when it is let go
      if (!e.repeat && !this.leaving && (this.sheetOpen || performance.now() - this.openedAt > 250)) { this.leaving = true; const up = u => { if (u.type === 'keyup' && u.code !== k) return; removeEventListener('keyup', up, true); removeEventListener('blur', up); this.leaving = false; if (u.type === 'keyup') this.back(); }; addEventListener('keyup', up, true); addEventListener('blur', up); }
    } else if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'KeyS' || k === 'KeyW') { e.preventDefault(); this.moveFocus(k === 'ArrowDown' || k === 'KeyS' ? 1 : -1); }
    else if ((k === 'ArrowLeft' || k === 'ArrowRight') && !slider && !radio) { e.preventDefault(); this.adjust(k === 'ArrowLeft' ? -1 : 1); }
    else if (k === 'Tab' && (this.state !== 'title' || this.sheetOpen)) {    // the title is a page, not a dialog: Tab may leave it
      const list = this.focusables(), i = list.indexOf(at), last = list.length - 1; if (last < 0) return;
      if (i < 0 || i === (e.shiftKey ? 0 : last)) { e.preventDefault(); list[e.shiftKey ? last : 0].focus(); }
    } else if (enter && !this.layer?.contains(at)) { e.preventDefault(); this.focusables()[0]?.focus(); }
  }
  focusables() { return this.layer ? [...this.layer.querySelectorAll(FOCUSABLE)].filter(n => n.getClientRects().length) : []; }
  /** Up and down through the rows of whatever is open. Buttons that share a line count as one step. */
  moveFocus(dir) {
    const list = this.focusables(); if (!list.length) return;
    const row = n => { const r = n.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 16); }, at = list.indexOf(document.activeElement), here = at < 0 ? NaN : row(list[at]);
    let i = at < 0 && dir < 0 ? list.length : at;
    do i += dir; while (i >= 0 && i < list.length && row(list[i]) === here);
    const to = list[(i + list.length) % list.length]; to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' });
  }
  /** Left and right: slide, switch, choose, or step to the button alongside. */
  adjust(dir) {
    const n = document.activeElement;
    if (n?.type === 'range') { dir > 0 ? n.stepUp() : n.stepDown(); n.dispatchEvent(new Event('input')); return; }
    if (n?.type === 'radio') {
      const all = [...n.closest('[role=radiogroup]').querySelectorAll('input')], to = all[all.indexOf(n) + dir];
      if (to) { to.checked = true; to.focus(); to.dispatchEvent(new Event('change')); } return;
    }
    if (n?.getAttribute('role') === 'switch') { if ((n.getAttribute('aria-checked') === 'true') !== dir > 0) n.click(); return; }
    const list = this.focusables(), i = list.indexOf(n), to = i < 0 ? null : list[i + dir], y = b => { const r = b.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
    if (to && Math.abs(y(to) - y(n)) < 12) to.focus();
  }
  back() { if (this.sheetOpen) this.closeSettings(); else if (this.state === 'pause' && !this.pause.settleAsk(true)) this.resume(); }

  /** Take everything out of the page again. */
  destroy() {
    this.abort.abort(); this.sizes.disconnect(); clearInterval(this.padWatch); this.timers.forEach(clearTimeout); this.timers.clear();
    this.veilDone?.(); this.veilRun?.cancel(); this.settings.save();
    for (const part of [this.padnav, this.title, this.hud, this.captions, this.pass, this.map, this.reader]) part.destroy();
    this.box.remove(); this.root.style.pointerEvents = this.rootEvents; this.removeStyles();
  }
}
