// Starts everything, keeps the clock, and joins the parts that must not know about each other: page, menus, sound, game.
import * as THREE from 'three';
import { createAssets } from './core/assets.js';
import { loadFonts } from './core/fonts.js';
import { Governor, guessTier } from './core/governor.js';
import { Pipeline, createShared } from './render/pipeline.js';
import { Library } from './world/library.js';
import { SignSystem } from './world/signs.js';
import { Outside } from './world/outside.js';
import { loadHumans } from './actors/humans.js';
import { AudioEngine } from './audio/audio.js';
import { UI } from './ui/ui.js';
import { Input } from './game/input.js';
import { Game } from './game/game.js';
import { CrystalView } from './game/crystals.js';
import { Machine } from './game/machine.js';
import { Portal } from './game/portal.js';
import { ROOMS } from './world/rooms/index.js';

const MODULES = ['hub', 'gate_a', 'gate_b', 'transit', 'junction', 'bridge', 'baggage', 'dutyfree', 'lounge', 'security', 'gate_inf', 'jetway', 'home'];
const PEOPLE = { low: 14, medium: 22, high: 28, ultra: 32 };
const breath = () => new Promise(ok => { let done = false; const go = () => { if (!done) { done = true; ok(); } }; requestAnimationFrame(go); setTimeout(go, 60); });      // rAF rests in hidden tabs, loading must not
const params = new URLSearchParams(location.search), canvas = document.getElementById('view');

async function boot() {
  const getAsset = createAssets('assets/'), ui = new UI(document.getElementById('ui')), fonts = loadFonts(getAsset).catch(e => console.warn('fonts', e));
  ui.setLoading(.01, 'Finding the building'); await fonts;
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); } catch { ui.setError(); return; }
  const gl = renderer.getContext(); if (!renderer.capabilities.isWebGL2 || !gl.getExtension('EXT_color_buffer_float')) { ui.setError(); return; }
  renderer.debug.checkShaderErrors = params.has('debug'); const guess = guessTier(gl), shared = createShared(), pipe = new Pipeline(renderer, shared);
  let lost = false; canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; ui.setError('The picture has gone', 'The graphics driver took a break. Reload the page to carry on from the beginning.'); ui.showTitle(); });

  // ---- fetch and unpack, in an order that keeps the progress bar honest
  const lib = new Library({ getAsset, renderer, shared, texScale: guess.small ? .5 : 1 }), audio = new AudioEngine({ getAsset }), signs = new SignSystem({ renderer, getAsset, layers: guess.small ? 3 : 4 }), outside = new Outside({ getAsset, renderer, shared });
  const cast = loadHumans({ getAsset, renderer }), sky = outside.load(); cast.catch(() => {}); sky.catch(() => {});
  await lib.load(p => ui.setLoading(.02 + p * .30, 'Laying the floors')); await Promise.all(['hero', 'home'].map(n => lib.loadProps(n))); await breath();
  for (let i = 0; i < MODULES.length; i++) { ui.setLoading(.32 + .34 * i / MODULES.length, ['Turning on the lights', 'Opening the gates', 'Cleaning the windows'][Math.floor(i / MODULES.length * 3)]); (await lib.loadModule(MODULES[i])).captureEnv(); await breath(); }
  ui.setLoading(.68, 'Seating the passengers'); const people = await cast; await sky; await breath(); ui.setLoading(.76, 'Printing the signs'); await signs.prepare(p => ui.setLoading(.76 + p * .08, 'Printing the signs'));
  const input = new Input(canvas), game = new Game({ renderer, pipe, shared, lib, audio, ui, people, signs, outside, kit: { CrystalView, Machine, Portal }, rooms: ROOMS });

  // ---- picture size and quality
  let W = 0, H = 0; const fit = force => { const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight); if (!force && w === W && h === H) return; W = w; H = h; game.cam.aspect = w / h; game.cam.updateProjectionMatrix(); pipe.resize(w, h, devicePixelRatio || 1, gov.scale || 1); dirty = true; };
  const gov = new Governor((tier, scale) => { pipe.setQuality(tier); pipe.resize(Math.max(2, innerWidth), Math.max(2, innerHeight), devicePixelRatio || 1, scale); game.travellers.max = PEOPLE[tier]; dirty = true; }, guess.step); let dirty = true;
  const settings = (k, v) => {
    if (k === 'sensitivity') input.sensitivity = v; else if (k === 'invertY') input.invertY = v; else if (k === 'fov') { game.player.baseFov = v; dirty = true; } else if (k === 'headBob') game.player.bob = v; else if (k === 'reduceFlashing') game.calm = game.world.reduceFlashing = game.director.calm = v;
    else if (k === 'quality') gov.setMode(v); else if (k === 'master' || k === 'ambience' || k === 'voice') audio.setVolumes({ [k]: v });
  };
  gov.set(guess.step); fit(true); for (const [k, v] of Object.entries(ui.getSettings())) if (k !== 'quality' || v !== 'auto') settings(k, v); addEventListener('resize', () => fit()); addEventListener('orientationchange', () => setTimeout(fit, 250));

  // ---- every shader once, behind the curtain, so that nothing stutters later
  ui.setLoading(.86, 'Checking the time'); pipe.resize(320, 180, 1, 1); await game.warmUp(p => ui.setLoading(.86 + p * .09, 'Checking the time'), breath); fit(true); audio.prepare?.(() => {}, 6).catch?.(() => {});
  const newSeed = () => params.has('seed') ? +params.get('seed') | 0 || 1 : (crypto.getRandomValues(new Uint32Array(1))[0] % 999983) + 1; game.title(newSeed());

  // ---- state of the page: menu, playing or paused
  let mode = 'title', last = performance.now(), veiled = false; const playing = () => mode === 'play';
  const enter = () => { mode = 'play'; input.enabled = true; ui.showHUD(); };
  const begin = async () => { if (veiled) return; veiled = true; input.release(); input.enabled = false; mode = 'cut'; await ui.fade('#000', 1, .55); game.quietDown(); audio.reset(); game.start(newSeed()); ui.reset(); game.syncMachine(); enter(); game.pipe.look.fade.set(0, 0, 0, 1); ui.fade('#000', 0, .25); veiled = false; };
  const pause = () => { if (mode !== 'play' || game.state === 'end') return; mode = 'pause'; input.enabled = false; input.release(); input.unlock(); ui.showPause(); audio.suspend(); };
  const resume = () => { if (mode !== 'pause') return; audio.resume(); input.lock(); enter(); };
  ui.addEventListener('start', () => { audio.unlock(); input.lock(); begin(); }); ui.addEventListener('resume', e => { e.preventDefault(); resume(); }); ui.addEventListener('pause', e => { e.preventDefault(); pause(); });
  ui.addEventListener('restart', e => { e.preventDefault(); audio.unlock(); audio.resume(); input.lock(); begin(); });
  ui.addEventListener('title', async e => { e.preventDefault(); if (veiled) return; veiled = true; input.enabled = false; input.unlock(); await ui.fade('#000', 1, .5); game.quietDown(); audio.reset(); audio.resume(); game.title(newSeed()); mode = 'title'; ui.showTitle(); await ui.fade('#000', 0, .9); veiled = false; });
  ui.addEventListener('setting', e => settings(e.detail.key, e.detail.value)); ui.addEventListener('lock', () => input.lock()); ui.addEventListener('action', e => { if (e.detail.name === 'interact' && e.detail.pressed && playing()) game.interact(); });
  ui.addEventListener('sound', e => audio.play(...(SOUND[e.detail.name] || SOUND.press)));
  audio.on('caption', c => ui.caption(c.text, { seconds: c.seconds }));
  input.addEventListener('interact', () => { if (playing()) game.interact(); }); input.addEventListener('pause', pause); input.addEventListener('pass', () => { if (input.lastDevice === 'gamepad' && playing()) ui.togglePass(); });
  input.addEventListener('lockrefused', () => ui.setPointerState('refused')); input.addEventListener('lock', e => { if (e.detail.locked) ui.setPointerState('locked'); else if (input.lockWanted && mode === 'play') { if (game.state === 'end') return; pause(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'play' && game.state !== 'end') pause(); else audio.suspend(); } else if (mode !== 'pause') audio.resume(); });
  game.onEnd = stats => { input.enabled = false; input.unlock(); ui.showEnding(stats); }; input.touch = ui.touch;

  const frame = now => {
    requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; if (lost || raw <= 0 || globalThis.__hold) return; if (document.hidden) return; fit(); const dt = Math.min(raw, .05);
    if (mode === 'pause') { input.poll(dt); if (dirty) { game.render(0); dirty = false; } return; }
    input.poll(dt); game.update(dt, playing() && input.enabled ? input : null); game.render(dt); dirty = false; gov.sample(raw); if ((frame.n = (frame.n | 0) + 1) % 30 === 0) ui.setPerformance({ fps: gov.fps, quality: gov.tier });
  };
  ui.setLoading(1, 'Now boarding'); game.update(1 / 60, null); game.render(1 / 60); ui.setReady(); ui.fade('#000', 0, 0); last = performance.now(); requestAnimationFrame(frame);
  // a new version of the hosted page reloads it under the player's feet: carry the run across and wait for them in the pause menu
  const hot = globalThis.claude?.hot, carryOn = d => { if (!d?.run || mode !== 'title' || !game.restore(d.run)) return; ui.reset(); game.syncMachine(); enter(); game.update(1 / 60, null); game.render(1 / 60); pause(); };
  try { hot?.snapshot?.(() => ({ run: mode === 'play' || mode === 'pause' ? game.snapshot() : null })); if (hot?.ready) hot.ready(carryOn); else carryOn(hot?.data); } catch { /* only on claude.ai */ }
  if (params.has('debug')) Object.assign(globalThis, { game, ui, audio, input, gov, pipe, lib, renderer, shared, THREE, begin, pauseGame: pause, resumeGame: resume, mode: () => mode });
  globalThis.__ready = true;
}
const SOUND = { press: ['uiClick'], switch: ['uiClick'], tick: ['uiHover'], hover: ['uiHover'], back: ['uiClick'], tear: ['ticket', { up: true }], print: ['ticket', { up: false, gain: .5 }], 'paper-up': ['ticket', { up: true }], 'paper-down': ['ticket', { up: false }], stamp: ['uiClick'], punch: ['uiClick'] };

boot().catch(e => { console.error(e); try { const box = document.getElementById('ui'); if (!box.childElementCount) box.textContent = 'The terminal could not be opened. Please reload the page.'; else globalThis.dispatchEvent(new CustomEvent('bootfailed', { detail: e })); } catch { /* nothing left to say */ } });
