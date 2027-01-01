// The smallest possible DOM helper: el('button.ti-row', { type: 'button', onclick: fn }, 'Resume').
export function el(spec, props, ...kids) {
  const [tag, ...classes] = spec.split('.'), node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'html') node.innerHTML = v; else if (k.startsWith('on')) node.addEventListener(k.slice(2), v); else if (k in node && k !== 'list' && typeof v !== 'string') node[k] = v; else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return node;
}
/** 3:14 in the cockpit face, with the hole after its fixed-pitch colon closed. Read out as plain text. */
export const time = (h = '3', m = '14') => el('span.ti-time', null, h, el('span.ti-colon', null, ':'), m);
/** Figures in the cockpit face: full stops, commas and colons sit at the left of a fixed-pitch cell, so the hole after them is closed. */
export const figures = text => String(text).split(/([.,:])/).map(p => p === '.' || p === ',' || p === ':' ? el('span.ti-colon', null, p) : p);
/** Force styles to be computed now, so that the next change animates from here. */
export const settle = node => void node.offsetWidth;
