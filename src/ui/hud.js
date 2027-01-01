// What you see while walking: a dot, a verb, five lozenges, a hairline of breath, a tick on the horizon, captions.
// Every setter may be called every frame: it compares first and only then touches the document.
import { el, figures } from './dom.js';
import { CRYSTALS, icon } from './theme.js';
import { BINDINGS, LESSON, capOf } from './bindings.js';
import { metres, roundly } from './pass.js';

const GEM = 'M9.5 1.4 17.6 13.5 9.5 25.6 1.4 13.5Z';
const SONY = /054c|sony|dualshock|dualsense|playstation/i;
const PS_FACE = {
  A: '<path d="M5 5 19 19M19 5 5 19" fill="none" stroke="currentColor" stroke-width="2.6"/>', B: '<circle cx="12" cy="12" r="7.6" fill="none" stroke="currentColor" stroke-width="2.6"/>',
  X: '<path d="M5 5h14v14H5z" fill="none" stroke="currentColor" stroke-width="2.6"/>', Y: '<path d="M12 4 20.4 18.6H3.6Z" fill="none" stroke="currentColor" stroke-width="2.6"/>',
};
/** Key caps for one action on the device in use. */
export function capsFor(action, device, padId = '') {
  const b = BINDINGS[action], names = device === 'pad' ? b.pad : b.keys;
  return names.map(n => {
    if (device !== 'pad') return el('kbd.ti-cap', null, capOf(n));
    if (SONY.test(padId) && PS_FACE[n]) return el('kbd.ti-cap.round', { html: `<svg viewBox="0 0 24 24">${PS_FACE[n]}</svg>`, 'aria-label': { A: 'Cross', B: 'Circle', X: 'Square', Y: 'Triangle' }[n] });
    const text = { LS: 'L stick', RS: 'R stick', LB: SONY.test(padId) ? 'L1' : 'LB', LT: SONY.test(padId) ? 'L2' : 'LT', RT: SONY.test(padId) ? 'R2' : 'RT', Start: SONY.test(padId) ? 'Options' : 'Menu', View: SONY.test(padId) ? 'Create' : 'View' }[n] || n;
    return el(n.length === 1 ? 'kbd.ti-cap.round' : 'kbd.ti-cap', null, text);
  });
}

export class Hud {
  constructor(host) {
    this.ret = el('div.ti-ret', null, el('i.ring'), el('i.dot'));
    this.promptCaps = el('span.ti-caps'); this.promptVerb = el('span'); this.promptBox = el('div.ti-prompt', null, this.promptCaps, this.promptVerb); this.prompt = null; this.action = 'interact';
    this.gems = CRYSTALS.map(c => { const n = el('span.ti-gem', { html: `<svg viewBox="0 0 19 27"><path class="core" d="${GEM}"/><path class="slot" d="${GEM}"/><path class="strike" d="M1 19.5 18 7.5"/></svg>` }); n.dataset.id = c.id; return n; });
    this.tally = el('span.ti-tally'); this.gemRow = el('div.ti-gems', { 'aria-hidden': 'true' }, this.gems, this.tally); this.count = [0, 0, 0, 0, 0]; this.hold = false;
    this.breath = el('div.ti-breath', { 'aria-hidden': 'true' }); this.stamina = 1; this.tired = false;
    this.guideText = el('span'); this.guideBox = el('div.ti-guide', { 'aria-hidden': 'true', html: '<i></i><svg viewBox="0 0 12 12"><path d="M4 .8 9.6 6 4 11.2"/></svg>' }); this.guideBox.append(this.guideText); this.guideOn = false; this.guideX = NaN; this.guideLabel = ''; this.guideFar = NaN; this.guideSide = 0;
    this.tipCaps = el('span.ti-caps'); this.tipText = el('span', { role: 'status' }); this.tipBox = el('div.ti-tip', null, this.tipCaps, this.tipText); this.tipAction = null; this.tipTimer = 0; this.lesson = false;
    this.root = el('div.ti-hud', null, this.ret, this.promptBox, this.gemRow, this.breath, this.guideBox, this.tipBox); host.append(this.root);
    this.device = 'keys'; this.padId = ''; this.timer = 0; this.width = 1280;
  }

  setDevice(device, padId) { this.device = device; this.padId = padId; const p = this.prompt; this.prompt = null; this.setPrompt(p, this.action, this.bright); this.tipKeys(); }

  /** One line in the corner that goes away by itself: something has changed, and this is the key for it. */
  tip(text, action = null, seconds = 5.5) {
    clearTimeout(this.tipTimer); this.tipBox.classList.toggle('on', !!text); if (!text) return; this.lesson = false; this.tipBox.classList.remove('lesson'); this.tipAction = action; this.tipText.textContent = text; this.tipKeys(); this.tipTimer = setTimeout(() => this.tipBox.classList.remove('on'), seconds * 1000);
  }
  /** The same corner, for somebody who sits in a car for the first time: what every key does now, all of them at once. null: enough of that. */
  drive(seconds = 8) {
    if (!seconds) { if (this.lesson) this.tip(null); return; } clearTimeout(this.tipTimer); this.lesson = true; this.tipBox.classList.add('lesson', 'on'); this.tipKeys(); this.tipTimer = setTimeout(() => this.tipBox.classList.remove('on'), seconds * 1000);
  }
  tipKeys() {
    if (this.lesson) {
      const thumb = [['drive, steer', 'drive'], ['hand brake', 'handbrake'], ['horn', 'horn'], ['get out', 'getout']], touch = this.device === 'touch'; this.tipCaps.replaceChildren();
      this.tipText.replaceChildren(...(touch ? thumb : LESSON).flatMap(([verb, ...does]) => [el('span.ti-do', null, el('span.ti-caps', null, touch ? el('span', { html: icon(does[0]), style: 'display:contents' }) : does.flatMap(a => capsFor(a, this.device, this.padId))), verb), ' ']));
      return;
    }
    const a = this.tipAction; this.tipCaps.replaceChildren(...(!a ? [] : this.device === 'touch' ? [el('span', { html: icon(a === 'pass' ? 'ticket' : a), style: 'display:contents' })] : capsFor(a, this.device, this.padId)));
  }

  /** bright: what lies behind it shines. */
  setPrompt(verb, action = 'interact', bright = false) {
    if (verb === this.prompt && action === this.action && (!verb || bright === this.bright)) return;
    this.prompt = verb; this.action = action; this.ret.classList.toggle('open', !!verb); this.promptBox.classList.toggle('on', !!verb); if (verb) { this.promptBox.dataset.key = action; this.bright = bright; this.promptBox.classList.toggle('strip', bright); }
    if (!verb) return;                                                              // the old words stay while they fade
    this.promptCaps.replaceChildren(...(this.device === 'touch' ? [] : capsFor(action, this.device, this.padId))); this.promptVerb.textContent = verb;
  }

  /** @returns a sentence describing what changed, or '' */
  setCrystals({ carried = [], deposited = [], sold = [], hold = false }, quietly) {
    let news = '', have = 0, paid = 0, gone = 0, went = 0;
    for (let i = 0; i < 5; i++) {
      const v = sold[i] ? 3 : deposited[i] ? 2 : carried[i] ? 1 : 0; have += v > 0; paid += v === 2; gone += v === 3; if (v === this.count[i]) continue;
      if (v === 3) went++; if (v > this.count[i]) news = v === 3 && went > 1 ? `${went} crystals sold. ` : `${CRYSTALS[i].name} ${v === 3 ? 'sold' : v === 2 ? 'paid in' : 'found'}. `;
      this.count[i] = v; this.gems[i].classList.toggle('carried', v === 1); this.gems[i].classList.toggle('paid', v === 2); this.gems[i].classList.toggle('sold', v === 3); this.gems[i].style.color = v && v < 3 ? CRYSTALS[i].screen : '';      // its colour went with it
      news = news || ' ';
    }
    const held = hold !== this.hold; this.hold = hold;
    if (news.trim() && !quietly) { if (!/sold/.test(news)) news += /paid/.test(news) ? `${paid} of 5.` : `${have} of 5.`; this.tally.textContent = news; } else if (news || !this.tally.textContent) this.summarise(have, paid, gone);
    if ((news.trim() && !quietly) || held) this.showCrystals(news.trim() ? 6 : 2.5, true);
    return news.trim();
  }
  summarise(have = this.count.filter(Boolean).length, paid = this.count.filter(v => v === 2).length, sold = this.count.filter(v => v === 3).length) {
    const some = [[have - paid - sold, 'carried'], [paid, 'paid in'], [sold, 'sold']].filter(([n]) => n).map(p => p.join(' ')).join(', ');
    this.tally.textContent = sold ? some : !have ? '5 to find' : paid === have ? `${paid} of 5 paid in` : paid ? some : `${have} of 5 carried`;
  }
  /** Bring the lozenges up for a few seconds. */
  showCrystals(seconds = 5, keepWords = false) {
    if (!keepWords) this.summarise(); this.gemRow.classList.add('on'); clearTimeout(this.timer);
    if (!this.hold) this.timer = setTimeout(() => { if (!this.hold) this.gemRow.classList.remove('on'); }, seconds * 1000);
  }

  /** Put them away early. */
  hideCrystals() { if (this.hold) return; clearTimeout(this.timer); this.gemRow.classList.remove('on'); }

  setStamina(v) {
    v = Math.min(1, Math.max(0, v)); if (Math.abs(v - this.stamina) < .003 && v !== 0 && v !== 1) return; this.stamina = v;
    const tired = this.tired ? v < .92 : v < .66;                                   // two thresholds, so it cannot flicker
    if (tired !== this.tired) { this.tired = tired; this.breath.classList.toggle('on', tired); }
    if (tired) { this.breath.style.transform = `scaleX(${v.toFixed(3)})`; this.breath.classList.toggle('spent', v < .12); }
  }

  /** bearing: radians from where you are looking, positive to the right. */
  setGuide(g) {
    if (!g) { if (this.guideOn) { this.guideOn = false; this.guideBox.classList.remove('on'); } return; }
    if (!this.guideOn) { this.guideOn = true; this.guideBox.classList.add('on'); }
    const b = Math.atan2(Math.sin(g.bearing), Math.cos(g.bearing)), span = Math.min(this.width * (this.device === 'touch' ? .24 : .27), 460), edge = 1.15;
    const side = this.guideSide ? (Math.abs(b) > edge * .94 ? Math.sign(b) : 0) : (Math.abs(b) > edge ? Math.sign(b) : 0);
    if (side !== this.guideSide) { this.guideSide = side; this.guideBox.classList.toggle('side', side !== 0); this.guideBox.classList.toggle('left', side < 0); }
    const x = Math.round((side || b / edge) * span * 2) / 2; if (x !== this.guideX) { this.guideX = x; this.guideBox.style.transform = `translateX(${x}px)`; }
    const far = roundly(g.distance), name = g.label || 'Machine';                    // numbers are compared first, so that a frame without news makes no strings
    if (far !== this.guideFar || name !== this.guideLabel) { this.guideFar = far; this.guideLabel = name; this.guideText.replaceChildren(name + ' ', ...figures(metres(far))); }
  }
  reset() { this.count.fill(0); this.gems.forEach(g => { g.classList.remove('carried', 'paid', 'sold'); g.style.color = ''; }); this.hold = false; clearTimeout(this.timer); this.gemRow.classList.remove('on'); this.tally.textContent = ''; this.tip(null); this.setPrompt(null); this.setGuide(null); this.setStamina(1); }
  destroy() { clearTimeout(this.timer); clearTimeout(this.tipTimer); }
}

/** Announcements. Lost words arrive as runs of ▒, a glyph neither typeface has, so they are drawn as static. */
export class Captions {
  constructor(host) {
    this.box = el('div.ti-captions', { 'aria-hidden': 'true' }); this.live = el('div.ti-quiet', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }); this.cues = []; host.append(this.box, this.live); this.enabled = true;
  }
  setEnabled(on) { this.enabled = on; this.box.classList.toggle('off', !on); if (!on) this.live.textContent = ''; }
  /** hint: words that are not the sound of anything. They are shown even to somebody who has switched captions off. */
  say(text, { seconds, speaker, hint = false } = {}) {
    if (!text) { this.cues.splice(0).forEach(c => this.end(c)); return; } text = text.replace(/'/g, '\u2019');
    const line = el('span'); if (speaker) line.append(speaker + ': ');
    for (const part of text.split(/([\u2591-\u2593]+)/)) if (part) line.append(/[\u2591-\u2593]/.test(part) ? el('i.ti-lost', { style: `width:${(part.length * .56).toFixed(2)}em` }) : part);
    const cue = { node: el(hint ? 'div.ti-cue.hint' : 'div.ti-cue', null, line), timer: 0 }; this.box.append(cue.node); this.cues.push(cue); while (this.cues.length > 2) this.end(this.cues.shift());
    requestAnimationFrame(() => cue.node.classList.add('on'));
    cue.timer = setTimeout(() => { const i = this.cues.indexOf(cue); if (i >= 0) this.cues.splice(i, 1); this.end(cue); }, 1000 * (seconds || Math.min(9, Math.max(2.4, 1.3 + text.length * .058))));
    if (this.enabled || hint) this.live.textContent = (speaker ? speaker + ': ' : '') + text.replace(/[\u2591-\u2593]+/g, '(inaudible)');
  }
  end(cue) { clearTimeout(cue.timer); cue.node.classList.remove('on'); setTimeout(() => cue.node.remove(), 320); }
  destroy() { this.cues.forEach(c => clearTimeout(c.timer)); }
}
