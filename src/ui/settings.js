// Settings: what they are, where they are kept, and the sheet that edits them.
import { el, figures } from './dom.js';
import { icon } from './theme.js';

export const DEFAULTS = {
  sensitivity: 1,         // multiplier on look speed, .2 to 3
  invertY: false,
  fov: 68,                // vertical degrees, 50 to 90
  headBob: 1,             // 0 to 1
  master: .8, ambience: 1, voice: 1,      // linear gains, 0 to 1
  quality: 'auto',        // auto | low | medium | high | ultra
  captions: true,
  reduceFlashing: false,
};
const pct = v => Math.round(v * 100) + '%';
const SHEET = [
  ['Looking', [
    { key: 'sensitivity', label: 'Mouse sensitivity', touchLabel: 'Look sensitivity', min: .2, max: 3, step: .05, show: v => v.toFixed(2) },
    { key: 'invertY', label: 'Invert vertical look' },
    { key: 'fov', label: 'Field of view', min: 50, max: 90, step: 1, show: v => v + '\u00b0' },
    { key: 'headBob', label: 'Head movement', min: 0, max: 1, step: .05, show: v => v ? pct(v) : 'Off' }]],
  ['Sound', [
    { key: 'master', label: 'Volume', min: 0, max: 1, step: .05, show: pct },
    { key: 'ambience', label: 'Building', min: 0, max: 1, step: .05, show: pct },
    { key: 'voice', label: 'Announcements', min: 0, max: 1, step: .05, show: pct },
    { key: 'captions', label: 'Captions' }]],
  ['Picture', [
    { key: 'quality', label: 'Quality', options: ['auto', 'low', 'medium', 'high', 'ultra'] },
    { key: 'reduceFlashing', label: 'Reduce flashing' }]],
];
const SPEC = Object.fromEntries(SHEET.flatMap(([, rows]) => rows).map(r => [r.key, r]));

/** Coerce anything (old saves, hand-edited storage, callers) to a value the game can trust, or undefined. */
export function clean(key, value) {
  const s = SPEC[key]; if (!s) return undefined;
  if (s.options) return s.options.includes(value) ? value : undefined;
  if (s.min === undefined) return typeof value === 'boolean' ? value : undefined;
  value = Number(value); if (!Number.isFinite(value)) return undefined;
  return +(Math.round(Math.min(s.max, Math.max(s.min, value)) / s.step) * s.step).toFixed(4);
}

export class Settings {
  constructor(storageKey, calm, defaults) {
    this.storageKey = storageKey; this.values = { ...DEFAULTS, ...(calm && { headBob: 0, reduceFlashing: true }), ...defaults };       // the system's reduced-motion preference is only a starting point
    this.chosen = {};                                                       // only what somebody has set is kept, so everything else follows the defaults and the system
    try { const saved = JSON.parse(localStorage.getItem(storageKey)); for (const k in saved) { const v = clean(k, saved[k]); if (v !== undefined) this.values[k] = this.chosen[k] = v; } } catch { /* no storage in this frame: defaults will do */ }
  }
  set(key, value) {
    const v = clean(key, value); if (v === undefined || v === this.values[key]) return false; this.values[key] = this.chosen[key] = v;
    clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 250); return true;
  }
  save() { clearTimeout(this.timer); if (!Object.keys(this.chosen).length) return; try { localStorage.setItem(this.storageKey, JSON.stringify(this.chosen)); } catch { /* kept for this visit only */ } }
}

export class SettingsSheet {
  /** @param hooks { change(key, value), close() } */
  constructor(settings, hooks) {
    this.settings = settings; this.hooks = hooks; this.inputs = {}; this.fps = el('output');
    const row = s => {
      const id = 'ti-' + s.key, text = el('label', { for: id, id: id + '-l' }, s.label); if (s.touchLabel) this.sensLabel = { node: text, s };
      if (s.options) {
        const radios = s.options.map(o => el('input', { type: 'radio', name: id, value: o, onchange: () => hooks.change(s.key, o) })); this.inputs[s.key] = v => radios.forEach(r => { r.checked = r.value === v; r.tabIndex = r.checked ? 0 : -1; });
        text.removeAttribute('for'); return el('div.ti-set.wide.stack', null, text, el('div.ti-choice', { role: 'radiogroup', 'aria-labelledby': id + '-l' }, radios.map((r, i) => el('label', null, r, el('span', null, s.options[i][0].toUpperCase() + s.options[i].slice(1))))));
      }
      if (s.min === undefined) {
        const word = el('span'), b = el('button.ti-switch', { type: 'button', role: 'switch', id, 'aria-labelledby': id + '-l', onclick: () => hooks.change(s.key, !settings.values[s.key]) }, word, el('i'));
        this.inputs[s.key] = v => { b.setAttribute('aria-checked', String(v)); word.textContent = v ? 'On' : 'Off'; }; return el('div.ti-set.wide', null, text, b);
      }
      const out = el('output', { for: id }), input = el('input', { type: 'range', id, min: String(s.min), max: String(s.max), step: String(s.step), oninput: () => hooks.change(s.key, +input.value) });
      this.inputs[s.key] = v => { input.value = v; input.style.setProperty('--p', ((v - s.min) / (s.max - s.min) * 100).toFixed(2) + '%'); out.replaceChildren(...figures(s.show(v))); input.setAttribute('aria-valuetext', s.show(v)); }; return el('div.ti-set', null, text, input, out);
    };
    this.shut = el('button.ti-x', { type: 'button', 'aria-label': 'Close settings', html: icon('close'), onclick: () => hooks.close() });
    this.root = el('aside.ti-sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings' }, el('div.ti-shead', null, el('h2', null, 'Settings'), this.shut),
      el('div.ti-sbody', { tabindex: '-1' }, SHEET.map(([title, rows]) => el('section', null, el('h3', null, title, title === 'Picture' ? this.fps : null), rows.map(row)))));
    this.root.inert = true; this.refresh();
  }
  refresh(key) { for (const k in this.inputs) if (!key || k === key) this.inputs[k](this.settings.values[k]); }
  setDevice(device) { this.sensLabel.node.textContent = device === 'keys' ? this.sensLabel.s.label : this.sensLabel.s.touchLabel; }
  setPerformance(fps, quality) {
    const q = quality ? quality[0].toUpperCase() + quality.slice(1) : '', text = [Number.isFinite(fps) ? Math.round(fps) + ' fps' : '', this.settings.values.quality === 'auto' && q ? 'running at ' + q : ''].filter(Boolean).join(', '); if (this.fps.textContent !== text) this.fps.textContent = text;
  }
}
