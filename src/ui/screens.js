// The three full screens: the sign and ticket at the start, the directory board in the middle, the stub at the end.
import { el, figures, time } from './dom.js';
import { CRYSTALS, icon, infinitySVG, logoSVG } from './theme.js';
import { SUMMARY } from './bindings.js';
import { BARCODE_TEXT, barcode } from './paper.js';
import { STAMP_TILT, soldCanvas, stampCanvas } from './stamps.js';
import { capsFor } from './hud.js';

/** 3:14, drawn from the angles: hour hand 97 degrees, minute hand 84. The second hand tries, and is put back. */
function clockSVG() {
  let ticks = ''; for (let i = 0; i < 12; i++) { const q = i % 3 === 0; ticks += `<rect x="${50 - (q ? 2.6 : 1.7)}" y="2" width="${q ? 5.2 : 3.4}" height="${q ? 13 : 9.5}" transform="rotate(${i * 30} 50 50)"/>`; }
  const hand = (deg, w, tail, len) => `<rect x="${50 - w / 2}" y="${50 - len}" width="${w}" height="${len + tail}" transform="rotate(${deg} 50 50)" stroke="#121212" stroke-width="2.2" paint-order="stroke"/>`;
  return `<svg viewBox="0 0 100 100" fill="currentColor">${ticks}${hand(97, 7.6, 9, 27)}${hand(84, 4.8, 11, 44)}<g class="ti-second"><rect x="49.2" y="8" width="1.6" height="54"/><circle cx="50" cy="50" r="2.6"/></g></svg>`;
}

/** The controls summary for whatever is in the player's hands, and a steering wheel may be. */
function controls(device, padId, driving = false) {
  const row = (name, right) => el('li', null, el('span', null, name), el('span.ti-caps', null, right));
  if (device === 'touch' && driving) return [row('Drive, steer', 'Left thumb'), row('Look', 'Right thumb'), row('Get out, hand brake, horn', 'Buttons, lower right'), row('Map, boarding pass', 'Buttons, upper right')];
  return device === 'touch' ? [row('Walk', 'Left thumb'), row('Look', 'Right thumb'), row('Use, run, crouch', 'Buttons, lower right'), row('Map, boarding pass', 'Buttons, upper right')] : SUMMARY[driving ? 'car' : 'foot'].map(([label, ...does]) => row(label, does.flatMap(a => capsFor(a, device, padId))));
}

export class Title {
  /** @param hooks { start(), settings(), flashing() } */
  constructor(hooks) {
    this.ready = false; this.shown = 0; this.target = 0; this.printed = -1; this.code = barcode(BARCODE_TEXT);
    const bars = n => this.code.bars.slice(0, n).map(([x, w]) => `M${x} 0h${w - .08}v1h-${w - .08}z`).join('');
    this.bars = bars; this.head = el('span.ti-thead', null, 'Boarding shortly'); this.line = el('span.ti-tline', null, '\u00a0'); this.stub = el('span.ti-tstub', null, '0%');
    this.strip = el('span', { html: `<svg class="ti-bars" viewBox="0 0 ${this.code.width} 1" preserveAspectRatio="none"><path class="ghost" d="${bars(999)}"/><path/></svg>` }); this.inkPath = this.strip.querySelector('path:last-child');
    this.ticket = el('button.ti-ticket', { type: 'button', 'aria-disabled': 'true', onclick: () => { if (this.ready) hooks.start(); else this.retry?.(); } }, el('span.ti-tmain', null, this.head, this.line, this.strip), this.stub);
    this.progress = el('span.ti-quiet', { role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' });
    this.keys = el('ul.ti-keys', { 'aria-label': 'Controls' });
    this.flash = el('button.ti-btn', { type: 'button', 'aria-pressed': 'false', onclick: hooks.flashing }, el('i.ti-box'), 'Reduce flashing');
    this.root = el('section.ti-screen.ti-title', { 'aria-label': 'Title' },
      el('header.ti-sign', null, el('h1.ti-plate', { 'aria-label': 'Terminal infinity', html: logoSVG() }), el('div.ti-clock', { role: 'img', 'aria-label': 'A clock, stopped at 3:14', html: clockSVG() })),
      el('div.ti-foot', null,
        el('div', null, el('p.ti-premise', null, 'Would the last passenger please collect the five Forbidden Crystals, pay the machine, and go home.'), this.ticket, this.progress),
        this.keys,
        el('div.ti-notes', null, el('p', { html: icon('phones') }, 'Headphones recommended'), el('span.ti-gap'), el('p', null, 'The lights here flicker'), this.flash,
          el('button.ti-btn', { type: 'button', 'aria-haspopup': 'dialog', onclick: hooks.settings }, 'Settings'))));
  }
  setLoading(p, label) {
    if (this.ready || this.failed) return; this.target = Math.max(this.target, Math.min(1, Math.max(0, p || 0))); if (label) this.line.textContent = label;
    this.progress.setAttribute('aria-valuenow', String(Math.round(this.target * 100))); if (label) this.progress.setAttribute('aria-valuetext', `${Math.round(this.target * 100)}%, ${label}`);
    if (!this.raf) this.raf = requestAnimationFrame(() => this.print());
  }
  /** Lay down the next few bars. The printer is quick but it does not jump. */
  print() {
    this.raf = 0; const now = performance.now(), dt = Math.min(.3, (now - (this.at || now - 16)) / 1000), gap = this.target - this.shown; this.at = now;       // by the clock, or a slow machine would wait for its ticket
    this.shown = gap < .004 ? this.target : Math.min(this.target, this.shown + Math.max(.24 * dt, gap * (1 - Math.exp(-10 * dt))));
    const n = Math.round(this.shown * this.code.bars.length); if (n !== this.printed) { this.printed = n; this.inkPath.setAttribute('d', this.bars(n)); }
    if (!this.ready || this.shown < 1) this.stub.textContent = Math.floor(this.shown * 100 + .001) + '%';
    if (this.shown < this.target) { this.raf = requestAnimationFrame(() => this.print()); return; } this.at = 0; if (this.ready) this.open();
  }
  setReady() { if (this.ready || this.failed) return; this.target = 1; this.ready = true; if (this.raf) return; if (this.shown >= 1) this.open(); else this.print(); }
  open() {
    this.head.textContent = 'Board now'; const inf = el('span', { html: infinitySVG(), style: 'display:inline-block' }); inf.firstChild.style.cssText = 'height:.62em;width:1.32em;fill:currentColor;display:inline-block';
    this.line.replaceChildren('Gate ', inf, '\u2003Seat 3A\u2003', time()); this.line.setAttribute('aria-label', 'Gate infinity, seat 3A, 3:14'); this.stub.innerHTML = icon('arrow'); this.ticket.removeAttribute('aria-disabled'); this.progress.setAttribute('aria-valuetext', 'Ready to board'); this.onopen?.();
  }
  /** For good: whatever still arrives afterwards does not reopen the gate. retry: what the ticket does now, or null. */
  fail(title, message, retry = null) {
    this.ready = false; this.failed = true; this.retry = retry; cancelAnimationFrame(this.raf); this.raf = 0; this.head.textContent = title; this.line.textContent = message; this.line.removeAttribute('aria-label'); this.ticket.classList.add('failed'); this.root.classList.add('closed');
    this.strip.hidden = true; this.stub.innerHTML = icon(retry ? 'arrow' : 'close'); if (retry) this.ticket.removeAttribute('aria-disabled'); else this.ticket.setAttribute('aria-disabled', 'true');
    this.progress.setAttribute('role', 'alert'); this.progress.textContent = title + '. ' + message;
  }
  tear(on) { this.ticket.classList.toggle('torn', on); }
  setDevice(device, padId) { this.keys.replaceChildren(...controls(device, padId)); }
  destroy() { cancelAnimationFrame(this.raf); }
}

export class Pause {
  /** @param hooks { resume(), settings(), restart(), title(), sound(name) } */
  constructor(hooks) {
    this.hooks = hooks; const row = (text, act, extra) => el('button.ti-row', { type: 'button', onclick: act, ...extra, html: '' }, el('span', null, text), el('span', { html: icon('arrow'), style: 'display:contents' }));
    this.resume = row('Resume', hooks.resume); this.settings = row('Settings', hooks.settings, { 'aria-haspopup': 'dialog' });
    this.restart = row('Restart', () => this.ask(this.restart, 'Restart and lose the stamps?', hooks.restart)); this.quit = row('Quit to title', () => this.ask(this.quit, 'Quit and lose the stamps?', hooks.title));
    this.rows = el('div.ti-rows', null, this.resume, this.settings, this.restart, this.quit);
    this.root = el('section.ti-screen.ti-pause', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paused' }, el('div.ti-menu', null, el('h2.ti-h', null, 'Paused'), el('p.ti-sub', null, 'It is still 3:14.'), this.rows), this.keys = el('ul.ti-keys', { 'aria-label': 'Controls' }));
  }
  setDevice(device, padId) { this.device = device; this.padId = padId; this.keys.replaceChildren(...controls(device, padId, this.driving)); this.keys.classList.toggle('car', !!this.driving); }
  /** At the wheel other keys count. */
  setDriving(on) { this.driving = on; this.setDevice(this.device, this.padId); }
  /** Swap a row for its own confirmation, in place and at the same height. No is where the focus lands. */
  ask(row, question, yes) {
    this.settleAsk(); this.hooks.sound('press'); const no = el('button', { type: 'button', onclick: () => this.settleAsk(true) }, 'No'), ok = el('button', { type: 'button', onclick: () => { this.settleAsk(); yes(); } }, 'Yes');
    this.asked = { row, box: el('div.ti-row.ti-ask', { role: 'group', 'aria-label': question }, el('span', null, question), el('div', null, ok, no)) }; row.replaceWith(this.asked.box); no.focus();
  }
  settleAsk(back) { const a = this.asked; if (!a) return false; this.asked = null; a.box.replaceWith(a.row); if (back) { a.row.focus(); this.hooks.sound('back'); } return true; }
}

const duration = s => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`; };
const far = d => d >= 1000 ? (d / 1000).toFixed(d < 9950 ? 1 : 0) + ' km' : Math.round(d || 0) + ' m';
export class Ending {
  /** @param hooks { again(), title() } */
  constructor(hooks) {
    this.stats = el('dl.ti-stats'); this.order = el('ol.ti-order'); this.orderBox = el('div.all', null, el('dt', { id: 'ti-order' }, 'Stamped in this order'), el('dd', { style: 'font:inherit' }, this.order));
    this.go = el('button.ti-act.go', { type: 'button', onclick: hooks.again }, 'Fly again', el('span', { html: icon('arrow'), style: 'display:contents' }));
    this.head = el('h2.ti-h', null, 'Welcome home.'); this.line = el('p.ti-sub', null, 'It is 3:15.');
    this.root = el('section.ti-screen.ti-end', { role: 'dialog', 'aria-label': 'Welcome home' },
      el('div.ti-ehead', null, this.head, this.line),
      el('div.ti-used', null, el('div.ti-uhead', { html: logoSVG() }, el('span', null, 'Keep this part')), el('div.ti-ubody', null, this.stats)),
      el('div.ti-acts', null, this.go, el('button.ti-act', { type: 'button', onclick: hooks.title }, 'Return to title')));
  }
  /** stats: { time (s), distance (m), gates, noticed, read, order: [crystal ids] }, and for the other ending kind: 'sold', sold: [ids as they went], paid: how many the Machine has */
  set({ time: seconds, distance, gates, noticed, read, order = [], kind, sold = [], paid = 0 } = {}, dpr = 1) {
    const other = kind === 'sold'; this.root.classList.toggle('sold', other); this.root.setAttribute('aria-label', other ? 'Part 2, coming soon' : 'Welcome home');
    this.head.textContent = other ? 'Part 2. Coming soon.' : 'Welcome home.'; this.line.replaceChildren(...(other ? ['It is morning. ', el('span', null, 'No further information is available at this time.')] : ['It is 3:15.']));
    order = order.filter(id => CRYSTALS[id]); sold = sold.filter(id => CRYSTALS[id]);
    const cell = (name, value, cls = '') => el('div' + cls, null, el('dt', null, name), el('dd', null, figures(value))), n = v => Math.round(v || 0).toLocaleString('en-GB');
    if (other) { this.setSold({ seconds, distance, noticed, read, order, sold, paid }, cell, n, dpr); return; }
    this.orderBox.firstChild.hidden = false; this.stats.replaceChildren(cell('Time inside, while the clock said 3:14', duration(seconds), '.all.big'), cell('Distance walked', far(distance)), cell('Gates passed', n(gates)), cell('Looks received', n(noticed)), cell('Things touched', n(read)), this.orderBox);
    this.order.replaceChildren(...order.map((id, i) => {
      return el('li', { 'aria-label': CRYSTALS[id].name }, this.impression(id, i, dpr), String(i + 1));
    })); this.orderBox.hidden = !order.length;
  }
  impression(id, i, dpr, sold = false) {
    const px = 76 * dpr, art = stampCanvas(id, px), c = el('canvas', { 'aria-hidden': 'true' }); c.width = c.height = Math.ceil(px * 1.12); const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(STAMP_TILT[(i * 2 + id) % 5]); x.globalAlpha = sold ? .5 : 1; x.drawImage(art, -px / 2, -px / 2, px, px); x.globalAlpha = 1;      // whatever it was worth has gone out of it
    if (sold) { x.rotate(-.24 - (i * 7 % 5) * .03); x.globalCompositeOperation = 'multiply'; x.drawImage(soldCanvas(px * 1.08, i), -px * .54, -px * .54, px * 1.08, px * 1.08); } return c;
  }
  /** What is left of somebody who kept them, and sold them: the stamps are all there, and they are worth nothing. First the sold ones as they went, then what the Machine has, then the empty fields. */
  setSold({ seconds, distance, noticed, read, order, sold, paid }, cell, n, dpr) {
    const given = order.filter(id => !sold.includes(id)).slice(0, paid), rest = CRYSTALS.map(c => c.id).filter(id => !sold.includes(id) && !given.includes(id)), nth = ['first', 'second', 'third', 'fourth', 'fifth'];
    this.stats.replaceChildren(cell('Time inside', duration(seconds), '.big.time'), cell('Distance walked', far(distance)), cell('Things touched', n(read)), cell('Looks received', n(noticed)), cell('Crystals sold', String(sold.length)), this.orderBox);
    this.orderBox.hidden = false; this.orderBox.firstChild.hidden = true;
    this.order.replaceChildren(...sold.map((id, i) => el('li', { 'aria-label': `${CRYSTALS[id].name}, sold ${nth[i]}` }, this.impression(id, i, dpr, true), String(i + 1))),
      ...given.map((id, i) => el('li.given', { 'aria-label': CRYSTALS[id].name + ', paid in' }, this.impression(id, sold.length + i, dpr), 'Paid in')), ...rest.map(id => el('li.none', { 'aria-label': CRYSTALS[id].name + ', never found' }, el('i'), '\u2013')));
  }
}
